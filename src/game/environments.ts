import * as THREE from 'three';
import type { EnvironmentId, ObjectiveType } from '../types/game';
import {
  createAsphaltTexture,
  createConcreteTexture,
  createCorrugatedMetalTexture,
  createForestGroundTexture,
  createHazardStripeTexture,
  createMetalGrateTexture,
} from './textures';
import { createExplosiveBarrelModel } from './models';

export interface ColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY: number;
}

export interface ExplosiveBarrel {
  id: string;
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  exploded: boolean;
  respawnTimer: number;
}

export interface BarricadeSlot {
  id: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
  hp: number;
  maxHp: number;
  mesh: THREE.Group;
  colliderIndex: number;
}

export interface ObjectiveSpot {
  type: ObjectiveType;
  title: string;
  description: string;
  x: number;
  y: number;
  z: number;
  beaconLight: THREE.PointLight;
  beaconBeam: THREE.Mesh;
}

export interface DynamicLightItem {
  light: THREE.PointLight;
  baseIntensity: number;
  mode: 'flicker' | 'strobe' | 'pulse';
  phase: number;
}

export interface EnvironmentBuildResult {
  root: THREE.Group;
  groundHeightAt: (x: number, z: number) => number;
  colliders: ColliderBox[];
  shootableMeshes: THREE.Object3D[];
  barrels: ExplosiveBarrel[];
  barricades: BarricadeSlot[];
  workbenchPos: THREE.Vector3;
  objectiveSpots: ObjectiveSpot[];
  spawnPoints: THREE.Vector3[];
  dynamicLights: DynamicLightItem[];
}

function addCollider(
  colliders: ColliderBox[],
  x: number,
  z: number,
  width: number,
  depth: number,
  height: number,
): number {
  colliders.push({
    minX: x - width * 0.5,
    maxX: x + width * 0.5,
    minZ: z - depth * 0.5,
    maxZ: z + depth * 0.5,
    maxY: height,
  });
  return colliders.length - 1;
}

function createWorkbench(
  x: number,
  y: number,
  z: number,
  shootableMeshes: THREE.Object3D[],
): THREE.Group {
  const bench = new THREE.Group();
  bench.position.set(x, y, z);

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x2c333d,
    roughness: 0.35,
    metalness: 0.78,
  });
  const topMat = new THREE.MeshStandardMaterial({
    color: 0x4b5563,
    roughness: 0.45,
    metalness: 0.65,
  });
  const amberMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 2.0,
    roughness: 0.2,
  });

  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 1.2), topMat);
  tableTop.position.y = 0.96;
  tableTop.castShadow = true;
  tableTop.receiveShadow = true;

  for (const lx of [-1.15, 1.15]) {
    for (const lz of [-0.48, 0.48]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.92, 0.1), steelMat);
      leg.position.set(lx, 0.46, lz);
      leg.castShadow = true;
      bench.add(leg);
    }
  }

  const backboard = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.9, 0.1), steelMat);
  backboard.position.set(0, 1.48, -0.54);
  backboard.castShadow = true;

  const lampBar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.14), amberMat);
  lampBar.position.set(0, 1.94, -0.45);

  const ammoCrate = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.32, 0.36), steelMat);
  ammoCrate.position.set(-0.65, 1.18, 0.08);

  const lamp = new THREE.PointLight(0xf59e0b, 4.5, 11, 1.8);
  lamp.position.set(0, 1.85, 0.25);

  bench.add(tableTop, backboard, lampBar, ammoCrate, lamp);
  shootableMeshes.push(tableTop, backboard);
  return bench;
}

