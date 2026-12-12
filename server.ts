import express from 'express';
import http from 'http';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';

interface RoomMember {
  playerId: string;
  name: string;
  ws: WebSocket;
  isHost: boolean;
}

interface ActiveRoom {
  roomCode: string;
  environment: string;
  status: 'waiting' | 'in_game';
  members: Map<string, RoomMember>;
}

async function startServer() {
  const app = express();
  const port = 3000;

  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'ashfall-protocol' });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const rooms = new Map<string, ActiveRoom>();

  function broadcastRoom(room: ActiveRoom, payload: unknown, excludeId?: string) {
    const raw = JSON.stringify(payload);
    for (const member of room.members.values()) {
      if (excludeId && member.playerId === excludeId) continue;
      if (member.ws.readyState === WebSocket.OPEN) {
        member.ws.send(raw);
      }
    }
  }

  function broadcastRoster(room: ActiveRoom) {
    const roster = Array.from(room.members.values()).map((m) => ({
      playerId: m.playerId,
      name: m.name,
      isHost: m.isHost,
    }));
    broadcastRoom(room, {
      type: 'room_roster',
      roomCode: room.roomCode,
      environment: room.environment,
      status: room.status,
      members: roster,
    });
  }

  wss.on('connection', (ws) => {
    let joinedRoomCode: string | null = null;
    let joinedPlayerId: string | null = null;

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(String(data));
        if (!msg || typeof msg.type !== 'string') return;

        if (msg.type === 'join_room') {
          const code = String(msg.roomCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
          const playerId = String(msg.playerId || '').slice(0, 128);
          const name = String(msg.name || 'Survivor').slice(0, 32);
          const env = String(msg.environment || 'outpost');
          if (!code || !playerId) return;

          let room = rooms.get(code);
          if (!room) {
            room = {
              roomCode: code,
              environment: env,
              status: 'waiting',
              members: new Map(),
            };
            rooms.set(code, room);
          }

          const isHost = room.members.size === 0 || Boolean(msg.asHost);
          joinedRoomCode = code;
          joinedPlayerId = playerId;

          room.members.set(playerId, { playerId, name, ws, isHost });
          broadcastRoster(room);
        } else if (msg.type === 'update_room_env' && joinedRoomCode && joinedPlayerId) {
          const room = rooms.get(joinedRoomCode);
          if (!room) return;
          const member = room.members.get(joinedPlayerId);
          if (member?.isHost) {
            room.environment = String(msg.environment || room.environment);
            broadcastRoster(room);
          }
        } else if (msg.type === 'start_game' && joinedRoomCode && joinedPlayerId) {
          const room = rooms.get(joinedRoomCode);
          if (!room) return;
          const member = room.members.get(joinedPlayerId);
          if (member?.isHost) {
            room.status = 'in_game';
            broadcastRoom(room, {
              type: 'game_started',
              roomCode: room.roomCode,
              environment: room.environment,
            });
          }
        } else if (
          (msg.type === 'state_sync' ||
            msg.type === 'world_sync' ||
            msg.type === 'player_shoot' ||
            msg.type === 'zombie_hit' ||
            msg.type === 'player_revive' ||
            msg.type === 'chat') &&
          joinedRoomCode
        ) {
          const room = rooms.get(joinedRoomCode);
          if (!room) return;
          if (msg.type === 'player_revive') {
            broadcastRoom(room, {
              type: 'player_revived',
              targetId: msg.targetId,
              byName: msg.byName,
            });
          } else {
            broadcastRoom(room, msg, msg.type === 'chat' ? undefined : joinedPlayerId ?? undefined);
          }
        }
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      if (!joinedRoomCode || !joinedPlayerId) return;
      const room = rooms.get(joinedRoomCode);
      if (!room) return;
      room.members.delete(joinedPlayerId);
      if (room.members.size === 0) {
        rooms.delete(joinedRoomCode);
      } else {
        // Promote new host if needed
        const hasHost = Array.from(room.members.values()).some((m) => m.isHost);
        if (!hasHost) {
          const next = room.members.values().next().value;
          if (next) next.isHost = true;
        }
        broadcastRoom(room, { type: 'player_left', playerId: joinedPlayerId });
        broadcastRoster(room);
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(port, '0.0.0.0', () => {
    console.log(`Ashfall Protocol server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
