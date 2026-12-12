import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  ActiveObjective,
  EnvironmentId,
  GameMode,
  HudState,
  RemotePlayerState,
  WeaponId,
  WeaponRuntimeState,
  ZombieType,
} from '../types/game';
import {
  ARENA_BOUNDARY,
  PLAYER_EYE_HEIGHT,
  PLAYER_RADIUS,
  WEAPONS,
  WEAPON_ORDER,
} from '../game/constants';
import { buildEnvironment, type ColliderBox } from '../game/environments';
import {
  createPickupModel,
  createRemoteSurvivorModel,
  createViewmodelWeapon,
  createZombieModel,
  type ZombieRig,
} from '../game/models';
import { soundEngine } from '../game/soundEngine';

export interface GameActionsRef {
  buyAmmo: (weapon: WeaponId) => void;
  unlockOrUpgradeWeapon: (weapon: WeaponId) => void;
  buyArmor: () => void;
  buyMedkit: () => void;
  buyGrenade: () => void;
  skipIntermission: () => void;
  resumePointerLock: () => void;
  togglePause: () => void;
  extractNow: () => void;
  sendChat: (text: string) => void;
}

interface GameCanvasProps {
  environment: EnvironmentId;
  mode: GameMode;
  playerId: string;
  playerName: string;
  isHost: boolean;
  roomCode: string | null;
  wsRef: React.MutableRefObject<WebSocket | null>;
  actionsRef: React.MutableRefObject<GameActionsRef | null>;
  armoryOpen: boolean;
  onToggleArmory: (open: boolean) => void;
  onHudUpdate: (hud: HudState) => void;
  onGameEnd: (summary: {
    waveReached: number;
    kills: number;
    headshots: number;
    score: number;
    scrapEarned: number;
    objectivesCompleted: number;
    outcome: 'extracted' | 'overrun';
    durationSec: number;
  }) => void;
}

interface ZombieEntity {
  id: string;
  type: ZombieType;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  rig: ZombieRig;
  attackCooldown: number;
  spitCooldown: number;
  staggerTimer: number;
  animPhase: number;
  isHvt: boolean;
}

interface PickupEntity {
  id: string;
  kind: 'ammo' | 'medkit' | 'scrap' | 'armor';
  x: number;
  y: number;
  z: number;
  mesh: THREE.Group;
  ttl: number;
}

interface GrenadeEntity {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
}

interface AcidProjectile {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  ttl: number;
}

interface ParticleBurst {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface TracerLine {
  line: THREE.Line;
  life: number;
}

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();

function resolveCircleAABB(
  x: number,
  z: number,
  radius: number,
  colliders: ColliderBox[],
): { x: number; z: number } {
  let rx = Math.max(-ARENA_BOUNDARY, Math.min(ARENA_BOUNDARY, x));
  let rz = Math.max(-ARENA_BOUNDARY, Math.min(ARENA_BOUNDARY, z));

  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (c.maxY <= 0.1) continue;
    const closestX = Math.max(c.minX, Math.min(rx, c.maxX));
    const closestZ = Math.max(c.minZ, Math.min(rz, c.maxZ));
    const dx = rx - closestX;
    const dz = rz - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq < radius * radius) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = radius - dist;
        rx += (dx / dist) * push;
        rz += (dz / dist) * push;
      } else {
        rx += radius;
      }
    }
  }
  return { x: rx, z: rz };
}

