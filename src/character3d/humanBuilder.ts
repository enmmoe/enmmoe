import * as THREE from 'three';
import {
  AccessoryStyleId,
  BottomStyleId,
  CharacterAppearance,
  CharacterGender,
  CHARACTER_PRESETS,
  GlbInspectionReport,
  OuterwearStyleId,
  OutfitConfig,
  ShoesStyleId,
  TopStyleId,
} from './types';
import {
  FabricKind,
  getEyeTexture,
  getFabricPbrMaps,
  getHairPbrMaps,
  getSkinPbrMaps,
} from './textures';

export interface CharacterJoints {
  root: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  chest: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  shoulderL: THREE.Group;
  shoulderR: THREE.Group;
  elbowL: THREE.Group;
  elbowR: THREE.Group;
  wristL: THREE.Group;
  wristR: THREE.Group;
  hipL: THREE.Group;
  hipR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  ankleL: THREE.Group;
  ankleR: THREE.Group;
}

export interface CharacterFaceRig {
  eyeL: THREE.Mesh;
  eyeR: THREE.Mesh;
  eyelidUpperL: THREE.Mesh;
  eyelidUpperR: THREE.Mesh;
  eyelidLowerL: THREE.Mesh;
  eyelidLowerR: THREE.Mesh;
  browL: THREE.Group;
  browR: THREE.Group;
  mouthGroup: THREE.Group;
  lipUpper: THREE.Mesh;
  lipLower: THREE.Mesh;
  mouthCavity: THREE.Mesh;
  teethTop: THREE.Mesh;
  cheekBlushMat: THREE.MeshBasicMaterial;
  baseHeadY: number;
  baseEyeY: number;
  baseBrowY: number;
  baseMouthY: number;
}

export interface CharacterRig {
  gender: CharacterGender;
  root: THREE.Group;
  joints: CharacterJoints;
  face: CharacterFaceRig;
  baseHipY: number;
  isMale: boolean;
  skinMat: THREE.MeshPhysicalMaterial;
  lipMat: THREE.MeshPhysicalMaterial;
  hairMat: THREE.MeshPhysicalMaterial;
  eyeMat: THREE.MeshPhysicalMaterial;
  browMat: THREE.MeshStandardMaterial;
  lashMat: THREE.MeshStandardMaterial;
  nailMat: THREE.MeshPhysicalMaterial;
  applyAppearance: (appearance: CharacterAppearance) => void;
  applyOutfit: (outfit: OutfitConfig) => void;
  getInspectionReport: () => GlbInspectionReport;
  dispose: () => void;
}

interface Proportions {
  isMale: boolean;
  hipY: number;
  waistHeight: number;
  chestHeight: number;
  shoulderHalfWidth: number;
  hipHalfWidth: number;
  torsoRx: number;
  torsoRz: number;
  waistRx: number;
  waistRz: number;
  chestRx: number;
  chestRz: number;
  neckLen: number;
  neckR: number;
  headRx: number;
  headRy: number;
  headRz: number;
  upperArmLen: number;
  upperArmR: number;
  forearmLen: number;
  forearmR: number;
  thighLen: number;
  thighR: number;
  calfLen: number;
  calfR: number;
  footLen: number;
  footW: number;
  shoeSoleH: number;
}

function getProportions(gender: CharacterGender): Proportions {
  if (gender === 'male') {
    return {
      isMale: true,
      hipY: 0.93,
      waistHeight: 0.14,
      chestHeight: 0.255,
      shoulderHalfWidth: 0.188,
      hipHalfWidth: 0.094,
      torsoRx: 0.136,
      torsoRz: 0.092,
      waistRx: 0.126,
      waistRz: 0.086,
      chestRx: 0.162,
      chestRz: 0.105,
      neckLen: 0.09,
      neckR: 0.048,
      headRx: 0.088,
      headRy: 0.114,
      headRz: 0.096,
      upperArmLen: 0.285,
      upperArmR: 0.044,
      forearmLen: 0.25,
      forearmR: 0.036,
      thighLen: 0.425,
      thighR: 0.068,
      calfLen: 0.42,
      calfR: 0.048,
      footLen: 0.24,
      footW: 0.088,
      shoeSoleH: 0.032,
    };
  }
  return {
    isMale: false,
    hipY: 0.88,
    waistHeight: 0.13,
    chestHeight: 0.23,
    shoulderHalfWidth: 0.156,
    hipHalfWidth: 0.092,
    torsoRx: 0.136,
    torsoRz: 0.09,
    waistRx: 0.104,
    waistRz: 0.074,
    chestRx: 0.138,
    chestRz: 0.095,
    neckLen: 0.086,
    neckR: 0.039,
    headRx: 0.082,
    headRy: 0.106,
    headRz: 0.09,
    upperArmLen: 0.26,
    upperArmR: 0.035,
    forearmLen: 0.23,
    forearmR: 0.028,
    thighLen: 0.4,
    thighR: 0.062,
    calfLen: 0.398,
    calfR: 0.041,
    footLen: 0.215,
    footW: 0.076,
    shoeSoleH: 0.03,
  };
}

function makeFabricMaterial(
  colorHex: string,
  kind: FabricKind,
  anisotropy: number,
  extra?: Partial<THREE.MeshPhysicalMaterialParameters>
): THREE.MeshPhysicalMaterial {
  const maps = getFabricPbrMaps(kind, anisotropy);
  const isLeather = kind === 'leather';
  const isFleece = kind === 'fleece';
  const isWool = kind === 'wool';
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(colorHex),
    map: maps.map,
    bumpMap: maps.bumpMap,
    bumpScale: isLeather ? 0.002 : kind === 'knit' ? 0.0045 : kind === 'denim' ? 0.003 : 0.002,
    roughnessMap: maps.roughnessMap,
    roughness: isLeather ? 0.44 : isWool ? 0.88 : isFleece ? 0.92 : 0.84,
    metalness: isLeather ? 0.06 : 0.0,
    sheen: isLeather ? 0.0 : isFleece ? 0.42 : isWool ? 0.32 : 0.22,
    sheenRoughness: isFleece ? 0.82 : 0.72,
    sheenColor: new THREE.Color(colorHex).lerp(new THREE.Color('#ffffff'), 0.22),
    envMapIntensity: isLeather ? 0.8 : 0.48,
    ...extra,
  });
}

function makeLatheSegment(
  radii: Array<[number, number]>,
  radialSegments = 24,
  scaleX = 1,
  scaleZ = 1
): THREE.BufferGeometry {
  const pts = radii.map(([r, y]) => new THREE.Vector2(Math.max(0.002, r), y));
  const geo = new THREE.LatheGeometry(pts, radialSegments);
  if (scaleX !== 1 || scaleZ !== 1) {
    geo.scale(scaleX, 1, scaleZ);
  }
  geo.computeVertexNormals();
  return geo;
}

function enableShadows(obj: THREE.Object3D, cast = true, receive = true): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

function tagInteractive(obj: THREE.Object3D, zone: 'head' | 'torso' | 'hand' | 'legs'): void {
  obj.traverse((child) => {
    child.userData.hitZone = zone;
  });
}

function clearGroup(
  group: THREE.Group,
  ownedGeometries: Set<THREE.BufferGeometry>,
  ownedMaterials: Set<THREE.Material>
): void {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    child.traverse((node) => {
      const m = node as THREE.Mesh;
      if (m.isMesh) {
        if (m.geometry) {
          m.geometry.dispose();
          ownedGeometries.delete(m.geometry);
        }
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => {
          if (mat && ownedMaterials.has(mat)) {
            mat.dispose();
            ownedMaterials.delete(mat);
          }
        });
      }
    });
  }
}

/**
 * Returns the exact head surface radius along Z at a given (x, y) on the face,
 * so eyes, eyebrows, nose, and mouth always seat cleanly with zero clipping or hiding!
 */
function createHeadMeshGeometry(p: Proportions): THREE.BufferGeometry {
  const headGeo = new THREE.SphereGeometry(1, 36, 30);
  const pos = headGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    if (y < 0.08) {
      const t = Math.min(1, (0.08 - y) / 1.08);
      const jawTaper = p.isMale ? 1.0 - t * 0.28 : 1.0 - t * 0.35;
      x *= jawTaper;
      if (z < 0) {
        z *= 1.0 - t * 0.38;
      } else {
        // Gentle rounded chin projection
        z += Math.sin(t * Math.PI) * (p.isMale ? 0.05 : 0.036);
      }
    } else {
      // Soft upper forehead / cranium fullness
      z *= 1.0 + y * 0.03;
    }

    pos.setXYZ(i, x * p.headRx, y * p.headRy, z * p.headRz);
  }
  headGeo.computeVertexNormals();
  return headGeo;
}

