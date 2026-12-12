export type EnvironmentId = 'outpost' | 'cryolab' | 'forest';
export type GameMode = 'solo' | 'coop';
export type WeaponId = 'pistol' | 'shotgun' | 'carbine' | 'marksman';
export type ZombieType = 'walker' | 'runner' | 'brute' | 'spitter';
export type ObjectiveType = 'generator' | 'datacore' | 'hvt' | 'supply_hold';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  slot: number;
  damage: number;
  headshotMult: number;
  fireRateMs: number;
  magSize: number;
  maxReserve: number;
  reloadTimeMs: number;
  pellets: number;
  spread: number;
  range: number;
  automatic: boolean;
  penetration: number;
  unlockCost: number;
  ammoCost: number;
  upgradeCost: number;
}

export interface WeaponRuntimeState {
  unlocked: boolean;
  level: number;
  mag: number;
  reserve: number;
}

export interface PlayerProfile {
  uid: string;
  displayName: string;
  photoUrl?: string;
  totalKills: number;
  highestWave: number;
  totalScore: number;
  gamesPlayed: number;
  scrapEarned: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeaderboardEntry {
  id?: string;
  uid: string;
  playerName: string;
  environment: EnvironmentId;
  mode: GameMode;
  score: number;
  waveReached: number;
  kills: number;
  headshots: number;
  objectivesCompleted: number;
  durationSec: number;
  createdAt?: unknown;
}

export interface CoopRoom {
  roomCode: string;
  hostUid: string;
  hostName: string;
  environment: EnvironmentId;
  status: 'waiting' | 'in_game' | 'closed';
  playerCount: number;
  maxPlayers: number;
  isPublic: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SurvivalRun {
  id?: string;
  uid: string;
  environment: EnvironmentId;
  mode: GameMode;
  waveReached: number;
  kills: number;
  headshots: number;
  score: number;
  objectivesCompleted: number;
  outcome: 'extracted' | 'overrun';
  durationSec: number;
  createdAt?: unknown;
}

export interface RemotePlayerState {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  weapon: WeaponId;
  hp: number;
  maxHp: number;
  downed: boolean;
  kills: number;
  score: number;
  lastShotAt?: number;
}

export interface ActiveObjective {
  id: string;
  type: ObjectiveType;
  title: string;
  description: string;
  x: number;
  y: number;
  z: number;
  progress: number;
  target: number;
  completed: boolean;
  rewardScrap: number;
  rewardScore: number;
}

export interface HudState {
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  stamina: number;
  maxStamina: number;
  scrap: number;
  medkits: number;
  grenades: number;
  score: number;
  kills: number;
  headshots: number;
  wave: number;
  waveState: 'combat' | 'intermission';
  intermissionSec: number;
  zombiesRemaining: number;
  activeWeapon: WeaponId;
  weapons: Record<WeaponId, WeaponRuntimeState>;
  reloading: boolean;
  reloadProgress: number;
  flashlightOn: boolean;
  pointerLocked: boolean;
  paused: boolean;
  downed: boolean;
  bleedoutSec: number;
  gameOver: boolean;
  outcome: 'extracted' | 'overrun' | null;
  objectivesCompleted: number;
  activeObjective: ActiveObjective | null;
  interactPrompt: string | null;
  hitMarker: 'normal' | 'headshot' | null;
  damageFlash: number;
  killFeed: { id: number; text: string; tone: 'kill' | 'objective' | 'coop' | 'warn' }[];
  squad: RemotePlayerState[];
  chatMessages: { id: string; sender: string; text: string; ts: number }[];
  durationSec: number;
  nearWorkbench: boolean;
}

export interface EnvironmentInfo {
  id: EnvironmentId;
  name: string;
  subtitle: string;
  description: string;
  threatLevel: string;
  imagePath: string;
  accentHex: string;
}
