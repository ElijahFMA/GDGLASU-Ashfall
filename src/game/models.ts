import * as THREE from 'three';
import type { WeaponId, ZombieType } from '../types/game';
import { createRadialShadowTexture } from './textures';

let sharedShadowTex: THREE.CanvasTexture | null = null;
function getShadowTexture(): THREE.CanvasTexture {
  if (!sharedShadowTex) {
    sharedShadowTex = createRadialShadowTexture();
  }
  return sharedShadowTex;
}

export interface ZombieRig {
  group: THREE.Group;
  torso: THREE.Mesh;
  head: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  healthBarFill: THREE.Mesh;
  healthBarGroup: THREE.Group;
}

export function createZombieModel(zombieId: string, type: ZombieType): ZombieRig {
  const group = new THREE.Group();

  const scale =
    type === 'brute' ? 1.38 : type === 'runner' ? 0.94 : type === 'spitter' ? 1.02 : 1.0;

  const skinColor =
    type === 'brute'
      ? 0x4b5848
      : type === 'runner'
        ? 0x6e4742
        : type === 'spitter'
          ? 0x45695a
          : 0x566454;

  const clothColor =
    type === 'brute'
      ? 0x2a2f36
      : type === 'runner'
        ? 0x3b2424
        : type === 'spitter'
          ? 0x1e2e2a
          : 0x2f353d;

  const eyeColor =
    type === 'brute'
      ? 0xff5500
      : type === 'runner'
        ? 0xff2233
        : type === 'spitter'
          ? 0x34d399
          : 0xfacc15;

  const skinMat = new THREE.MeshStandardMaterial({
    color: skinColor,
    roughness: 0.82,
    metalness: 0.05,
  });
  const clothMat = new THREE.MeshStandardMaterial({
    color: clothColor,
    roughness: 0.9,
    metalness: 0.08,
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x262930,
    roughness: 0.35,
    metalness: 0.72,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: eyeColor,
    emissive: eyeColor,
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });

  // Contact shadow disc grounded on Y = 0.015
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15 * scale, 1.15 * scale),
    new THREE.MeshBasicMaterial({
      map: getShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    }),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.015;
  group.add(shadowPlane);

  const tagMesh = (mesh: THREE.Mesh, isHead: boolean) => {
    mesh.userData.zombieId = zombieId;
    mesh.userData.isHead = isHead;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  };

  // Pelvis / Belt
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.26), clothMat);
  pelvis.position.y = 0.82;
  tagMesh(pelvis, false);
  group.add(pelvis);

  // Legs (pivoted at hip)
  const makeLeg = (xOffset: number) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(xOffset, 0.78, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.18), clothMat);
    thigh.position.y = -0.21;
    tagMesh(thigh, false);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.36, 0.22), armorMat);
    boot.position.set(0, -0.58, 0.02);
    tagMesh(boot, false);
    legPivot.add(thigh, boot);
    return legPivot;
  };

  const leftLeg = makeLeg(-0.13);
  const rightLeg = makeLeg(0.13);
  group.add(leftLeg, rightLeg);

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.28), clothMat);
  torso.position.y = 1.22;
  tagMesh(torso, false);
  group.add(torso);

  // Accent detail: Brute chest plates or Spitter bioluminescent sac
  if (type === 'brute') {
    const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.34), armorMat);
    chestPlate.position.set(0, 1.28, 0.02);
    tagMesh(chestPlate, false);
    const shoulderL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.28), armorMat);
    shoulderL.position.set(-0.34, 1.48, 0);
    tagMesh(shoulderL, false);
    const shoulderR = shoulderL.clone();
    shoulderR.position.x = 0.34;
    tagMesh(shoulderR, false);
    group.add(chestPlate, shoulderL, shoulderR);
  } else if (type === 'spitter') {
    const sacMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 1.4,
      roughness: 0.3,
    });
    const sac = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), sacMat);
    sac.position.set(0, 1.24, 0.13);
    tagMesh(sac, false);
    group.add(sac);
  }

  // Head + glowing eyes + jaw
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.3, 0.28), skinMat);
  head.position.set(0, 1.71, 0.03);
  tagMesh(head, true);
  group.add(head);

  const eyeGeo = new THREE.BoxGeometry(0.055, 0.035, 0.04);
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.065, 1.74, 0.17);
  eyeL.userData.zombieId = zombieId;
  eyeL.userData.isHead = true;
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.065;
  eyeR.userData.zombieId = zombieId;
  eyeR.userData.isHead = true;
  group.add(eyeL, eyeR);

  // Arms (pivoted at shoulders, raised forward in zombie lunge pose)
  const makeArm = (xOffset: number) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(xOffset, 1.46, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.14), clothMat);
    sleeve.position.y = -0.14;
    tagMesh(sleeve, false);
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.32, 0.12), skinMat);
    forearm.position.set(0, -0.44, 0.04);
    tagMesh(forearm, false);
    armPivot.add(sleeve, forearm);
    armPivot.rotation.x = -Math.PI * 0.42;
    return armPivot;
  };

  const leftArm = makeArm(-0.33);
  const rightArm = makeArm(0.33);
  group.add(leftArm, rightArm);

  // Diegetic mini health bar above damaged zombies
  const healthBarGroup = new THREE.Group();
  healthBarGroup.position.set(0, 2.08, 0);
  healthBarGroup.visible = false;
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(0.56, 0.06),
    new THREE.MeshBasicMaterial({ color: 0x18181b, side: THREE.DoubleSide }),
  );
  const healthBarFill = new THREE.Mesh(
    new THREE.PlaneGeometry(0.52, 0.036),
    new THREE.MeshBasicMaterial({
      color: type === 'brute' ? 0xf59e0b : 0xef4444,
      side: THREE.DoubleSide,
    }),
  );
  healthBarFill.position.z = 0.005;
  healthBarGroup.add(bg, healthBarFill);
  group.add(healthBarGroup);

  group.scale.setScalar(scale);

  return {
    group,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    healthBarFill,
    healthBarGroup,
  };
}