export function buildHumanCharacter(
  gender: CharacterGender,
  appearance: CharacterAppearance,
  outfit: OutfitConfig,
  anisotropy = 4
): CharacterRig {
  const p = getProportions(gender);
  const root = new THREE.Group();
  root.name = `character_${gender}_root`;

  const skinMaps = getSkinPbrMaps(anisotropy);
  const hairMaps = getHairPbrMaps(anisotropy);

  const skinMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(appearance.skinTone),
    map: skinMaps.map,
    bumpMap: skinMaps.bumpMap,
    bumpScale: 0.001,
    roughnessMap: skinMaps.roughnessMap,
    roughness: 0.66,
    metalness: 0.0,
    sheen: 0.22,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color('#ffd0c4'),
    clearcoat: 0.04,
    clearcoatRoughness: 0.8,
    envMapIntensity: 0.55,
  });

  const lipBaseColor = new THREE.Color(appearance.skinTone).lerp(
    new THREE.Color('#c85a64'),
    p.isMale ? 0.48 : 0.72
  );
  const lipMat = new THREE.MeshPhysicalMaterial({
    color: lipBaseColor,
    roughness: p.isMale ? 0.44 : 0.32,
    metalness: 0.0,
    clearcoat: p.isMale ? 0.14 : 0.34,
    clearcoatRoughness: 0.36,
    envMapIntensity: 0.75,
  });

  // Soft silky hair finish — zero plastic glare!
  const hairMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(appearance.hairColor),
    map: hairMaps.map,
    bumpMap: hairMaps.bumpMap,
    bumpScale: 0.0032,
    roughnessMap: hairMaps.roughnessMap,
    roughness: 0.66,
    metalness: 0.04,
    sheen: 0.32,
    sheenRoughness: 0.58,
    sheenColor: new THREE.Color(appearance.hairColor).lerp(new THREE.Color('#e2e8f5'), 0.24),
    clearcoat: 0.06,
    clearcoatRoughness: 0.65,
    envMapIntensity: 0.55,
  });

  const browColor = new THREE.Color(appearance.hairColor).multiplyScalar(0.82);
  const browMat = new THREE.MeshStandardMaterial({ color: browColor, roughness: 0.84 });

  const lashMat = new THREE.MeshStandardMaterial({ color: '#181317', roughness: 0.72 });

  const eyeTex = getEyeTexture(appearance.eyeColor, anisotropy);
  const eyeMat = new THREE.MeshPhysicalMaterial({
    map: eyeTex,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.05,
  });

  const nailMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(appearance.skinTone).lerp(new THREE.Color('#f7d8d5'), 0.5),
    roughness: 0.3,
    clearcoat: 0.4,
  });

  const cheekBlushMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#e87886'),
    transparent: true,
    opacity: p.isMale ? 0.05 : 0.14,
    depthWrite: false,
  });

  const mouthCavityMat = new THREE.MeshStandardMaterial({ color: '#471820', roughness: 0.88 });
  const teethMat = new THREE.MeshPhysicalMaterial({ color: '#f5f2ed', roughness: 0.24, clearcoat: 0.3 });

  const dynamicGeoms = new Set<THREE.BufferGeometry>();
  const dynamicMats = new Set<THREE.Material>();

  // === SKELETAL HIERARCHY ===
  const hips = new THREE.Group();
  hips.name = 'hips';
  hips.position.y = p.hipY;
  root.add(hips);

  // Pelvis base (inner skin layer)
  const pelvisGeo = makeLatheSegment(
    [
      [p.torsoRx * 0.64, -0.08],
      [p.torsoRx * 0.92, -0.02],
      [p.torsoRx * 0.96, 0.045],
      [p.waistRx * 0.92, 0.1],
    ],
    24,
    1.0,
    p.torsoRz / p.torsoRx
  );
  hips.add(new THREE.Mesh(pelvisGeo, skinMat));

  const spine = new THREE.Group();
  spine.name = 'spine';
  spine.position.y = 0.085;
  hips.add(spine);

  spine.add(
    new THREE.Mesh(
      makeLatheSegment(
        [
          [p.waistRx * 0.93, -0.02],
          [p.waistRx * 0.9, p.waistHeight * 0.48],
          [p.waistRx * 0.98, p.waistHeight],
        ],
        24,
        1.0,
        p.waistRz / p.waistRx
      ),
      skinMat
    )
  );

  const chest = new THREE.Group();
  chest.name = 'chest';
  chest.position.y = p.waistHeight;
  spine.add(chest);

  // Smooth anatomical chest profile (NO protruding spheres — zero clipping!)
  const chestProfile: Array<[number, number]> = p.isMale
    ? [
        [p.waistRx * 0.98, -0.015],
        [p.chestRx * 0.88, 0.08],
        [p.chestRx * 0.97, 0.18],
        [p.chestRx * 0.94, p.chestHeight],
        [p.neckR * 1.18, p.chestHeight + 0.05],
      ]
    : [
        [p.waistRx * 0.96, -0.015],
        [p.chestRx * 0.96, 0.09],
        [p.chestRx * 0.98, 0.155],
        [p.chestRx * 0.9, p.chestHeight],
        [p.neckR * 1.15, p.chestHeight + 0.045],
      ];
  chest.add(
    new THREE.Mesh(
      makeLatheSegment(chestProfile, 26, 1.0, p.chestRz / p.chestRx),
      skinMat
    )
  );

  tagInteractive(hips, 'torso');

  // === NECK & HEAD ===
  const neck = new THREE.Group();
  neck.name = 'neck';
  neck.position.y = p.chestHeight + 0.028;
  chest.add(neck);

  neck.add(
    new THREE.Mesh(
      makeLatheSegment([
        [p.neckR * 1.24, -0.025],
        [p.neckR * 0.96, p.neckLen * 0.42],
        [p.neckR * 0.94, p.neckLen * 0.82],
        [p.neckR * 1.04, p.neckLen + 0.02],
      ]),
      skinMat
    )
  );

  const head = new THREE.Group();
  head.name = 'head';
  head.position.y = p.neckLen + p.headRy * 0.78;
  neck.add(head);

  const headMesh = new THREE.Mesh(createHeadMeshGeometry(p), skinMat);
  headMesh.name = 'body_head';
  head.add(headMesh);

  // Subtle Ears
  const earGeo = new THREE.SphereGeometry(0.016, 12, 12);
  earGeo.scale(0.42, 1.28, 0.82);
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * (p.headRx * 0.96), -0.002, -0.005);
    ear.rotation.y = side * 0.18;
    head.add(ear);
  });

  // Refined Sculpted Nose (seated right on front surface)
  const noseGroup = new THREE.Group();
  noseGroup.position.set(0, -0.006, p.headRz * 0.975);
  const noseBridgeGeo = new THREE.CapsuleGeometry(p.isMale ? 0.0068 : 0.0056, 0.024, 6, 10);
  noseBridgeGeo.rotateX(0.32);
  const noseBridge = new THREE.Mesh(noseBridgeGeo, skinMat);
  noseBridge.position.set(0, 0.01, -0.002);
  const noseTipGeo = new THREE.SphereGeometry(p.isMale ? 0.0092 : 0.0076, 14, 12);
  noseTipGeo.scale(1.08, 0.84, 0.95);
  const noseTip = new THREE.Mesh(noseTipGeo, skinMat);
  noseTip.position.set(0, -0.005, 0.005);
  noseGroup.add(noseBridge, noseTip);
  head.add(noseGroup);

  // Soft Cheek Blush decals sitting cleanly on cheek surface
  const blushGeo = new THREE.CircleGeometry(p.isMale ? 0.018 : 0.021, 18);
  blushGeo.scale(1.3, 0.72, 1);
  const blushL = new THREE.Mesh(blushGeo, cheekBlushMat);
  blushL.position.set(-p.headRx * 0.56, -0.019, p.headRz * 0.845);
  blushL.rotation.y = -0.58;
  const blushR = new THREE.Mesh(blushGeo, cheekBlushMat);
  blushR.position.set(p.headRx * 0.56, -0.019, p.headRz * 0.845);
  blushR.rotation.y = 0.58;
  head.add(blushL, blushR);

  // === EYES, EYELIDS, LASHES & BROWS ===
  // Seated clearly in front of the forehead/cheek slope so eyes shine vividly!
  const eyeRadius = p.isMale ? 0.015 : 0.0158;
  const eyeOffsetX = p.headRx * 0.36;
  const eyeY = 0.013;
  const eyeZ = p.headRz * 0.845;

  const eyeSphereGeo = new THREE.SphereGeometry(eyeRadius, 24, 20);
  eyeSphereGeo.rotateY(-Math.PI / 2); // iris faces straight forward (+Z)

  const eyeL = new THREE.Mesh(eyeSphereGeo, eyeMat);
  eyeL.position.set(-eyeOffsetX, eyeY, eyeZ);
  const eyeR = new THREE.Mesh(eyeSphereGeo, eyeMat);
  eyeR.position.set(eyeOffsetX, eyeY, eyeZ);
  head.add(eyeL, eyeR);

  const upperLidGeo = new THREE.SphereGeometry(
    eyeRadius * 1.13,
    20,
    12,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.52
  );
  const lowerLidGeo = new THREE.SphereGeometry(
    eyeRadius * 1.11,
    20,
    10,
    0,
    Math.PI * 2,
    Math.PI * 0.6,
    Math.PI * 0.4
  );

  const createLashArc = (side: number) => {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.0155, -0.001, 0.0115),
      new THREE.Vector3(0, 0.0052, 0.0175),
      new THREE.Vector3(0.016, -0.0015, 0.011)
    );
    const tube = new THREE.TubeGeometry(curve, 14, p.isMale ? 0.0017 : 0.0024, 6, false);
    const mesh = new THREE.Mesh(tube, lashMat);
    mesh.scale.x = side > 0 ? 1 : -1;
    return mesh;
  };

  const eyelidUpperL = new THREE.Mesh(upperLidGeo, skinMat);
  eyelidUpperL.position.copy(eyeL.position);
  eyelidUpperL.rotation.x = -0.36;
  eyelidUpperL.add(createLashArc(-1));

  const eyelidUpperR = new THREE.Mesh(upperLidGeo, skinMat);
  eyelidUpperR.position.copy(eyeR.position);
  eyelidUpperR.rotation.x = -0.36;
  eyelidUpperR.add(createLashArc(1));

  const eyelidLowerL = new THREE.Mesh(lowerLidGeo, skinMat);
  eyelidLowerL.position.copy(eyeL.position);
  eyelidLowerL.rotation.x = 0.08;

  const eyelidLowerR = new THREE.Mesh(lowerLidGeo, skinMat);
  eyelidLowerR.position.copy(eyeR.position);
  eyelidLowerR.rotation.x = 0.08;

  head.add(eyelidUpperL, eyelidUpperR, eyelidLowerL, eyelidLowerR);

  // Expressive sculpted eyebrows sitting cleanly ABOVE eyes & BELOW bangs!
  const createBrow = (side: number) => {
    const browG = new THREE.Group();
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-side * 0.014, 0, 0.004),
      new THREE.Vector3(0, p.isMale ? 0.0035 : 0.0052, 0.0072),
      new THREE.Vector3(side * 0.018, -0.0018, -0.001)
    );
    const mesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 12, p.isMale ? 0.0033 : 0.0023, 6, false),
      browMat
    );
    mesh.scale.z = 0.65;
    browG.add(mesh);
    browG.position.set(side * eyeOffsetX, eyeY + 0.028, eyeZ + 0.01);
    return browG;
  };
  const browL = createBrow(-1);
  const browR = createBrow(1);
  head.add(browL, browR);

  // === EXPRESSIVE SCULPTED MOUTH (seated forward so it's always crisp & visible!) ===
  const mouthY = -0.044;
  const mouthGroup = new THREE.Group();
  mouthGroup.name = 'mouth_rig';
  mouthGroup.position.set(0, mouthY, p.headRz * 0.915);

  const cavityGeo = new THREE.SphereGeometry(0.0165, 16, 12);
  cavityGeo.scale(1.18, 0.56, 0.35);
  const mouthCavity = new THREE.Mesh(cavityGeo, mouthCavityMat);
  mouthCavity.position.z = -0.002;
  mouthCavity.scale.y = 0.14;

  const teethGeo = new THREE.BoxGeometry(0.025, 0.006, 0.004);
  const teethTop = new THREE.Mesh(teethGeo, teethMat);
  teethTop.position.set(0, 0.0036, 0.0025);
  teethTop.visible = false;

  const upperLipCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.021, -0.0005, -0.004),
    new THREE.Vector3(0, 0.0045, 0.0055),
    new THREE.Vector3(0.021, -0.0005, -0.004)
  );
  const lipUpper = new THREE.Mesh(
    new THREE.TubeGeometry(upperLipCurve, 14, p.isMale ? 0.0033 : 0.004, 8, false),
    lipMat
  );
  lipUpper.position.y = 0.0022;

  const lowerLipCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.019, 0.001, -0.0035),
    new THREE.Vector3(0, -0.0042, 0.0062),
    new THREE.Vector3(0.019, 0.001, -0.0035)
  );
  const lipLower = new THREE.Mesh(
    new THREE.TubeGeometry(lowerLipCurve, 14, p.isMale ? 0.004 : 0.0048, 8, false),
    lipMat
  );
  lipLower.position.y = -0.0028;

  mouthGroup.add(mouthCavity, teethTop, lipUpper, lipLower);
  head.add(mouthGroup);

  // === SCULPTED HAIR (STRICTLY ABOVE FOREHEAD & BEHIND EARS — NEVER COVERS EYES!) ===
  const hairGroup = new THREE.Group();
  hairGroup.name = 'hair_sculpted';
  head.add(hairGroup);
  buildSculptedHair(hairGroup, p, hairMat);

  tagInteractive(head, 'head');

  // === ARMS (WITH SEAMLESS JOINT CAPS!) ===
  const createArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.name = side < 0 ? 'shoulder_left' : 'shoulder_right';
    shoulder.position.set(side * p.shoulderHalfWidth, p.chestHeight - 0.018, -0.004);
    chest.add(shoulder);

    shoulder.add(new THREE.Mesh(new THREE.SphereGeometry(p.upperArmR * 1.12, 16, 14), skinMat));
    shoulder.add(
      new THREE.Mesh(
        makeLatheSegment([
          [p.upperArmR * 0.86, -p.upperArmLen],
          [p.upperArmR * 0.96, -p.upperArmLen * 0.55],
          [p.upperArmR * 1.08, -0.02],
          [p.upperArmR * 0.96, 0.01],
        ]),
        skinMat
      )
    );

    const elbow = new THREE.Group();
    elbow.name = side < 0 ? 'elbow_left' : 'elbow_right';
    elbow.position.y = -p.upperArmLen;
    shoulder.add(elbow);

    elbow.add(new THREE.Mesh(new THREE.SphereGeometry(p.upperArmR * 0.84, 14, 12), skinMat));
    elbow.add(
      new THREE.Mesh(
        makeLatheSegment([
          [p.forearmR * 0.72, -p.forearmLen],
          [p.forearmR * 0.88, -p.forearmLen * 0.55],
          [p.forearmR * 1.02, -0.02],
          [p.forearmR * 0.92, 0.01],
        ]),
        skinMat
      )
    );

    const wrist = new THREE.Group();
    wrist.name = side < 0 ? 'wrist_left' : 'wrist_right';
    wrist.position.y = -p.forearmLen;
    elbow.add(wrist);

    const handG = new THREE.Group();
    const palm = new THREE.Mesh(
      new THREE.BoxGeometry(p.forearmR * 0.82, 0.068, p.forearmR * 1.48),
      skinMat
    );
    palm.position.y = -0.034;
    handG.add(palm);

    for (let f = 0; f < 4; f++) {
      const fLen = f === 1 ? 0.052 : f === 2 ? 0.048 : f === 0 ? 0.045 : 0.036;
      const fZ = (1.5 - f) * (p.forearmR * 0.36);
      const finger = new THREE.Mesh(new THREE.CapsuleGeometry(0.0052, fLen, 4, 8), skinMat);
      finger.position.set(0, -0.068 - fLen * 0.44, fZ);
      finger.rotation.z = side * -0.07;
      handG.add(finger);

      const nail = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.008, 0.006), nailMat);
      nail.position.set(side * 0.0034, -0.068 - fLen * 0.84, fZ);
      handG.add(nail);
    }

    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0062, 0.035, 4, 8), skinMat);
    thumb.position.set(-side * 0.01, -0.04, p.forearmR * 0.86);
    thumb.rotation.x = 0.56;
    thumb.rotation.z = side * 0.25;
    handG.add(thumb);

    tagInteractive(handG, 'hand');
    wrist.add(handG);

    const upperSleeveSlot = new THREE.Group();
    const forearmSleeveSlot = new THREE.Group();
    const outerUpperSleeveSlot = new THREE.Group();
    const outerForearmSleeveSlot = new THREE.Group();
    const wristAccessorySlot = new THREE.Group();
    shoulder.add(upperSleeveSlot, outerUpperSleeveSlot);
    elbow.add(forearmSleeveSlot, outerForearmSleeveSlot);
    wrist.add(wristAccessorySlot);

    return {
      shoulder,
      elbow,
      wrist,
      upperSleeveSlot,
      forearmSleeveSlot,
      outerUpperSleeveSlot,
      outerForearmSleeveSlot,
      wristAccessorySlot,
    };
  };

  const armL = createArm(-1);
  const armR = createArm(1);

  // === LEGS & FEET ===
  const createLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.name = side < 0 ? 'hip_left' : 'hip_right';
    hip.position.set(side * p.hipHalfWidth, -0.02, 0);
    hips.add(hip);

    hip.add(
      new THREE.Mesh(
        makeLatheSegment([
          [p.thighR * 0.74, -p.thighLen],
          [p.thighR * 0.88, -p.thighLen * 0.52],
          [p.thighR * 1.0, -0.05],
          [p.thighR * 0.96, 0.02],
        ]),
        skinMat
      )
    );

    const knee = new THREE.Group();
    knee.name = side < 0 ? 'knee_left' : 'knee_right';
    knee.position.y = -p.thighLen;
    hip.add(knee);

    knee.add(new THREE.Mesh(new THREE.SphereGeometry(p.thighR * 0.74, 14, 12), skinMat));
    knee.add(
      new THREE.Mesh(
        makeLatheSegment([
          [p.calfR * 0.66, -p.calfLen],
          [p.calfR * 0.92, -p.calfLen * 0.62],
          [p.calfR * 1.06, -p.calfLen * 0.28],
          [p.calfR * 0.96, -0.01],
        ]),
        skinMat
      )
    );

    const ankle = new THREE.Group();
    ankle.name = side < 0 ? 'ankle_left' : 'ankle_right';
    ankle.position.y = -p.calfLen;
    knee.add(ankle);

    const shoeSlot = new THREE.Group();
    ankle.add(shoeSlot);

    const thighPantSlot = new THREE.Group();
    const calfPantSlot = new THREE.Group();
    hip.add(thighPantSlot);
    knee.add(calfPantSlot);

    tagInteractive(hip, 'legs');

    return { hip, knee, ankle, shoeSlot, thighPantSlot, calfPantSlot };
  };

  const legL = createLeg(-1);
  const legR = createLeg(1);

  const topPelvisSlot = new THREE.Group();
  const topWaistSlot = new THREE.Group();
  const topChestSlot = new THREE.Group();
  const outerPelvisSlot = new THREE.Group();
  const outerWaistSlot = new THREE.Group();
  const outerChestSlot = new THREE.Group();
  const bottomPelvisSlot = new THREE.Group();
  const headAccessorySlot = new THREE.Group();
  const neckAccessorySlot = new THREE.Group();

  hips.add(bottomPelvisSlot, topPelvisSlot, outerPelvisSlot);
  spine.add(topWaistSlot, outerWaistSlot);
  chest.add(topChestSlot, outerChestSlot);
  head.add(headAccessorySlot);
  neck.add(neckAccessorySlot);

  const applyOutfit = (cfg: OutfitConfig) => {
    [
      topPelvisSlot,
      topWaistSlot,
      topChestSlot,
      outerPelvisSlot,
      outerWaistSlot,
      outerChestSlot,
      bottomPelvisSlot,
      headAccessorySlot,
      neckAccessorySlot,
      armL.upperSleeveSlot,
      armR.upperSleeveSlot,
      armL.forearmSleeveSlot,
      armR.forearmSleeveSlot,
      armL.outerUpperSleeveSlot,
      armR.outerUpperSleeveSlot,
      armL.outerForearmSleeveSlot,
      armR.outerForearmSleeveSlot,
      armL.wristAccessorySlot,
      armR.wristAccessorySlot,
      legL.thighPantSlot,
      legR.thighPantSlot,
      legL.calfPantSlot,
      legR.calfPantSlot,
      legL.shoeSlot,
      legR.shoeSlot,
    ].forEach((g) => clearGroup(g, dynamicGeoms, dynamicMats));

    const reg = <T extends THREE.BufferGeometry | THREE.Material>(item: T): T => {
      if ((item as THREE.BufferGeometry).isBufferGeometry) {
        dynamicGeoms.add(item as THREE.BufferGeometry);
      } else {
        dynamicMats.add(item as THREE.Material);
      }
      return item;
    };

    buildTop(
      cfg.topStyle,
      cfg.topColor,
      p,
      anisotropy,
      topPelvisSlot,
      topWaistSlot,
      topChestSlot,
      armL.upperSleeveSlot,
      armR.upperSleeveSlot,
      armL.forearmSleeveSlot,
      armR.forearmSleeveSlot,
      reg
    );

    if (cfg.outerwearStyle !== 'none') {
      buildOuterwear(
        cfg.outerwearStyle,
        cfg.outerwearColor,
        p,
        anisotropy,
        outerPelvisSlot,
        outerWaistSlot,
        outerChestSlot,
        armL.outerUpperSleeveSlot,
        armR.outerUpperSleeveSlot,
        armL.outerForearmSleeveSlot,
        armR.outerForearmSleeveSlot,
        reg
      );
    }

    buildBottom(
      cfg.bottomStyle,
      cfg.bottomColor,
      p,
      anisotropy,
      bottomPelvisSlot,
      legL.thighPantSlot,
      legR.thighPantSlot,
      legL.calfPantSlot,
      legR.calfPantSlot,
      reg
    );

    buildShoes(cfg.shoesStyle, cfg.shoesColor, p, anisotropy, legL.shoeSlot, -1, reg);
    buildShoes(cfg.shoesStyle, cfg.shoesColor, p, anisotropy, legR.shoeSlot, 1, reg);

    if (cfg.accessoryStyle !== 'none') {
      buildAccessory(
        cfg.accessoryStyle,
        cfg.accessoryColor,
        p,
        headAccessorySlot,
        neckAccessorySlot,
        armL.wristAccessorySlot,
        reg
      );
    }

    enableShadows(root, true, true);
  };

  const applyAppearance = (app: CharacterAppearance) => {
    skinMat.color.set(app.skinTone);
    const lipTarget = new THREE.Color(app.skinTone).lerp(
      new THREE.Color('#c85a64'),
      p.isMale ? 0.48 : 0.72
    );
    lipMat.color.copy(lipTarget);
    nailMat.color.copy(new THREE.Color(app.skinTone).lerp(new THREE.Color('#f7d8d5'), 0.5));
    hairMat.color.set(app.hairColor);
    hairMat.sheenColor?.copy(new THREE.Color(app.hairColor).lerp(new THREE.Color('#e2e8f5'), 0.24));
    browMat.color.copy(new THREE.Color(app.hairColor).multiplyScalar(0.82));
    const newEyeTex = getEyeTexture(app.eyeColor, anisotropy);
    eyeMat.map = newEyeTex;
    eyeMat.needsUpdate = true;
  };

  applyOutfit(outfit);

  // Ground soles flush at y = 0
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (Number.isFinite(box.min.y)) {
    hips.position.y -= box.min.y;
  }
  const baseHipY = hips.position.y;

  const joints: CharacterJoints = {
    root,
    hips,
    spine,
    chest,
    neck,
    head,
    shoulderL: armL.shoulder,
    shoulderR: armR.shoulder,
    elbowL: armL.elbow,
    elbowR: armR.elbow,
    wristL: armL.wrist,
    wristR: armR.wrist,
    hipL: legL.hip,
    hipR: legR.hip,
    kneeL: legL.knee,
    kneeR: legR.knee,
    ankleL: legL.ankle,
    ankleR: legR.ankle,
  };

  const face: CharacterFaceRig = {
    eyeL,
    eyeR,
    eyelidUpperL,
    eyelidUpperR,
    eyelidLowerL,
    eyelidLowerR,
    browL,
    browR,
    mouthGroup,
    lipUpper,
    lipLower,
    mouthCavity,
    teethTop,
    cheekBlushMat,
    baseHeadY: head.position.y,
    baseEyeY: eyeY,
    baseBrowY: eyeY + 0.028,
    baseMouthY: mouthY,
  };

  const getInspectionReport = (): GlbInspectionReport => {
    let meshCount = 0;
    let triangleCount = 0;
    const matSet = new Set<THREE.Material>();
    const texSet = new Set<THREE.Texture>();
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.geometry) {
        meshCount++;
        const idx = m.geometry.index;
        triangleCount += idx
          ? Math.floor(idx.count / 3)
          : Math.floor((m.geometry.attributes.position?.count || 0) / 3);
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mt) => {
          if (!mt) return;
          matSet.add(mt);
          const sm = mt as THREE.MeshStandardMaterial;
          if (sm.map) texSet.add(sm.map);
          if (sm.bumpMap) texSet.add(sm.bumpMap);
          if (sm.roughnessMap) texSet.add(sm.roughnessMap);
        });
      }
    });
    const preset = CHARACTER_PRESETS[gender];
    return {
      sourceName: `${preset.name} (Built-in Procedural 3D Rig)`,
      sourceKind: 'procedural',
      meshCount,
      triangleCount,
      materialCount: matSet.size,
      embeddedTextureCount: texSet.size,
      boneCount: 16,
      boneSample: [
        'hips',
        'spine',
        'chest',
        'neck',
        'head',
        'shoulder_left/right',
        'elbow_left/right',
        'wrist_left/right',
        'hip_left/right',
        'knee_left/right',
        'ankle_left/right',
      ],
      morphTargetNames: [
        'blink_L/R',
        'smile',
        'laugh_open',
        'happy_squint',
        'brow_raise',
        'brow_sad',
        'brow_think',
        'cheek_blush',
      ],
      animationClipNames: ['idle', 'walk', 'sit', 'turn_head', 'look_around', 'wave', 'laugh', 'talk'],
      hasSkinning: true,
      hasFacialRig: true,
      hasModularWardrobe: true,
      warnings: [
        'No external Male.glb or Female.glb files were found anywhere in the repository.',
        'Currently displaying enmmoe’s built-in sculpted Three.js character rig with procedural PBR textures.',
      ],
      recommendations: [
        'Upload your Male or Female .glb file in the Model tab to inspect its exact meshes, bones, blendshapes, and animation clips.',
        'For full facial expressions on external .glb models, include ARKit/standard morph targets (eyeBlinkLeft, mouthSmileLeft, jawOpen, browInnerUp).',
      ],
    };
  };

  const dispose = () => {
    dynamicGeoms.forEach((g) => g.dispose());
    dynamicMats.forEach((m) => m.dispose());
    dynamicGeoms.clear();
    dynamicMats.clear();
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) m.geometry?.dispose();
    });
    skinMat.dispose();
    lipMat.dispose();
    hairMat.dispose();
    eyeMat.dispose();
    browMat.dispose();
    lashMat.dispose();
    nailMat.dispose();
    cheekBlushMat.dispose();
    mouthCavityMat.dispose();
    teethMat.dispose();
  };

  return {
    gender,
    root,
    joints,
    face,
    baseHipY,
    isMale: p.isMale,
    skinMat,
    lipMat,
    hairMat,
    eyeMat,
    browMat,
    lashMat,
    nailMat,
    applyAppearance,
    applyOutfit,
    getInspectionReport,
    dispose,
  };
}

