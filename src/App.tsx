import React, { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Crosshair,
  LogIn,
  LogOut,
  Play,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { auth } from './lib/firebase';
import {
  createFirestoreRoom,
  ensurePlayerProfile,
  fetchPlayerProfile,
  fetchPublicRooms,
  signInWithGoogle,
  signOutUser,
  submitMatchOutcome,
  updateFirestoreRoom,
} from './lib/firebaseService';
import { ENVIRONMENTS, HERO_BACKDROP_PATH } from './game/constants';
import type {
  CoopRoom,
  EnvironmentId,
  GameMode,
  HudState,
  PlayerProfile,
} from './types/game';
import { GameCanvas, type GameActionsRef } from './components/GameCanvas';
import { GameHud } from './components/GameHud';
import { LeaderboardView } from './components/LeaderboardView';

type NavTab = 'play' | 'coop' | 'leaderboard' | 'profile';

interface RosterMember {
  playerId: string;
  name: string;
  isHost: boolean;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('play');
  const [selectedEnv, setSelectedEnv] = useState<EnvironmentId>('outpost');
  const [inGame, setInGame] = useState(false);
  const [gameMode, setGameMode] = useState<GameMode>('solo');
  const [armoryOpen, setArmoryOpen] = useState(false);
  const [hud, setHud] = useState<HudState | null>(null);

  // Co-op Room State
  const [publicRooms, setPublicRooms] = useState<CoopRoom[]>([]);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [isPublicRoom, setIsPublicRoom] = useState(true);
  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [isHost, setIsHost] = useState(false);
  const [coopStatusMsg, setCoopStatusMsg] = useState<string | null>(null);

  const [postMatch, setPostMatch] = useState<{
    waveReached: number;
    kills: number;
    headshots: number;
    score: number;
    scrapEarned: number;
    objectivesCompleted: number;
    outcome: 'extracted' | 'overrun';
    durationSec: number;
    savedToCloud: boolean;
  } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const actionsRef = useRef<GameActionsRef | null>(null);
  const guestIdRef = useRef(`guest_${Math.random().toString(36).slice(2, 10)}`);

  const playerId = user?.uid || guestIdRef.current;
  const playerName = user?.displayName || 'Guest Survivor';

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        try {
          const prof = await ensurePlayerProfile(u);
          setProfile(prof);
        } catch {
          // Handled via ErrorBoundary or inline
        }
      } else {
        setProfile(null);
      }
    });
    return unsub;
  }, []);

  const refreshPublicRooms = async () => {
    if (!user) return;
    try {
      const list = await fetchPublicRooms();
      setPublicRooms(list);
    } catch {
      // Ignore transient query errors
    }
  };

  useEffect(() => {
    if (activeTab === 'coop' && user) {
      void refreshPublicRooms();
    }
  }, [activeTab, user]);

  useEffect(() => {
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      const u = await signInWithGoogle();
      const prof = await fetchPlayerProfile(u.uid);
      setProfile(prof);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in failed.');
    }
  };

  const connectToWsRoom = (code: string, env: EnvironmentId, asHost: boolean) => {
    if (wsRef.current) {
      wsRef.current.close();
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'join_room',
          roomCode: code,
          playerId,
          name: playerName,
          environment: env,
          asHost,
        }),
      );
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.type === 'room_roster') {
          setRoster(msg.members || []);
          const me = (msg.members || []).find((m: RosterMember) => m.playerId === playerId);
          if (me) setIsHost(me.isHost);
          if (msg.environment) setSelectedEnv(msg.environment as EnvironmentId);
          if (asHost && user) {
            void updateFirestoreRoom(code, {
              playerCount: (msg.members || []).length,
            }).catch(() => {});
          }
        } else if (msg.type === 'game_started') {
          setSelectedEnv((msg.environment as EnvironmentId) || env);
          setGameMode('coop');
          setPostMatch(null);
          setArmoryOpen(false);
          setInGame(true);
        }
      } catch {
        // Ignore
      }
    };
  };

  const handleCreateRoom = async () => {
    setCoopStatusMsg(null);
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    setRoomCode(code);
    setIsHost(true);
    connectToWsRoom(code, selectedEnv, true);

    if (user) {
      try {
        await createFirestoreRoom({
          roomCode: code,
          host: user,
          environment: selectedEnv,
          isPublic: isPublicRoom,
        });
      } catch {
        // Room still functions via WebSocket
      }
    }
  };

  const handleJoinRoom = (targetCode: string, envHint: EnvironmentId = selectedEnv) => {
    const clean = targetCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (clean.length !== 6) {
      setCoopStatusMsg('Enter a valid 6-character room code.');
      return;
    }
    setCoopStatusMsg(null);
    setRoomCode(clean);
    setIsHost(false);
    connectToWsRoom(clean, envHint, false);
  };

  const handleLeaveRoom = () => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (roomCode && isHost && user) {
      void updateFirestoreRoom(roomCode, { status: 'closed', playerCount: 0 }).catch(() => {});
    }
    setRoomCode(null);
    setRoster([]);
    setIsHost(false);
  };

  const handleLaunchCoop = () => {
    if (!roomCode || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    if (user) {
      void updateFirestoreRoom(roomCode, { status: 'in_game', environment: selectedEnv }).catch(
        () => {},
      );
    }
    wsRef.current.send(
      JSON.stringify({
        type: 'start_game',
        roomCode,
        environment: selectedEnv,
      }),
    );
  };

  const handleLaunchSolo = () => {
    setGameMode('solo');
    setPostMatch(null);
    setArmoryOpen(false);
    setInGame(true);
  };

  const handleGameEnd = async (summary: {
    waveReached: number;
    kills: number;
    headshots: number;
    score: number;
    scrapEarned: number;
    objectivesCompleted: number;
    outcome: 'extracted' | 'overrun';
    durationSec: number;
  }) => {
    setInGame(false);
    setArmoryOpen(false);
    let savedToCloud = false;
    if (user) {
      try {
        await submitMatchOutcome({
          user,
          environment: selectedEnv,
          mode: gameMode,
          ...summary,
        });
        savedToCloud = true;
        const prof = await fetchPlayerProfile(user.uid);
        setProfile(prof);
      } catch {
        savedToCloud = false;
      }
    }
    if (roomCode && isHost && user) {
      void updateFirestoreRoom(roomCode, { status: 'closed', playerCount: 0 }).catch(() => {});
    }
    setPostMatch({ ...summary, savedToCloud });
  };

  if (inGame) {
    return (
      <div className="relative w-screen h-screen overflow-hidden bg-[#090B0E]">
        <GameCanvas
          environment={selectedEnv}
          mode={gameMode}
          playerId={playerId}
          playerName={playerName}
          isHost={isHost}
          roomCode={roomCode}
          wsRef={wsRef}
          actionsRef={actionsRef}
          armoryOpen={armoryOpen}
          onToggleArmory={setArmoryOpen}
          onHudUpdate={setHud}
          onGameEnd={handleGameEnd}
        />
        <GameHud
          hud={hud}
          mode={gameMode}
          roomCode={roomCode}
          armoryOpen={armoryOpen}
          onCloseArmory={() => setArmoryOpen(false)}
          onOpenArmory={() => setArmoryOpen(true)}
          actionsRef={actionsRef}
          onAbortMatch={() => {
            setInGame(false);
            setArmoryOpen(false);
            if (roomCode) handleLeaveRoom();
          }}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#090B0E] text-zinc-100 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="border-b border-white/10 bg-[#0C0F14]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => {
              setPostMatch(null);
              setActiveTab('play');
            }}
            className="font-display text-lg font-bold tracking-wider text-zinc-100 whitespace-nowrap shrink-0"
          >
            ASHFALL PROTOCOL
          </button>

          <nav className="flex items-center gap-6 text-sm font-medium text-zinc-400">
            <button
              type="button"
              onClick={() => {
                setPostMatch(null);
                setActiveTab('play');
              }}
              className={`hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'play' ? 'text-amber-400' : ''
              }`}
            >
              Solo Deploy
            </button>
            <button
              type="button"
              onClick={() => {
                setPostMatch(null);
                setActiveTab('coop');
              }}
              className={`hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'coop' ? 'text-amber-400' : ''
              }`}
            >
              Online Co-op
            </button>
            <button
              type="button"
              onClick={() => {
                setPostMatch(null);
                setActiveTab('leaderboard');
              }}
              className={`hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'leaderboard' ? 'text-amber-400' : ''
              }`}
            >
              Leaderboard
            </button>
            <button
              type="button"
              onClick={() => {
                setPostMatch(null);
                setActiveTab('profile');
              }}
              className={`hover:text-zinc-100 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'profile' ? 'text-amber-400' : ''
              }`}
            >
              Survivor Record
            </button>
          </nav>

          <div className="shrink-0">
            {!authReady ? (
              <span className="text-xs text-zinc-500">Connecting...</span>
            ) : user ? (
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="px-3.5 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-200 flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out ({user.displayName?.split(' ')[0] || 'Survivor'})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="px-4 py-2 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In with Google
              </button>
            )}
          </div>
        </div>
      </header>

      {authError && (
        <div className="max-w-6xl mx-auto w-full px-6 pt-4">
          <div className="bg-red-950/60 border border-red-500/40 rounded px-4 py-2.5 text-xs text-red-200">
            {authError}
          </div>
        </div>
      )}

      {/* Post-Match Debrief Screen */}
      {postMatch ? (
        <main className="flex-1 max-w-3xl mx-auto w-full px-6 py-12 flex items-center">
          <div className="w-full bg-[#12161D] border border-white/10 rounded-lg p-8 space-y-6">
            <div className="flex items-start justify-between border-b border-white/10 pb-5">
              <div>
                <p className="text-xs text-zinc-400">
                  {ENVIRONMENTS.find((e) => e.id === selectedEnv)?.name} ·{' '}
                  {gameMode === 'coop' ? 'Online Co-op' : 'Solo Survival'}
                </p>
                <h1
                  className={`font-display text-3xl font-bold mt-1 ${
                    postMatch.outcome === 'extracted' ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {postMatch.outcome === 'extracted' ? 'Extraction Successful' : 'Squad Overrun'}
                </h1>
              </div>
              <div className="text-right">
                <div className="text-xs text-zinc-400">Final Score</div>
                <div className="font-mono-tabular text-3xl font-bold text-amber-400">
                  {postMatch.score.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-[#0C0F14] border border-white/10 rounded p-4">
                <div className="text-xs text-zinc-400">Wave Reached</div>
                <div className="font-mono-tabular text-2xl font-bold text-zinc-100 mt-1">
                  {postMatch.waveReached}
                </div>
              </div>
              <div className="bg-[#0C0F14] border border-white/10 rounded p-4">
                <div className="text-xs text-zinc-400">Hostiles Killed</div>
                <div className="font-mono-tabular text-2xl font-bold text-zinc-100 mt-1">
                  {postMatch.kills}
                </div>
              </div>
              <div className="bg-[#0C0F14] border border-white/10 rounded p-4">
                <div className="text-xs text-zinc-400">Headshots</div>
                <div className="font-mono-tabular text-2xl font-bold text-zinc-100 mt-1">
                  {postMatch.headshots}
                </div>
              </div>
              <div className="bg-[#0C0F14] border border-white/10 rounded p-4">
                <div className="text-xs text-zinc-400">Objectives</div>
                <div className="font-mono-tabular text-2xl font-bold text-zinc-100 mt-1">
                  {postMatch.objectivesCompleted}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
              <div className="text-xs text-zinc-400">
                {postMatch.savedToCloud
                  ? 'Score published to the Global Leaderboard.'
                  : user
                    ? 'Could not sync run to leaderboard.'
                    : 'Sign in with Google to submit runs to the Global Leaderboard.'}
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setPostMatch(null);
                    setActiveTab('leaderboard');
                  }}
                  className="px-4 py-2 rounded bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-100"
                >
                  View Leaderboard
                </button>
                <button
                  type="button"
                  onClick={handleLaunchSolo}
                  className="px-5 py-2 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold"
                >
                  Redeploy Now
                </button>
              </div>
            </div>
          </div>
        </main>
      ) : activeTab === 'play' ? (
        <main className="flex-1">
          {/* Hero Section */}
          <section className="relative border-b border-white/10 overflow-hidden">
            <img
              src={HERO_BACKDROP_PATH}
              alt="Ashfall Protocol Quarantine Perimeter"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover opacity-35"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#090B0E] via-[#090B0E]/75 to-[#090B0E]/60" />

            <div className="relative max-w-6xl mx-auto px-6 py-14 grid lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-5">
                <p className="text-xs font-medium text-amber-400 tracking-wide">
                  3D Tactical Zombie Survival · Solo & Online Co-op
                </p>
                <h1 className="font-display text-4xl sm:text-5xl font-bold text-zinc-100 leading-tight max-w-2xl">
                  Hold the Quarantine Line Against Escalating Hordes
                </h1>
                <p className="text-sm sm:text-base text-zinc-300 max-w-xl leading-relaxed">
                  Battle across three dynamically lit 3D sectors. Scavenge scrap, upgrade four
                  distinct firearms at the Field Armory, complete live tactical objectives, and
                  climb the global Firebase leaderboard.
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <button
                    type="button"
                    onClick={handleLaunchSolo}
                    className="px-6 py-3 rounded-md bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm flex items-center gap-2 transition-colors"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Deploy Solo ({ENVIRONMENTS.find((e) => e.id === selectedEnv)?.name})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('coop')}
                    className="px-5 py-3 rounded-md bg-[#12161D] hover:bg-zinc-800 border border-white/15 text-zinc-100 font-semibold text-sm flex items-center gap-2 transition-colors"
                  >
                    <Users className="w-4 h-4 text-amber-400" />
                    Online Co-op Squad
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5 bg-[#12161D]/95 border border-white/10 rounded-lg p-5 space-y-3">
                <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                  <span className="font-display text-sm font-semibold text-zinc-100">
                    Field Controls Briefing
                  </span>
                  <Crosshair className="w-4 h-4 text-amber-400" />
                </div>
                <div className="grid grid-cols-2 gap-y-2 gap-x-4 text-xs text-zinc-300">
                  <div className="flex justify-between"><span>Move</span><span className="font-mono-tabular text-zinc-400">WASD</span></div>
                  <div className="flex justify-between"><span>Sprint / Jump</span><span className="font-mono-tabular text-zinc-400">Shift / Space</span></div>
                  <div className="flex justify-between"><span>Fire / Reload</span><span className="font-mono-tabular text-zinc-400">LMB / R</span></div>
                  <div className="flex justify-between"><span>Weapons</span><span className="font-mono-tabular text-zinc-400">Keys 1–4</span></div>
                  <div className="flex justify-between"><span>Flashlight</span><span className="font-mono-tabular text-zinc-400">F</span></div>
                  <div className="flex justify-between"><span>Frag / Medkit</span><span className="font-mono-tabular text-zinc-400">G / Q</span></div>
                  <div className="flex justify-between"><span>Interact / Revive</span><span className="font-mono-tabular text-zinc-400">Hold E</span></div>
                  <div className="flex justify-between"><span>Armory / Pause</span><span className="font-mono-tabular text-zinc-400">B / P</span></div>
                </div>
              </div>
            </div>
          </section>

          {/* 3 Environment Selector Cards */}
          <section className="max-w-6xl mx-auto px-6 py-10 space-y-5">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-2xl font-bold text-zinc-100">
                Select Containment Sector
              </h2>
              <span className="text-xs text-zinc-400">3 playable 3D environments</span>
            </div>

            <div className="grid md:grid-cols-3 gap-6">
              {ENVIRONMENTS.map((env) => {
                const isSelected = selectedEnv === env.id;
                return (
                  <button
                    key={env.id}
                    type="button"
                    onClick={() => setSelectedEnv(env.id)}
                    className={`text-left rounded-lg overflow-hidden border transition-all bg-[#12161D] flex flex-col ${
                      isSelected
                        ? 'border-amber-400 ring-1 ring-amber-400/50'
                        : 'border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="relative aspect-[4/3] w-full bg-zinc-900 overflow-hidden">
                      <img
                        src={env.imagePath}
                        alt={env.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#12161D] via-transparent to-transparent" />
                    </div>
                    <div className="p-5 space-y-2 flex-1 flex flex-col justify-between">
                      <div className="space-y-1.5">
                        <div className="text-xs text-zinc-400 flex items-center gap-2">
                          <span>{env.subtitle}</span>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-400">{env.threatLevel}</span>
                        </div>
                        <h3 className="font-display text-xl font-bold text-zinc-100">{env.name}</h3>
                        <p className="text-xs text-zinc-400 leading-relaxed">{env.description}</p>
                      </div>
                      <div className="pt-3 text-xs font-semibold text-amber-400">
                        {isSelected ? 'Selected for Deployment' : 'Select Sector'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </main>
      ) : activeTab === 'coop' ? (
        <main className="flex-1 max-w-5xl mx-auto w-full px-6 py-8 space-y-6">
          <div className="border-b border-white/10 pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-3xl font-bold text-zinc-100">
                Online Co-op Squad Lobby
              </h1>
              <p className="text-sm text-zinc-400 mt-1">
                Survive together with up to 4 players, revive downed teammates, and share wave
                objectives.
              </p>
            </div>
            {!user && (
              <p className="text-xs text-amber-400">
                Sign in with Google to publish rooms to the public directory.
              </p>
            )}
          </div>

          {coopStatusMsg && (
            <div className="bg-red-950/60 border border-red-500/40 rounded px-4 py-2 text-xs text-red-200">
              {coopStatusMsg}
            </div>
          )}

          {roomCode ? (
            <div className="bg-[#12161D] border border-white/10 rounded-lg p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
                <div>
                  <div className="text-xs text-zinc-400">Active Squad Code</div>
                  <div className="font-mono-tabular text-3xl font-bold text-amber-400 tracking-widest">
                    {roomCode}
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleLeaveRoom}
                    className="px-4 py-2 rounded bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-200"
                  >
                    Leave Squad
                  </button>
                  {isHost && (
                    <button
                      type="button"
                      onClick={handleLaunchCoop}
                      className="px-5 py-2 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold flex items-center gap-2"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Launch Squad Mission
                    </button>
                  )}
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <h3 className="font-display text-sm font-semibold text-zinc-200">
                    Connected Survivors ({roster.length}/4)
                  </h3>
                  <div className="space-y-2">
                    {roster.map((m) => (
                      <div
                        key={m.playerId}
                        className="bg-[#0C0F14] border border-white/10 rounded px-3.5 py-2.5 flex items-center justify-between text-sm"
                      >
                        <span className="text-zinc-100 font-medium">{m.name}</span>
                        <span className="text-xs text-amber-400">
                          {m.isHost ? 'Squad Host' : 'Ready'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <h3 className="font-display text-sm font-semibold text-zinc-200">
                    Target Sector {isHost ? '(Host Selects)' : '(Selected by Host)'}
                  </h3>
                  <div className="space-y-2">
                    {ENVIRONMENTS.map((env) => (
                      <button
                        key={env.id}
                        type="button"
                        disabled={!isHost}
                        onClick={() => {
                          setSelectedEnv(env.id);
                          wsRef.current?.send(
                            JSON.stringify({
                              type: 'update_room_env',
                              roomCode,
                              environment: env.id,
                            }),
                          );
                        }}
                        className={`w-full text-left px-3.5 py-2.5 rounded border text-sm transition-colors ${
                          selectedEnv === env.id
                            ? 'bg-amber-500/15 border-amber-400 text-amber-200 font-semibold'
                            : 'bg-[#0C0F14] border-white/10 text-zinc-300'
                        }`}
                      >
                        {env.name} — <span className="text-xs text-zinc-400">{env.subtitle}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-6">
              <div className="bg-[#12161D] border border-white/10 rounded-lg p-6 space-y-4">
                <h2 className="font-display text-xl font-bold text-zinc-100">Create Squad Room</h2>
                <div className="space-y-2">
                  <label className="text-xs text-zinc-400 block">Starting Environment</label>
                  <select
                    value={selectedEnv}
                    onChange={(e) => setSelectedEnv(e.target.value as EnvironmentId)}
                    className="w-full bg-[#0C0F14] border border-white/15 rounded px-3 py-2 text-sm text-zinc-100"
                  >
                    {ENVIRONMENTS.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isPublicRoom}
                    onChange={(e) => setIsPublicRoom(e.target.checked)}
                    className="accent-amber-500"
                  />
                  List in Public Squad Directory
                </label>
                <button
                  type="button"
                  onClick={() => void handleCreateRoom()}
                  className="w-full py-2.5 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm"
                >
                  Create Co-op Room
                </button>
              </div>

              <div className="bg-[#12161D] border border-white/10 rounded-lg p-6 space-y-4">
                <h2 className="font-display text-xl font-bold text-zinc-100">Join by Room Code</h2>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    placeholder="6-char code (e.g. K7M2P9)"
                    maxLength={6}
                    className="flex-1 bg-[#0C0F14] border border-white/15 rounded px-3 py-2 text-sm font-mono-tabular uppercase text-zinc-100"
                  />
                  <button
                    type="button"
                    onClick={() => handleJoinRoom(joinCodeInput)}
                    className="px-4 py-2 rounded bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-sm"
                  >
                    Join
                  </button>
                </div>

                <div className="pt-3 border-t border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-zinc-400">Open Public Rooms</span>
                    <button
                      type="button"
                      onClick={() => void refreshPublicRooms()}
                      className="text-xs text-amber-400 hover:text-amber-300 flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" /> Refresh
                    </button>
                  </div>
                  {!user ? (
                    <p className="text-xs text-zinc-500">
                      Sign in with Google to browse open Firebase rooms.
                    </p>
                  ) : publicRooms.length === 0 ? (
                    <p className="text-xs text-zinc-500">No open squads waiting right now.</p>
                  ) : (
                    <div className="space-y-2 max-h-40 overflow-y-auto">
                      {publicRooms.map((r) => (
                        <div
                          key={r.roomCode}
                          className="bg-[#0C0F14] border border-white/10 rounded px-3 py-2 flex items-center justify-between text-xs"
                        >
                          <div>
                            <div className="font-semibold text-zinc-100">
                              {r.hostName}&apos;s Squad · {r.roomCode}
                            </div>
                            <div className="text-zinc-400">
                              {ENVIRONMENTS.find((e) => e.id === r.environment)?.name} ·{' '}
                              {r.playerCount}/{r.maxPlayers} players
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleJoinRoom(r.roomCode, r.environment)}
                            className="px-3 py-1 rounded bg-amber-500 text-zinc-950 font-semibold"
                          >
                            Join
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      ) : activeTab === 'leaderboard' ? (
        <main className="flex-1">
          <LeaderboardView user={user} />
        </main>
      ) : (
        <main className="flex-1 max-w-4xl mx-auto w-full px-6 py-8 space-y-6">
          <div className="border-b border-white/10 pb-5">
            <h1 className="font-display text-3xl font-bold text-zinc-100">Survivor Career Record</h1>
            <p className="text-sm text-zinc-400 mt-1">
              Persistent combat telemetry stored in your Firebase profile.
            </p>
          </div>

          {!user ? (
            <div className="bg-[#12161D] border border-white/10 rounded-lg p-10 text-center space-y-4">
              <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
              <p className="text-sm text-zinc-300">
                Sign in with Google to track lifetime kills, highest waves, and global rankings.
              </p>
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="px-5 py-2.5 rounded bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold text-sm"
              >
                Sign In with Google
              </button>
            </div>
          ) : (
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="bg-[#12161D] border border-white/10 rounded-lg p-5">
                <div className="text-xs text-zinc-400">Highest Wave</div>
                <div className="font-mono-tabular text-3xl font-bold text-amber-400 mt-1">
                  {profile?.highestWave ?? 0}
                </div>
              </div>
              <div className="bg-[#12161D] border border-white/10 rounded-lg p-5">
                <div className="text-xs text-zinc-400">Lifetime Kills</div>
                <div className="font-mono-tabular text-3xl font-bold text-zinc-100 mt-1">
                  {(profile?.totalKills ?? 0).toLocaleString()}
                </div>
              </div>
              <div className="bg-[#12161D] border border-white/10 rounded-lg p-5">
                <div className="text-xs text-zinc-400">Cumulative Score</div>
                <div className="font-mono-tabular text-3xl font-bold text-zinc-100 mt-1">
                  {(profile?.totalScore ?? 0).toLocaleString()}
                </div>
              </div>
              <div className="bg-[#12161D] border border-white/10 rounded-lg p-5">
                <div className="text-xs text-zinc-400">Missions Played</div>
                <div className="font-mono-tabular text-2xl font-bold text-zinc-100 mt-1">
                  {profile?.gamesPlayed ?? 0}
                </div>
              </div>
              <div className="bg-[#12161D] border border-white/10 rounded-lg p-5">
                <div className="text-xs text-zinc-400">Total Scrap Scavenged</div>
                <div className="font-mono-tabular text-2xl font-bold text-sky-400 mt-1">
                  {(profile?.scrapEarned ?? 0).toLocaleString()}
                </div>
              </div>
              <div className="bg-[#12161D] border border-white/10 rounded-lg p-5">
                <div className="text-xs text-zinc-400">Callsign</div>
                <div className="text-lg font-semibold text-zinc-100 mt-1 truncate">
                  {profile?.displayName || user.displayName || 'Survivor'}
                </div>
              </div>
            </div>
          )}
        </main>
      )}
    </div>
  );
}