export function createViewmodelWeapon(weaponId: WeaponId): {
  group: THREE.Group;
  muzzlePoint: THREE.Object3D;
} {
  const group = new THREE.Group();

  const gunmetal = new THREE.MeshStandardMaterial({
    color: 0x272c35,
    roughness: 0.28,
    metalness: 0.88,
  });
  const mattePolymer = new THREE.MeshStandardMaterial({
    color: 0x16181d,
    roughness: 0.78,
    metalness: 0.12,
  });
  const brushedSteel = new THREE.MeshStandardMaterial({
    color: 0x7c8491,
    roughness: 0.22,
    metalness: 0.94,
  });
  const accentGlow = new THREE.MeshStandardMaterial({
    color: weaponId === 'marksman' ? 0x38bdf8 : 0x22c55e,
    emissive: weaponId === 'marksman' ? 0x0284c7 : 0x16a34a,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });

  const muzzlePoint = new THREE.Object3D();

  if (weaponId === 'pistol') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.06, 0.28), gunmetal);
    slide.position.set(0, 0.02, -0.04);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.035, 0.24), mattePolymer);
    frame.position.set(0, -0.025, -0.02);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.13, 0.075), mattePolymer);
    grip.position.set(0, -0.095, 0.055);
    grip.rotation.x = 0.22;
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.06, 12),
      brushedSteel,
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, -0.19);
    const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.014, 0.014), accentGlow);
    frontSight.position.set(0, 0.056, -0.155);
    muzzlePoint.position.set(0, 0.02, -0.23);
    group.add(slide, frame, grip, barrel, frontSight, muzzlePoint);
  } else if (weaponId === 'shotgun') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.085, 0.34), gunmetal);
    receiver.position.set(0, 0, 0);
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.019, 0.54, 14),
      brushedSteel,
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.025, -0.4);
    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.44, 12),
      gunmetal,
    );
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, -0.015, -0.35);
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.056, 0.22), mattePolymer);
    pump.position.set(0, -0.025, -0.34);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.09, 0.24), mattePolymer);
    stock.position.set(0, -0.03, 0.25);
    stock.rotation.x = 0.08;
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.016, 0.02), accentGlow);
    sight.position.set(0, 0.052, -0.63);
    muzzlePoint.position.set(0, 0.025, -0.68);
    group.add(receiver, barrel, tube, pump, stock, sight, muzzlePoint);
  } else if (weaponId === 'carbine') {
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.075, 0.36), gunmetal);
    upper.position.set(0, 0.01, -0.02);
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.066, 0.32), mattePolymer);
    handguard.position.set(0, 0.012, -0.34);
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 0.24, 12),
      brushedSteel,
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.015, -0.58);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.18, 0.078), mattePolymer);
    mag.position.set(0, -0.1, -0.1);
    mag.rotation.x = -0.15;
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.065), mattePolymer);
    grip.position.set(0, -0.085, 0.08);
    grip.rotation.x = 0.25;
    const holoFrame = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.044, 0.085), gunmetal);
    holoFrame.position.set(0, 0.068, -0.04);
    const holoDot = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.008), accentGlow);
    holoDot.position.set(0, 0.072, -0.04);
    muzzlePoint.position.set(0, 0.015, -0.71);
    group.add(upper, handguard, barrel, mag, grip, holoFrame, holoDot, muzzlePoint);
  } else {
    // Marksman rail rifle
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.085, 0.56), gunmetal);
    chassis.position.set(0, 0, -0.12);
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.042, 0.44), brushedSteel);
    barrel.position.set(0, 0.02, -0.56);
    const railCoil = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.022, 0.36), accentGlow);
    railCoil.position.set(0, 0.02, -0.52);
    const scopeTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.026, 0.28, 16),
      mattePolymer,
    );
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.082, -0.08);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.13, 0.085), mattePolymer);
    mag.position.set(0, -0.09, -0.14);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.09, 0.24), mattePolymer);
    stock.position.set(0, -0.02, 0.24);
    muzzlePoint.position.set(0, 0.02, -0.79);
    group.add(chassis, barrel, railCoil, scopeTube, mag, stock, muzzlePoint);
  }

  return { group, muzzlePoint };
}

