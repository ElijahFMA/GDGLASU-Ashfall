import type { EnvironmentInfo, WeaponId, WeaponSpec } from '../types/game';

export const ENVIRONMENTS: EnvironmentInfo[] = [
  {
    id: 'outpost',
    name: 'Outpost Bastion',
    subtitle: 'Quarantine Yard · Dusk',
    description:
      'Fortified military staging yard lit by sweeping floodlight towers, stacked steel containers, and an armored extraction helipad.',
    threatLevel: 'Standard',
    imagePath: '/src/assets/images/env_outpost_bastion_1797005671602.jpg',
    accentHex: '#F59E0B',
  },
  {
    id: 'cryolab',
    name: 'Cryo-Lab Sector 4',
    subtitle: 'Subterranean Containment · Red Alert',
    description:
      'Industrial bio-containment hall with steel catwalks, pressurized cryo-pods, and flickering emergency strobe lighting.',
    threatLevel: 'High',
    imagePath: '/src/assets/images/env_cryo_lab_1797005672395.jpg',
    accentHex: '#EF4444',
  },
  {
    id: 'forest',
    name: 'Blackwood Timberline',
    subtitle: 'Moonlit Mist Ridge · Night',
    description:
      'Fog-shrouded pine valley surrounding an abandoned watchtower, ranger cabin, and emergency flare perimeter.',
    threatLevel: 'Extreme',
    imagePath: '/src/assets/images/env_blackwood_forest_1797005671605.jpg',
    accentHex: '#10B981',
  },
];

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  pistol: {
    id: 'pistol',
    name: 'M9 Tactical Sidearm',
    shortName: 'M9 Pistol',
    slot: 1,
    damage: 34,
    headshotMult: 2.3,
    fireRateMs: 185,
    magSize: 15,
    maxReserve: 120,
    reloadTimeMs: 1200,
    pellets: 1,
    spread: 0.008,
    range: 75,
    automatic: false,
    penetration: 1,
    unlockCost: 0,
    ammoCost: 20,
    upgradeCost: 75,
  },
  shotgun: {
    id: 'shotgun',
    name: 'SG-12 Trench Pump',
    shortName: 'SG-12 Shotgun',
    slot: 2,
    damage: 22,
    headshotMult: 1.75,
    fireRateMs: 740,
    magSize: 8,
    maxReserve: 48,
    reloadTimeMs: 1850,
    pellets: 7,
    spread: 0.068,
    range: 34,
    automatic: false,
    penetration: 1,
    unlockCost: 0,
    ammoCost: 35,
    upgradeCost: 110,
  },
  carbine: {
    id: 'carbine',
    name: 'AR-15 Night Carbine',
    shortName: 'AR-15 Carbine',
    slot: 3,
    damage: 29,
    headshotMult: 2.1,
    fireRateMs: 105,
    magSize: 30,
    maxReserve: 180,
    reloadTimeMs: 1650,
    pellets: 1,
    spread: 0.018,
    range: 95,
    automatic: true,
    penetration: 1,
    unlockCost: 120,
    ammoCost: 45,
    upgradeCost: 140,
  },
  marksman: {
    id: 'marksman',
    name: 'M24 Rail Marksman',
    shortName: 'M24 Marksman',
    slot: 4,
    damage: 115,
    headshotMult: 2.5,
    fireRateMs: 820,
    magSize: 6,
    maxReserve: 36,
    reloadTimeMs: 2100,
    pellets: 1,
    spread: 0.002,
    range: 140,
    automatic: false,
    penetration: 3,
    unlockCost: 220,
    ammoCost: 60,
    upgradeCost: 180,
  },
};

export const WEAPON_ORDER: WeaponId[] = ['pistol', 'shotgun', 'carbine', 'marksman'];

export const HERO_BACKDROP_PATH = '/src/assets/images/hero_quarantine_backdrop_1797005672005.jpg';

export const ARENA_BOUNDARY = 39.5;
export const PLAYER_EYE_HEIGHT = 1.68;
export const PLAYER_RADIUS = 0.45;