// ===== SCULPTED HAIR (STRICTLY ABOVE EYES & BROW LINE!) =====
function buildSculptedHair(group: THREE.Group, p: Proportions, hairMat: THREE.Material): void {
  // Upper crown cap rotated BACKWARD (+X tilt!) so front hairline stops high above brows!
  const capGeo = new THREE.SphereGeometry(1, 30, 22, 0, Math.PI * 2, 0, Math.PI * 0.48);
  capGeo.scale(p.headRx * 1.07, p.headRy * 1.06, p.headRz * 1.07);
  const cap = new THREE.Mesh(capGeo, hairMat);
  cap.position.set(0, 0.016, -0.012);
  cap.rotation.x = 0.24; // POSITIVE tilts front edge UP and back edge DOWN!
  group.add(cap);

  // Back skull hair volume dome strictly symmetrical behind ears (-Z hemisphere)
  const backGeo = new THREE.SphereGeometry(1, 24, 18, Math.PI * 1.0, Math.PI * 1.0, Math.PI * 0.14, Math.PI * 0.68);
  backGeo.scale(p.headRx * 1.08, p.headRy * 1.0, p.headRz * 1.1);
  const backDome = new THREE.Mesh(backGeo, hairMat);
  backDome.position.set(0, 0.008, -0.012);
  group.add(backDome);

  if (p.isMale) {
    // Stylish Korean two-block comma bangs sweeping above y = 0.056 (never covering brows/eyes!)
    const bangs = [
      { s: [-0.02, 0.118, 0.022], m: [-0.048, 0.095, 0.068], e: [-0.068, 0.058, 0.072], r: 0.016 },
      { s: [-0.008, 0.122, 0.028], m: [-0.022, 0.102, 0.076], e: [-0.036, 0.062, 0.085], r: 0.017 },
      { s: [0.008, 0.122, 0.028], m: [0.026, 0.102, 0.076], e: [0.042, 0.064, 0.084], r: 0.018 },
      { s: [0.022, 0.116, 0.022], m: [0.05, 0.094, 0.066], e: [0.07, 0.058, 0.072], r: 0.016 },
    ];
    bangs.forEach((b) => {
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(b.s[0], b.s[1], b.s[2]),
        new THREE.Vector3(b.m[0], b.m[1], b.m[2]),
        new THREE.Vector3(b.e[0], b.e[1], b.e[2])
      );
      const lock = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, b.r, 8, false), hairMat);
      lock.scale.z = 0.65;
      group.add(lock);
    });

    // Neat sideburns behind temples
    [-1, 1].forEach((side) => {
      const sb = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.068, 0.078, 0.028),
        new THREE.Vector3(side * 0.088, 0.042, 0.018),
        new THREE.Vector3(side * 0.089, -0.004, 0.004),
      ]);
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(sb, 10, 0.013, 8, false), hairMat);
      mesh.scale.x = 0.72;
      group.add(mesh);
    });
  } else {
    // Graceful silky layered shoulder-length hair framed wide outside face
    const backCurtainGeo = makeLatheSegment(
      [
        [p.headRx * 1.15, -0.22],
        [p.headRx * 1.24, -0.13],
        [p.headRx * 1.18, -0.02],
        [p.headRx * 1.1, 0.08],
      ],
      24,
      1.04,
      0.8
    );
    const backCurtain = new THREE.Mesh(backCurtainGeo, hairMat);
    backCurtain.position.set(0, -0.005, -0.044);
    group.add(backCurtain);

    // Side-framing silky locks sweeping outside cheeks & onto shoulders
    [-1, 1].forEach((side) => {
      const outer = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.032, 0.11, 0.01),
        new THREE.Vector3(side * 0.088, 0.062, 0.022),
        new THREE.Vector3(side * 0.098, -0.03, 0.008),
        new THREE.Vector3(side * 0.102, -0.14, 0.004),
        new THREE.Vector3(side * 0.092, -0.22, 0.016),
      ]);
      const lock = new THREE.Mesh(new THREE.TubeGeometry(outer, 18, 0.024, 10, false), hairMat);
      lock.scale.z = 0.7;
      group.add(lock);
    });

    // Airy wispy side-parted forehead bangs strictly ABOVE eyebrows (y >= 0.055!)
    const fBangs = [
      { s: [-0.012, 0.114, 0.022], m: [-0.042, 0.094, 0.066], e: [-0.066, 0.056, 0.062], r: 0.015 },
      { s: [0.002, 0.115, 0.026], m: [-0.014, 0.095, 0.072], e: [-0.024, 0.062, 0.078], r: 0.012 },
      { s: [0.01, 0.114, 0.024], m: [0.04, 0.094, 0.066], e: [0.066, 0.056, 0.062], r: 0.015 },
    ];
    fBangs.forEach((b) => {
      const c = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(b.s[0], b.s[1], b.s[2]),
        new THREE.Vector3(b.m[0], b.m[1], b.m[2]),
        new THREE.Vector3(b.e[0], b.e[1], b.e[2])
      );
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(c, 12, b.r, 8, false), hairMat);
      mesh.scale.z = 0.56;
      group.add(mesh);
    });
  }
}

