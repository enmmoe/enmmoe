import * as THREE from 'three';

export interface WorldObstacle {
  x: number;
  z: number;
  radius: number;
}

export interface PlazaWorldHandle {
  group: THREE.Group;
  obstacles: WorldObstacle[];
  hemiLight: THREE.HemisphereLight;
  keyLight: THREE.DirectionalLight;
  rimLight: THREE.DirectionalLight;
  setTheme: (isDark: boolean) => void;
  updateShadowFocus: (x: number, z: number) => void;
  update: (elapsed: number) => void;
  dispose: () => void;
}

function createProceduralGridTextures(anisotropy: number) {
  // Paved limestone courtyard tile albedo
  const tileCanvas = document.createElement('canvas');
  tileCanvas.width = 512;
  tileCanvas.height = 512;
  const tCtx = tileCanvas.getContext('2d')!;

  tCtx.fillStyle = '#E6E2DA';
  tCtx.fillRect(0, 0, 512, 512);

  // Micro mineral speckles for tactile stone feel
  let seed = 42013;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 4200; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const v = 212 + Math.floor(rand() * 34);
    tCtx.fillStyle = `rgba(${v},${v - 2},${v - 6},0.45)`;
    tCtx.fillRect(x, y, 2, 2);
  }

  // Large architectural slab joints (2x2 pavers per repeat)
  tCtx.strokeStyle = 'rgba(130, 126, 118, 0.28)';
  tCtx.lineWidth = 3;
  tCtx.strokeRect(1.5, 1.5, 509, 509);
  tCtx.beginPath();
  tCtx.moveTo(256, 0);
  tCtx.lineTo(256, 512);
  tCtx.moveTo(0, 256);
  tCtx.lineTo(512, 256);
  tCtx.stroke();

  const tileTex = new THREE.CanvasTexture(tileCanvas);
  tileTex.colorSpace = THREE.SRGBColorSpace;
  tileTex.wrapS = THREE.RepeatWrapping;
  tileTex.wrapT = THREE.RepeatWrapping;
  tileTex.repeat.set(36, 36);
  tileTex.anisotropy = anisotropy;
  tileTex.needsUpdate = true;

  // Center stone plaza radial texture
  const plazaCanvas = document.createElement('canvas');
  plazaCanvas.width = 512;
  plazaCanvas.height = 512;
  const pCtx = plazaCanvas.getContext('2d')!;
  pCtx.fillStyle = '#EFECE6';
  pCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3200; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const tone = 224 + Math.floor(rand() * 26);
    pCtx.fillStyle = `rgba(${tone},${tone - 3},${tone - 7},0.4)`;
    pCtx.fillRect(x, y, 2, 2);
  }
  pCtx.strokeStyle = 'rgba(145, 140, 132, 0.34)';
  pCtx.lineWidth = 2;
  for (let g = 0; g <= 512; g += 128) {
    pCtx.beginPath();
    pCtx.moveTo(g, 0);
    pCtx.lineTo(g, 512);
    pCtx.moveTo(0, g);
    pCtx.lineTo(512, g);
    pCtx.stroke();
  }

  const plazaTex = new THREE.CanvasTexture(plazaCanvas);
  plazaTex.colorSpace = THREE.SRGBColorSpace;
  plazaTex.wrapS = THREE.RepeatWrapping;
  plazaTex.wrapT = THREE.RepeatWrapping;
  plazaTex.repeat.set(6, 6);
  plazaTex.anisotropy = anisotropy;
  plazaTex.needsUpdate = true;

  return { tileTex, plazaTex };
}