function createObjectiveBeacon(
  x: number,
  y: number,
  z: number,
  colorHex: number,
): { group: THREE.Group; light: THREE.PointLight; beam: THREE.Mesh } {
  const group = new THREE.Group();
  group.position.set(x, y, z);

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x262c35,
    roughness: 0.4,
    metalness: 0.75,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.22, 12), metalMat);
  base.position.y = 0.11;
  const terminal = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.05, 0.45), metalMat);
  terminal.position.y = 0.65;
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.55, 12), glowMat);
  core.position.y = 1.38;

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.36, 12, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  beam.position.y = 6.2;
  beam.visible = false;

  const light = new THREE.PointLight(colorHex, 0, 16, 1.7);
  light.position.y = 1.65;

  group.add(base, terminal, core, beam, light);
  return { group, light, beam };
}

function createBarricade(x: number, y: number, z: number, rotY: number): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = rotY;

  const postMat = new THREE.MeshStandardMaterial({
    color: 0x3b3026,
    roughness: 0.85,
    metalness: 0.1,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x3f4652,
    roughness: 0.42,
    metalness: 0.75,
  });

  for (const px of [-1.4, 0, 1.4]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.4, 0.18), metalMat);
    post.position.set(px, 0.7, 0);
    post.castShadow = true;
    group.add(post);
  }
  for (const py of [0.42, 0.85, 1.24]) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 0.12), postMat);
    plank.position.set(0, py, 0);
    plank.castShadow = true;
    group.add(plank);
  }
  return group;
}