// ===== WARDROBE: TOPS (radial clearance 1.08× over skin) =====
function buildTop(
  style: TopStyleId,
  colorHex: string,
  p: Proportions,
  anisotropy: number,
  pelvisSlot: THREE.Group,
  waistSlot: THREE.Group,
  chestSlot: THREE.Group,
  upperSleeveL: THREE.Group,
  upperSleeveR: THREE.Group,
  forearmSleeveL: THREE.Group,
  forearmSleeveR: THREE.Group,
  reg: <T extends THREE.BufferGeometry | THREE.Material>(item: T) => T
): void {
  const fabric: FabricKind = style === 'sweater' || style === 'polo' ? 'knit' : 'cotton';
  const mat = reg(makeFabricMaterial(colorHex, fabric, anisotropy));

  // Upper pelvis shirt hem neatly tucked / overlapping waistband cleanly
  pelvisSlot.add(
    new THREE.Mesh(
      reg(
        makeLatheSegment(
          [
            [p.waistRx * 1.08, 0.045],
            [p.waistRx * 1.07, 0.11],
          ],
          24,
          1.0,
          (p.waistRz / p.waistRx) * 1.03
        )
      ),
      mat
    )
  );

  waistSlot.add(
    new THREE.Mesh(
      reg(
        makeLatheSegment(
          [
            [p.waistRx * 1.07, -0.02],
            [p.waistRx * 1.04, p.waistHeight * 0.5],
            [p.waistRx * 1.1, p.waistHeight + 0.015],
          ],
          24,
          1.0,
          (p.waistRz / p.waistRx) * 1.04
        )
      ),
      mat
    )
  );

  const chestPts: Array<[number, number]> = p.isMale
    ? [
        [p.waistRx * 1.09, -0.015],
        [p.chestRx * 0.99, 0.08],
        [p.chestRx * 1.07, 0.18],
        [p.chestRx * 1.03, p.chestHeight + 0.015],
        [p.neckR * 1.38, p.chestHeight + 0.042],
      ]
    : [
        [p.waistRx * 1.08, -0.015],
        [p.chestRx * 1.06, 0.09],
        [p.chestRx * 1.08, 0.155],
        [p.chestRx * 1.0, p.chestHeight + 0.012],
        [p.neckR * 1.34, p.chestHeight + 0.038],
      ];
  chestSlot.add(
    new THREE.Mesh(reg(makeLatheSegment(chestPts, 26, 1.0, (p.chestRz / p.chestRx) * 1.05)), mat)
  );

  // Horizontal symmetric neckline trim / collar
  const collarGeo = reg(
    new THREE.TorusGeometry(p.neckR * 1.24, style === 'shirt' || style === 'polo' ? 0.013 : 0.0085, 10, 26)
  );
  collarGeo.rotateX(Math.PI / 2);
  const collar = new THREE.Mesh(collarGeo, mat);
  collar.position.set(0, p.chestHeight + 0.038, 0);
  chestSlot.add(collar);

  if (style === 'shirt' || style === 'polo') {
    const placketMat = reg(
      new THREE.MeshStandardMaterial({ color: new THREE.Color(colorHex).multiplyScalar(0.86), roughness: 0.72 })
    );
    const placket = new THREE.Mesh(
      reg(new THREE.BoxGeometry(0.022, style === 'shirt' ? 0.22 : 0.11, 0.01)),
      placketMat
    );
    placket.position.set(0, p.chestHeight - (style === 'shirt' ? 0.085 : 0.03), p.chestRz * 1.1);
    chestSlot.add(placket);
  }

  // Sleeves with matching elbow spheres (zero gaps when arm bends!)
  const isLongSleeve = style === 'sweater' || style === 'shirt';
  const upperEnd = isLongSleeve ? -p.upperArmLen : -p.upperArmLen * 0.6;
  const upperSleeveGeo = reg(
    makeLatheSegment([
      [p.upperArmR * 1.14, upperEnd],
      [p.upperArmR * 1.18, upperEnd * 0.5],
      [p.upperArmR * 1.22, -0.02],
      [p.upperArmR * 1.12, 0.02],
    ])
  );
  const capGeo = reg(new THREE.SphereGeometry(p.upperArmR * 1.22, 16, 14));
  [upperSleeveL, upperSleeveR].forEach((slot) => {
    slot.add(new THREE.Mesh(capGeo, mat), new THREE.Mesh(upperSleeveGeo, mat));
  });

  if (isLongSleeve) {
    const elbowCapGeo = reg(new THREE.SphereGeometry(p.upperArmR * 1.1, 14, 12));
    const forearmSleeveGeo = reg(
      makeLatheSegment([
        [p.forearmR * 1.06, -p.forearmLen * 0.92],
        [p.forearmR * 1.12, -p.forearmLen * 0.45],
        [p.forearmR * 1.18, 0.01],
      ])
    );
    const cuffGeo = reg(new THREE.TorusGeometry(p.forearmR * 1.04, 0.0055, 8, 18));
    cuffGeo.rotateX(Math.PI / 2);
    [forearmSleeveL, forearmSleeveR].forEach((slot) => {
      slot.add(new THREE.Mesh(elbowCapGeo, mat), new THREE.Mesh(forearmSleeveGeo, mat));
      const cuff = new THREE.Mesh(cuffGeo, mat);
      cuff.position.y = -p.forearmLen * 0.92;
      slot.add(cuff);
    });
  }
}

