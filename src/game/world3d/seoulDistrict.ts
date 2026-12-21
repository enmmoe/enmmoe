import * as THREE from 'three';
import { getContactShadowTexture } from '../../character3d/textures';
import { TimeOfDay } from '../types';
import { createDistrictTexturePack } from './proceduralTextures';
import {
  AABBCollider,
  CircleCollider,
  InteractablePoint,
  NpcWorldSpec,
  WorldTimeSnapshot,
  WorldZoneDef,
  computeWorldTimeSnapshot,
  groundHeightAt,
} from './types';

export const WORLD_BOUND_RADIUS = 52;
export const FOUNTAIN_POS = new THREE.Vector2(16, 15.5);

export const DISTRICT_ZONES: WorldZoneDef[] = [
  {
    id: 'seongsu_promenade',
    name: 'Seongsu Promenade',
    koreanName: '성수 산책로',
    minX: -12,
    maxX: 12,
    minZ: -9,
    maxZ: 9,
    locationId: 'street',
    entryX: -5.5,
    entryZ: -7.5,
    entryYaw: 0,
  },
  {
    id: 'home',
    name: 'Home Loft',
    koreanName: '우리 집',
    minX: -33,
    maxX: -19,
    minZ: -21,
    maxZ: -7,
    locationId: 'home',
    entryX: -25,
    entryZ: -8.6,
    entryYaw: Math.PI,
  },
  {
    id: 'cafe',
    name: 'Cafe Bomnal',
    koreanName: '봄날 카페',
    minX: -18,
    maxX: -7,
    minZ: -19,
    maxZ: -6.5,
    locationId: 'cafe',
    entryX: -12.5,
    entryZ: -8.2,
    entryYaw: Math.PI,
  },
  {
    id: 'boutique',
    name: 'Atelier Boutique',
    koreanName: '아틀리에 부티크',
    minX: 7,
    maxX: 20,
    minZ: -19,
    maxZ: -6.5,
    locationId: 'boutique',
    entryX: 13.5,
    entryZ: -8.2,
    entryYaw: Math.PI,
  },
  {
    id: 'photo_studio',
    name: 'Starlight Studio',
    koreanName: '별빛 사진관',
    minX: 21,
    maxX: 33,
    minZ: -19,
    maxZ: -6.5,
    locationId: 'photo_studio',
    entryX: 26.5,
    entryZ: -8.2,
    entryYaw: Math.PI,
  },
  {
    id: 'central_plaza',
    name: 'Central Plaza',
    koreanName: '중앙 광장',
    minX: 6,
    maxX: 25,
    minZ: 6,
    maxZ: 24,
    locationId: 'street',
    entryX: 16,
    entryZ: 10.2,
    entryYaw: 0,
  },
  {
    id: 'park',
    name: 'Cherry Fountain Park',
    koreanName: '벚꽃 공원',
    minX: 26,
    maxX: 48,
    minZ: 7,
    maxZ: 36,
    locationId: 'park',
    entryX: 31,
    entryZ: 13.5,
    entryYaw: Math.PI * 0.5,
  },
  {
    id: 'metro',
    name: 'Seoul Metro Line 2',
    koreanName: '성수역',
    minX: 6,
    maxX: 23,
    minZ: 25,
    maxZ: 38,
    locationId: 'metro',
    entryX: 13.5,
    entryZ: 26.8,
    entryYaw: 0,
  },
  {
    id: 'convenience',
    name: 'ON-MART 24',
    koreanName: '온마트 24',
    minX: -20,
    maxX: -7,
    minZ: 7,
    maxZ: 20,
    entryX: -13.5,
    entryZ: 8.6,
    entryYaw: 0,
  },
  {
    id: 'taxi',
    name: 'Taxi Stand',
    koreanName: '택시 승강장',
    minX: 5.5,
    maxX: 12,
    minZ: -7.5,
    maxZ: -4.5,
    locationId: 'taxi',
    entryX: 8.2,
    entryZ: -6.5,
    entryYaw: Math.PI,
  },
];

export const NPC_WORLD_SPECS: NpcWorldSpec[] = [
  {
    id: 'npc_jiyeon',
    name: 'Han Ji-yeon',
    koreanName: '한지연',
    role: 'Webtoon Colorist & Café Host',
    isMainCharacter: true,
    bodyColor: '#D97B90',
    legColor: '#363A46',
    hairColor: '#3B2822',
    skinColor: '#F6DFD2',
    accentColor: '#F4EDE2',
    heightMeters: 1.66,
    schedule: {
      morning: { x: -11.4, z: -8.8, yaw: 0.25 },
      afternoon: { x: 14.5, z: -8.8, yaw: -0.2 },
      evening: { x: 31.8, z: 16.5, yaw: -1.1, patrolTo: { x: 34.2, z: 20.5 } },
    },
  },
  {
    id: 'npc_minjun',
    name: 'Park Min-jun',
    koreanName: '박민준',
    role: 'Editorial Photographer',
    isMainCharacter: true,
    bodyColor: '#2E4059',
    legColor: '#22262E',
    hairColor: '#1E1D22',
    skinColor: '#EFD5C3',
    accentColor: '#DCE6F2',
    heightMeters: 1.8,
    schedule: {
      morning: { x: 13.0, z: 27.6, yaw: Math.PI },
      afternoon: { x: 25.8, z: -8.9, yaw: 0.15 },
      evening: { x: 18.6, z: 13.5, yaw: -0.6, patrolTo: { x: 14.0, z: 12.2 } },
    },
  },
  {
    id: 'npc_haneul',
    name: 'Seo Ha-neul',
    koreanName: '서하늘',
    role: 'Indie Musician & Writer',
    isMainCharacter: true,
    bodyColor: '#4B6356',
    legColor: '#313640',
    hairColor: '#2C2A32',
    skinColor: '#F2DACB',
    accentColor: '#E5DDD0',
    heightMeters: 1.74,
    schedule: {
      morning: { x: 31.5, z: 12.0, yaw: -0.3, patrolTo: { x: 36.2, z: 12.2 } },
      afternoon: { x: -14.2, z: -8.6, yaw: 0.45 },
      evening: { x: -13.5, z: 8.9, yaw: 0 },
    },
  },
  // Ambient background Seoul pedestrians
  {
    id: 'ped_1',
    name: 'Local Resident',
    koreanName: '시민',
    role: 'Strolling',
    isMainCharacter: false,
    bodyColor: '#5B708A',
    legColor: '#2B2E36',
    hairColor: '#232024',
    skinColor: '#F2D8C7',
    accentColor: '#EDE8E0',
    heightMeters: 1.72,
    schedule: {
      morning: { x: -24, z: -7.1, yaw: Math.PI / 2, patrolTo: { x: -6.5, z: -7.1 } },
      afternoon: { x: -24, z: -7.1, yaw: Math.PI / 2, patrolTo: { x: -6.5, z: -7.1 } },
      evening: { x: -24, z: -7.1, yaw: Math.PI / 2, patrolTo: { x: -6.5, z: -7.1 } },
    },
  },
  {
    id: 'ped_2',
    name: 'Commuter',
    koreanName: '직장인',
    role: 'Walking',
    isMainCharacter: false,
    bodyColor: '#3A3E4A',
    legColor: '#1E2026',
    hairColor: '#1B1A1F',
    skinColor: '#EED2C0',
    accentColor: '#0A84FF',
    heightMeters: 1.76,
    schedule: {
      morning: { x: 6.2, z: 8.5, yaw: 0, patrolTo: { x: 6.2, z: 27 } },
      afternoon: { x: 6.2, z: 8.5, yaw: 0, patrolTo: { x: 6.2, z: 27 } },
      evening: { x: 6.2, z: 8.5, yaw: 0, patrolTo: { x: 6.2, z: 27 } },
    },
  },
  {
    id: 'ped_3',
    name: 'Shopper',
    koreanName: '방문객',
    role: 'Browsing',
    isMainCharacter: false,
    bodyColor: '#D6CFC2',
    legColor: '#38465E',
    hairColor: '#3E2D24',
    skinColor: '#F5DED0',
    accentColor: '#FFFFFF',
    heightMeters: 1.65,
    schedule: {
      morning: { x: 9.0, z: -7.1, yaw: Math.PI / 2, patrolTo: { x: 30, z: -7.1 } },
      afternoon: { x: 9.0, z: -7.1, yaw: Math.PI / 2, patrolTo: { x: 30, z: -7.1 } },
      evening: { x: 9.0, z: -7.1, yaw: Math.PI / 2, patrolTo: { x: 30, z: -7.1 } },
    },
  },
  {
    id: 'ped_4',
    name: 'Park Walker',
    koreanName: '산책객',
    role: 'Relaxing',
    isMainCharacter: false,
    bodyColor: '#7689A0',
    legColor: '#2A2F38',
    hairColor: '#292222',
    skinColor: '#F0D7C6',
    accentColor: '#E8EDF3',
    heightMeters: 1.69,
    schedule: {
      morning: { x: 29, z: 22.5, yaw: Math.PI / 2, patrolTo: { x: 43, z: 22.5 } },
      afternoon: { x: 29, z: 22.5, yaw: Math.PI / 2, patrolTo: { x: 43, z: 22.5 } },
      evening: { x: 29, z: 22.5, yaw: Math.PI / 2, patrolTo: { x: 43, z: 22.5 } },
    },
  },
];