function buildSculptedTree(x: number, z: number, scale: number): THREE.Group {
  const tree = new THREE.Group();
  tree.position.set(x, 0, z);

  // Tapered multi-part planter curb seated flush at y = 0
  const planterMat = new THREE.MeshStandardMaterial({
    color: 0xd9d5cd,
    roughness: 0.78,
    metalness: 0.04,
  });
  const soilMat = new THREE.MeshStandardMaterial({
    color: 0x3f352d,
    roughness: 0.94,
    metalness: 0.0,
  });
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x6f543e,
    roughness: 0.88,
    metalness: 0.02,
  });
  const foliageDarkMat = new THREE.MeshStandardMaterial({
    color: 0x4c7c58,
    roughness: 0.82,
    metalness: 0.02,
  });
  const foliageLightMat = new THREE.MeshStandardMaterial({
    color: 0x659970,
    roughness: 0.78,
    metalness: 0.02,
  });

  const planterBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.76 * scale, 0.82 * scale, 0.36 * scale, 18),
    planterMat
  );
  planterBase.position.y = 0.18 * scale;
  planterBase.castShadow = true;
  planterBase.receiveShadow = true;
  tree.add(planterBase);

  const planterRim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.82 * scale, 0.82 * scale, 0.07 * scale, 18),
    planterMat
  );
  planterRim.position.y = 0.375 * scale;
  planterRim.castShadow = true;
  planterRim.receiveShadow = true;
  tree.add(planterRim);

  const soil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.7 * scale, 0.7 * scale, 0.04 * scale, 16),
    soilMat
  );
  soil.position.y = 0.35 * scale;
  tree.add(soil);

  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11 * scale, 0.16 * scale, 1.45 * scale, 10),
    trunkMat
  );
  trunk.position.y = 0.36 * scale + 0.72 * scale;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  tree.add(trunk);

  // Layered canopy clusters (rounded silhouette)
  const clusters = [
    { pos: [0, 2.15, 0], r: 0.78, mat: foliageDarkMat },
    { pos: [-0.42, 1.92, 0.25], r: 0.56, mat: foliageLightMat },
    { pos: [0.44, 1.95, -0.2], r: 0.58, mat: foliageLightMat },
    { pos: [0.1, 2.52, 0.12], r: 0.52, mat: foliageLightMat },
  ];
  clusters.forEach((c) => {
    const puff = new THREE.Mesh(
      new THREE.IcosahedronGeometry(c.r * scale, 1),
      c.mat
    );
    puff.position.set(c.pos[0] * scale, c.pos[1] * scale, c.pos[2] * scale);
    puff.castShadow = true;
    puff.receiveShadow = true;
    tree.add(puff);
  });

  return tree;
}

function buildModernBench(x: number, z: number, rotY: number): THREE.Group {
  const bench = new THREE.Group();
  bench.position.set(x, 0, z);
  bench.rotation.y = rotY;

  const legMat = new THREE.MeshStandardMaterial({
    color: 0x323740,
    roughness: 0.42,
    metalness: 0.72,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xb68b61,
    roughness: 0.68,
    metalness: 0.04,
  });

  [-0.62, 0.62].forEach((lx) => {
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.52), legMat);
    foot.position.set(lx, 0.02, 0);
    foot.castShadow = true;
    foot.receiveShadow = true;
    bench.add(foot);

    const upright = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.42), legMat);
    upright.position.set(lx, 0.22, 0);
    upright.castShadow = true;
    bench.add(upright);
  });

  for (let s = 0; s < 3; s++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.055, 0.13), woodMat);
    slat.position.set(0, 0.425, -0.15 + s * 0.15);
    slat.castShadow = true;
    slat.receiveShadow = true;
    bench.add(slat);
  }

  return bench;
}

function buildPergolaPavilion(x: number, z: number): {
  group: THREE.Group;
  pillars: WorldObstacle[];
} {
  const pavilion = new THREE.Group();
  pavilion.position.set(x, 0, z);

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0xe2ded6,
    roughness: 0.76,
    metalness: 0.04,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    color: 0x2c323d,
    roughness: 0.48,
    metalness: 0.58,
  });
  const cedarMat = new THREE.MeshStandardMaterial({
    color: 0xa67952,
    roughness: 0.66,
    metalness: 0.04,
  });

  // Low stepped terrace deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.08, 3.0), stoneMat);
  deck.position.y = 0.04;
  deck.receiveShadow = true;
  pavilion.add(deck);

  const pillars: WorldObstacle[] = [];
  const pillarOffsets = [
    [-2.4, -1.1],
    [2.4, -1.1],
    [-2.4, 1.1],
    [2.4, 1.1],
  ];

  pillarOffsets.forEach(([px, pz]) => {
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.42), slateMat);
    base.position.set(px, 0.16, pz);
    base.castShadow = true;
    base.receiveShadow = true;
    pavilion.add(base);

    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.15, 2.95, 16),
      stoneMat
    );
    col.position.set(px, 0.24 + 1.475, pz);
    col.castShadow = true;
    col.receiveShadow = true;
    pavilion.add(col);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.36), slateMat);
    cap.position.set(px, 3.22, pz);
    cap.castShadow = true;
    pavilion.add(cap);

    pillars.push({ x: x + px, z: z + pz, radius: 0.34 });
  });

  // Two longitudinal header beams
  [-1.1, 1.1].forEach((bz) => {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.18, 0.24), slateMat);
    beam.position.set(0, 3.36, bz);
    beam.castShadow = true;
    pavilion.add(beam);
  });

  // Architectural cedar pergola louvers casting dappled shadows
  for (let i = -5; i <= 5; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 2.8), cedarMat);
    slat.position.set(i * 0.46, 3.51, 0);
    slat.castShadow = true;
    pavilion.add(slat);
  }

  return { group: pavilion, pillars };
}