// ===== WARDROBE: OUTERWEAR (open front facing +Z!) =====
function buildOuterwear(
  style: Exclude<OuterwearStyleId, 'none'>,
  colorHex: string,
  p: Proportions,
  anisotropy: number,
  pelvisSlot: THREE.Group,
  waistSlot: THREE.Group,
  chestSlot: THREE.Group,
  upperSleeveL: THREE.Group,
  upperSleeveR: THREE.Group,
  forearmSleeveL: THREE.Group,
  forearmSleeveR: THREE.Group,
  reg: <T extends THREE.BufferGeometry | THREE.Material>(item: T) => T
): void {
  const fabric: FabricKind =
    style === 'hoodie'
      ? 'fleece'
      : style === 'denim_jacket'
        ? 'denim'
        : style === 'blazer'
          ? 'wool'
          : 'canvas';
  const mat = reg(makeFabricMaterial(colorHex, fabric, anisotropy, { side: THREE.DoubleSide }));
  const trimColor = new THREE.Color(colorHex).multiplyScalar(0.8);
  const trimMat = reg(new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.78 }));
  const metalMat = reg(new THREE.MeshStandardMaterial({ color: '#c4cad4', roughness: 0.28, metalness: 0.85 }));

  // In Three.js LatheGeometry, phi=0 is +Z (FRONT)! Starting at openGap leaves a clean front opening!
  const openGap = style === 'blazer' ? 0.56 : 0.44;
  const arcLen = Math.PI * 2 - openGap * 2;
  const jScale = style === 'bomber' || style === 'hoodie' ? 1.18 : 1.15;

  const chestPts: Array<[number, number]> = p.isMale
    ? [
        [p.waistRx * jScale, -0.02],
        [p.chestRx * 1.07, 0.08],
        [p.chestRx * 1.15, 0.18],
        [p.chestRx * 1.1, p.chestHeight + 0.018],
        [p.neckR * 1.54, p.chestHeight + 0.046],
      ]
    : [
        [p.waistRx * jScale, -0.02],
        [p.chestRx * 1.14, 0.09],
        [p.chestRx * 1.16, 0.155],
        [p.chestRx * 1.08, p.chestHeight + 0.016],
        [p.neckR * 1.5, p.chestHeight + 0.042],
      ];

  const chestShellGeo = reg(
    new THREE.LatheGeometry(
      chestPts.map(([r, y]) => new THREE.Vector2(r, y)),
      26,
      openGap,
      arcLen
    )
  );
  chestShellGeo.scale(1.0, 1.0, (p.chestRz / p.chestRx) * 1.08);
  chestShellGeo.computeVertexNormals();
  chestSlot.add(new THREE.Mesh(chestShellGeo, mat));

  const waistShellGeo = reg(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(p.waistRx * jScale, -0.025),
        new THREE.Vector2(p.waistRx * (jScale - 0.03), p.waistHeight * 0.5),
        new THREE.Vector2(p.waistRx * (jScale + 0.01), p.waistHeight + 0.02),
      ],
      24,
      openGap,
      arcLen
    )
  );
  waistShellGeo.scale(1.0, 1.0, (p.waistRz / p.waistRx) * 1.08);
  waistShellGeo.computeVertexNormals();
  waistSlot.add(new THREE.Mesh(waistShellGeo, mat));

  const hemBottom = style === 'blazer' ? 0.02 : 0.025;
  const pelvisShellGeo = reg(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(p.torsoRx * (style === 'blazer' ? 1.24 : 1.18), hemBottom),
        new THREE.Vector2(p.waistRx * (jScale + 0.03), 0.105),
      ],
      24,
      openGap,
      arcLen
    )
  );
  pelvisShellGeo.scale(1.0, 1.0, (p.torsoRz / p.torsoRx) * 1.08);
  pelvisShellGeo.computeVertexNormals();
  pelvisSlot.add(new THREE.Mesh(pelvisShellGeo, mat));

  // Crisp flat horizontal collar hugging back/sides of neck!
  if (style === 'hoodie') {
    const hoodGeo = reg(new THREE.SphereGeometry(0.088, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62));
    hoodGeo.scale(1.16, 0.85, 0.9);
    const hood = new THREE.Mesh(hoodGeo, mat);
    hood.position.set(0, p.chestHeight + 0.03, -0.068);
    hood.rotation.x = -0.78;
    chestSlot.add(hood);
  } else {
    // Clean back-and-side open collar ring (flat horizontal!)
    const collarGeo = reg(new THREE.TorusGeometry(p.neckR * 1.46, 0.016, 10, 24, Math.PI * 1.35));
    collarGeo.rotateX(Math.PI / 2);
    // Rotate around Y so opening faces forward (+Z)!
    collarGeo.rotateY(-Math.PI * 0.175);
    const collar = new THREE.Mesh(collarGeo, style === 'bomber' ? trimMat : mat);
    collar.position.set(0, p.chestHeight + 0.044, -0.004);
    chestSlot.add(collar);
  }

  // Front edge zipper/lapel trim aligned to the exact openGap boundary!
  [-1, 1].forEach((side) => {
    const edgeAngle = side * openGap;
    const edgeX = Math.sin(edgeAngle) * p.chestRx * 1.09;
    const edgeZ = Math.cos(edgeAngle) * p.chestRz * 1.12;
    const trim = new THREE.Mesh(
      reg(new THREE.BoxGeometry(style === 'blazer' ? 0.026 : 0.01, 0.25, 0.01)),
      style === 'blazer' ? mat : style === 'hoodie' || style === 'bomber' ? metalMat : trimMat
    );
    trim.position.set(edgeX, 0.12, edgeZ);
    trim.rotation.y = edgeAngle * 0.55;
    chestSlot.add(trim);
  });

  // Outer jacket sleeves with snug cuffs & matching elbow joints
  const uGeo = reg(
    makeLatheSegment([
      [p.upperArmR * 1.24, -p.upperArmLen],
      [p.upperArmR * 1.28, -p.upperArmLen * 0.5],
      [p.upperArmR * 1.32, -0.01],
      [p.upperArmR * 1.22, 0.02],
    ])
  );
  const capGeo = reg(new THREE.SphereGeometry(p.upperArmR * 1.31, 16, 14));
  const elbowCapGeo = reg(new THREE.SphereGeometry(p.upperArmR * 1.22, 14, 12));
  const fGeo = reg(
    makeLatheSegment([
      [p.forearmR * 1.16, -p.forearmLen * 0.92],
      [p.forearmR * 1.24, -p.forearmLen * 0.45],
      [p.forearmR * 1.28, 0.01],
    ])
  );
  const cuffGeo = reg(new THREE.TorusGeometry(p.forearmR * 1.14, 0.0065, 8, 18));
  cuffGeo.rotateX(Math.PI / 2);

  [upperSleeveL, upperSleeveR].forEach((slot) => {
    slot.add(new THREE.Mesh(capGeo, mat), new THREE.Mesh(uGeo, mat));
  });
  [forearmSleeveL, forearmSleeveR].forEach((slot) => {
    slot.add(new THREE.Mesh(elbowCapGeo, mat), new THREE.Mesh(fGeo, mat));
    const cuff = new THREE.Mesh(cuffGeo, style === 'bomber' || style === 'hoodie' ? trimMat : mat);
    cuff.position.y = -p.forearmLen * 0.92;
    slot.add(cuff);
  });
}