interface TrafficVehicle {
  group: THREE.Group;
  axis: 'x' | 'z';
  dir: 1 | -1;
  laneCoord: number;
  minBound: number;
  maxBound: number;
  speed: number;
  baseSpeed: number;
  headlightMat: THREE.MeshStandardMaterial;
  tailMat: THREE.MeshStandardMaterial;
  wheels: THREE.Mesh[];
}

interface TrafficLightGroup {
  ewRed: THREE.MeshBasicMaterial;
  ewAmber: THREE.MeshBasicMaterial;
  ewGreen: THREE.MeshBasicMaterial;
  nsRed: THREE.MeshBasicMaterial;
  nsAmber: THREE.MeshBasicMaterial;
  nsGreen: THREE.MeshBasicMaterial;
}

interface NpcRuntimeActor {
  spec: NpcWorldSpec;
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  pos: THREE.Vector3;
  yaw: number;
  phase: number;
  toTarget: boolean;
  lastTimeOfDay: TimeOfDay;
}

export interface SeoulDistrictHandle {
  group: THREE.Group;
  aabbColliders: AABBCollider[];
  circleColliders: CircleCollider[];
  staticInteractables: InteractablePoint[];
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  fillLight: THREE.DirectionalLight;
  getNpcActors: () => Array<{
    id: string;
    name: string;
    koreanName: string;
    isMainCharacter: boolean;
    x: number;
    z: number;
  }>;
  getZoneAt: (x: number, z: number) => WorldZoneDef;
  setWorldTime: (minutes: number, scene: THREE.Scene) => WorldTimeSnapshot;
  updateShadowFocus: (x: number, z: number) => void;
  resolvePlayerCollision: (x: number, z: number, radius: number) => { x: number; z: number };
  clampCameraCollision: (
    target: THREE.Vector3,
    desiredCam: THREE.Vector3,
    outCam: THREE.Vector3
  ) => void;
  update: (dt: number, elapsed: number, timeOfDay: TimeOfDay, lampFactor: number) => void;
  dispose: () => void;
}

function makeStandardMat(
  color: number | string,
  opts: Partial<THREE.MeshStandardMaterialParameters> = {}
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.78,
    metalness: 0.04,
    ...opts,
  });
}

function addBoxMesh(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  castShadow = true,
  receiveShadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = receiveShadow;
  parent.add(m);
  return m;
}