export function buildEnvironment(
  envId: EnvironmentId,
  scene: THREE.Scene,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
): EnvironmentBuildResult {
  const root = new THREE.Group();
  const colliders: ColliderBox[] = [];
  const shootableMeshes: THREE.Object3D[] = [];
  const barrels: ExplosiveBarrel[] = [];
  const barricades: BarricadeSlot[] = [];
  const objectiveSpots: ObjectiveSpot[] = [];
  const dynamicLights: DynamicLightItem[] = [];

  const groundHeightAt =
    envId === 'forest'
      ? (x: number, z: number) =>
          Math.sin(x * 0.08) * Math.cos(z * 0.08) * 0.48 +
          Math.sin((x + z) * 0.04) * 0.28
      : () => 0;

  // Sky / Fog / 3-Point Lighting per environment
  if (envId === 'outpost') {
    const fogColor = 0x11161f;
    scene.background = new THREE.Color(fogColor);
    scene.fog = new THREE.FogExp2(fogColor, 0.017);

    const hemi = new THREE.HemisphereLight(0x6b88b5, 0x241d17, 0.85);
    scene.add(hemi);

    const moonKey = new THREE.DirectionalLight(0xfde6c4, 1.35);
    moonKey.position.set(28, 38, 20);
    moonKey.castShadow = !isSoftwareGl;
    moonKey.shadow.mapSize.set(2048, 2048);
    moonKey.shadow.camera.left = -45;
    moonKey.shadow.camera.right = 45;
    moonKey.shadow.camera.top = 45;
    moonKey.shadow.camera.bottom = -45;
    moonKey.shadow.bias = -0.0005;
    moonKey.shadow.normalBias = 0.02;
    scene.add(moonKey);

    const rim = new THREE.DirectionalLight(0x60a5fa, 0.45);
    rim.position.set(-30, 18, -28);
    scene.add(rim);

    // Extended terrain beyond playable arena (240x240)
    const asphaltTex = createAsphaltTexture(maxAnisotropy);
    const groundMat = new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: 0.78,
      metalness: 0.1,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(240, 240), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    root.add(ground);
    shootableMeshes.push(ground);

    // Helipad extraction circle (+0.025m Y offset + polygonOffset)
    const concreteTex = createConcreteTexture(maxAnisotropy);
    const padMat = new THREE.MeshStandardMaterial({
      map: concreteTex,
      roughness: 0.85,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const helipad = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 7.5, 0.08, 32), padMat);
    helipad.position.set(0, 0.04, 0);
    helipad.receiveShadow = true;
    root.add(helipad);

    const hazardTex = createHazardStripeTexture(maxAnisotropy);
    const padRing = new THREE.Mesh(
      new THREE.RingGeometry(6.8, 7.45, 32),
      new THREE.MeshStandardMaterial({
        map: hazardTex,
        roughness: 0.6,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    padRing.rotation.x = -Math.PI / 2;
    padRing.position.y = 0.085;
    root.add(padRing);

    // Shipping containers (composite multi-part)
    const containerSpecs = [
      { x: -16, z: -12, rotY: 0.12, color: '#3b5241' },
      { x: 17, z: -14, rotY: -0.25, color: '#7a3f28' },
      { x: -19, z: 14, rotY: Math.PI / 2 - 0.1, color: '#344154' },
      { x: 18, z: 15, rotY: -0.15, color: '#6b4c2e' },
      { x: 0, z: -24, rotY: 0, color: '#3b424c' },
    ];
    for (const spec of containerSpecs) {
      const cGroup = new THREE.Group();
      cGroup.position.set(spec.x, 0, spec.z);
      cGroup.rotation.y = spec.rotY;

      const corrTex = createCorrugatedMetalTexture(spec.color, maxAnisotropy);
      const hullMat = new THREE.MeshStandardMaterial({
        map: corrTex,
        roughness: 0.55,
        metalness: 0.45,
      });
      const frameMat = new THREE.MeshStandardMaterial({
        color: 0x1d2229,
        roughness: 0.4,
        metalness: 0.8,
      });

      const hull = new THREE.Mesh(new THREE.BoxGeometry(6.2, 2.8, 2.6), hullMat);
      hull.position.y = 1.4;
      hull.castShadow = true;
      hull.receiveShadow = true;

      const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(6.32, 0.14, 2.72), frameMat);
      roofTrim.position.y = 2.82;
      const baseTrim = new THREE.Mesh(new THREE.BoxGeometry(6.32, 0.16, 2.72), frameMat);
      baseTrim.position.y = 0.08;
      const doorBar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.5, 0.1), frameMat);
      doorBar.position.set(3.12, 1.4, 0.5);

      cGroup.add(hull, roofTrim, baseTrim, doorBar);
      root.add(cGroup);
      shootableMeshes.push(hull);

      const isRotated90 = Math.abs(Math.sin(spec.rotY)) > 0.7;
      addCollider(
        colliders,
        spec.x,
        spec.z,
        isRotated90 ? 2.7 : 6.3,
        isRotated90 ? 6.3 : 2.7,
        2.9,
      );
    }

    // Burned-out armored tactical truck
    const truck = new THREE.Group();
    truck.position.set(11, 0, 4);
    truck.rotation.y = 0.65;
    const oliveMat = new THREE.MeshStandardMaterial({ color: 0x3f4739, roughness: 0.65, metalness: 0.35 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.92, metalness: 0.08 });
    const truckHull = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.0, 4.8), oliveMat);
    truckHull.position.y = 0.95;
    truckHull.castShadow = true;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.9, 2.1), oliveMat);
    cab.position.set(0, 1.85, -0.4);
    cab.castShadow = true;
    const turretRing = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.25, 12), tireMat);
    turretRing.position.set(0, 2.38, -0.4);
    truck.add(truckHull, cab, turretRing);
    for (const wx of [-1.1, 1.1]) {
      for (const wz of [-1.5, 1.5]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.36, 14), tireMat);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(wx, 0.5, wz);
        wheel.castShadow = true;
        truck.add(wheel);
      }
    }
    const truckTail = new THREE.PointLight(0xef4444, 2.4, 7, 2);
    truckTail.position.set(0, 1.2, 2.5);
    truck.add(truckTail);
    dynamicLights.push({ light: truckTail, baseIntensity: 2.4, mode: 'flicker', phase: 0.7 });
    root.add(truck);
    shootableMeshes.push(truckHull, cab);
    addCollider(colliders, 11, 4, 3.4, 4.2, 2.4);

    // 4 Floodlight Towers around the perimeter
    const towerPositions = [
      [-26, -26],
      [26, -26],
      [-26, 26],
      [26, 26],
    ];
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x2c333c, roughness: 0.4, metalness: 0.8 });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfbbf24,
      emissiveIntensity: 3.0,
    });
    for (const [tx, tz] of towerPositions) {
      const tower = new THREE.Group();
      tower.position.set(tx, 0, tz);
      for (const lx of [-0.6, 0.6]) {
        for (const lz of [-0.6, 0.6]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 9.5, 0.16), steelMat);
          leg.position.set(lx, 4.75, lz);
          leg.castShadow = true;
          tower.add(leg);
        }
      }
      const platform = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.2, 1.8), steelMat);
      platform.position.y = 9.5;
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.55, 0.5), bulbMat);
      head.position.y = 9.95;
      head.lookAt(0, 0, 0);
      const towerLight = new THREE.PointLight(0xfde68a, 14, 36, 1.6);
      towerLight.position.set(0, 9.2, 0);
      tower.add(platform, head, towerLight);
      root.add(tower);
      addCollider(colliders, tx, tz, 1.8, 1.8, 9.6);
    }

    // Perimeter jersey walls + distant silhouettes
    const wallMat = new THREE.MeshStandardMaterial({
      map: concreteTex,
      roughness: 0.88,
    });
    for (let i = -36; i <= 36; i += 12) {
      for (const side of [-41, 41]) {
        const w1 = new THREE.Mesh(new THREE.BoxGeometry(10.5, 2.4, 0.9), wallMat);
        w1.position.set(i, 1.2, side);
        w1.castShadow = true;
        w1.receiveShadow = true;
        root.add(w1);
        shootableMeshes.push(w1);

        const w2 = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.4, 10.5), wallMat);
        w2.position.set(side, 1.2, i);
        w2.castShadow = true;
        w2.receiveShadow = true;
        root.add(w2);
        shootableMeshes.push(w2);
      }
    }
    // Distant skyline blocks outside fence
    const distantMat = new THREE.MeshStandardMaterial({ color: 0x0d1118, roughness: 0.95 });
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      const dist = 70 + (a % 3) * 14;
      const h = 10 + (a % 4) * 6;
      const b = new THREE.Mesh(new THREE.BoxGeometry(12, h, 12), distantMat);
      b.position.set(Math.cos(ang) * dist, h * 0.5, Math.sin(ang) * dist);
      root.add(b);
    }
  } else if (envId === 'cryolab') {
    const fogColor = 0x0b1017;
    scene.background = new THREE.Color(fogColor);
    scene.fog = new THREE.FogExp2(fogColor, 0.021);

    const hemi = new THREE.HemisphereLight(0x4f7c9e, 0x151821, 0.9);
    scene.add(hemi);

    const overheadKey = new THREE.DirectionalLight(0xcce4ff, 1.0);
    overheadKey.position.set(16, 32, 16);
    overheadKey.castShadow = !isSoftwareGl;
    overheadKey.shadow.mapSize.set(2048, 2048);
    overheadKey.shadow.camera.left = -45;
    overheadKey.shadow.camera.right = 45;
    overheadKey.shadow.camera.top = 45;
    overheadKey.shadow.camera.bottom = -45;
    overheadKey.shadow.bias = -0.0005;
    overheadKey.shadow.normalBias = 0.02;
    scene.add(overheadKey);

    const grateTex = createMetalGrateTexture(maxAnisotropy);
    const floorMat = new THREE.MeshStandardMaterial({
      map: grateTex,
      roughness: 0.42,
      metalness: 0.72,
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    root.add(floor);
    shootableMeshes.push(floor);

    // Industrial containment walls + ceiling trusses
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x1c232d,
      roughness: 0.52,
      metalness: 0.65,
    });
    for (const side of [-42, 42]) {
      const wX = new THREE.Mesh(new THREE.BoxGeometry(86, 9, 1.5), wallMat);
      wX.position.set(0, 4.5, side);
      wX.receiveShadow = true;
      root.add(wX);
      shootableMeshes.push(wX);

      const wZ = new THREE.Mesh(new THREE.BoxGeometry(1.5, 9, 86), wallMat);
      wZ.position.set(side, 4.5, 0);
      wZ.receiveShadow = true;
      root.add(wZ);
      shootableMeshes.push(wZ);
    }

    // Overhead structural steel beams
    for (let z = -30; z <= 30; z += 15) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(84, 0.7, 0.9), wallMat);
      beam.position.set(0, 8.6, z);
      root.add(beam);
    }

    // Central Bio-Core Reactor
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });
    const reactorBase = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 0.9, 20), wallMat);
    reactorBase.position.y = 0.45;
    const reactorGlow = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 5.2, 16), coreMat);
    reactorGlow.position.y = 3.2;
    const reactorCap = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.2, 0.8, 20), wallMat);
    reactorCap.position.y = 6.1;
    const reactorLight = new THREE.PointLight(0x22d3ee, 14, 28, 1.5);
    reactorLight.position.set(0, 3.6, 0);
    root.add(reactorBase, reactorGlow, reactorCap, reactorLight);
    shootableMeshes.push(reactorBase, reactorGlow);
    addCollider(colliders, 0, 0, 6.2, 6.2, 6.5);

    // 8 Cryo-Containment Pods arranged symmetrically
    const podCoords = [
      [-14, -14],
      [14, -14],
      [-14, 14],
      [14, 14],
      [-24, 0],
      [24, 0],
      [0, -24],
      [0, 24],
    ];
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xa5f3fc,
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: isSoftwareGl ? 0.35 : 0.42,
      depthWrite: false,
    });
    const liquidMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });

    podCoords.forEach(([px, pz], idx) => {
      const pod = new THREE.Group();
      pod.position.set(px, 0, pz);
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.65, 0.55, 16), wallMat);
      plinth.position.y = 0.275;
      const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 2.8, 14), liquidMat);
      liquid.position.y = 1.95;
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 3.1, 16), glassMat);
      glass.position.y = 2.05;
      glass.renderOrder = 2;
      const topCap = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.35, 0.5, 16), wallMat);
      topCap.position.y = 3.85;
      const pLight = new THREE.PointLight(idx % 2 === 0 ? 0x10b981 : 0xef4444, 6, 14, 1.6);
      pLight.position.y = 2.2;
      dynamicLights.push({
        light: pLight,
        baseIntensity: 6,
        mode: idx % 2 === 0 ? 'pulse' : 'strobe',
        phase: idx * 0.9,
      });
      pod.add(plinth, liquid, glass, topCap, pLight);
      root.add(pod);
      shootableMeshes.push(plinth, topCap);
      addCollider(colliders, px, pz, 2.9, 2.9, 4.1);
    });
  } else {
    // Blackwood Timberline Forest
    const fogColor = 0x0d151c;
    scene.background = new THREE.Color(fogColor);
    scene.fog = new THREE.FogExp2(fogColor, 0.022);

    const hemi = new THREE.HemisphereLight(0x7ca2c9, 0x1d261a, 0.95);
    scene.add(hemi);

    const moonKey = new THREE.DirectionalLight(0xcbe2ff, 1.35);
    moonKey.position.set(-24, 42, 24);
    moonKey.castShadow = !isSoftwareGl;
    moonKey.shadow.mapSize.set(2048, 2048);
    moonKey.shadow.camera.left = -45;
    moonKey.shadow.camera.right = 45;
    moonKey.shadow.camera.top = 45;
    moonKey.shadow.camera.bottom = -45;
    moonKey.shadow.bias = -0.0005;
    moonKey.shadow.normalBias = 0.02;
    scene.add(moonKey);

    const forestTex = createForestGroundTexture(maxAnisotropy);
    const groundGeo = new THREE.PlaneGeometry(240, 240, 80, 80);
    groundGeo.rotateX(-Math.PI / 2);
    const pos = groundGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const gx = pos.getX(i);
      const gz = pos.getZ(i);
      pos.setY(i, groundHeightAt(gx, gz));
    }
    groundGeo.computeVertexNormals();
    const groundMat = new THREE.MeshStandardMaterial({
      map: forestTex,
      roughness: 0.94,
      metalness: 0.02,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    root.add(ground);
    shootableMeshes.push(ground);

    // Ranger Cabin (multi-part timber + shingled roof + porch)
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x4a3829, roughness: 0.88 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.8 });
    const cabin = new THREE.Group();
    const cy = groundHeightAt(-14, -12);
    cabin.position.set(-14, cy, -12);
    const cabinBody = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.1, 5.2), woodMat);
    cabinBody.position.y = 1.55;
    cabinBody.castShadow = true;
    cabinBody.receiveShadow = true;
    const cabinRoof = new THREE.Mesh(new THREE.ConeGeometry(5.2, 2.2, 4), roofMat);
    cabinRoof.rotation.y = Math.PI / 4;
    cabinRoof.position.y = 4.2;
    cabinRoof.castShadow = true;
    const cabinLight = new THREE.PointLight(0xf59e0b, 7, 16, 1.6);
    cabinLight.position.set(0, 2.2, 3.2);
    dynamicLights.push({ light: cabinLight, baseIntensity: 7, mode: 'flicker', phase: 0.2 });
    cabin.add(cabinBody, cabinRoof, cabinLight);
    root.add(cabin);
    shootableMeshes.push(cabinBody);
    addCollider(colliders, -14, -12, 7.0, 5.4, 4.5);

    // Watchtower
    const tower = new THREE.Group();
    const wy = groundHeightAt(15, -14);
    tower.position.set(15, wy, -14);
    for (const lx of [-1.4, 1.4]) {
      for (const lz of [-1.4, 1.4]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 7.0, 0.28), woodMat);
        leg.position.set(lx, 3.5, lz);
        leg.castShadow = true;
        tower.add(leg);
      }
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.26, 3.8), woodMat);
    deck.position.y = 7.0;
    const lookoutRoof = new THREE.Mesh(new THREE.ConeGeometry(3.0, 1.6, 4), roofMat);
    lookoutRoof.rotation.y = Math.PI / 4;
    lookoutRoof.position.y = 9.4;
    tower.add(deck, lookoutRoof);
    root.add(tower);
    shootableMeshes.push(deck);
    addCollider(colliders, 15, -14, 3.4, 3.4, 8.0);

    // Central Campfire & Emergency Flare lighting
    const flareLight = new THREE.PointLight(0xff4d2e, 11, 24, 1.6);
    flareLight.position.set(0, groundHeightAt(0, 0) + 0.65, 0);
    dynamicLights.push({ light: flareLight, baseIntensity: 11, mode: 'flicker', phase: 1.5 });
    root.add(flareLight);

    const flareStick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 0.35, 8),
      new THREE.MeshStandardMaterial({ color: 0xff3b1f, emissive: 0xff3b1f, emissiveIntensity: 3 }),
    );
    flareStick.rotation.z = Math.PI / 2.6;
    flareStick.position.set(0, groundHeightAt(0, 0) + 0.12, 0);
    root.add(flareStick);

    // InstancedMesh Pine Trees (160 composite trees: trunks + 2-tier foliage + boulders)
    const treePositions: { x: number; z: number; s: number; playable: boolean }[] = [];
    for (let i = 0; i < 170; i++) {
      const ang = (i * 2.39996) % (Math.PI * 2);
      const radius = i < 24 ? 14 + (i % 5) * 4.8 : 42 + ((i * 7) % 58);
      const tx = Math.cos(ang) * radius;
      const tz = Math.sin(ang) * radius;
      if (Math.hypot(tx - -14, tz - -12) < 6.5 || Math.hypot(tx - 15, tz - -14) < 5.5) continue;
      treePositions.push({
        x: tx,
        z: tz,
        s: 0.85 + ((i * 13) % 30) / 100,
        playable: radius < 40,
      });
    }

    const count = treePositions.length;
    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.38, 4.4, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1d, roughness: 0.92 });
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    trunkInst.castShadow = true;
    trunkInst.receiveShadow = true;

    const foliageGeo = new THREE.ConeGeometry(2.1, 5.2, 8);
    const foliageMat = new THREE.MeshStandardMaterial({ color: 0x1e3528, roughness: 0.86 });
    const foliageInst = new THREE.InstancedMesh(foliageGeo, foliageMat, count);
    foliageInst.castShadow = true;

    const foliageTopGeo = new THREE.ConeGeometry(1.5, 4.0, 8);
    const foliageTopInst = new THREE.InstancedMesh(foliageTopGeo, foliageMat, count);
    foliageTopInst.castShadow = true;

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    treePositions.forEach((tp, idx) => {
      const gy = groundHeightAt(tp.x, tp.z);
      dummy.position.set(tp.x, gy + 2.2 * tp.s, tp.z);
      dummy.scale.setScalar(tp.s);
      dummy.rotation.y = idx * 0.7;
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(tp.x, gy + 5.2 * tp.s, tp.z);
      dummy.updateMatrix();
      foliageInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(tp.x, gy + 7.6 * tp.s, tp.z);
      dummy.updateMatrix();
      foliageTopInst.setMatrixAt(idx, dummy.matrix);

      tint.setHSL(0.38 + (idx % 5) * 0.015, 0.34, 0.14 + (idx % 4) * 0.025);
      foliageInst.setColorAt(idx, tint);
      foliageTopInst.setColorAt(idx, tint);

      if (tp.playable) {
        addCollider(colliders, tp.x, tp.z, 0.9, 0.9, 5);
      }
    });

    trunkInst.instanceMatrix.needsUpdate = true;
    foliageInst.instanceMatrix.needsUpdate = true;
    foliageTopInst.instanceMatrix.needsUpdate = true;
    if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;
    if (foliageTopInst.instanceColor) foliageTopInst.instanceColor.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    foliageInst.computeBoundingSphere();
    foliageTopInst.computeBoundingSphere();

    root.add(trunkInst, foliageInst, foliageTopInst);

    // Boulder outcrops for cover
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.9 });
    const rockCoords = [
      [-9, 12],
      [11, 14],
      [-22, 2],
      [21, 5],
      [2, 22],
    ];
    for (const [rx, rz] of rockCoords) {
      const ry = groundHeightAt(rx, rz);
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.6, 0), rockMat);
      rock.position.set(rx, ry + 0.9, rz);
      rock.scale.set(1.2, 0.85, 1.0);
      rock.castShadow = true;
      rock.receiveShadow = true;
      root.add(rock);
      shootableMeshes.push(rock);
      addCollider(colliders, rx, rz, 2.8, 2.5, 2.2);
    }
  }

  // Common Interactive Systems in ALL 3 Environments:
  // 1. Armory Workbench
  const wbX = envId === 'outpost' ? -6 : envId === 'cryolab' ? -8 : -5;
  const wbZ = envId === 'outpost' ? 7 : envId === 'cryolab' ? -8 : 7;
  const wbY = groundHeightAt(wbX, wbZ);
  const workbenchPos = new THREE.Vector3(wbX, wbY, wbZ);
  const workbench = createWorkbench(wbX, wbY, wbZ, shootableMeshes);
  root.add(workbench);
  addCollider(colliders, wbX, wbZ, 2.7, 1.3, 2.0);

  // 2. Explosive Barrels (4 per map)
  const barrelCoords = [
    [-11, -5],
    [13, -7],
    [-12, 18],
    [14, 18],
  ];
  barrelCoords.forEach(([bx, bz], i) => {
    const by = groundHeightAt(bx, bz);
    const mesh = createExplosiveBarrelModel();
    mesh.position.set(bx, by, bz);
    mesh.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) {
        c.userData.barrelId = `barrel_${i}`;
        shootableMeshes.push(c);
      }
    });
    root.add(mesh);
    barrels.push({
      id: `barrel_${i}`,
      mesh,
      x: bx,
      y: by,
      z: bz,
      exploded: false,
      respawnTimer: 0,
    });
  });

  // 3. Tactical Barricades (4 choke points)
  const barricadeCoords: [number, number, number][] = [
    [0, 12, 0],
    [0, -12, 0],
    [-12, 0, Math.PI / 2],
    [12, 0, Math.PI / 2],
  ];
  barricadeCoords.forEach(([bx, bz, rotY], i) => {
    const by = groundHeightAt(bx, bz);
    const mesh = createBarricade(bx, by, bz, rotY);
    root.add(mesh);
    const isRot = Math.abs(Math.sin(rotY)) > 0.7;
    const colliderIndex = addCollider(
      colliders,
      bx,
      bz,
      isRot ? 0.5 : 3.3,
      isRot ? 3.3 : 0.5,
      1.4,
    );
    barricades.push({
      id: `barricade_${i}`,
      x: bx,
      y: by,
      z: bz,
      rotY,
      hp: 160,
      maxHp: 160,
      mesh,
      colliderIndex,
    });
  });

  // 4. Objective Nodes (3 tactical beacons)
  const objConfigs: {
    type: ObjectiveType;
    title: string;
    description: string;
    x: number;
    z: number;
    color: number;
  }[] = [
    {
      type: 'generator',
      title: 'Restart Emergency Generator',
      description: 'Hold [E] near the amber beacon to restore grid power',
      x: -22,
      z: -20,
      color: 0xf59e0b,
    },
    {
      type: 'datacore',
      title: 'Extract Bio-Data Core',
      description: 'Hold [E] at the cyan terminal to upload research telemetry',
      x: 22,
      z: -20,
      color: 0x38bdf8,
    },
    {
      type: 'supply_hold',
      title: 'Secure Extraction Relay',
      description: 'Stand inside the green perimeter zone to transmit signal',
      x: 0,
      z: 24,
      color: 0x10b981,
    },
  ];
  for (const cfg of objConfigs) {
    const oy = groundHeightAt(cfg.x, cfg.z);
    const beacon = createObjectiveBeacon(cfg.x, oy, cfg.z, cfg.color);
    root.add(beacon.group);
    objectiveSpots.push({
      type: cfg.type,
      title: cfg.title,
      description: cfg.description,
      x: cfg.x,
      y: oy,
      z: cfg.z,
      beaconLight: beacon.light,
      beaconBeam: beacon.beam,
    });
  }

  // 5. Zombie Perimeter Spawn Points
  const spawnPoints = [
    new THREE.Vector3(-34, groundHeightAt(-34, -34), -34),
    new THREE.Vector3(34, groundHeightAt(34, -34), -34),
    new THREE.Vector3(-34, groundHeightAt(-34, 34), 34),
    new THREE.Vector3(34, groundHeightAt(34, 34), 34),
    new THREE.Vector3(0, groundHeightAt(0, -36), -36),
    new THREE.Vector3(0, groundHeightAt(0, 36), 36),
    new THREE.Vector3(-36, groundHeightAt(-36, 0), 0),
    new THREE.Vector3(36, groundHeightAt(36, 0), 0),
  ];

  scene.add(root);

  return {
    root,
    groundHeightAt,
    colliders,
    shootableMeshes,
    barrels,
    barricades,
    workbenchPos,
    objectiveSpots,
    spawnPoints,
    dynamicLights,
  };
}