// ===== WARDROBE: BOTTOMS (WITH SEAMLESS KNEE CAPS!) =====
function buildBottom(
  style: BottomStyleId,
  colorHex: string,
  p: Proportions,
  anisotropy: number,
  pelvisSlot: THREE.Group,
  thighL: THREE.Group,
  thighR: THREE.Group,
  calfL: THREE.Group,
  calfR: THREE.Group,
  reg: <T extends THREE.BufferGeometry | THREE.Material>(item: T) => T
): void {
  const fabric: FabricKind = style === 'jeans' ? 'denim' : style === 'trousers' ? 'wool' : 'cotton';
  const mat = reg(makeFabricMaterial(colorHex, fabric, anisotropy));
  const beltMat = reg(new THREE.MeshStandardMaterial({ color: '#242226', roughness: 0.44 }));
  const buckleMat = reg(new THREE.MeshStandardMaterial({ color: '#cfd4dc', roughness: 0.26, metalness: 0.85 }));

  if (style === 'pleated_skirt') {
    const skirtGeo = reg(
      makeLatheSegment(
        [
          [p.torsoRx * 1.56, -0.34],
          [p.torsoRx * 1.38, -0.2],
          [p.torsoRx * 1.15, -0.04],
          [p.waistRx * 1.07, 0.07],
        ],
        36,
        1.04,
        (p.torsoRz / p.torsoRx) * 1.08
      )
    );
    const sPos = skirtGeo.attributes.position;
    for (let i = 0; i < sPos.count; i++) {
      const x = sPos.getX(i);
      const y = sPos.getY(i);
      const z = sPos.getZ(i);
      const angle = Math.atan2(z, x);
      const pleatAmt = Math.max(0, (0.07 - y) / 0.41) * 0.011;
      const wave = Math.sin(angle * 18) * pleatAmt;
      const len = Math.hypot(x, z) || 1;
      sPos.setX(i, x + (x / len) * wave);
      sPos.setZ(i, z + (z / len) * wave);
    }
    skirtGeo.computeVertexNormals();
    const skirtMat = mat.clone();
    skirtMat.side = THREE.DoubleSide;
    reg(skirtMat);
    pelvisSlot.add(new THREE.Mesh(skirtGeo, skirtMat));

    const waistband = new THREE.Mesh(
      reg(new THREE.TorusGeometry(p.waistRx * 1.04, 0.011, 10, 26)),
      beltMat
    );
    waistband.scale.set(1.0, (p.waistRz / p.waistRx) * 1.05, 1.0);
    waistband.rotation.x = Math.PI / 2;
    waistband.position.y = 0.068;
    pelvisSlot.add(waistband);
    return;
  }

  // Trousers / Jeans / Chinos pelvis block
  pelvisSlot.add(
    new THREE.Mesh(
      reg(
        makeLatheSegment(
          [
            [p.torsoRx * 1.04, -0.08],
            [p.torsoRx * 1.09, -0.01],
            [p.torsoRx * 1.08, 0.045],
            [p.waistRx * 1.06, 0.08],
          ],
          24,
          1.0,
          (p.torsoRz / p.torsoRx) * 1.04
        )
      ),
      mat
    )
  );

  // Waist belt & buckle
  const beltGeo = reg(new THREE.TorusGeometry(p.waistRx * 1.05, 0.01, 8, 26));
  beltGeo.scale(1.0, (p.waistRz / p.waistRx) * 1.05, 1.0);
  beltGeo.rotateX(Math.PI / 2);
  const belt = new THREE.Mesh(beltGeo, beltMat);
  belt.position.y = 0.064;
  pelvisSlot.add(belt);

  const buckle = new THREE.Mesh(reg(new THREE.BoxGeometry(0.028, 0.02, 0.008)), buckleMat);
  buckle.position.set(0, 0.064, p.waistRz * 1.1);
  pelvisSlot.add(buckle);

  const widen = style === 'chinos' ? 1.24 : style === 'jeans' ? 1.18 : 1.16;
  const hipCapGeo = reg(new THREE.SphereGeometry(p.thighR * (widen * 0.96), 14, 12));
  const tGeo = reg(
    makeLatheSegment([
      [p.thighR * (widen * 0.88), -p.thighLen],
      [p.thighR * (widen * 0.96), -p.thighLen * 0.5],
      [p.thighR * widen, -0.02],
      [p.thighR * (widen * 0.96), 0.03],
    ])
  );
  // Seamless fabric knee sphere eliminates ALL knee gaps when walking or sitting!
  const kneeCapGeo = reg(new THREE.SphereGeometry(p.thighR * (widen * 0.87), 16, 14));
  const cGeo = reg(
    makeLatheSegment([
      [p.calfR * (widen * 0.98), -p.calfLen * 0.95],
      [p.calfR * (widen * 1.12), -p.calfLen * 0.5],
      [p.calfR * (widen * 1.18), 0.01],
    ])
  );
  const hemGeo = reg(new THREE.TorusGeometry(p.calfR * (widen * 0.96), 0.006, 8, 18));
  hemGeo.rotateX(Math.PI / 2);

  [thighL, thighR].forEach((slot) => slot.add(new THREE.Mesh(hipCapGeo, mat), new THREE.Mesh(tGeo, mat)));
  [calfL, calfR].forEach((slot) => {
    slot.add(new THREE.Mesh(kneeCapGeo, mat), new THREE.Mesh(cGeo, mat));
    const hem = new THREE.Mesh(hemGeo, mat);
    hem.position.y = -p.calfLen * 0.95;
    slot.add(hem);
  });
}