function buildWaterFeature(x: number, z: number): {
  group: THREE.Group;
  obstacle: WorldObstacle;
  rippleRing: THREE.Mesh;
} {
  const fountain = new THREE.Group();
  fountain.position.set(x, 0, z);

  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xddd8cf,
    roughness: 0.72,
    metalness: 0.05,
  });
  const basinDarkMat = new THREE.MeshStandardMaterial({
    color: 0x2f3842,
    roughness: 0.55,
    metalness: 0.25,
  });
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b86ad,
    roughness: 0.08,
    metalness: 0.12,
    transparent: true,
    opacity: 0.88,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0x4b5563,
    roughness: 0.34,
    metalness: 0.78,
  });

  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(1.52, 1.62, 0.14, 32),
    rimMat
  );
  plinth.position.y = 0.07;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  fountain.add(plinth);

  const outerWall = new THREE.Mesh(
    new THREE.TorusGeometry(1.34, 0.14, 14, 36),
    rimMat
  );
  outerWall.rotation.x = Math.PI / 2;
  outerWall.position.y = 0.24;
  outerWall.castShadow = true;
  outerWall.receiveShadow = true;
  fountain.add(outerWall);

  const innerFloor = new THREE.Mesh(
    new THREE.CylinderGeometry(1.24, 1.24, 0.1, 28),
    basinDarkMat
  );
  innerFloor.position.y = 0.12;
  fountain.add(innerFloor);

  const waterSurface = new THREE.Mesh(
    new THREE.CylinderGeometry(1.22, 1.22, 0.04, 32),
    waterMat
  );
  waterSurface.position.y = 0.23;
  waterSurface.receiveShadow = true;
  fountain.add(waterSurface);

  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.28, 0.75, 18),
    bronzeMat
  );
  pedestal.position.y = 0.5;
  pedestal.castShadow = true;
  fountain.add(pedestal);

  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 16), bronzeMat);
  orb.position.y = 0.96;
  orb.castShadow = true;
  fountain.add(orb);

  const rippleMat = new THREE.MeshBasicMaterial({
    color: 0xa8dcf8,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
  });
  const rippleRing = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.38, 32),
    rippleMat
  );
  rippleRing.rotation.x = -Math.PI / 2;
  rippleRing.position.y = 0.255;
  fountain.add(rippleRing);

  return {
    group: fountain,
    obstacle: { x, z, radius: 1.56 },
    rippleRing,
  };
}