export const GameCanvas: React.FC<GameCanvasProps> = ({
  environment,
  mode,
  playerId,
  playerName,
  isHost,
  roomCode,
  wsRef,
  actionsRef,
  armoryOpen,
  onToggleArmory,
  onHudUpdate,
  onGameEnd,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const armoryOpenRef = useRef(armoryOpen);
  armoryOpenRef.current = armoryOpen;

  const callbacksRef = useRef({
    onToggleArmory,
    onHudUpdate,
    onGameEnd,
  });
  callbacksRef.current = { onToggleArmory, onHudUpdate, onGameEnd };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // 1. Software-WebGL guard (probed from renderer string only)
    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      74,
      (container.clientWidth || window.innerWidth) /
        (container.clientHeight || window.innerHeight),
      0.1,
      260,
    );
    scene.add(camera);

    // Mandatory studio environment map for PBR metals
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const env = buildEnvironment(environment, scene, maxAnisotropy, isSoftwareGl);

    // Player tactical flashlight + muzzle flash point light
    const flashlight = new THREE.SpotLight(0xfff5dc, 18, 38, Math.PI / 5.2, 0.45, 1.5);
    flashlight.position.set(0.18, -0.1, -0.1);
    flashlight.target.position.set(0, -0.1, -12);
    camera.add(flashlight);
    camera.add(flashlight.target);

    const muzzleLight = new THREE.PointLight(0xffae42, 0, 11, 2);
    muzzleLight.position.set(0.24, -0.16, -0.8);
    camera.add(muzzleLight);

    // Viewmodel weapons mounted to camera
    const viewmodelRoot = new THREE.Group();
    camera.add(viewmodelRoot);
    const viewmodels: Record<WeaponId, { group: THREE.Group; muzzlePoint: THREE.Object3D }> = {
      pistol: createViewmodelWeapon('pistol'),
      shotgun: createViewmodelWeapon('shotgun'),
      carbine: createViewmodelWeapon('carbine'),
      marksman: createViewmodelWeapon('marksman'),
    };
    for (const wId of WEAPON_ORDER) {
      const vm = viewmodels[wId].group;
      vm.position.set(0.26, -0.24, -0.45);
      vm.visible = wId === 'pistol';
      viewmodelRoot.add(vm);
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Core Mutable Game State
    let disposed = false;
    let frameId = 0;
    const startTime = performance.now();
    let prevTime = startTime;

    const player = {
      x: 0,
      y: env.groundHeightAt(0, 4),
      z: 4,
      vy: 0,
      grounded: true,
      yaw: 0,
      pitch: 0,
      hp: 100,
      maxHp: 100,
      armor: 25,
      maxArmor: 100,
      stamina: 100,
      maxStamina: 100,
      scrap: 75,
      totalScrapEarned: 75,
      medkits: 1,
      grenades: 2,
      score: 0,
      kills: 0,
      headshots: 0,
      objectivesCompleted: 0,
      activeWeapon: 'pistol' as WeaponId,
      weapons: {
        pistol: { unlocked: true, level: 1, mag: 15, reserve: 90 },
        shotgun: { unlocked: true, level: 1, mag: 8, reserve: 32 },
        carbine: { unlocked: false, level: 1, mag: 30, reserve: 120 },
        marksman: { unlocked: false, level: 1, mag: 6, reserve: 24 },
      } as Record<WeaponId, WeaponRuntimeState>,
      reloading: false,
      reloadElapsed: 0,
      lastShotAt: 0,
      recoilKick: 0,
      bobPhase: 0,
      flashlightOn: true,
      downed: false,
      bleedoutSec: 25,
      gameOver: false,
      outcome: null as 'extracted' | 'overrun' | null,
    };

    let paused = false;
    let pointerLocked = false;
    let wave = 1;
    let waveState: 'combat' | 'intermission' = 'combat';
    let intermissionSec = 0;
    let zombiesToSpawn = 7;
    let spawnTimer = 1.0;
    let hitMarker: 'normal' | 'headshot' | null = null;
    let hitMarkerTimer = 0;
    let damageFlash = 0;
    let muzzleFlashTimer = 0;
    let activeObjective: ActiveObjective | null = null;
    let feedSeq = 1;
    const killFeed: HudState['killFeed'] = [];
    const chatMessages: HudState['chatMessages'] = [];

    const zombies = new Map<string, ZombieEntity>();
    const pickups: PickupEntity[] = [];
    const grenades: GrenadeEntity[] = [];
    const acidShots: AcidProjectile[] = [];
    const particles: ParticleBurst[] = [];
    const tracers: TracerLine[] = [];
    const remotePlayers = new Map<
      string,
      { state: RemotePlayerState; mesh: THREE.Group; muzzleTimer: number }
    >();

    const pushFeed = (text: string, tone: 'kill' | 'objective' | 'coop' | 'warn') => {
      killFeed.unshift({ id: feedSeq++, text, tone });
      if (killFeed.length > 5) killFeed.pop();
    };

    const spawnParticles = (
      origin: THREE.Vector3,
      colorHex: number,
      count: number,
      speed: number,
    ) => {
      const geo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
      const mat = new THREE.MeshBasicMaterial({ color: colorHex });
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(geo, mat);
        m.position.copy(origin);
        scene.add(m);
        particles.push({
          mesh: m,
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * speed,
            Math.random() * speed * 0.8 + 1.5,
            (Math.random() - 0.5) * speed,
          ),
          life: 0.42 + Math.random() * 0.25,
          maxLife: 0.67,
        });
      }
    };

    const spawnTracer = (start: THREE.Vector3, end: THREE.Vector3, colorHex: number) => {
      const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
      const mat = new THREE.LineBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.85,
      });
      const line = new THREE.Line(geo, mat);
      scene.add(line);
      tracers.push({ line, life: 0.07 });
    };

    const spawnPickup = (
      x: number,
      z: number,
      kind: 'ammo' | 'medkit' | 'scrap' | 'armor',
    ) => {
      const y = env.groundHeightAt(x, z);
      const mesh = createPickupModel(kind);
      mesh.position.set(x, y, z);
      scene.add(mesh);
      pickups.push({
        id: `pk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        kind,
        x,
        y,
        z,
        mesh,
        ttl: 45,
      });
    };

    const activateWaveObjective = (waveNum: number) => {
      // Clear previous beacon visuals
      for (const spot of env.objectiveSpots) {
        spot.beaconBeam.visible = false;
        spot.beaconLight.intensity = 0;
      }

      const spot = env.objectiveSpots[(waveNum - 1) % env.objectiveSpots.length];
      spot.beaconBeam.visible = true;
      spot.beaconLight.intensity = 9;
      activeObjective = {
        id: `obj_${waveNum}`,
        type: spot.type,
        title: spot.title,
        description: spot.description,
        x: spot.x,
        y: spot.y,
        z: spot.z,
        progress: 0,
        target: spot.type === 'supply_hold' ? 10 : 3.0,
        completed: false,
        rewardScrap: 55 + waveNum * 15,
        rewardScore: 400 + waveNum * 120,
      };
      pushFeed(`Objective Active: ${spot.title}`, 'objective');
    };

    const spawnZombie = (
      forcedId?: string,
      forcedType?: ZombieType,
      fx?: number,
      fz?: number,
      isHvt = false,
    ) => {
      const id = forcedId || `z_${wave}_${Math.random().toString(36).slice(2, 8)}`;
      if (zombies.has(id)) return;

      let type: ZombieType = forcedType || 'walker';
      if (!forcedType) {
        const roll = Math.random();
        if (wave >= 3 && roll < 0.14) type = 'brute';
        else if (wave >= 3 && roll < 0.3) type = 'spitter';
        else if (wave >= 2 && roll < 0.6) type = 'runner';
      }

      const sp = env.spawnPoints[Math.floor(Math.random() * env.spawnPoints.length)];
      const sx = fx ?? sp.x + (Math.random() - 0.5) * 4;
      const sz = fz ?? sp.z + (Math.random() - 0.5) * 4;
      const sy = env.groundHeightAt(sx, sz);

      const waveMult = 1 + (wave - 1) * 0.22;
      const baseHp =
        type === 'brute' ? 280 : type === 'spitter' ? 95 : type === 'runner' ? 75 : 100;
      const maxHp = Math.round(baseHp * waveMult * (isHvt ? 1.6 : 1));
      const speed =
        type === 'runner' ? 5.6 : type === 'brute' ? 2.55 : type === 'spitter' ? 3.2 : 3.35;
      const damage = type === 'brute' ? 26 : type === 'runner' ? 14 : 16;

      const rig = createZombieModel(id, type);
      rig.group.position.set(sx, sy, sz);
      scene.add(rig.group);

      zombies.set(id, {
        id,
        type,
        hp: maxHp,
        maxHp,
        speed: speed + Math.min(1.2, (wave - 1) * 0.08),
        damage,
        x: sx,
        y: sy,
        z: sz,
        yaw: 0,
        rig,
        attackCooldown: 0,
        spitCooldown: 2 + Math.random() * 2,
        staggerTimer: 0,
        animPhase: Math.random() * Math.PI * 2,
        isHvt,
      });
    };

    const damagePlayer = (rawAmount: number) => {
      if (player.downed || player.gameOver) return;
      let remaining = rawAmount;
      if (player.armor > 0) {
        const absorbed = Math.min(player.armor, Math.ceil(remaining * 0.6));
        player.armor -= absorbed;
        remaining -= absorbed;
      }
      player.hp = Math.max(0, player.hp - remaining);
      damageFlash = 1.0;
      soundEngine.playPlayerHurt();

      if (player.hp <= 0) {
        if (mode === 'coop' && remotePlayers.size > 0) {
          player.downed = true;
          player.bleedoutSec = 25;
          pushFeed(`${playerName} is DOWN! Squadmate can revive [E]`, 'warn');
        } else {
          finishGame('overrun');
        }
      }
    };

    const detonateExplosion = (origin: THREE.Vector3, radius: number, maxDmg: number) => {
      soundEngine.playExplosion();
      spawnParticles(origin, 0xf97316, 20, 12);
      spawnParticles(origin, 0xfef08a, 10, 9);

      const flash = new THREE.PointLight(0xff6b2b, 26, 22, 1.5);
      flash.position.copy(origin).add(new THREE.Vector3(0, 0.8, 0));
      scene.add(flash);
      setTimeout(() => scene.remove(flash), 110);

      for (const z of Array.from(zombies.values())) {
        const dist = Math.hypot(z.x - origin.x, z.z - origin.z);
        if (dist <= radius) {
          const dmg = Math.round(maxDmg * (1 - dist / (radius + 1)));
          applyZombieDamage(z.id, dmg, false);
        }
      }
    };

    const applyZombieDamage = (zombieId: string, dmg: number, isHeadshot: boolean) => {
      const z = zombies.get(zombieId);
      if (!z) return;
      z.hp -= dmg;
      z.staggerTimer = 0.12;
      z.rig.healthBarGroup.visible = true;
      const ratio = Math.max(0.01, z.hp / z.maxHp);
      z.rig.healthBarFill.scale.x = ratio;
      z.rig.healthBarFill.position.x = -(1 - ratio) * 0.26;

      hitMarker = isHeadshot ? 'headshot' : 'normal';
      hitMarkerTimer = 0.16;
      soundEngine.playHitmarker(isHeadshot);

      if (mode === 'coop' && !isHost && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'zombie_hit',
            roomCode,
            zombieId,
            damage: dmg,
            isHeadshot,
          }),
        );
      }

      if (z.hp <= 0) {
        scene.remove(z.rig.group);
        zombies.delete(zombieId);
        player.kills += 1;
        if (isHeadshot) player.headshots += 1;
        const pts = (z.type === 'brute' ? 220 : z.type === 'runner' ? 120 : 100) + (isHeadshot ? 50 : 0);
        const scrapGain = z.type === 'brute' ? 28 : 12;
        player.score += pts;
        player.scrap += scrapGain;
        player.totalScrapEarned += scrapGain;

        spawnParticles(
          new THREE.Vector3(z.x, z.y + 1.1, z.z),
          z.type === 'spitter' ? 0x10b981 : 0x991b1b,
          10,
          5.5,
        );

        if (isHeadshot) {
          pushFeed(`Headshot eliminated ${z.type.toUpperCase()} (+${pts})`, 'kill');
        }

        // Supply drop chance
        if (Math.random() < 0.28 || z.type === 'brute') {
          const r = Math.random();
          const kind = r < 0.42 ? 'ammo' : r < 0.68 ? 'scrap' : r < 0.86 ? 'medkit' : 'armor';
          spawnPickup(z.x, z.z, kind);
        }
      }
    };

    const startReload = () => {
      const spec = WEAPONS[player.activeWeapon];
      const st = player.weapons[player.activeWeapon];
      if (player.reloading || st.mag >= spec.magSize || st.reserve <= 0) return;
      player.reloading = true;
      player.reloadElapsed = 0;
      soundEngine.playReload();
    };

    const fireWeapon = () => {
      if (player.downed || player.gameOver || paused || armoryOpenRef.current) return;
      const spec = WEAPONS[player.activeWeapon];
      const st = player.weapons[player.activeWeapon];
      const now = performance.now();
      if (player.reloading) return;
      if (now - player.lastShotAt < spec.fireRateMs) return;

      if (st.mag <= 0) {
        soundEngine.playDryFire();
        player.lastShotAt = now;
        if (st.reserve > 0) startReload();
        return;
      }

      player.lastShotAt = now;
      st.mag -= 1;
      player.recoilKick = Math.min(0.18, player.recoilKick + (player.activeWeapon === 'shotgun' ? 0.14 : 0.065));
      player.pitch = Math.min(1.42, player.pitch + (player.activeWeapon === 'shotgun' ? 0.032 : 0.011));
      muzzleFlashTimer = 0.055;
      muzzleLight.intensity = 10;
      soundEngine.playGunshot(player.activeWeapon);

      if (mode === 'coop' && wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({
            type: 'player_shoot',
            roomCode,
            playerId,
            weapon: player.activeWeapon,
          }),
        );
      }

      const vmMuzzle = viewmodels[player.activeWeapon].muzzlePoint;
      vmMuzzle.getWorldPosition(_vec3A);

      const levelBonus = 1 + (st.level - 1) * 0.25;
      const zombieMeshes: THREE.Object3D[] = [];
      for (const z of zombies.values()) {
        zombieMeshes.push(z.rig.group);
      }
      const targets = [...zombieMeshes, ...env.shootableMeshes];

      for (let p = 0; p < spec.pellets; p++) {
        _dir.set(0, 0, -1);
        _dir.x += (Math.random() - 0.5) * spec.spread;
        _dir.y += (Math.random() - 0.5) * spec.spread;
        _dir.normalize();
        _dir.applyEuler(camera.rotation);

        _raycaster.set(camera.position, _dir);
        _raycaster.far = spec.range;

        const hits = _raycaster.intersectObjects(targets, true);
        let hitPoint = _vec3B.copy(camera.position).addScaledVector(_dir, spec.range);
        let penetrationsLeft = spec.penetration;
        const hitZombiesThisPellet = new Set<string>();

        for (const hit of hits) {
          const barrelId = hit.object.userData.barrelId as string | undefined;
          if (barrelId) {
            const barrel = env.barrels.find((b) => b.id === barrelId);
            if (barrel && !barrel.exploded) {
              barrel.exploded = true;
              barrel.mesh.visible = false;
              barrel.respawnTimer = 35;
              detonateExplosion(new THREE.Vector3(barrel.x, barrel.y + 0.5, barrel.z), 7.5, 240);
            }
            hitPoint = hit.point;
            break;
          }

          const zId = hit.object.userData.zombieId as string | undefined;
          if (zId) {
            if (hitZombiesThisPellet.has(zId)) continue;
            hitZombiesThisPellet.add(zId);
            const isHead = Boolean(hit.object.userData.isHead);
            const dmg = Math.round(spec.damage * levelBonus * (isHead ? spec.headshotMult : 1));
            applyZombieDamage(zId, dmg, isHead);
            spawnParticles(hit.point, isHead ? 0xfef08a : 0x991b1b, 4, 4);
            hitPoint = hit.point;
            penetrationsLeft -= 1;
            if (penetrationsLeft <= 0) break;
          } else {
            // World obstacle
            hitPoint = hit.point;
            spawnParticles(hit.point, 0xd4d4d8, 3, 3.2);
            break;
          }
        }

        spawnTracer(
          _vec3A.clone(),
          hitPoint.clone(),
          player.activeWeapon === 'marksman' ? 0x38bdf8 : 0xfbbf24,
        );
      }

      if (st.mag === 0 && st.reserve > 0) {
        startReload();
      }
    };

    const throwGrenade = () => {
      if (player.grenades <= 0 || player.downed || player.gameOver || paused) return;
      player.grenades -= 1;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0x365314, roughness: 0.5, metalness: 0.4 }),
      );
      const startPos = camera.position.clone().add(new THREE.Vector3(0, -0.1, 0));
      mesh.position.copy(startPos);
      scene.add(mesh);

      const forward = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation).normalize();
      const vel = forward.multiplyScalar(15).add(new THREE.Vector3(0, 4.5, 0));
      grenades.push({ mesh, pos: startPos, vel, fuse: 1.7 });
      soundEngine.playPickup();
    };

    const useMedkit = () => {
      if (player.medkits <= 0 || player.hp >= player.maxHp || player.downed) return;
      player.medkits -= 1;
      player.hp = Math.min(player.maxHp, player.hp + 55);
      soundEngine.playPickup();
      pushFeed('Field Medkit applied (+55 HP)', 'coop');
    };

    const switchWeapon = (wId: WeaponId) => {
      if (!player.weapons[wId].unlocked || player.activeWeapon === wId) return;
      player.activeWeapon = wId;
      player.reloading = false;
      player.reloadElapsed = 0;
      for (const id of WEAPON_ORDER) {
        viewmodels[id].group.visible = id === wId;
      }
      soundEngine.playFlashlightClick();
    };

    const finishGame = (outcome: 'extracted' | 'overrun') => {
      if (player.gameOver) return;
      player.gameOver = true;
      player.outcome = outcome;
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock();
      }
      soundEngine.stopAmbient();
      callbacksRef.current.onGameEnd({
        waveReached: wave,
        kills: player.kills,
        headshots: player.headshots,
        score: player.score,
        scrapEarned: player.totalScrapEarned,
        objectivesCompleted: player.objectivesCompleted,
        outcome,
        durationSec: Math.max(1, Math.round((performance.now() - startTime) / 1000)),
      });
    };

    // Expose imperative Armory / Pause / Chat actions to React HUD
    actionsRef.current = {
      buyAmmo: (wId) => {
        const spec = WEAPONS[wId];
        const st = player.weapons[wId];
        if (!st.unlocked || player.scrap < spec.ammoCost || st.reserve >= spec.maxReserve) return;
        player.scrap -= spec.ammoCost;
        st.reserve = Math.min(spec.maxReserve, st.reserve + spec.magSize * 2);
        soundEngine.playPickup();
      },
      unlockOrUpgradeWeapon: (wId) => {
        const spec = WEAPONS[wId];
        const st = player.weapons[wId];
        if (!st.unlocked) {
          if (player.scrap < spec.unlockCost) return;
          player.scrap -= spec.unlockCost;
          st.unlocked = true;
          st.mag = spec.magSize;
          st.reserve = spec.magSize * 3;
          switchWeapon(wId);
          soundEngine.playObjectiveComplete();
        } else if (st.level < 3 && player.scrap >= spec.upgradeCost) {
          player.scrap -= spec.upgradeCost;
          st.level += 1;
          soundEngine.playObjectiveComplete();
        }
      },
      buyArmor: () => {
        if (player.scrap < 45 || player.armor >= player.maxArmor) return;
        player.scrap -= 45;
        player.armor = Math.min(player.maxArmor, player.armor + 50);
        soundEngine.playPickup();
      },
      buyMedkit: () => {
        if (player.scrap < 40 || player.medkits >= 4) return;
        player.scrap -= 40;
        player.medkits += 1;
        soundEngine.playPickup();
      },
      buyGrenade: () => {
        if (player.scrap < 35 || player.grenades >= 5) return;
        player.scrap -= 35;
        player.grenades += 1;
        soundEngine.playPickup();
      },
      skipIntermission: () => {
        if (waveState === 'intermission') {
          intermissionSec = 0.1;
        }
      },
      resumePointerLock: () => {
        paused = false;
        renderer.domElement.requestPointerLock?.();
      },
      togglePause: () => {
        paused = !paused;
        if (paused && document.pointerLockElement === renderer.domElement) {
          document.exitPointerLock();
        }
      },
      extractNow: () => {
        finishGame('extracted');
      },
      sendChat: (text) => {
        const clean = text.trim().slice(0, 120);
        if (!clean) return;
        chatMessages.push({
          id: `c_${Date.now()}_${Math.random()}`,
          sender: playerName,
          text: clean,
          ts: Date.now(),
        });
        if (chatMessages.length > 6) chatMessages.shift();
        if (mode === 'coop' && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({ type: 'chat', roomCode, sender: playerName, text: clean }),
          );
        }
      },
    };

    // Input listeners
    const keys = new Set<string>();
    let mouseDown = false;
    let dragLooking = false;
    let lastMouseX = 0;
    let lastMouseY = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT') return;
      keys.add(e.code);

      if (e.code === 'Digit1') switchWeapon('pistol');
      else if (e.code === 'Digit2') switchWeapon('shotgun');
      else if (e.code === 'Digit3') switchWeapon('carbine');
      else if (e.code === 'Digit4') switchWeapon('marksman');
      else if (e.code === 'KeyR') startReload();
      else if (e.code === 'KeyF') {
        player.flashlightOn = !player.flashlightOn;
        flashlight.visible = player.flashlightOn;
        soundEngine.playFlashlightClick();
      } else if (e.code === 'KeyG') throwGrenade();
      else if (e.code === 'KeyQ') useMedkit();
      else if (e.code === 'KeyB') {
        const distWb = Math.hypot(player.x - env.workbenchPos.x, player.z - env.workbenchPos.z);
        if (distWb < 4.5 || waveState === 'intermission') {
          const next = !armoryOpenRef.current;
          callbacksRef.current.onToggleArmory(next);
          if (next && document.pointerLockElement === renderer.domElement) {
            document.exitPointerLock();
          }
        }
      } else if (e.code === 'KeyP') {
        paused = !paused;
        if (paused && document.pointerLockElement === renderer.domElement) {
          document.exitPointerLock();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };

    const onMouseDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      if (armoryOpenRef.current || paused || player.gameOver) return;
      soundEngine.startAmbient();
      if (!pointerLocked && document.pointerLockElement !== renderer.domElement) {
        renderer.domElement.requestPointerLock?.();
        dragLooking = true;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
      }
      mouseDown = true;
      fireWeapon();
    };

    const onMouseUp = () => {
      mouseDown = false;
      dragLooking = false;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (armoryOpenRef.current || paused || player.gameOver) return;
      if (document.pointerLockElement === renderer.domElement) {
        player.yaw -= e.movementX * 0.0022;
        player.pitch = Math.max(-1.42, Math.min(1.42, player.pitch - e.movementY * 0.0022));
      } else if (dragLooking) {
        const dx = e.clientX - lastMouseX;
        const dy = e.clientY - lastMouseY;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        player.yaw -= dx * 0.003;
        player.pitch = Math.max(-1.42, Math.min(1.42, player.pitch - dy * 0.003));
      }
    };

    const onPointerLockChange = () => {
      pointerLocked = document.pointerLockElement === renderer.domElement;
    };

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    renderer.domElement.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('resize', onResize);

    // WebSocket Co-op Listeners
    let lastNetSend = 0;
    const handleWsMessage = (ev: MessageEvent) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.type === 'state_sync' && msg.playerId !== playerId) {
          let rp = remotePlayers.get(msg.playerId);
          if (!rp) {
            const mesh = createRemoteSurvivorModel(remotePlayers.size);
            scene.add(mesh);
            rp = {
              state: {
                id: msg.playerId,
                name: msg.name || 'Survivor',
                x: msg.x || 0,
                y: msg.y || 0,
                z: msg.z || 0,
                yaw: msg.yaw || 0,
                pitch: msg.pitch || 0,
                weapon: msg.weapon || 'pistol',
                hp: msg.hp ?? 100,
                maxHp: 100,
                downed: Boolean(msg.downed),
                kills: msg.kills || 0,
                score: msg.score || 0,
              },
              mesh,
              muzzleTimer: 0,
            };
            remotePlayers.set(msg.playerId, rp);
            pushFeed(`${rp.state.name} deployed into sector`, 'coop');
          }
          rp.state.x = msg.x;
          rp.state.y = msg.y;
          rp.state.z = msg.z;
          rp.state.yaw = msg.yaw;
          rp.state.hp = msg.hp;
          rp.state.downed = Boolean(msg.downed);
          rp.state.kills = msg.kills || 0;
          rp.state.score = msg.score || 0;
        } else if (msg.type === 'player_shoot' && msg.playerId !== playerId) {
          const rp = remotePlayers.get(msg.playerId);
          if (rp) rp.muzzleTimer = 0.08;
        } else if (msg.type === 'player_revived' && msg.targetId === playerId && player.downed) {
          player.downed = false;
          player.hp = 50;
          pushFeed(`Revived by ${msg.byName || 'Squadmate'}!`, 'coop');
          soundEngine.playObjectiveComplete();
        } else if (msg.type === 'world_sync' && !isHost) {
          wave = msg.wave;
          waveState = msg.waveState;
          intermissionSec = msg.intermissionSec;
          activeObjective = msg.activeObjective;
          const seen = new Set<string>();
          for (const rz of msg.zombies || []) {
            seen.add(rz.id);
            let z = zombies.get(rz.id);
            if (!z) {
              spawnZombie(rz.id, rz.type, rz.x, rz.z, rz.isHvt);
              z = zombies.get(rz.id);
            }
            if (z) {
              z.x = rz.x;
              z.y = rz.y;
              z.z = rz.z;
              z.yaw = rz.yaw;
              z.hp = rz.hp;
              z.maxHp = rz.maxHp;
              z.rig.group.position.set(z.x, z.y, z.z);
              z.rig.group.rotation.y = z.yaw;
            }
          }
          for (const id of Array.from(zombies.keys())) {
            if (!seen.has(id)) {
              const old = zombies.get(id)!;
              scene.remove(old.rig.group);
              zombies.delete(id);
            }
          }
        } else if (msg.type === 'zombie_hit' && isHost) {
          applyZombieDamage(msg.zombieId, msg.damage, Boolean(msg.isHeadshot));
        } else if (msg.type === 'chat') {
          chatMessages.push({
            id: `c_${Date.now()}_${Math.random()}`,
            sender: msg.sender || 'Survivor',
            text: msg.text || '',
            ts: Date.now(),
          });
          if (chatMessages.length > 6) chatMessages.shift();
        } else if (msg.type === 'player_left') {
          const rp = remotePlayers.get(msg.playerId);
          if (rp) {
            scene.remove(rp.mesh);
            remotePlayers.delete(msg.playerId);
            pushFeed(`${rp.state.name} left the squad`, 'coop');
          }
        }
      } catch {
        // Ignore malformed socket frames
      }
    };

    const ws = wsRef.current;
    if (mode === 'coop' && ws) {
      ws.addEventListener('message', handleWsMessage);
    }

    // Activate initial Wave 1 Objective
    activateWaveObjective(1);
    soundEngine.playWaveHorn();

    let hudPushAccum = 0;
    let ambientGroanAccum = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.08, (now - prevTime) / 1000);
      prevTime = now;

      if (!paused && !player.gameOver) {
        // Keyboard arrow fallback look
        if (keys.has('ArrowLeft')) player.yaw += 1.9 * dt;
        if (keys.has('ArrowRight')) player.yaw -= 1.9 * dt;

        // Automatic weapon firing
        if (mouseDown && WEAPONS[player.activeWeapon].automatic) {
          fireWeapon();
        }

        // Reload timer
        if (player.reloading) {
          const rTime = WEAPONS[player.activeWeapon].reloadTimeMs / 1000;
          player.reloadElapsed += dt;
          if (player.reloadElapsed >= rTime) {
            const spec = WEAPONS[player.activeWeapon];
            const st = player.weapons[player.activeWeapon];
            const needed = spec.magSize - st.mag;
            const take = Math.min(needed, st.reserve);
            st.mag += take;
            st.reserve -= take;
            player.reloading = false;
            player.reloadElapsed = 0;
          }
        }

        // Player Movement (disabled while downed)
        let moving = false;
        if (!player.downed) {
          const forwardX = -Math.sin(player.yaw);
          const forwardZ = -Math.cos(player.yaw);
          const rightX = Math.cos(player.yaw);
          const rightZ = -Math.sin(player.yaw);

          let moveX = 0;
          let moveZ = 0;
          if (keys.has('KeyW')) {
            moveX += forwardX;
            moveZ += forwardZ;
          }
          if (keys.has('KeyS')) {
            moveX -= forwardX;
            moveZ -= forwardZ;
          }
          if (keys.has('KeyD')) {
            moveX += rightX;
            moveZ += rightZ;
          }
          if (keys.has('KeyA')) {
            moveX -= rightX;
            moveZ -= rightZ;
          }

          const len = Math.hypot(moveX, moveZ);
          moving = len > 0.01;
          const sprinting = moving && (keys.has('ShiftLeft') || keys.has('ShiftRight')) && player.stamina > 2;
          const speed = sprinting ? 8.3 : 5.3;

          if (sprinting) {
            player.stamina = Math.max(0, player.stamina - 24 * dt);
          } else {
            player.stamina = Math.min(player.maxStamina, player.stamina + 18 * dt);
          }

          if (moving) {
            moveX = (moveX / len) * speed * dt;
            moveZ = (moveZ / len) * speed * dt;
            const resolved = resolveCircleAABB(
              player.x + moveX,
              player.z + moveZ,
              PLAYER_RADIUS,
              env.colliders,
            );
            player.x = resolved.x;
            player.z = resolved.z;
            player.bobPhase += dt * (sprinting ? 13 : 9);
          }

          const floorY = env.groundHeightAt(player.x, player.z);
          if (keys.has('Space') && player.grounded) {
            player.vy = 6.2;
            player.grounded = false;
          }
          player.vy -= 18 * dt;
          player.y += player.vy * dt;
          if (player.y <= floorY) {
            player.y = floorY;
            player.vy = 0;
            player.grounded = true;
          }
        } else {
          player.bleedoutSec -= dt;
          if (player.bleedoutSec <= 0) {
            finishGame('overrun');
          }
        }

        // Smooth camera orientation & viewmodel bob/recoil
        camera.position.set(
          player.x,
          player.y + (player.downed ? 0.55 : PLAYER_EYE_HEIGHT) + (moving ? Math.sin(player.bobPhase) * 0.032 : 0),
          player.z,
        );
        camera.rotation.order = 'YXZ';
        camera.rotation.y = player.yaw;
        camera.rotation.x = player.pitch;

        player.recoilKick = THREE.MathUtils.damp(player.recoilKick, 0, 14, dt);
        const vm = viewmodels[player.activeWeapon].group;
        vm.position.z = -0.45 + player.recoilKick;
        vm.position.y = -0.24 + (moving ? Math.cos(player.bobPhase * 2) * 0.01 : 0);
        vm.rotation.x = player.reloading ? -0.55 : player.recoilKick * 1.4;

        if (muzzleFlashTimer > 0) {
          muzzleFlashTimer -= dt;
          if (muzzleFlashTimer <= 0) muzzleLight.intensity = 0;
        }
        if (hitMarkerTimer > 0) {
          hitMarkerTimer -= dt;
          if (hitMarkerTimer <= 0) hitMarker = null;
        }
        if (damageFlash > 0) {
          damageFlash = Math.max(0, damageFlash - dt * 2.4);
        }

        // Dynamic Environment Lights (flicker / strobe / pulse)
        const elapsedSec = now * 0.001;
        for (const dl of env.dynamicLights) {
          if (dl.mode === 'flicker') {
            dl.light.intensity =
              dl.baseIntensity * (0.72 + Math.sin(elapsedSec * 19 + dl.phase) * 0.18 + Math.sin(elapsedSec * 7.3) * 0.1);
          } else if (dl.mode === 'strobe') {
            dl.light.intensity = Math.sin(elapsedSec * 4.5 + dl.phase) > 0.35 ? dl.baseIntensity * 1.4 : 0.4;
          } else {
            dl.light.intensity = dl.baseIntensity * (0.7 + Math.sin(elapsedSec * 2.2 + dl.phase) * 0.3);
          }
        }

        // Explosive Barrel Respawns
        for (const b of env.barrels) {
          if (b.exploded) {
            b.respawnTimer -= dt;
            if (b.respawnTimer <= 0) {
              b.exploded = false;
              b.mesh.visible = true;
            }
          }
        }

        // Wave & Zombie Spawner (Host or Solo)
        if (mode === 'solo' || isHost) {
          if (waveState === 'combat') {
            if (zombiesToSpawn > 0) {
              spawnTimer -= dt;
              if (spawnTimer <= 0) {
                const spawnHvt = wave % 2 === 0 && zombiesToSpawn === 1;
                spawnZombie(undefined, spawnHvt ? 'brute' : undefined, undefined, undefined, spawnHvt);
                zombiesToSpawn -= 1;
                spawnTimer = Math.max(0.45, 1.55 - wave * 0.08);
              }
            } else if (zombies.size === 0) {
              waveState = 'intermission';
              intermissionSec = 10;
              player.score += wave * 250;
              player.scrap += 40;
              player.totalScrapEarned += 40;
              pushFeed(`Wave ${wave} Cleared! +40 Scrap · Armory Open [B]`, 'objective');
              soundEngine.playObjectiveComplete();
            }
          } else {
            intermissionSec -= dt;
            if (intermissionSec <= 0) {
              wave += 1;
              waveState = 'combat';
              zombiesToSpawn = 6 + wave * 3;
              spawnTimer = 0.8;
              activateWaveObjective(wave);
              soundEngine.playWaveHorn();
            }
          }

          // Update Zombies AI
          ambientGroanAccum += dt;
          for (const z of zombies.values()) {
            if (z.staggerTimer > 0) {
              z.staggerTimer -= dt;
              continue;
            }

            // Target nearest alive player (self or remote)
            let targetX = player.x;
            let targetZ = player.z;
            let targetIsLocal = !player.downed;
            let bestDist = player.downed ? 9999 : Math.hypot(player.x - z.x, player.z - z.z);

            for (const rp of remotePlayers.values()) {
              if (rp.state.downed) continue;
              const d = Math.hypot(rp.state.x - z.x, rp.state.z - z.z);
              if (d < bestDist) {
                bestDist = d;
                targetX = rp.state.x;
                targetZ = rp.state.z;
                targetIsLocal = false;
              }
            }

            const dx = targetX - z.x;
            const dz = targetZ - z.z;
            const dist = Math.max(0.001, Math.hypot(dx, dz));
            z.yaw = Math.atan2(dx, dz);

            if (z.type === 'spitter' && dist < 17 && dist > 6) {
              z.spitCooldown -= dt;
              if (z.spitCooldown <= 0) {
                z.spitCooldown = 3.2;
                const acidMesh = new THREE.Mesh(
                  new THREE.SphereGeometry(0.16, 8, 8),
                  new THREE.MeshBasicMaterial({ color: 0x34d399 }),
                );
                const startPos = new THREE.Vector3(z.x, z.y + 1.45, z.z);
                acidMesh.position.copy(startPos);
                scene.add(acidMesh);
                const aimDir = new THREE.Vector3(
                  targetX - z.x,
                  (env.groundHeightAt(targetX, targetZ) + 1.1) - (z.y + 1.45),
                  targetZ - z.z,
                ).normalize();
                acidShots.push({
                  mesh: acidMesh,
                  pos: startPos,
                  vel: aimDir.multiplyScalar(13.5),
                  ttl: 2.5,
                });
              }
            }

            if (dist > 1.45) {
              const step = z.speed * dt;
              const nx = z.x + (dx / dist) * step;
              const nz = z.z + (dz / dist) * step;
              const resolved = resolveCircleAABB(nx, nz, 0.42, env.colliders);
              z.x = resolved.x;
              z.z = resolved.z;
              z.y = env.groundHeightAt(z.x, z.z);
            } else if (targetIsLocal) {
              z.attackCooldown -= dt;
              if (z.attackCooldown <= 0) {
                z.attackCooldown = 1.05;
                damagePlayer(z.damage);
              }
            }

            // Damage nearby intact barricades
            for (const bar of env.barricades) {
              if (bar.hp > 0 && Math.hypot(bar.x - z.x, bar.z - z.z) < 2.2) {
                bar.hp = Math.max(0, bar.hp - 12 * dt);
                if (bar.hp <= 0) {
                  bar.mesh.visible = false;
                  env.colliders[bar.colliderIndex].maxY = 0;
                }
              }
            }

            // Procedural gait animation
            z.animPhase += dt * (z.type === 'runner' ? 11 : 6);
            z.rig.group.position.set(z.x, z.y, z.z);
            z.rig.group.rotation.y = z.yaw;
            z.rig.leftLeg.rotation.x = Math.sin(z.animPhase) * 0.55;
            z.rig.rightLeg.rotation.x = -Math.sin(z.animPhase) * 0.55;
            z.rig.leftArm.rotation.x = -Math.PI * 0.42 + Math.sin(z.animPhase) * 0.16;
            z.rig.rightArm.rotation.x = -Math.PI * 0.42 - Math.sin(z.animPhase) * 0.16;
            z.rig.torso.rotation.z = Math.sin(z.animPhase * 0.5) * 0.05;
            if (z.rig.healthBarGroup.visible) {
              z.rig.healthBarGroup.lookAt(camera.position);
            }
          }

          if (ambientGroanAccum > 3.2 && zombies.size > 0) {
            ambientGroanAccum = 0;
            const list = Array.from(zombies.values());
            const sample = list[Math.floor(Math.random() * list.length)];
            const d = Math.hypot(sample.x - player.x, sample.z - player.z);
            soundEngine.playZombieSound(sample.type, d);
          }
        }

        // Update Grenades
        for (let i = grenades.length - 1; i >= 0; i--) {
          const g = grenades[i];
          g.vel.y -= 16 * dt;
          g.pos.addScaledVector(g.vel, dt);
          const gy = env.groundHeightAt(g.pos.x, g.pos.z) + 0.11;
          if (g.pos.y <= gy) {
            g.pos.y = gy;
            g.vel.y *= -0.4;
            g.vel.x *= 0.65;
            g.vel.z *= 0.65;
          }
          g.mesh.position.copy(g.pos);
          g.fuse -= dt;
          if (g.fuse <= 0) {
            scene.remove(g.mesh);
            grenades.splice(i, 1);
            detonateExplosion(g.pos, 7.0, 260);
          }
        }

        // Update Acid Projectiles
        for (let i = acidShots.length - 1; i >= 0; i--) {
          const a = acidShots[i];
          a.pos.addScaledVector(a.vel, dt);
          a.mesh.position.copy(a.pos);
          a.ttl -= dt;
          const dPlayer = Math.hypot(a.pos.x - player.x, a.pos.z - player.z);
          if (dPlayer < 0.85 && Math.abs(a.pos.y - (player.y + 1.1)) < 1.1) {
            damagePlayer(14);
            scene.remove(a.mesh);
            acidShots.splice(i, 1);
            continue;
          }
          if (a.ttl <= 0 || a.pos.y <= env.groundHeightAt(a.pos.x, a.pos.z)) {
            scene.remove(a.mesh);
            acidShots.splice(i, 1);
          }
        }

        // Update Particles & Tracers
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.vel.y -= 14 * dt;
          p.mesh.position.addScaledVector(p.vel, dt);
          p.life -= dt;
          p.mesh.scale.setScalar(Math.max(0.01, p.life / p.maxLife));
          if (p.life <= 0) {
            scene.remove(p.mesh);
            particles.splice(i, 1);
          }
        }
        for (let i = tracers.length - 1; i >= 0; i--) {
          tracers[i].life -= dt;
          if (tracers[i].life <= 0) {
            scene.remove(tracers[i].line);
            tracers[i].line.geometry.dispose();
            tracers.splice(i, 1);
          }
        }

        // Update Pickups
        for (let i = pickups.length - 1; i >= 0; i--) {
          const pk = pickups[i];
          pk.mesh.rotation.y += dt * 1.8;
          pk.mesh.position.y = pk.y + Math.sin(elapsedSec * 3 + i) * 0.08;
          pk.ttl -= dt;
          const dist = Math.hypot(pk.x - player.x, pk.z - player.z);
          if (dist < 1.6 && !player.downed) {
            if (pk.kind === 'ammo') {
              const w = player.weapons[player.activeWeapon];
              const spec = WEAPONS[player.activeWeapon];
              w.reserve = Math.min(spec.maxReserve, w.reserve + spec.magSize);
              pushFeed(`Collected ${spec.shortName} Ammo`, 'coop');
            } else if (pk.kind === 'medkit') {
              player.hp = Math.min(player.maxHp, player.hp + 25);
              pushFeed('Collected Trauma Pack (+25 HP)', 'coop');
            } else if (pk.kind === 'armor') {
              player.armor = Math.min(player.maxArmor, player.armor + 30);
              pushFeed('Collected Kevlar Plate (+30 Armor)', 'coop');
            } else {
              player.scrap += 25;
              player.totalScrapEarned += 25;
              pushFeed('Collected +25 Scrap', 'coop');
            }
            soundEngine.playPickup();
            scene.remove(pk.mesh);
            pickups.splice(i, 1);
            continue;
          }
          if (pk.ttl <= 0) {
            scene.remove(pk.mesh);
            pickups.splice(i, 1);
          }
        }

        // Contextual Interactions [E]: Objective, Teammate Revive, Barricade Repair, Workbench
        let interactPrompt: string | null = null;
        const holdingE = keys.has('KeyE');

        // 1. Check downed teammates first
        for (const rp of remotePlayers.values()) {
          if (rp.state.downed && Math.hypot(rp.state.x - player.x, rp.state.z - player.z) < 3.0) {
            interactPrompt = `Hold [E] to Revive ${rp.state.name}`;
            if (holdingE && wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(
                JSON.stringify({
                  type: 'player_revive',
                  roomCode,
                  targetId: rp.state.id,
                  byName: playerName,
                }),
              );
              player.score += 150;
              pushFeed(`Revived ${rp.state.name} (+150)`, 'coop');
            }
          }
        }

        // 2. Active World Objective
        if (activeObjective && !activeObjective.completed) {
          const dObj = Math.hypot(activeObjective.x - player.x, activeObjective.z - player.z);
          if (dObj < 4.5) {
            if (activeObjective.type === 'supply_hold') {
              activeObjective.progress = Math.min(
                activeObjective.target,
                activeObjective.progress + dt,
              );
              interactPrompt = `Securing Relay (${Math.round((activeObjective.progress / activeObjective.target) * 100)}%)`;
            } else {
              interactPrompt = `Hold [E] · ${activeObjective.title} (${Math.round((activeObjective.progress / activeObjective.target) * 100)}%)`;
              if (holdingE) {
                activeObjective.progress = Math.min(
                  activeObjective.target,
                  activeObjective.progress + dt,
                );
              }
            }
            if (activeObjective.progress >= activeObjective.target) {
              activeObjective.completed = true;
              player.objectivesCompleted += 1;
              player.scrap += activeObjective.rewardScrap;
              player.totalScrapEarned += activeObjective.rewardScrap;
              player.score += activeObjective.rewardScore;
              for (const spot of env.objectiveSpots) {
                spot.beaconBeam.visible = false;
                spot.beaconLight.intensity = 0;
              }
              pushFeed(
                `Objective Complete! +${activeObjective.rewardScrap} Scrap · +${activeObjective.rewardScore} PTS`,
                'objective',
              );
              soundEngine.playObjectiveComplete();
            }
          }
        }

        // 3. Barricade repair
        for (const bar of env.barricades) {
          if (bar.hp < bar.maxHp && Math.hypot(bar.x - player.x, bar.z - player.z) < 3.0) {
            interactPrompt = `Press [E] to Rebuild Barricade (20 Scrap)`;
            if (holdingE && player.scrap >= 20) {
              keys.delete('KeyE');
              player.scrap -= 20;
              bar.hp = bar.maxHp;
              bar.mesh.visible = true;
              env.colliders[bar.colliderIndex].maxY = 1.4;
              soundEngine.playReload();
              pushFeed('Barricade Reinforced', 'coop');
            }
          }
        }

        // 4. Workbench proximity
        const nearWorkbench =
          Math.hypot(player.x - env.workbenchPos.x, player.z - env.workbenchPos.z) < 4.5;
        if (nearWorkbench && !interactPrompt) {
          interactPrompt = 'Press [B] to Open Field Armory';
        }

        // Update Remote Players meshes
        for (const rp of remotePlayers.values()) {
          rp.mesh.position.set(rp.state.x, rp.state.y, rp.state.z);
          rp.mesh.rotation.y = rp.state.yaw + Math.PI;
          rp.mesh.rotation.x = rp.state.downed ? Math.PI * 0.45 : 0;
          if (rp.muzzleTimer > 0) rp.muzzleTimer -= dt;
        }

        // Network Sync (20Hz)
        if (mode === 'coop' && wsRef.current?.readyState === WebSocket.OPEN && now - lastNetSend > 50) {
          lastNetSend = now;
          wsRef.current.send(
            JSON.stringify({
              type: 'state_sync',
              roomCode,
              playerId,
              name: playerName,
              x: Number(player.x.toFixed(2)),
              y: Number(player.y.toFixed(2)),
              z: Number(player.z.toFixed(2)),
              yaw: Number(player.yaw.toFixed(3)),
              pitch: Number(player.pitch.toFixed(3)),
              weapon: player.activeWeapon,
              hp: Math.round(player.hp),
              downed: player.downed,
              kills: player.kills,
              score: player.score,
            }),
          );

          if (isHost) {
            const zPayload = Array.from(zombies.values()).map((z) => ({
              id: z.id,
              type: z.type,
              x: Number(z.x.toFixed(2)),
              y: Number(z.y.toFixed(2)),
              z: Number(z.z.toFixed(2)),
              yaw: Number(z.yaw.toFixed(2)),
              hp: z.hp,
              maxHp: z.maxHp,
              isHvt: z.isHvt,
            }));
            wsRef.current.send(
              JSON.stringify({
                type: 'world_sync',
                roomCode,
                wave,
                waveState,
                intermissionSec: Math.ceil(intermissionSec),
                activeObjective,
                zombies: zPayload,
              }),
            );
          }
        }

        // Push React HUD snapshot (~15Hz)
        hudPushAccum += dt;
        if (hudPushAccum >= 0.065) {
          hudPushAccum = 0;
          const rTime = WEAPONS[player.activeWeapon].reloadTimeMs / 1000;
          callbacksRef.current.onHudUpdate({
            hp: Math.round(player.hp),
            maxHp: player.maxHp,
            armor: Math.round(player.armor),
            maxArmor: player.maxArmor,
            stamina: Math.round(player.stamina),
            maxStamina: player.maxStamina,
            scrap: player.scrap,
            medkits: player.medkits,
            grenades: player.grenades,
            score: player.score,
            kills: player.kills,
            headshots: player.headshots,
            wave,
            waveState,
            intermissionSec: Math.max(0, Math.ceil(intermissionSec)),
            zombiesRemaining: zombies.size + zombiesToSpawn,
            activeWeapon: player.activeWeapon,
            weapons: {
              pistol: { ...player.weapons.pistol },
              shotgun: { ...player.weapons.shotgun },
              carbine: { ...player.weapons.carbine },
              marksman: { ...player.weapons.marksman },
            },
            reloading: player.reloading,
            reloadProgress: player.reloading ? Math.min(1, player.reloadElapsed / rTime) : 0,
            flashlightOn: player.flashlightOn,
            pointerLocked,
            paused,
            downed: player.downed,
            bleedoutSec: Math.max(0, Math.ceil(player.bleedoutSec)),
            gameOver: player.gameOver,
            outcome: player.outcome,
            objectivesCompleted: player.objectivesCompleted,
            activeObjective: activeObjective ? { ...activeObjective } : null,
            interactPrompt,
            hitMarker,
            damageFlash,
            killFeed: [...killFeed],
            squad: Array.from(remotePlayers.values()).map((r) => ({ ...r.state })),
            chatMessages: [...chatMessages],
            durationSec: Math.round((now - startTime) / 1000),
            nearWorkbench,
          });
        }
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      soundEngine.stopAmbient();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      renderer.domElement.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      if (ws && mode === 'coop') {
        ws.removeEventListener('message', handleWsMessage);
      }
      if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock();
      }
      envRT.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [environment, mode, playerId, playerName, isHost, roomCode, wsRef, actionsRef]);

  return <div ref={mountRef} className="w-full h-full relative cursor-crosshair select-none" />;
};