export function createRemoteSurvivorModel(nameIndex: number): THREE.Group {
  const group = new THREE.Group();
  const colors = [0x3b82f6, 0x10b981, 0xf59e0b, 0xa855f7];
  const accentColor = colors[nameIndex % colors.length];

  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x252b34,
    roughness: 0.45,
    metalness: 0.55,
  });
  const fabricMat = new THREE.MeshStandardMaterial({
    color: 0x3b424d,
    roughness: 0.85,
    metalness: 0.05,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    emissive: accentColor,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.0, 1.0),
    new THREE.MeshBasicMaterial({
      map: getShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.5,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  group.add(shadow);

  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.78, 0.24), fabricMat);
  legs.position.y = 0.4;
  legs.castShadow = true;

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.28), armorMat);
  torso.position.y = 1.12;
  torso.castShadow = true;

  const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), armorMat);
  helmet.position.y = 1.62;
  helmet.castShadow = true;

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.04), visorMat);
  visor.position.set(0, 1.64, 0.15);

  const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.64), armorMat);
  rifle.position.set(0.24, 1.16, 0.32);

  group.add(legs, torso, helmet, visor, rifle);
  return group;
}

export function createPickupModel(
  kind: 'ammo' | 'medkit' | 'scrap' | 'armor',
): THREE.Group {
  const group = new THREE.Group();

  const colorMap = {
    ammo: 0xf59e0b,
    medkit: 0xef4444,
    scrap: 0x38bdf8,
    armor: 0x6366f1,
  };

  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x1f242d,
    roughness: 0.45,
    metalness: 0.65,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: colorMap[kind],
    emissive: colorMap[kind],
    emissiveIntensity: 1.6,
    roughness: 0.25,
  });

  const box = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.26, 0.34), baseMat);
  box.position.y = 0.15;
  box.castShadow = true;

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.07, 0.36), glowMat);
  stripe.position.y = 0.16;

  const latch = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.14), glowMat);
  latch.position.y = 0.3;

  group.add(box, stripe, latch);
  return group;
}

export function createExplosiveBarrelModel(): THREE.Group {
  const group = new THREE.Group();
  const drumMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.42,
    metalness: 0.62,
  });
  const bandMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.35,
    metalness: 0.7,
  });

  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 1.12, 16), drumMat);
  drum.position.y = 0.56;
  drum.castShadow = true;
  drum.receiveShadow = true;

  const bandTop = new THREE.Mesh(new THREE.CylinderGeometry(0.395, 0.395, 0.08, 16), bandMat);
  bandTop.position.y = 0.92;
  const bandMid = bandTop.clone();
  bandMid.position.y = 0.56;

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 10), bandMat);
  cap.position.set(0.15, 1.14, 0);

  group.add(drum, bandTop, bandMid, cap);
  return group;
}