export function createPlazaWorld(options: {
  scene: THREE.Scene;
  isDarkTheme: boolean;
  shadowsEnabled: boolean;
  anisotropy: number;
}): PlazaWorldHandle {
  const { scene, isDarkTheme, shadowsEnabled, anisotropy } = options;

  const group = new THREE.Group();
  group.name = 'plaza_world_root';
  scene.add(group);

  const { tileTex, plazaTex } = createProceduralGridTextures(anisotropy);
  const obstacles: WorldObstacle[] = [];

  // Lighting setup (3-point outdoor courtyard lighting)
  const hemiLight = new THREE.HemisphereLight(0xebf3ff, 0xa89f94, 1.15);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.15);
  keyLight.position.set(8, 14, 9);
  if (shadowsEnabled) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 42;
    const d = 12;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
  }
  scene.add(keyLight);
  scene.add(keyLight.target);

  const rimLight = new THREE.DirectionalLight(0xc2dcff, 0.9);
  rimLight.position.set(-7, 6, -8);
  scene.add(rimLight);

  // Expansive outer promenade floor blending smoothly into horizon fog
  const outerGroundMat = new THREE.MeshStandardMaterial({
    map: tileTex,
    color: 0xd9d6cf,
    roughness: 0.88,
    metalness: 0.02,
  });
  const outerGround = new THREE.Mesh(
    new THREE.CircleGeometry(46, 64),
    outerGroundMat
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = 0;
  outerGround.receiveShadow = true;
  group.add(outerGround);

  // Soft outer park greenery ring
  const lawnMat = new THREE.MeshStandardMaterial({
    color: 0x6f9676,
    roughness: 0.92,
    metalness: 0.0,
  });
  const outerLawn = new THREE.Mesh(
    new THREE.RingGeometry(11.8, 22, 64),
    lawnMat
  );
  outerLawn.rotation.x = -Math.PI / 2;
  outerLawn.position.y = 0.003;
  outerLawn.receiveShadow = true;
  group.add(outerLawn);

  // Central stone courtyard deck
  const centerPlazaMat = new THREE.MeshStandardMaterial({
    map: plazaTex,
    color: 0xf4f1eb,
    roughness: 0.82,
    metalness: 0.03,
  });
  const centerPlaza = new THREE.Mesh(
    new THREE.CylinderGeometry(7.2, 7.35, 0.03, 56),
    centerPlazaMat
  );
  centerPlaza.position.y = -0.014;
  centerPlaza.receiveShadow = true;
  group.add(centerPlaza);

  // Crisp subtle architectural border ring around plaza
  const borderMat = new THREE.MeshStandardMaterial({
    color: 0x3b424d,
    roughness: 0.52,
    metalness: 0.35,
  });
  const borderRing = new THREE.Mesh(
    new THREE.RingGeometry(7.05, 7.22, 64),
    borderMat
  );
  borderRing.rotation.x = -Math.PI / 2;
  borderRing.position.y = 0.004;
  borderRing.receiveShadow = true;
  group.add(borderRing);

  // Pergola Pavilion at north end of plaza (z = -6.4)
  const { group: pavilionGroup, pillars } = buildPergolaPavilion(0, -6.4);
  group.add(pavilionGroup);
  obstacles.push(...pillars);

  // Sculpted Water Fountain at west plaza (-4.6, -2.8)
  const fountain = buildWaterFeature(-4.6, -2.8);
  group.add(fountain.group);
  obstacles.push(fountain.obstacle);

  // Grounded Botanical Planters & Trees framing the courtyard perimeter
  const treePlacements: Array<[number, number, number]> = [
    [-7.8, -5.8, 1.08],
    [7.8, -5.8, 1.12],
    [-8.4, 3.6, 1.0],
    [8.2, 3.8, 1.05],
    [5.8, -8.8, 1.15],
    [-5.8, -8.8, 1.1],
  ];
  treePlacements.forEach(([tx, tz, ts]) => {
    group.add(buildSculptedTree(tx, tz, ts));
    obstacles.push({ x: tx, z: tz, radius: 0.92 * ts });
  });

  // Modern architectural benches around plaza perimeter
  const benchSpecs: Array<[number, number, number]> = [
    [4.8, -2.4, -Math.PI * 0.38],
    [4.9, 2.2, -Math.PI * 0.62],
    [-5.1, 2.8, Math.PI * 0.62],
    [0, 6.2, 0],
  ];
  benchSpecs.forEach(([bx, bz, rot]) => {
    group.add(buildModernBench(bx, bz, rot));
    obstacles.push({ x: bx, z: bz, radius: 0.72 });
  });

  // Architectural Bollard Lamps around the walkway
  const lampPostMat = new THREE.MeshStandardMaterial({
    color: 0x262b33,
    roughness: 0.42,
    metalness: 0.76,
  });
  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff5e0,
    emissive: 0xffd28a,
    emissiveIntensity: isDarkTheme ? 1.4 : 0.25,
    roughness: 0.25,
    metalness: 0.1,
  });

  const bollardCoords: Array<[number, number]> = [
    [-3.1, -4.9],
    [3.1, -4.9],
    [-6.2, 0.2],
    [6.2, 0.2],
    [-3.8, 5.2],
    [3.8, 5.2],
  ];
  bollardCoords.forEach(([lx, lz]) => {
    const post = new THREE.Group();
    post.position.set(lx, 0, lz);

    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.08, 0.76, 12),
      lampPostMat
    );
    stem.position.y = 0.38;
    stem.castShadow = true;
    post.add(stem);

    const diffuser = new THREE.Mesh(
      new THREE.CylinderGeometry(0.062, 0.062, 0.16, 12),
      lampGlowMat
    );
    diffuser.position.y = 0.82;
    post.add(diffuser);

    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.078, 0.078, 0.05, 12),
      lampPostMat
    );
    cap.position.y = 0.92;
    cap.castShadow = true;
    post.add(cap);

    group.add(post);
    obstacles.push({ x: lx, z: lz, radius: 0.2 });
  });

  const applyTheme = (dark: boolean) => {
    const skyHex = dark ? 0x0b0f1a : 0xdce8f5;
    scene.background = new THREE.Color(skyHex);
    scene.fog = new THREE.FogExp2(skyHex, dark ? 0.024 : 0.018);

    if (dark) {
      hemiLight.color.setHex(0x6c88b8);
      hemiLight.groundColor.setHex(0x1f2430);
      hemiLight.intensity = 1.05;

      keyLight.color.setHex(0xffe7c9);
      keyLight.intensity = 1.9;

      rimLight.color.setHex(0x5aa6ff);
      rimLight.intensity = 1.15;

      outerGroundMat.color.setHex(0x2a2f3a);
      centerPlazaMat.color.setHex(0x363b47);
      lawnMat.color.setHex(0x2a4533);
      lampGlowMat.emissiveIntensity = 1.5;

      pavilionGroup.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.isMesh && m.material instanceof THREE.MeshStandardMaterial) {
          if (m.material.color.getHex() === 0xe2ded6 || m.material.color.getHex() === 0x525968) {
            m.material.color.setHex(0x525968);
          }
        }
      });
      fountain.group.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.isMesh && m.material instanceof THREE.MeshStandardMaterial) {
          if (m.material.color.getHex() === 0xddd8cf || m.material.color.getHex() === 0x4b5362) {
            m.material.color.setHex(0x4b5362);
          }
        }
      });
    } else {
      hemiLight.color.setHex(0xedf4ff);
      hemiLight.groundColor.setHex(0xa89d92);
      hemiLight.intensity = 1.18;

      keyLight.color.setHex(0xfff5e8);
      keyLight.intensity = 2.15;

      rimLight.color.setHex(0xc4ddff);
      rimLight.intensity = 0.9;

      outerGroundMat.color.setHex(0xd9d6cf);
      centerPlazaMat.color.setHex(0xf4f1eb);
      lawnMat.color.setHex(0x6f9676);
      lampGlowMat.emissiveIntensity = 0.22;

      pavilionGroup.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.isMesh && m.material instanceof THREE.MeshStandardMaterial) {
          if (m.material.color.getHex() === 0x525968 || m.material.color.getHex() === 0xe2ded6) {
            m.material.color.setHex(0xe2ded6);
          }
        }
      });
      fountain.group.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.isMesh && m.material instanceof THREE.MeshStandardMaterial) {
          if (m.material.color.getHex() === 0x4b5362 || m.material.color.getHex() === 0xddd8cf) {
            m.material.color.setHex(0xddd8cf);
          }
        }
      });
    }
  };

  applyTheme(isDarkTheme);

  const updateShadowFocus = (x: number, z: number) => {
    // Snap shadow center subtly to prevent shadow edge shimmer during walking
    const snapX = Math.round(x * 2) / 2;
    const snapZ = Math.round(z * 2) / 2;
    keyLight.position.set(snapX + 8, 14, snapZ + 9);
    keyLight.target.position.set(snapX, 0, snapZ);
    keyLight.target.updateMatrixWorld();
  };

  const update = (elapsed: number) => {
    // Calm breathing water ripple inside fountain
    const phase = (elapsed * 0.55) % 1;
    const scale = 0.75 + phase * 2.15;
    fountain.rippleRing.scale.set(scale, scale, 1);
    const mat = fountain.rippleRing.material as THREE.MeshBasicMaterial;
    mat.opacity = (1 - phase) * 0.38;
  };

  const dispose = () => {
    scene.remove(group);
    scene.remove(hemiLight);
    scene.remove(keyLight);
    scene.remove(keyLight.target);
    scene.remove(rimLight);
    tileTex.dispose();
    plazaTex.dispose();

    const disposedGeos = new Set<THREE.BufferGeometry>();
    const disposedMats = new Set<THREE.Material>();
    group.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        if (m.geometry && !disposedGeos.has(m.geometry)) {
          disposedGeos.add(m.geometry);
          m.geometry.dispose();
        }
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mt) => {
          if (mt && !disposedMats.has(mt)) {
            disposedMats.add(mt);
            mt.dispose();
          }
        });
      }
    });
  };

  return {
    group,
    obstacles,
    hemiLight,
    keyLight,
    rimLight,
    setTheme: applyTheme,
    updateShadowFocus,
    update,
    dispose,
  };
}