// ===== WARDROBE: SHOES =====
function buildShoes(
  style: ShoesStyleId,
  colorHex: string,
  p: Proportions,
  anisotropy: number,
  slot: THREE.Group,
  _side: number,
  reg: <T extends THREE.BufferGeometry | THREE.Material>(item: T) => T
): void {
  const isLeather = style === 'loafers' || style === 'boots';
  const upperMat = reg(makeFabricMaterial(colorHex, isLeather ? 'leather' : 'canvas', anisotropy));
  const soleColor = style === 'sneakers' || style === 'hightops' ? '#e7e4de' : '#1b1a1c';
  const soleMat = reg(new THREE.MeshStandardMaterial({ color: soleColor, roughness: 0.86 }));

  const soleH = style === 'boots' ? 0.036 : p.shoeSoleH;
  const footL = p.footLen;
  const footW = p.footW;

  const soleGeo = reg(new THREE.CapsuleGeometry(footW * 0.48, footL * 0.54, 6, 14));
  soleGeo.rotateX(Math.PI / 2);
  soleGeo.scale(1.0, soleH / (footW * 0.85), 1.0);
  const sole = new THREE.Mesh(soleGeo, soleMat);
  sole.position.set(0, -soleH * 0.72, footL * 0.24);
  slot.add(sole);

  const upperGeo = reg(new THREE.SphereGeometry(footW * 0.5, 18, 14));
  upperGeo.scale(1.0, 0.72, (footL / footW) * 0.82);
  const upper = new THREE.Mesh(upperGeo, upperMat);
  upper.position.set(0, -soleH * 0.1, footL * 0.22);
  slot.add(upper);

  const shaftH = style === 'boots' ? 0.11 : style === 'hightops' ? 0.085 : 0.044;
  const shaft = new THREE.Mesh(
    reg(new THREE.CylinderGeometry(p.calfR * 0.86, p.calfR * 0.92, shaftH, 16)),
    upperMat
  );
  shaft.position.set(0, shaftH * 0.36 - soleH * 0.2, 0.002);
  slot.add(shaft);

  if (style === 'sneakers' || style === 'hightops') {
    const laceMat = reg(new THREE.MeshStandardMaterial({ color: '#f3f1ed', roughness: 0.75 }));
    for (let i = 0; i < 3; i++) {
      const lace = new THREE.Mesh(reg(new THREE.BoxGeometry(footW * 0.56, 0.005, 0.008)), laceMat);
      lace.position.set(0, 0.015 - i * 0.008, footL * 0.18 + i * 0.022);
      slot.add(lace);
    }
  } else if (style === 'loafers') {
    const strap = new THREE.Mesh(
      reg(new THREE.BoxGeometry(footW * 0.92, 0.009, 0.016)),
      reg(new THREE.MeshStandardMaterial({ color: new THREE.Color(colorHex).multiplyScalar(0.75), roughness: 0.42 }))
    );
    strap.position.set(0, 0.012, footL * 0.24);
    slot.add(strap);
  }
}