export function buildSeoulDistrict(options: {
  maxAnisotropy: number;
  shadowsEnabled: boolean;
}): SeoulDistrictHandle {
  const group = new THREE.Group();
  group.name = 'seoul_seongsu_district';
  const tex = createDistrictTexturePack(options.maxAnisotropy);
  const contactTex = getContactShadowTexture();

  const aabbColliders: AABBCollider[] = [];
  const circleColliders: CircleCollider[] = [];
  const staticInteractables: InteractablePoint[] = [];

  // Shared emissive material arrays updated by time-of-day
  const lampBulbMats: THREE.MeshStandardMaterial[] = [];
  const windowEmissiveMats: THREE.MeshStandardMaterial[] = [];
  const shopGlowMats: THREE.MeshStandardMaterial[] = [];
  const sunDirScratch = new THREE.Vector3();
  const skyColorScratch = new THREE.Color();
  const fogColorScratch = new THREE.Color();

  // ---- LIGHTING RIG ----
  const hemiLight = new THREE.HemisphereLight(0xd9e8fb, 0x767067, 0.95);
  group.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff5e6, 2.15);
  sunLight.position.set(22, 34, 18);
  if (options.shadowsEnabled) {
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 90;
    const sc = 26;
    sunLight.shadow.camera.left = -sc;
    sunLight.shadow.camera.right = sc;
    sunLight.shadow.camera.top = sc;
    sunLight.shadow.camera.bottom = -sc;
    sunLight.shadow.bias = -0.0006;
    sunLight.shadow.normalBias = 0.03;
  }
  group.add(sunLight);
  group.add(sunLight.target);

  const fillLight = new THREE.DirectionalLight(0x9ec0f5, 0.55);
  fillLight.position.set(-20, 14, -22);
  group.add(fillLight);

  // ---- SHARED MATERIALS ----
  const matAsphalt = makeStandardMat(0xffffff, {
    map: tex.asphalt,
    roughness: 0.92,
    metalness: 0.02,
  });
  const matSidewalk = makeStandardMat(0xffffff, {
    map: tex.sidewalk,
    roughness: 0.86,
    metalness: 0.02,
  });
  const matCurb = makeStandardMat(0xb6b8bc, { roughness: 0.82 });
  const matPlaza = makeStandardMat(0xffffff, {
    map: tex.plazaTile,
    roughness: 0.78,
  });
  const matGrass = makeStandardMat(0xffffff, {
    map: tex.grass,
    roughness: 0.96,
  });
  const matBrick = makeStandardMat(0xffffff, {
    map: tex.brickRed,
    roughness: 0.88,
  });
  const matConcreteWarm = makeStandardMat(0xffffff, {
    map: tex.concreteWarm,
    roughness: 0.82,
  });
  const matConcreteSlate = makeStandardMat(0xffffff, {
    map: tex.concreteSlate,
    roughness: 0.78,
  });
  const matTravertine = makeStandardMat(0xffffff, {
    map: tex.travertine,
    roughness: 0.74,
  });
  const matWindowGrid = makeStandardMat(0xffffff, {
    map: tex.windowGridDay,
    emissive: new THREE.Color(0xffe1a4),
    emissiveMap: tex.windowGridEmissive,
    emissiveIntensity: 0.0,
    roughness: 0.22,
    metalness: 0.45,
  });
  windowEmissiveMats.push(matWindowGrid);

  const matDarkMetal = makeStandardMat(0x22262d, { roughness: 0.36, metalness: 0.68 });
  const matBronze = makeStandardMat(0x6e5c4a, { roughness: 0.38, metalness: 0.55 });
  const matWood = makeStandardMat(0x8e6644, { roughness: 0.76, metalness: 0.02 });
  const matRoof = makeStandardMat(0x525760, { roughness: 0.88 });
  const matMarking = makeStandardMat(0xf4f4f0, {
    roughness: 0.85,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const matYellowLine = makeStandardMat(0xeab543, {
    roughness: 0.85,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const matGlass = new THREE.MeshPhysicalMaterial({
    color: 0xb7d6f2,
    roughness: 0.08,
    metalness: 0.08,
    transmission: 0,
    transparent: true,
    opacity: 0.42,
  });
  const matLampBulb = new THREE.MeshStandardMaterial({
    color: 0xfff8e6,
    emissive: new THREE.Color(0xffdfa3),
    emissiveIntensity: 0.15,
    roughness: 0.25,
  });
  lampBulbMats.push(matLampBulb);

  const matMetroGreen = makeStandardMat(0x00a84d, { roughness: 0.38, metalness: 0.12 });
  const matEnmmoeBlue = makeStandardMat(0x0a84ff, { roughness: 0.35, metalness: 0.1 });

  // ---- HORIZON GROUND SKIRT (NO FLOATING BOX) ----
  const farGround = new THREE.Mesh(
    new THREE.PlaneGeometry(340, 340),
    makeStandardMat(0x7c838a, { roughness: 0.98 })
  );
  farGround.rotation.x = -Math.PI / 2;
  farGround.position.y = -0.04;
  farGround.receiveShadow = true;
  group.add(farGround);

  // Main raised sidewalk/block slab (with roads cut smoothly via road planes slightly lower)
  const blockGround = new THREE.Mesh(new THREE.PlaneGeometry(130, 130), matSidewalk);
  blockGround.rotation.x = -Math.PI / 2;
  blockGround.position.y = 0.08;
  blockGround.receiveShadow = true;
  group.add(blockGround);

  // Road beds (placed slightly above sidewalk slab? NO — use exact quadrants so sidewalks stay raised at y=0.08!)
  // Replace single sidewalk plane with 4 crisp raised quadrant slabs around E-W (z=-5..5) and N-S (x=-4.5..4.5) roads!
  group.remove(blockGround);
  blockGround.geometry.dispose();

  // Full asphalt base at y = 0
  const roadBase = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), matAsphalt);
  roadBase.rotation.x = -Math.PI / 2;
  roadBase.position.y = 0.0;
  roadBase.receiveShadow = true;
  group.add(roadBase);

  const makeQuadrant = (minX: number, maxX: number, minZ: number, maxZ: number) => {
    const w = maxX - minX;
    const d = maxZ - minZ;
    const slab = addBoxMesh(
      group,
      w,
      0.08,
      d,
      matSidewalk,
      (minX + maxX) / 2,
      0.04,
      (minZ + maxZ) / 2,
      false,
      true
    );
    // Crisp curb borders along road-facing edges
    const curbH = 0.092;
    if (maxZ === -5) {
      addBoxMesh(group, w, curbH, 0.28, matCurb, (minX + maxX) / 2, curbH / 2, maxZ - 0.14, false, true);
    }
    if (minZ === 5) {
      addBoxMesh(group, w, curbH, 0.28, matCurb, (minX + maxX) / 2, curbH / 2, minZ + 0.14, false, true);
    }
    if (maxX === -4.5) {
      addBoxMesh(group, 0.28, curbH, d, matCurb, maxX - 0.14, curbH / 2, (minZ + maxZ) / 2, false, true);
    }
    if (minX === 4.5) {
      addBoxMesh(group, 0.28, curbH, d, matCurb, minX + 0.14, curbH / 2, (minZ + maxZ) / 2, false, true);
    }
    return slab;
  };
  makeQuadrant(-76, -4.5, -76, -5); // NW
  makeQuadrant(4.5, 76, -76, -5); // NE
  makeQuadrant(-76, -4.5, 5, 76); // SW
  makeQuadrant(4.5, 76, 5, 76); // SE

  // ---- ROAD MARKINGS & CROSSWALKS (InstancedMesh + polygonOffset = 0 Z-fight) ----
  const dashGeo = new THREE.PlaneGeometry(2.6, 0.18);
  dashGeo.rotateX(-Math.PI / 2);
  const ewDashes: Array<{ x: number; z: number; ry: number }> = [];
  for (let x = -54; x <= 54; x += 5.4) {
    if (Math.abs(x) < 7.5) continue;
    ewDashes.push({ x, z: 0, ry: 0 });
  }
  for (let z = -54; z <= 54; z += 5.4) {
    if (Math.abs(z) < 7.5) continue;
    ewDashes.push({ x: 0, z, ry: Math.PI / 2 });
  }
  const dashInst = new THREE.InstancedMesh(dashGeo, matYellowLine, ewDashes.length);
  const dummy = new THREE.Object3D();
  ewDashes.forEach((d, i) => {
    dummy.position.set(d.x, 0.015, d.z);
    dummy.rotation.set(0, d.ry, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    dashInst.setMatrixAt(i, dummy.matrix);
  });
  dashInst.instanceMatrix.needsUpdate = true;
  dashInst.computeBoundingSphere();
  group.add(dashInst);

  // Crosswalk stripes at main intersection + mid-block crossings
  const cwGeo = new THREE.PlaneGeometry(0.45, 2.7);
  cwGeo.rotateX(-Math.PI / 2);
  const cwItems: Array<{ x: number; z: number; ry: number }> = [];
  const addCwX = (cx: number) => {
    for (let z = -4.0; z <= 4.0; z += 1.0) cwItems.push({ x: cx, z, ry: Math.PI / 2 });
  };
  const addCwZ = (cz: number) => {
    for (let x = -3.6; x <= 3.6; x += 0.9) cwItems.push({ x, z: cz, ry: 0 });
  };
  addCwX(-6.6);
  addCwX(6.6);
  addCwX(-25);
  addCwX(26);
  addCwZ(-7.0);
  addCwZ(7.0);
  addCwZ(26);

  const cwInst = new THREE.InstancedMesh(cwGeo, matMarking, cwItems.length);
  cwItems.forEach((c, i) => {
    dummy.position.set(c.x, 0.016, c.z);
    dummy.rotation.set(0, c.ry, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    cwInst.setMatrixAt(i, dummy.matrix);
  });
  cwInst.instanceMatrix.needsUpdate = true;
  cwInst.computeBoundingSphere();
  group.add(cwInst);

  // ---- BUILDING HELPER ----
  const registerBuildingAABB = (
    id: string,
    cx: number,
    cz: number,
    w: number,
    d: number,
    h: number,
    blocksCamera = true
  ) => {
    aabbColliders.push({
      id,
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      height: h,
      blocksCamera,
    });
  };

  const addShopBuilding = (opts: {
    id: string;
    cx: number;
    cz: number;
    w: number;
    d: number;
    h: number;
    bodyMat: THREE.Material;
    faceDir: 'south' | 'north';
    shopTheme: 'cafe' | 'boutique' | 'studio' | 'mart' | 'ramen';
    signTitle: string;
    signSub: string;
    signBg: string;
    signFg: string;
    signAccent?: string;
    awningMat?: THREE.Material;
    locationId?: InteractablePoint['locationId'];
    interactLabel?: string;
    balconies?: boolean;
  }) => {
    const bGroup = new THREE.Group();
    const baseY = 0.08;
    bGroup.position.set(opts.cx, baseY, opts.cz);

    // Main architectural mass
    addBoxMesh(bGroup, opts.w, opts.h, opts.d, opts.bodyMat, 0, opts.h / 2, 0);
    // Roof parapet cap
    addBoxMesh(bGroup, opts.w + 0.36, 0.35, opts.d + 0.36, matRoof, 0, opts.h + 0.175, 0);
    // Subtle dark base plinth
    addBoxMesh(bGroup, opts.w + 0.12, 0.45, opts.d + 0.12, matDarkMetal, 0, 0.225, 0, false, true);

    const fSign = opts.faceDir === 'south' ? 1 : -1;
    const frontZ = fSign * (opts.d / 2);

    // Illuminated shopfront window display
    const shopTex = tex.makeShopWindow(opts.shopTheme);
    const shopMat = new THREE.MeshStandardMaterial({
      map: shopTex,
      emissive: new THREE.Color(opts.shopTheme === 'mart' ? 0xddeeff : 0xffdfad),
      emissiveMap: shopTex,
      emissiveIntensity: opts.shopTheme === 'mart' ? 0.55 : 0.22,
      roughness: 0.25,
      metalness: 0.12,
    });
    shopGlowMats.push(shopMat);
    const winW = Math.max(3.6, opts.w * 0.78);
    const winMesh = addBoxMesh(bGroup, winW, 2.75, 0.14, shopMat, 0, 1.85, frontZ + fSign * 0.05, false, false);
    if (opts.faceDir === 'north') winMesh.rotation.y = Math.PI;

    // Door frame recess accent
    addBoxMesh(bGroup, 1.55, 2.38, 0.24, matDarkMetal, 0, 1.24, frontZ + fSign * 0.12, false, true);
    addBoxMesh(bGroup, 1.28, 2.18, 0.08, matGlass, 0, 1.18, frontZ + fSign * 0.22, false, false);

    // Signboard
    const signTex = tex.makeSign(opts.signTitle, opts.signSub, opts.signBg, opts.signFg, opts.signAccent);
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: signTex,
      emissiveIntensity: opts.shopTheme === 'mart' ? 0.65 : 0.28,
      roughness: 0.4,
    });
    shopGlowMats.push(signMat);
    addBoxMesh(bGroup, opts.w * 0.72, 1.05, 0.22, matDarkMetal, 0, 3.92, frontZ + fSign * 0.22);
    const sFace = new THREE.Mesh(new THREE.PlaneGeometry(opts.w * 0.7, 0.96), signMat);
    sFace.position.set(0, 3.92, frontZ + fSign * 0.34);
    if (opts.faceDir === 'north') sFace.rotation.y = Math.PI;
    bGroup.add(sFace);

    // Awning overhang
    if (opts.awningMat) {
      const aw = addBoxMesh(bGroup, opts.w * 0.88, 0.14, 1.55, opts.awningMat, 0, 3.24, frontZ + fSign * 0.72);
      aw.rotation.x = fSign * 0.24;
    }

    // Upper floor windows
    if (opts.h > 6.5) {
      const floors = Math.floor((opts.h - 4.8) / 3.2);
      for (let f = 0; f < floors; f++) {
        const wy = 6.2 + f * 3.15;
        const winBand = new THREE.Mesh(new THREE.PlaneGeometry(opts.w * 0.84, 2.25), matWindowGrid);
        winBand.position.set(0, wy, frontZ + fSign * 0.04);
        if (opts.faceDir === 'north') winBand.rotation.y = Math.PI;
        bGroup.add(winBand);

        // Optional Korean residential balconies & AC units
        if (opts.balconies) {
          addBoxMesh(bGroup, opts.w * 0.78, 0.14, 0.85, matConcreteWarm, 0, wy - 1.15, frontZ + fSign * 0.42);
          addBoxMesh(bGroup, opts.w * 0.78, 0.95, 0.08, matGlass, 0, wy - 0.6, frontZ + fSign * 0.8);
          addBoxMesh(bGroup, opts.w * 0.8, 0.06, 0.1, matDarkMetal, 0, wy - 0.12, frontZ + fSign * 0.8);
          addBoxMesh(bGroup, 0.68, 0.52, 0.34, makeStandardMat(0xd4d7dc), opts.w * 0.28, wy - 0.78, frontZ + fSign * 0.32);
        }
      }
    }

    // Roof HVAC box
    addBoxMesh(bGroup, 1.8, 0.95, 1.4, matConcreteSlate, -opts.w * 0.2, opts.h + 0.75, 0);

    group.add(bGroup);
    registerBuildingAABB(opts.id, opts.cx, opts.cz, opts.w, opts.d, opts.h, true);

    if (opts.interactLabel) {
      staticInteractables.push({
        id: `door_${opts.id}`,
        kind: 'building',
        label: opts.interactLabel,
        sublabel: opts.signSub,
        x: opts.cx,
        z: opts.cz + fSign * (opts.d / 2 + 1.45),
        interactRadius: 2.8,
        locationId: opts.locationId,
      });
    }
  };

  // ---- 1. NW BLOCK: RESIDENTIAL STREET + HOME LOFT + CAFE BOMNAL ----
  addShopBuilding({
    id: 'cafe_bomnal',
    cx: -12.5,
    cz: -14.2,
    w: 10.4,
    d: 8.6,
    h: 9.2,
    bodyMat: matBrick,
    faceDir: 'south',
    shopTheme: 'cafe',
    signTitle: 'CAFE BOMNAL',
    signSub: '봄날 카페 · Seongsu',
    signBg: '#1F3A30',
    signFg: '#FAF6F0',
    signAccent: '#D8B480',
    awningMat: tex.awningStripeCafe
      ? makeStandardMat(0xffffff, { map: tex.awningStripeCafe, roughness: 0.9 })
      : undefined,
    locationId: 'cafe',
    interactLabel: 'Enter Cafe Bomnal',
  });

  // Outdoor cafe bistro tables & chairs
  [-15.2, -9.8].forEach((tx) => {
    const tGroup = new THREE.Group();
    tGroup.position.set(tx, 0.08, -8.3);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 0.72, 10), matDarkMetal);
    pole.position.y = 0.36;
    pole.castShadow = true;
    tGroup.add(pole);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.06, 18), makeStandardMat(0xf5f1ea));
    top.position.y = 0.72;
    top.castShadow = true;
    top.receiveShadow = true;
    tGroup.add(top);
    [-0.78, 0.78].forEach((cx) => {
      addBoxMesh(tGroup, 0.42, 0.46, 0.42, matWood, cx, 0.23, 0);
      addBoxMesh(tGroup, 0.42, 0.4, 0.06, matWood, cx + Math.sign(cx) * 0.18, 0.6, 0);
    });
    group.add(tGroup);
    circleColliders.push({ id: `cafe_table_${tx}`, x: tx, z: -8.3, radius: 0.62, height: 0.9 });
  });

  // Sidewalk A-frame café menu board
  addBoxMesh(group, 0.55, 0.92, 0.08, matWood, -10.8, 0.54, -8.9);

  // Home Loft (Modern Korean Residential Villa / Officetel)
  addShopBuilding({
    id: 'home_loft',
    cx: -25.0,
    cz: -14.8,
    w: 11.4,
    d: 9.2,
    h: 15.8,
    bodyMat: matConcreteWarm,
    faceDir: 'south',
    shopTheme: 'boutique',
    signTitle: 'HOME LOFT',
    signSub: '성수 레지던스 · 3F',
    signBg: '#1D222B',
    signFg: '#FFFFFF',
    signAccent: '#0A84FF',
    locationId: 'home',
    interactLabel: 'Enter Home Loft',
    balconies: true,
  });

  // Neighbor Residential Villa (West)
  addShopBuilding({
    id: 'res_west',
    cx: -39.2,
    cz: -15.4,
    w: 12.2,
    d: 9.8,
    h: 18.2,
    bodyMat: matConcreteSlate,
    faceDir: 'south',
    shopTheme: 'ramen',
    signTitle: 'SEOUL VILLA',
    signSub: '주거 단지',
    signBg: '#272E3A',
    signFg: '#F4F6FA',
    signAccent: '#6C8CB8',
    balconies: true,
  });

  // ---- 2. NE BLOCK: SHOPPING STREET (BOUTIQUE, PHOTO STUDIO, BAKERY ROW) ----
  addShopBuilding({
    id: 'atelier_boutique',
    cx: 13.5,
    cz: -14.2,
    w: 10.6,
    d: 8.8,
    h: 10.8,
    bodyMat: matTravertine,
    faceDir: 'south',
    shopTheme: 'boutique',
    signTitle: 'ATELIER',
    signSub: '아틀리에 부티크',
    signBg: '#171A21',
    signFg: '#FFFFFF',
    signAccent: '#0A84FF',
    locationId: 'boutique',
    interactLabel: 'Enter Atelier Boutique',
  });

  addShopBuilding({
    id: 'photo_studio',
    cx: 26.5,
    cz: -14.2,
    w: 10.6,
    d: 8.8,
    h: 11.8,
    bodyMat: matConcreteSlate,
    faceDir: 'south',
    shopTheme: 'studio',
    signTitle: 'STARLIGHT',
    signSub: '별빛 사진관 · Studio',
    signBg: '#11151E',
    signFg: '#F4F8FF',
    signAccent: '#0A84FF',
    locationId: 'photo_studio',
    interactLabel: 'Enter Starlight Studio',
  });

  addShopBuilding({
    id: 'bakery_row',
    cx: 39.8,
    cz: -14.4,
    w: 11.4,
    d: 8.8,
    h: 9.8,
    bodyMat: matBrick,
    faceDir: 'south',
    shopTheme: 'ramen',
    signTitle: 'SEONGSU BAKERY',
    signSub: '베이커리 · 라멘',
    signBg: '#1E2D45',
    signFg: '#F8F4EC',
    signAccent: '#E2B86B',
    awningMat: makeStandardMat(0xffffff, { map: tex.awningStripeBakery, roughness: 0.9 }),
    locationId: 'cafe',
    interactLabel: 'Visit Bakery & Café',
  });

  // ---- 3. SW BLOCK: CONVENIENCE STORE + RESTAURANT + APARTMENT ----
  addShopBuilding({
    id: 'onmart_24',
    cx: -13.5,
    cz: 13.8,
    w: 11.0,
    d: 8.6,
    h: 6.4,
    bodyMat: matConcreteWarm,
    faceDir: 'north',
    shopTheme: 'mart',
    signTitle: 'ON-MART 24',
    signSub: '온마트 · Open 24h',
    signBg: '#0A84FF',
    signFg: '#FFFFFF',
    signAccent: '#34C759',
    locationId: 'boutique',
    interactLabel: 'Visit ON-MART 24',
  });

  // Convenience store outdoor parasol table
  const paraGroup = new THREE.Group();
  paraGroup.position.set(-18.2, 0.08, 8.1);
  const paraPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.35, 10), matDarkMetal);
  paraPole.position.y = 1.18;
  paraGroup.add(paraPole);
  const paraTop = new THREE.Mesh(
    new THREE.ConeGeometry(1.45, 0.45, 8),
    makeStandardMat(0x0a84ff, { roughness: 0.68 })
  );
  paraTop.position.y = 2.42;
  paraTop.castShadow = true;
  paraGroup.add(paraTop);
  const pTable = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 0.65, 0.07, 16),
    makeStandardMat(0xf4f6f9)
  );
  pTable.position.y = 0.72;
  pTable.castShadow = true;
  paraGroup.add(pTable);
  group.add(paraGroup);
  circleColliders.push({ id: 'mart_parasol', x: -18.2, z: 8.1, radius: 0.72, height: 2.5 });

  addShopBuilding({
    id: 'ramen_house',
    cx: -26.8,
    cz: 14.0,
    w: 11.2,
    d: 8.8,
    h: 9.6,
    bodyMat: matConcreteWarm,
    faceDir: 'north',
    shopTheme: 'ramen',
    signTitle: 'HARU RAMEN',
    signSub: '하루 라멘 · Bistro',
    signBg: '#232024',
    signFg: '#FAF4EB',
    signAccent: '#E09F5A',
    awningMat: makeStandardMat(0xffffff, { map: tex.awningStripeCafe, roughness: 0.9 }),
    locationId: 'cafe',
    interactLabel: 'Dine at Haru Ramen',
  });

  // SW Residential Tower
  addShopBuilding({
    id: 'res_south',
    cx: -22,
    cz: 31,
    w: 16,
    d: 10.5,
    h: 21,
    bodyMat: matTravertine,
    faceDir: 'north',
    shopTheme: 'boutique',
    signTitle: 'FOREST HEIGHTS',
    signSub: '성수 아파트',
    signBg: '#1F2430',
    signFg: '#FFFFFF',
    signAccent: '#0A84FF',
    balconies: true,
  });

  // ---- 4. SE BLOCK: CENTRAL PLAZA, FOUNTAIN, PERGOLA ----
  const plazaSlab = addBoxMesh(group, 19.6, 0.03, 18.0, matPlaza, 15.6, 0.095, 14.8, false, true);
  plazaSlab.receiveShadow = true;

  // Tiered Bronze & Limestone Water Fountain
  const fountainGroup = new THREE.Group();
  fountainGroup.position.set(FOUNTAIN_POS.x, 0.11, FOUNTAIN_POS.y);
  const fBase = new THREE.Mesh(
    new THREE.CylinderGeometry(2.65, 2.85, 0.56, 28),
    matTravertine
  );
  fBase.position.y = 0.28;
  fBase.castShadow = true;
  fBase.receiveShadow = true;
  fountainGroup.add(fBase);

  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x3b8ec4,
    roughness: 0.12,
    metalness: 0.35,
    transparent: true,
    opacity: 0.88,
  });
  const waterDisk = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, 0.06, 28), waterMat);
  waterDisk.position.y = 0.53;
  fountainGroup.add(waterDisk);

  const waterRippleMat = new THREE.MeshBasicMaterial({
    color: 0xdff2ff,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
  });
  const waterRipple = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 28), waterRippleMat);
  waterRipple.rotation.x = -Math.PI / 2;
  waterRipple.position.y = 0.57;
  fountainGroup.add(waterRipple);

  const fCol = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.48, 1.85, 16), matBronze);
  fCol.position.y = 1.2;
  fCol.castShadow = true;
  fountainGroup.add(fCol);
  const fBowl = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.4, 0.36, 20), matBronze);
  fBowl.position.y = 1.9;
  fBowl.castShadow = true;
  fountainGroup.add(fBowl);
  group.add(fountainGroup);
  circleColliders.push({
    id: 'plaza_fountain',
    x: FOUNTAIN_POS.x,
    z: FOUNTAIN_POS.y,
    radius: 2.85,
    height: 2.2,
  });

  // Architectural Timber Pergola in Plaza
  const pergGroup = new THREE.Group();
  pergGroup.position.set(16.0, 0.11, 21.8);
  [
    [-3.1, -1.6],
    [3.1, -1.6],
    [-3.1, 1.6],
    [3.1, 1.6],
  ].forEach(([px, pz]) => {
    addBoxMesh(pergGroup, 0.24, 3.2, 0.24, matDarkMetal, px, 1.6, pz);
    aabbColliders.push({
      id: `perg_post_${px}_${pz}`,
      minX: 16 + px - 0.18,
      maxX: 16 + px + 0.18,
      minZ: 21.8 + pz - 0.18,
      maxZ: 21.8 + pz + 0.18,
      height: 3.2,
      blocksCamera: false,
    });
  });
  addBoxMesh(pergGroup, 6.8, 0.18, 0.22, matWood, 0, 3.25, -1.6);
  addBoxMesh(pergGroup, 6.8, 0.18, 0.22, matWood, 0, 3.25, 1.6);
  for (let i = -3.0; i <= 3.0; i += 0.75) {
    addBoxMesh(pergGroup, 0.14, 0.16, 3.8, matWood, i, 3.4, 0);
  }
  group.add(pergGroup);

  // ---- 5. SEOUL METRO STATION EXTERIOR (LINE 2) ----
  const metroGroup = new THREE.Group();
  metroGroup.position.set(13.5, 0.08, 31.8);
  // Tiled entrance apron
  addBoxMesh(metroGroup, 12.2, 0.04, 8.6, matPlaza, 0, 0.02, -0.4, false, true);
  // Back headwall + glass-steel escalator canopy
  addBoxMesh(metroGroup, 7.6, 3.2, 0.45, matDarkMetal, 0, 1.6, 3.1);
  addBoxMesh(metroGroup, 0.28, 3.2, 6.6, matDarkMetal, -3.7, 1.6, -0.1);
  addBoxMesh(metroGroup, 0.28, 3.2, 6.6, matDarkMetal, 3.7, 1.6, -0.1);
  addBoxMesh(metroGroup, 7.8, 0.24, 7.2, matDarkMetal, 0, 3.28, -0.1);
  addBoxMesh(metroGroup, 7.2, 0.08, 6.6, matGlass, 0, 3.32, -0.1, false, false);
  // Line 2 Green header fascia
  addBoxMesh(metroGroup, 7.85, 0.62, 0.36, matMetroGreen, 0, 3.55, -3.5);
  const metroSignTex = tex.makeSign('SEONGSU STN · 2', '성수역 · Seoul Metro', '#00A84D', '#FFFFFF', '#FFFFFF');
  const metroSignMat = new THREE.MeshStandardMaterial({
    map: metroSignTex,
    emissive: new THREE.Color(0x00c85e),
    emissiveMap: metroSignTex,
    emissiveIntensity: 0.35,
    roughness: 0.35,
  });
  shopGlowMats.push(metroSignMat);
  const mSignPlane = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 0.96), metroSignMat);
  mSignPlane.position.set(0, 3.58, -3.7);
  mSignPlane.rotation.y = Math.PI;
  metroGroup.add(mSignPlane);
  // Escalator descending stair illusion inside canopy
  addBoxMesh(metroGroup, 6.4, 0.14, 5.2, makeStandardMat(0x2a2f36), 0, 0.07, 0.4, false, true);
  // Tall Line 2 pylon totem
  addBoxMesh(metroGroup, 0.9, 4.4, 0.35, matDarkMetal, -4.9, 2.2, -3.4);
  addBoxMesh(metroGroup, 0.8, 0.8, 0.4, matMetroGreen, -4.9, 4.0, -3.4);
  group.add(metroGroup);

  registerBuildingAABB('metro_shell_back', 13.5, 34.9, 7.8, 0.7, 3.6);
  registerBuildingAABB('metro_shell_l', 9.8, 31.7, 0.5, 6.6, 3.6);
  registerBuildingAABB('metro_shell_r', 17.2, 31.7, 0.5, 6.6, 3.6);
  staticInteractables.push({
    id: 'transit_metro',
    kind: 'transit',
    label: 'Seoul Metro Station',
    sublabel: 'Fast Travel across Seoul',
    x: 13.5,
    z: 27.6,
    interactRadius: 3.1,
    locationId: 'metro',
  });

  // ---- 6. BUS STOP & ORANGE TAXI STAND ----
  const taxiShelter = new THREE.Group();
  taxiShelter.position.set(8.2, 0.08, -6.1);
  addBoxMesh(taxiShelter, 3.6, 0.14, 1.35, matDarkMetal, 0, 2.45, 0);
  addBoxMesh(taxiShelter, 3.4, 2.4, 0.08, matGlass, 0, 1.2, -0.58, false, false);
  addBoxMesh(taxiShelter, 0.12, 2.45, 0.12, matDarkMetal, -1.68, 1.22, -0.55);
  addBoxMesh(taxiShelter, 0.12, 2.45, 0.12, matDarkMetal, 1.68, 1.22, -0.55);
  addBoxMesh(taxiShelter, 2.6, 0.09, 0.44, matWood, 0, 0.46, -0.25);
  addBoxMesh(taxiShelter, 0.5, 1.3, 0.12, matEnmmoeBlue, 2.1, 1.75, 0);
  group.add(taxiShelter);
  registerBuildingAABB('taxi_shelter', 8.2, -6.68, 3.6, 0.35, 2.5, false);
  staticInteractables.push({
    id: 'transit_taxi',
    kind: 'transit',
    label: 'Taxi Stand',
    sublabel: 'Quick ride & time skip',
    x: 8.2,
    z: -5.3,
    interactRadius: 2.8,
    locationId: 'taxi',
  });

  // ---- 7. CHERRY FOUNTAIN PARK ----
  const parkLawn = addBoxMesh(group, 21.5, 0.03, 27.0, matGrass, 36.8, 0.095, 21.8, false, true);
  parkLawn.receiveShadow = true;
  // Curved/cross stone park walking paths
  addBoxMesh(group, 20.5, 0.04, 2.6, matPlaza, 36.6, 0.105, 16.5, false, true);
  addBoxMesh(group, 2.6, 0.04, 25.0, matPlaza, 33.8, 0.105, 21.8, false, true);
  addBoxMesh(group, 14.0, 0.04, 2.2, matPlaza, 36.5, 0.105, 27.5, false, true);

  // ---- 8. INSTANCED TREES (Cherry Blossom & Spring Seoul Green) ----
  const treePositions: Array<{ x: number; z: number; scale: number; isBlossom: boolean }> = [
    // Park grove
    { x: 29.0, z: 10.6, scale: 1.05, isBlossom: true },
    { x: 37.5, z: 10.2, scale: 1.15, isBlossom: false },
    { x: 43.2, z: 11.4, scale: 1.0, isBlossom: true },
    { x: 29.5, z: 21.0, scale: 1.12, isBlossom: false },
    { x: 40.5, z: 20.5, scale: 1.2, isBlossom: true },
    { x: 44.6, z: 23.8, scale: 0.96, isBlossom: false },
    { x: 29.6, z: 31.2, scale: 1.08, isBlossom: true },
    { x: 39.2, z: 31.8, scale: 1.18, isBlossom: false },
    { x: 44.2, z: 32.0, scale: 1.02, isBlossom: true },
    // Boulevard street trees
    { x: -19.2, z: -6.4, scale: 0.85, isBlossom: false },
    { x: -32.2, z: -6.4, scale: 0.9, isBlossom: true },
    { x: 20.2, z: -6.4, scale: 0.85, isBlossom: false },
    { x: 33.4, z: -6.4, scale: 0.92, isBlossom: true },
    { x: -6.6, z: 12.2, scale: 0.86, isBlossom: false },
    { x: -6.6, z: 22.8, scale: 0.92, isBlossom: true },
    { x: 21.5, z: 8.0, scale: 0.86, isBlossom: true },
    { x: 24.4, z: 24.8, scale: 0.96, isBlossom: false },
    // Outer district edge framing trees
    { x: -46, z: -8, scale: 1.25, isBlossom: false },
    { x: -46, z: 16, scale: 1.3, isBlossom: true },
    { x: 48, z: -8, scale: 1.25, isBlossom: false },
    { x: 48, z: 18, scale: 1.32, isBlossom: true },
    { x: 0, z: -38, scale: 1.28, isBlossom: false },
    { x: -14, z: -36, scale: 1.22, isBlossom: true },
    { x: 18, z: -36, scale: 1.3, isBlossom: false },
  ];

  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 2.5, 8);
  const trunkMat = makeStandardMat(0x5c4738, { roughness: 0.92 });
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
  trunkInst.castShadow = options.shadowsEnabled;
  trunkInst.receiveShadow = true;

  const greenCanopyGeo = new THREE.IcosahedronGeometry(1.55, 1);
  const greenCanopyMat = makeStandardMat(0x649658, { roughness: 0.88 });
  const blossomCanopyMat = makeStandardMat(0xf4cad4, { roughness: 0.84 });

  const greenTrees = treePositions.filter((t) => !t.isBlossom);
  const blossomTrees = treePositions.filter((t) => t.isBlossom);

  const greenInst = new THREE.InstancedMesh(greenCanopyGeo, greenCanopyMat, greenTrees.length * 2);
  greenInst.castShadow = options.shadowsEnabled;
  const blossomInst = new THREE.InstancedMesh(greenCanopyGeo, blossomCanopyMat, blossomTrees.length * 2);
  blossomInst.castShadow = options.shadowsEnabled;

  let gi = 0;
  let bi = 0;
  const tint = new THREE.Color();
  treePositions.forEach((t, idx) => {
    const baseY = 0.08;
    dummy.position.set(t.x, baseY + 1.25 * t.scale, t.z);
    dummy.rotation.set(0, idx * 0.7, 0);
    dummy.scale.set(t.scale, t.scale, t.scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    if (t.isBlossom) {
      dummy.position.set(t.x, baseY + 3.05 * t.scale, t.z);
      dummy.scale.set(1.12 * t.scale, 0.82 * t.scale, 1.08 * t.scale);
      dummy.updateMatrix();
      blossomInst.setMatrixAt(bi, dummy.matrix);
      tint.setHSL(0.96 + (idx % 3) * 0.01, 0.62, 0.84 - (idx % 2) * 0.05);
      blossomInst.setColorAt(bi, tint);
      bi++;

      dummy.position.set(t.x + 0.65 * t.scale, baseY + 2.65 * t.scale, t.z - 0.35 * t.scale);
      dummy.scale.set(0.75 * t.scale, 0.62 * t.scale, 0.75 * t.scale);
      dummy.updateMatrix();
      blossomInst.setMatrixAt(bi, dummy.matrix);
      blossomInst.setColorAt(bi, tint);
      bi++;
    } else {
      dummy.position.set(t.x, baseY + 3.1 * t.scale, t.z);
      dummy.scale.set(1.15 * t.scale, 0.88 * t.scale, 1.1 * t.scale);
      dummy.updateMatrix();
      greenInst.setMatrixAt(gi, dummy.matrix);
      tint.setHSL(0.28 + (idx % 3) * 0.02, 0.34, 0.48 + (idx % 2) * 0.06);
      greenInst.setColorAt(gi, tint);
      gi++;

      dummy.position.set(t.x - 0.65 * t.scale, baseY + 2.75 * t.scale, t.z + 0.42 * t.scale);
      dummy.scale.set(0.76 * t.scale, 0.65 * t.scale, 0.76 * t.scale);
      dummy.updateMatrix();
      greenInst.setMatrixAt(gi, dummy.matrix);
      greenInst.setColorAt(gi, tint);
      gi++;
    }

    circleColliders.push({
      id: `tree_${idx}`,
      x: t.x,
      z: t.z,
      radius: 0.34 * t.scale,
      height: 3.8 * t.scale,
      blocksCamera: false,
    });
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  greenInst.instanceMatrix.needsUpdate = true;
  if (greenInst.instanceColor) greenInst.instanceColor.needsUpdate = true;
  greenInst.computeBoundingSphere();
  blossomInst.instanceMatrix.needsUpdate = true;
  if (blossomInst.instanceColor) blossomInst.instanceColor.needsUpdate = true;
  blossomInst.computeBoundingSphere();
  group.add(trunkInst, greenInst, blossomInst);

  // ---- 9. INTERACTABLE PARK & PLAZA BENCHES ----
  const benchDefs = [
    { id: 'bench_plaza_1', x: 11.4, z: 15.5, yaw: Math.PI / 2 },
    { id: 'bench_plaza_2', x: 20.6, z: 15.5, yaw: -Math.PI / 2 },
    { id: 'bench_park_1', x: 31.8, z: 18.6, yaw: 0 },
    { id: 'bench_park_2', x: 36.8, z: 14.8, yaw: Math.PI },
    { id: 'bench_park_3', x: 36.4, z: 25.8, yaw: 0 },
  ];
  benchDefs.forEach((b) => {
    const bg = new THREE.Group();
    bg.position.set(b.x, 0.1, b.z);
    bg.rotation.y = b.yaw;
    addBoxMesh(bg, 1.85, 0.08, 0.56, matWood, 0, 0.44, 0);
    addBoxMesh(bg, 1.85, 0.44, 0.08, matWood, 0, 0.72, -0.24);
    addBoxMesh(bg, 0.1, 0.42, 0.48, matDarkMetal, -0.78, 0.21, 0);
    addBoxMesh(bg, 0.1, 0.42, 0.48, matDarkMetal, 0.78, 0.21, 0);
    group.add(bg);
    staticInteractables.push({
      id: b.id,
      kind: 'bench',
      label: 'Sit on Bench',
      sublabel: 'Take a break',
      x: b.x,
      z: b.z,
      interactRadius: 2.1,
      seatY: 0.18,
      seatYaw: b.yaw,
    });
  });

  // ---- 10. STREETLIGHTS & TRAFFIC LIGHTS ----
  const lampPositions: Array<[number, number]> = [
    [-16, -5.8],
    [-6.2, -5.8],
    [16, -5.8],
    [28, -5.8],
    [-16, 5.8],
    [6.2, 16.0],
    [23.5, 11.2],
    [29.5, 16.2],
    [38.5, 16.2],
    [34.2, 26.2],
    [13.5, 25.4],
  ];
  const poleGeo = new THREE.CylinderGeometry(0.07, 0.11, 5.2, 8);
  const poleInst = new THREE.InstancedMesh(poleGeo, matDarkMetal, lampPositions.length);
  const bulbGeo = new THREE.SphereGeometry(0.24, 10, 10);
  const bulbInst = new THREE.InstancedMesh(bulbGeo, matLampBulb, lampPositions.length);
  lampPositions.forEach(([lx, lz], idx) => {
    dummy.position.set(lx, 2.68, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(lx, 5.38, lz);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(idx, dummy.matrix);
    circleColliders.push({ id: `lamp_${idx}`, x: lx, z: lz, radius: 0.18, height: 5.4, blocksCamera: false });
  });
  poleInst.instanceMatrix.needsUpdate = true;
  poleInst.computeBoundingSphere();
  bulbInst.instanceMatrix.needsUpdate = true;
  bulbInst.computeBoundingSphere();
  group.add(poleInst, bulbInst);

  // Cycling Intersection Traffic Lights
  const trafficLight: TrafficLightGroup = {
    ewRed: new THREE.MeshBasicMaterial({ color: 0x331111 }),
    ewAmber: new THREE.MeshBasicMaterial({ color: 0x332811 }),
    ewGreen: new THREE.MeshBasicMaterial({ color: 0x22dd66 }),
    nsRed: new THREE.MeshBasicMaterial({ color: 0xff3b30 }),
    nsAmber: new THREE.MeshBasicMaterial({ color: 0x332811 }),
    nsGreen: new THREE.MeshBasicMaterial({ color: 0x113322 }),
  };
  const addTrafficPost = (x: number, z: number, facingEw: boolean) => {
    const tg = new THREE.Group();
    tg.position.set(x, 0.08, z);
    addBoxMesh(tg, 0.14, 4.4, 0.14, matDarkMetal, 0, 2.2, 0);
    addBoxMesh(tg, 0.36, 1.05, 0.36, matDarkMetal, 0, 4.15, 0);
    const mats = facingEw
      ? [trafficLight.ewRed, trafficLight.ewAmber, trafficLight.ewGreen]
      : [trafficLight.nsRed, trafficLight.nsAmber, trafficLight.nsGreen];
    mats.forEach((m, i) => {
      const s = new THREE.Mesh(new THREE.CircleGeometry(0.11, 10), m);
      s.position.set(0, 4.45 - i * 0.3, facingEw ? 0.19 : -0.19);
      if (!facingEw) s.rotation.y = Math.PI;
      tg.add(s);
    });
    group.add(tg);
  };
  addTrafficPost(-5.3, -5.8, true);
  addTrafficPost(5.3, 5.8, true);
  addTrafficPost(-5.3, 5.8, false);
  addTrafficPost(5.3, -5.8, false);

  // ---- 11. DISTANT SEOUL SKYLINE SILHOUETTES (NO VOID HORIZON) ----
  const skylineCount = 38;
  const skyGeo = new THREE.BoxGeometry(1, 1, 1);
  const skyMat = makeStandardMat(0x6d7d92, { roughness: 0.92, metalness: 0.06 });
  const skyInst = new THREE.InstancedMesh(skyGeo, skyMat, skylineCount);
  for (let i = 0; i < skylineCount; i++) {
    const ang = (i / skylineCount) * Math.PI * 2;
    const dist = 76 + (i % 4) * 11;
    const tw = 9 + (i % 5) * 3.4;
    const td = 8 + (i % 3) * 3.2;
    const th = 22 + ((i * 17) % 44);
    dummy.position.set(Math.cos(ang) * dist, th / 2 - 0.1, Math.sin(ang) * dist);
    dummy.rotation.set(0, ang, 0);
    dummy.scale.set(tw, th, td);
    dummy.updateMatrix();
    skyInst.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.59 + (i % 3) * 0.015, 0.14, 0.44 + (i % 4) * 0.06);
    skyInst.setColorAt(i, tint);
  }
  skyInst.instanceMatrix.needsUpdate = true;
  if (skyInst.instanceColor) skyInst.instanceColor.needsUpdate = true;
  skyInst.computeBoundingSphere();
  group.add(skyInst);

  // ---- 12. MOVING VEHICLES (Composite Seoul Sedans & Classic Orange Taxis) ----
  const vehicles: TrafficVehicle[] = [];
  const makeCar = (
    colorHex: number,
    isTaxi: boolean,
    axis: 'x' | 'z',
    dir: 1 | -1,
    laneCoord: number,
    startCoord: number,
    speed: number
  ) => {
    const cg = new THREE.Group();
    const paint = makeStandardMat(colorHex, { roughness: 0.28, metalness: 0.45 });
    const cabinMat = makeStandardMat(0x202836, { roughness: 0.14, metalness: 0.72 });
    const tireMat = makeStandardMat(0x181a1e, { roughness: 0.88 });
    const rimMat = makeStandardMat(0xd5dae0, { roughness: 0.3, metalness: 0.78 });
    const hlMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xfff1c9),
      emissiveIntensity: 0.2,
    });
    const tlMat = new THREE.MeshStandardMaterial({
      color: 0xcc2222,
      emissive: new THREE.Color(0xff2a2a),
      emissiveIntensity: 0.25,
    });
    lampBulbMats.push(hlMat);

    // Lower body + upper greenhouse
    addBoxMesh(cg, 1.9, 0.62, 4.15, paint, 0, 0.6, 0);
    addBoxMesh(cg, 1.66, 0.56, 2.25, cabinMat, 0, 1.15, -0.15);
    addBoxMesh(cg, 1.68, 0.08, 2.05, paint, 0, 1.44, -0.15);
    if (isTaxi) {
      addBoxMesh(cg, 0.62, 0.22, 0.28, hlMat, 0, 1.56, -0.1);
    }

    // Headlights & Taillights
    [-0.64, 0.64].forEach((hx) => {
      addBoxMesh(cg, 0.36, 0.18, 0.08, hlMat, hx, 0.68, 2.09, false, false);
      addBoxMesh(cg, 0.42, 0.16, 0.08, tlMat, hx, 0.72, -2.09, false, false);
    });

    const wheels: THREE.Mesh[] = [];
    [
      [-0.96, 1.28],
      [0.96, 1.28],
      [-0.96, -1.28],
      [0.96, -1.28],
    ].forEach(([wx, wz]) => {
      const wMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14), tireMat);
      wMesh.rotation.z = Math.PI / 2;
      wMesh.position.set(wx, 0.34, wz);
      cg.add(wMesh);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.25, 10), rimMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(wx, 0.34, wz);
      cg.add(hub);
      wheels.push(wMesh);
    });

    if (axis === 'x') {
      cg.position.set(startCoord, 0, laneCoord);
      cg.rotation.y = dir === 1 ? Math.PI / 2 : -Math.PI / 2;
    } else {
      cg.position.set(laneCoord, 0, startCoord);
      cg.rotation.y = dir === 1 ? 0 : Math.PI;
    }

    group.add(cg);
    vehicles.push({
      group: cg,
      axis,
      dir,
      laneCoord,
      minBound: -58,
      maxBound: 58,
      speed,
      baseSpeed: speed,
      headlightMat: hlMat,
      tailMat: tlMat,
      wheels,
    });
  };

  makeCar(0xe86c2c, true, 'x', 1, 2.35, -34, 7.6); // Orange Seoul Taxi E-bound
  makeCar(0xf0f2f5, false, 'x', -1, -2.35, 32, 8.2); // White sedan W-bound
  makeCar(0x283448, false, 'x', 1, 2.35, 14, 7.2); // Navy sedan E-bound
  makeCar(0xd9e0e8, false, 'z', 1, -2.15, -30, 6.8); // Silver sedan S-bound
  makeCar(0xe86c2c, true, 'z', -1, 2.15, 28, 7.4); // Orange Taxi N-bound

  // ---- 13. SCHEDULED NPC ACTORS (Lightweight stand-in rigs for mobile crowds) ----
  const npcActors: NpcRuntimeActor[] = [];
  NPC_WORLD_SPECS.forEach((spec, idx) => {
    const ng = new THREE.Group();
    const s = spec.heightMeters / 1.72;
    const matSkin = makeStandardMat(spec.skinColor, { roughness: 0.65 });
    const matBody = makeStandardMat(spec.bodyColor, { roughness: 0.8 });
    const matLeg = makeStandardMat(spec.legColor, { roughness: 0.84 });
    const matHair = makeStandardMat(spec.hairColor, { roughness: 0.72 });

    // Legs (pivoted at hip)
    const legGeo = new THREE.BoxGeometry(0.14 * s, 0.72 * s, 0.16 * s);
    legGeo.translate(0, -0.36 * s, 0);
    const leftLeg = new THREE.Mesh(legGeo, matLeg);
    leftLeg.position.set(-0.1 * s, 0.76 * s, 0);
    leftLeg.castShadow = options.shadowsEnabled;
    const rightLeg = new THREE.Mesh(legGeo, matLeg);
    rightLeg.position.set(0.1 * s, 0.76 * s, 0);
    rightLeg.castShadow = options.shadowsEnabled;

    // Torso
    const torso = addBoxMesh(ng, 0.42 * s, 0.56 * s, 0.24 * s, matBody, 0, 1.04 * s, 0, options.shadowsEnabled);
    torso.castShadow = options.shadowsEnabled;

    // Arms (pivoted at shoulder)
    const armGeo = new THREE.BoxGeometry(0.11 * s, 0.54 * s, 0.12 * s);
    armGeo.translate(0, -0.27 * s, 0);
    const leftArm = new THREE.Mesh(armGeo, matBody);
    leftArm.position.set(-0.27 * s, 1.28 * s, 0);
    const rightArm = new THREE.Mesh(armGeo, matBody);
    rightArm.position.set(0.27 * s, 1.28 * s, 0);

    // Head + hair cap
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.135 * s, 14, 12), matSkin);
    head.position.set(0, 1.49 * s, 0);
    head.castShadow = options.shadowsEnabled;
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.143 * s, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), matHair);
    hair.position.set(0, 1.51 * s, -0.015 * s);

    // Subtle grounded contact shadow
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.75 * s, 0.58 * s),
      new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, opacity: 0.34, depthWrite: false })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.012;

    ng.add(leftLeg, rightLeg, leftArm, rightArm, head, hair, shadowPlane);
    const startWp = spec.schedule.morning;
    const pos = new THREE.Vector3(startWp.x, groundHeightAt(startWp.x, startWp.z), startWp.z);
    ng.position.copy(pos);
    ng.rotation.y = startWp.yaw;
    group.add(ng);

    npcActors.push({
      spec,
      group: ng,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      pos,
      yaw: startWp.yaw,
      phase: idx * 1.3,
      toTarget: true,
      lastTimeOfDay: 'morning',
    });
  });

  // ---- COLLISION & CAMERA CLAMP ----
  const resolvePlayerCollision = (inX: number, inZ: number, radius: number) => {
    let x = Math.max(-WORLD_BOUND_RADIUS, Math.min(WORLD_BOUND_RADIUS, inX));
    let z = Math.max(-WORLD_BOUND_RADIUS, Math.min(WORLD_BOUND_RADIUS, inZ));

    // Circle vs AABB sliding push-out (2 iterations for corners)
    for (let iter = 0; iter < 2; iter++) {
      for (const box of aabbColliders) {
        const closestX = Math.max(box.minX, Math.min(x, box.maxX));
        const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
        const dx = x - closestX;
        const dz = z - closestZ;
        const dSq = dx * dx + dz * dz;
        if (dSq < radius * radius) {
          if (dSq > 1e-6) {
            const dist = Math.sqrt(dSq);
            const push = radius - dist;
            x += (dx / dist) * push;
            z += (dz / dist) * push;
          } else {
            // Inside box fallback: push out closest edge
            const dl = Math.abs(x - box.minX);
            const dr = Math.abs(box.maxX - x);
            const dt = Math.abs(z - box.minZ);
            const db = Math.abs(box.maxZ - z);
            const m = Math.min(dl, dr, dt, db);
            if (m === dl) x = box.minX - radius;
            else if (m === dr) x = box.maxX + radius;
            else if (m === dt) z = box.minZ - radius;
            else z = box.maxZ + radius;
          }
        }
      }
      for (const c of circleColliders) {
        const dx = x - c.x;
        const dz = z - c.z;
        const minD = radius + c.radius;
        const dSq = dx * dx + dz * dz;
        if (dSq < minD * minD && dSq > 1e-6) {
          const dist = Math.sqrt(dSq);
          const push = minD - dist;
          x += (dx / dist) * push;
          z += (dz / dist) * push;
        }
      }
    }
    return { x, z };
  };

  // Segment-AABB slab intersection to prevent camera clipping inside buildings
  const clampCameraCollision = (
    target: THREE.Vector3,
    desiredCam: THREE.Vector3,
    outCam: THREE.Vector3
  ) => {
    const dirX = desiredCam.x - target.x;
    const dirY = desiredCam.y - target.y;
    const dirZ = desiredCam.z - target.z;
    let bestT = 1.0;

    for (const box of aabbColliders) {
      if (box.blocksCamera === false) continue;
      let tmin = 0.0;
      let tmax = bestT;
      const pad = 0.35;
      const minX = box.minX - pad;
      const maxX = box.maxX + pad;
      const minZ = box.minZ - pad;
      const maxZ = box.maxZ + pad;

      if (Math.abs(dirX) < 1e-6) {
        if (target.x < minX || target.x > maxX) continue;
      } else {
        const inv = 1 / dirX;
        let t1 = (minX - target.x) * inv;
        let t2 = (maxX - target.x) * inv;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) continue;
      }

      if (Math.abs(dirZ) < 1e-6) {
        if (target.z < minZ || target.z > maxZ) continue;
      } else {
        const inv = 1 / dirZ;
        let t1 = (minZ - target.z) * inv;
        let t2 = (maxZ - target.z) * inv;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) continue;
      }

      // Check vertical overlap at entry point
      const hitY = target.y + dirY * tmin;
      if (hitY < box.height + 0.3 && tmin > 0.08 && tmin < bestT) {
        bestT = Math.max(0.18, tmin - 0.04);
      }
    }

    outCam.set(
      target.x + dirX * bestT,
      Math.max(groundHeightAt(target.x + dirX * bestT, target.z + dirZ * bestT) + 0.45, target.y + dirY * bestT),
      target.z + dirZ * bestT
    );
  };

  // ---- TIME OF DAY & SKY INTERPOLATION ----
  const setWorldTime = (minutes: number, scene: THREE.Scene): WorldTimeSnapshot => {
    const snap = computeWorldTimeSnapshot(minutes);
    const hour = snap.minutes / 60;

    // Sun arc from East (06:00) through high South (13:00) to West (19:30)
    const dayArc = THREE.MathUtils.clamp((hour - 5.5) / 14.0, 0, 1);
    const elevAngle = Math.sin(dayArc * Math.PI);
    const sunAz = (dayArc - 0.5) * Math.PI * 0.9;
    sunDirScratch.set(
      Math.sin(sunAz) * 28,
      Math.max(6, elevAngle * 34),
      18 - elevAngle * 8
    );

    if (snap.phase === 'morning') {
      skyColorScratch.setHex(0xcbe2f8);
      fogColorScratch.setHex(0xd4e5f5);
      sunLight.color.setHex(0xfff0d8);
      sunLight.intensity = 2.05;
      hemiLight.color.setHex(0xdbeaff);
      hemiLight.groundColor.setHex(0x7c7872);
      hemiLight.intensity = 1.0;
      fillLight.intensity = 0.52;
    } else if (snap.phase === 'afternoon') {
      skyColorScratch.setHex(0x9bc9f2);
      fogColorScratch.setHex(0xc2dbf0);
      sunLight.color.setHex(0xfffaf2);
      sunLight.intensity = 2.35;
      hemiLight.color.setHex(0xd9ecff);
      hemiLight.groundColor.setHex(0x7d7a72);
      hemiLight.intensity = 1.06;
      fillLight.intensity = 0.58;
    } else if (snap.phase === 'evening') {
      skyColorScratch.setHex(0xe8ad8a).lerp(new THREE.Color(0x4a5580), Math.max(0, (hour - 18.0) / 2));
      fogColorScratch.copy(skyColorScratch).lerp(new THREE.Color(0x706c85), 0.25);
      sunLight.color.setHex(0xffc38c);
      sunLight.intensity = 1.65 - snap.lampFactor * 0.55;
      hemiLight.color.setHex(0xbcc0e8);
      hemiLight.groundColor.setHex(0x474152);
      hemiLight.intensity = 0.85;
      fillLight.intensity = 0.42;
    } else {
      skyColorScratch.setHex(0x18243a);
      fogColorScratch.setHex(0x1e2c44);
      sunLight.color.setHex(0x9cbcf2);
      sunLight.intensity = 0.85;
      hemiLight.color.setHex(0x4d638c);
      hemiLight.groundColor.setHex(0x232733);
      hemiLight.intensity = 0.72;
      fillLight.intensity = 0.35;
    }

    scene.background = skyColorScratch.clone();
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(fogColorScratch);
      scene.fog.density = snap.isNight ? 0.011 : 0.0082;
    } else {
      scene.fog = new THREE.FogExp2(fogColorScratch.getHex(), snap.isNight ? 0.011 : 0.0082);
    }

    // Ramp emissive glow for streetlights, apartment windows & shops
    lampBulbMats.forEach((m) => {
      m.emissiveIntensity = 0.12 + snap.lampFactor * 1.45;
    });
    windowEmissiveMats.forEach((m) => {
      m.emissiveIntensity = snap.lampFactor * 1.05;
    });
    shopGlowMats.forEach((m) => {
      m.emissiveIntensity = 0.18 + snap.lampFactor * 0.62;
    });

    return snap;
  };

  const updateShadowFocus = (x: number, z: number) => {
    sunLight.target.position.set(x, 0, z);
    sunLight.position.set(x + sunDirScratch.x, sunDirScratch.y, z + sunDirScratch.z);
  };

  const getZoneAt = (x: number, z: number): WorldZoneDef => {
    for (let i = DISTRICT_ZONES.length - 1; i >= 1; i--) {
      const zn = DISTRICT_ZONES[i];
      if (x >= zn.minX && x <= zn.maxX && z >= zn.minZ && z <= zn.maxZ) return zn;
    }
    return DISTRICT_ZONES[0];
  };

  // ---- PER-FRAME SIMULATION UPDATE ----
  const update = (dt: number, elapsed: number, timeOfDay: TimeOfDay, lampFactor: number) => {
    // Animate plaza fountain ripple
    const rPhase = (elapsed * 0.85) % 1;
    const rScale = 0.7 + rPhase * 2.4;
    waterRipple.scale.set(rScale, rScale, 1);
    waterRippleMat.opacity = (1 - rPhase) * 0.62;

    // Traffic light cycle (14s total: 6s EW green, 1s EW amber, 6s NS green, 1s NS amber)
    const cycle = elapsed % 14;
    const ewState = cycle < 6 ? 'green' : cycle < 7 ? 'amber' : 'red';
    const nsState = cycle >= 7 && cycle < 13 ? 'green' : cycle >= 13 ? 'amber' : 'red';
    trafficLight.ewRed.color.setHex(ewState === 'red' ? 0xff3b30 : 0x331111);
    trafficLight.ewAmber.color.setHex(ewState === 'amber' ? 0xffcc00 : 0x332811);
    trafficLight.ewGreen.color.setHex(ewState === 'green' ? 0x30d158 : 0x113322);
    trafficLight.nsRed.color.setHex(nsState === 'red' ? 0xff3b30 : 0x331111);
    trafficLight.nsAmber.color.setHex(nsState === 'amber' ? 0xffcc00 : 0x332811);
    trafficLight.nsGreen.color.setHex(nsState === 'green' ? 0x30d158 : 0x113322);

    // Move vehicles smoothly along lanes and yield cleanly before red lights
    for (const v of vehicles) {
      const coord = v.axis === 'x' ? v.group.position.x : v.group.position.z;
      const redForMe = (v.axis === 'x' && ewState !== 'green') || (v.axis === 'z' && nsState !== 'green');
      const stopLine = v.dir === 1 ? -7.2 : 7.2;
      const distToStop = (stopLine - coord) * v.dir;
      const shouldStop = redForMe && distToStop > 0.2 && distToStop < 4.5;

      const targetSpeed = shouldStop ? 0 : v.baseSpeed;
      v.speed = THREE.MathUtils.damp(v.speed, targetSpeed, 5.5, dt);
      v.tailMat.emissiveIntensity = shouldStop ? 1.4 : 0.22 + lampFactor * 0.4;

      let nextCoord = coord + v.dir * v.speed * dt;
      if (v.dir === 1 && nextCoord > v.maxBound) nextCoord = v.minBound;
      if (v.dir === -1 && nextCoord < v.minBound) nextCoord = v.maxBound;

      if (v.axis === 'x') v.group.position.x = nextCoord;
      else v.group.position.z = nextCoord;

      const wheelSpin = (v.speed * dt) / 0.34;
      for (const w of v.wheels) w.rotation.x += wheelSpin;
    }

    // Update NPC positions, schedules & gentle walking stride
    for (const actor of npcActors) {
      const wp = actor.spec.schedule[timeOfDay];
      if (actor.lastTimeOfDay !== timeOfDay) {
        actor.lastTimeOfDay = timeOfDay;
        actor.pos.set(wp.x, groundHeightAt(wp.x, wp.z), wp.z);
        actor.yaw = wp.yaw;
        actor.toTarget = true;
      }

      if (wp.patrolTo) {
        const destX = actor.toTarget ? wp.patrolTo.x : wp.x;
        const destZ = actor.toTarget ? wp.patrolTo.z : wp.z;
        const dx = destX - actor.pos.x;
        const dz = destZ - actor.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.35) {
          actor.toTarget = !actor.toTarget;
        } else {
          const walkSpeed = actor.spec.isMainCharacter ? 1.05 : 1.32;
          actor.pos.x += (dx / dist) * walkSpeed * dt;
          actor.pos.z += (dz / dist) * walkSpeed * dt;
          actor.pos.y = groundHeightAt(actor.pos.x, actor.pos.z);
          const wantYaw = Math.atan2(dx, dz);
          actor.yaw = wantYaw;
          actor.phase += dt * 5.2;
          const swing = Math.sin(actor.phase) * 0.42;
          actor.leftLeg.rotation.x = swing;
          actor.rightLeg.rotation.x = -swing;
          actor.leftArm.rotation.x = -swing * 0.7;
          actor.rightArm.rotation.x = swing * 0.7;
        }
      } else {
        // Calm idle breathing stance
        actor.leftLeg.rotation.x = THREE.MathUtils.damp(actor.leftLeg.rotation.x, 0, 8, dt);
        actor.rightLeg.rotation.x = THREE.MathUtils.damp(actor.rightLeg.rotation.x, 0, 8, dt);
        actor.leftArm.rotation.x = Math.sin(elapsed * 1.4 + actor.phase) * 0.04;
        actor.rightArm.rotation.x = -Math.sin(elapsed * 1.4 + actor.phase) * 0.04;
      }

      actor.group.position.copy(actor.pos);
      actor.group.rotation.y = actor.yaw;
    }
  };

  const getNpcActors = () =>
    npcActors.map((a) => ({
      id: a.spec.id,
      name: a.spec.name,
      koreanName: a.spec.koreanName,
      isMainCharacter: a.spec.isMainCharacter,
      x: a.pos.x,
      z: a.pos.z,
    }));

  const dispose = () => {
    group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh) {
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mt) => mt?.dispose());
      }
    });
    tex.dispose();
  };

  return {
    group,
    aabbColliders,
    circleColliders,
    staticInteractables,
    sunLight,
    hemiLight,
    fillLight,
    getNpcActors,
    getZoneAt,
    setWorldTime,
    updateShadowFocus,
    resolvePlayerCollision,
    clampCameraCollision,
    update,
    dispose,
  };
}