// ===== WARDROBE: ACCESSORIES =====
function buildAccessory(
  style: Exclude<AccessoryStyleId, 'none'>,
  colorHex: string,
  p: Proportions,
  headSlot: THREE.Group,
  neckSlot: THREE.Group,
  wristSlot: THREE.Group,
  reg: <T extends THREE.BufferGeometry | THREE.Material>(item: T) => T
): void {
  const mat = reg(new THREE.MeshStandardMaterial({ color: new THREE.Color(colorHex), roughness: 0.26, metalness: 0.85 }));

  if (style === 'glasses') {
    const g = new THREE.Group();
    const eyeY = 0.013;
    const eyeZ = p.headRz * 1.07;
    const offsetX = p.headRx * 0.36;
    const rimGeo = reg(new THREE.TorusGeometry(0.022, 0.0022, 10, 26));
    const lensMat = reg(
      new THREE.MeshPhysicalMaterial({
        color: '#e8f0fa',
        transparent: true,
        opacity: 0.14,
        roughness: 0.04,
        clearcoat: 1.0,
      })
    );
    const lensGeo = reg(new THREE.CircleGeometry(0.02, 22));

    [-1, 1].forEach((side) => {
      const rim = new THREE.Mesh(rimGeo, mat);
      rim.position.set(side * offsetX, eyeY, eyeZ);
      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.position.set(side * offsetX, eyeY, eyeZ - 0.001);
      g.add(rim, lens);

      const temple = new THREE.Mesh(reg(new THREE.BoxGeometry(0.0026, 0.0026, p.headRz * 1.05)), mat);
      temple.position.set(side * (p.headRx * 0.9), eyeY + 0.002, eyeZ - p.headRz * 0.56);
      g.add(temple);
    });
    const bridge = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.0018, 0.0018, offsetX * 0.65, 8)), mat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, eyeY + 0.002, eyeZ);
    g.add(bridge);
    headSlot.add(g);
  } else if (style === 'headphones') {
    const padMat = reg(new THREE.MeshStandardMaterial({ color: '#22242a', roughness: 0.68 }));
    const band = new THREE.Mesh(reg(new THREE.TorusGeometry(p.headRx * 1.18, 0.011, 10, 28, Math.PI)), mat);
    band.position.set(0, 0.028, 0);
    headSlot.add(band);

    [-1, 1].forEach((side) => {
      const cup = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.036, 0.034, 0.026, 22)), mat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(side * p.headRx * 1.15, 0.002, -0.004);
      const pad = new THREE.Mesh(reg(new THREE.TorusGeometry(0.026, 0.009, 10, 20)), padMat);
      pad.rotation.y = Math.PI / 2;
      pad.position.set(side * p.headRx * 1.03, 0.002, -0.004);
      headSlot.add(cup, pad);
    });
  } else if (style === 'necklace') {
    const chainGeo = reg(new THREE.TorusGeometry(p.neckR * 1.38, 0.0026, 8, 28));
    chainGeo.rotateX(Math.PI / 2 + 0.42);
    const chain = new THREE.Mesh(chainGeo, mat);
    chain.position.set(0, 0.014, 0.008);
    const pendant = new THREE.Mesh(reg(new THREE.OctahedronGeometry(0.008, 0)), mat);
    pendant.position.set(0, -0.024, p.neckR * 1.48);
    pendant.scale.set(0.9, 1.2, 0.45);
    neckSlot.add(chain, pendant);
  } else if (style === 'watch') {
    const strapMat = reg(new THREE.MeshStandardMaterial({ color: '#24252a', roughness: 0.48 }));
    const bandGeo = reg(new THREE.TorusGeometry(p.forearmR * 0.78, 0.005, 8, 20));
    bandGeo.rotateX(Math.PI / 2);
    const band = new THREE.Mesh(bandGeo, strapMat);
    band.position.y = 0.014;
    const dialCase = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.015, 0.015, 0.007, 20)), mat);
    dialCase.rotation.z = Math.PI / 2;
    dialCase.position.set(-p.forearmR * 0.86, 0.014, 0);
    const dialFace = new THREE.Mesh(
      reg(new THREE.CircleGeometry(0.012, 20)),
      reg(new THREE.MeshStandardMaterial({ color: '#14161c', roughness: 0.16, metalness: 0.3 }))
    );
    dialFace.rotation.y = -Math.PI / 2;
    dialFace.position.set(-p.forearmR * 0.96, 0.014, 0);
    wristSlot.add(band, dialCase, dialFace);
  }
}
