import * as THREE from 'three';

export type FabricKind = 'cotton' | 'knit' | 'denim' | 'fleece' | 'wool' | 'leather' | 'canvas';

export interface MaterialPbrMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

const textureCache = new Map<string, THREE.CanvasTexture>();
const mapSetCache = new Map<string, MaterialPbrMaps>();

function pseudoRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for procedural PBR texture');
  }
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  options: { srgb?: boolean; repeatX?: number; repeatY?: number; anisotropy?: number; wrap?: boolean } = {}
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  const wrap = options.wrap !== false ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  if (options.repeatX || options.repeatY) {
    tex.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  }
  tex.anisotropy = Math.max(1, Math.min(8, options.anisotropy ?? 4));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates paired albedo-detail, bump, and roughness maps for realistic skin pores & micro-variation.
 * Albedo stays near-neutral white so Three.js material.color multiplies cleanly for any skin tone.
 */
export function getSkinPbrMaps(anisotropy = 4): MaterialPbrMaps {
  const key = 'skin_pbr_v1';
  const existing = mapSetCache.get(key);
  if (existing) return existing;

  const size = 256;
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);

  const rand = pseudoRand(104729);
  aCtx.fillStyle = '#fbf6f3';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#969696'; // ~0.59 base skin roughness
  rCtx.fillRect(0, 0, size, size);

  // Subtle subsurface warmth blotches
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 10 + rand() * 28;
    const warm = rand() > 0.4;
    const grad = aCtx.createRadialGradient(x, y, 0, x, y, rad);
    grad.addColorStop(0, warm ? 'rgba(244,218,208,0.14)' : 'rgba(255,250,247,0.16)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    aCtx.fillStyle = grad;
    aCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // Fine skin pores & micro-relief
  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.6 + rand() * 1.1;
    const dark = Math.floor(110 + rand() * 35);
    bCtx.fillStyle = `rgb(${dark},${dark},${dark})`;
    bCtx.fillRect(x, y, r, r);

    const rv = Math.floor(138 + rand() * 48);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, r * 1.3, r * 1.3);

    aCtx.fillStyle = rand() > 0.5 ? 'rgba(232,208,198,0.08)' : 'rgba(255,248,244,0.07)';
    aCtx.fillRect(x, y, r, r);
  }

  const maps: MaterialPbrMaps = {
    map: configureTexture(albedoC, { srgb: true, repeatX: 2, repeatY: 2, anisotropy }),
    bumpMap: configureTexture(bumpC, { srgb: false, repeatX: 2, repeatY: 2, anisotropy }),
    roughnessMap: configureTexture(roughC, { srgb: false, repeatX: 2, repeatY: 2, anisotropy }),
  };
  mapSetCache.set(key, maps);
  return maps;
}

/**
 * Generates paired albedo-detail, bump, and roughness maps per fabric weave.
 */
export function getFabricPbrMaps(kind: FabricKind, anisotropy = 4): MaterialPbrMaps {
  const key = `fabric_${kind}_v1`;
  const existing = mapSetCache.get(key);
  if (existing) return existing;

  const size = 256;
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const rand = pseudoRand(kind.length * 7919 + kind.charCodeAt(0) * 97);

  aCtx.fillStyle = '#f2f2f2';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const baseRough =
    kind === 'leather' ? '#6e6e6e' : kind === 'wool' ? '#cfcfcf' : kind === 'fleece' ? '#dcdcdc' : '#c8c8c8';
  rCtx.fillStyle = baseRough;
  rCtx.fillRect(0, 0, size, size);

  if (kind === 'denim') {
    // Diagonal indigo twill weave
    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        const phase = ((x + y) / 4) % 4;
        const bright = phase === 0 ? 255 : phase === 1 ? 236 : 212;
        aCtx.fillStyle = `rgb(${bright},${bright},${Math.min(255, bright + 6)})`;
        aCtx.fillRect(x, y, 4, 2);
        const bv = phase === 0 ? 185 : phase === 1 ? 140 : 95;
        bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
        bCtx.fillRect(x, y, 4, 3);
      }
    }
    // Subtle slub grain
    for (let i = 0; i < 600; i++) {
      const y = rand() * size;
      aCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(180,190,210,0.08)';
      aCtx.fillRect(0, y, size, 1);
    }
  } else if (kind === 'knit') {
    // Ribbed vertical sweater knit
    for (let x = 0; x < size; x += 8) {
      for (let y = 0; y < size; y += 6) {
        aCtx.fillStyle = '#ffffff';
        aCtx.fillRect(x + 1, y, 3, 5);
        aCtx.fillStyle = '#dcdcdc';
        aCtx.fillRect(x + 4, y + 1, 3, 4);
        bCtx.fillStyle = '#c8c8c8';
        bCtx.fillRect(x + 1, y, 3, 5);
        bCtx.fillStyle = '#525252';
        bCtx.fillRect(x + 5, y, 2, 6);
        rCtx.fillStyle = '#e0e0e0';
        rCtx.fillRect(x, y, 4, 6);
      }
    }
  } else if (kind === 'cotton' || kind === 'canvas') {
    const step = kind === 'canvas' ? 6 : 3;
    for (let y = 0; y < size; y += step) {
      aCtx.fillStyle = y % (step * 2) === 0 ? 'rgba(255,255,255,0.42)' : 'rgba(215,215,215,0.42)';
      aCtx.fillRect(0, y, size, 1.5);
      bCtx.fillStyle = y % (step * 2) === 0 ? 'rgba(170,170,170,0.6)' : 'rgba(95,95,95,0.6)';
      bCtx.fillRect(0, y, size, 1.5);
    }
    for (let x = 0; x < size; x += step) {
      aCtx.fillStyle = x % (step * 2) === 0 ? 'rgba(255,255,255,0.34)' : 'rgba(210,210,210,0.34)';
      aCtx.fillRect(x, 0, 1.5, size);
      bCtx.fillStyle = x % (step * 2) === 0 ? 'rgba(180,180,180,0.5)' : 'rgba(105,105,105,0.5)';
      bCtx.fillRect(x, 0, 1.5, size);
    }
  } else if (kind === 'wool' || kind === 'fleece') {
    for (let i = 0; i < 3200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const w = 1 + rand() * (kind === 'fleece' ? 4 : 2);
      const h = 1 + rand() * 2;
      const v = Math.floor(215 + rand() * 38);
      aCtx.fillStyle = `rgb(${v},${v},${v})`;
      aCtx.fillRect(x, y, w, h);
      const bv = Math.floor(85 + rand() * 85);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x, y, w, h);
    }
  } else if (kind === 'leather') {
    for (let i = 0; i < 2000; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 1 + rand() * 2.5;
      const bv = Math.floor(110 + rand() * 45);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.beginPath();
      bCtx.arc(x, y, r, 0, Math.PI * 2);
      bCtx.fill();

      const rv = Math.floor(88 + rand() * 52);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x - 1, y - 1, 2.5, 2.5);
    }
  }

  const repeat = kind === 'knit' ? 2.8 : kind === 'denim' ? 2.4 : kind === 'leather' ? 2 : 3.2;
  const maps: MaterialPbrMaps = {
    map: configureTexture(albedoC, { srgb: true, repeatX: repeat, repeatY: repeat, anisotropy }),
    bumpMap: configureTexture(bumpC, { srgb: false, repeatX: repeat, repeatY: repeat, anisotropy }),
    roughnessMap: configureTexture(roughC, { srgb: false, repeatX: repeat, repeatY: repeat, anisotropy }),
  };
  mapSetCache.set(key, maps);
  return maps;
}

/**
 * Generates combed hair strand texture + bump for natural anisotropic-like sheen.
 */
export function getHairPbrMaps(anisotropy = 4): MaterialPbrMaps {
  const key = 'hair_pbr_v1';
  const existing = mapSetCache.get(key);
  if (existing) return existing;

  const size = 256;
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const rand = pseudoRand(31337);

  aCtx.fillStyle = '#dcdcdc';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#828282';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const w = 0.8 + rand() * 2.1;
    const bright = Math.floor(178 + rand() * 72);
    aCtx.fillStyle = `rgba(${bright},${bright},${bright},0.55)`;
    aCtx.fillRect(x, 0, w, size);

    const bv = Math.floor(70 + rand() * 140);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.65)`;
    bCtx.fillRect(x, 0, w, size);

    const rv = Math.floor(85 + rand() * 90);
    rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.55)`;
    rCtx.fillRect(x, 0, w, size);
  }

  // Subtle horizontal anisotropic gloss band
  const sheen = rCtx.createLinearGradient(0, 0, 0, size);
  sheen.addColorStop(0, 'rgba(200,200,200,0.35)');
  sheen.addColorStop(0.32, 'rgba(42,42,42,0.52)');
  sheen.addColorStop(0.5, 'rgba(130,130,130,0.2)');
  sheen.addColorStop(0.76, 'rgba(55,55,55,0.4)');
  sheen.addColorStop(1, 'rgba(200,200,200,0.35)');
  rCtx.fillStyle = sheen;
  rCtx.fillRect(0, 0, size, size);

  const maps: MaterialPbrMaps = {
    map: configureTexture(albedoC, { srgb: true, repeatX: 2, repeatY: 1, anisotropy }),
    bumpMap: configureTexture(bumpC, { srgb: false, repeatX: 2, repeatY: 1, anisotropy }),
    roughnessMap: configureTexture(roughC, { srgb: false, repeatX: 2, repeatY: 1, anisotropy }),
  };
  mapSetCache.set(key, maps);
  return maps;
}

/**
 * Generates high-detail layered eye texture (sclera, limbal ring, fibrous iris, pupil, soft catchlight).
 */
export function getEyeTexture(irisHex: string, anisotropy = 4): THREE.CanvasTexture {
  const key = `eye_${irisHex.toLowerCase()}`;
  const existing = textureCache.get(key);
  if (existing) return existing;

  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const cx = size / 2;
  const cy = size / 2;

  // Slightly warm off-white sclera with delicate outer edge shading
  const scleraGrad = ctx.createRadialGradient(cx, cy, size * 0.14, cx, cy, size * 0.5);
  scleraGrad.addColorStop(0, '#fcfaf7');
  scleraGrad.addColorStop(0.72, '#f4efea');
  scleraGrad.addColorStop(1, '#dfd5cf');
  ctx.fillStyle = scleraGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle iris shadow ring
  const irisR = size * 0.255;
  const baseColor = new THREE.Color(irisHex);
  const darkColor = baseColor.clone().multiplyScalar(0.32);
  const brightColor = baseColor.clone().lerp(new THREE.Color('#ffffff'), 0.34);

  const irisGrad = ctx.createRadialGradient(cx, cy + 4, irisR * 0.22, cx, cy, irisR);
  irisGrad.addColorStop(0, `#${brightColor.getHexString()}`);
  irisGrad.addColorStop(0.55, `#${baseColor.getHexString()}`);
  irisGrad.addColorStop(0.86, `#${darkColor.getHexString()}`);
  irisGrad.addColorStop(1, '#121014');

  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fillStyle = irisGrad;
  ctx.fill();

  // Radial iris fibers
  const rand = pseudoRand(5150);
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 84; i++) {
    const a = (i / 84) * Math.PI * 2 + (rand() - 0.5) * 0.04;
    ctx.rotate(a);
    ctx.strokeStyle = rand() > 0.45 ? 'rgba(255,255,255,0.16)' : 'rgba(18,14,18,0.22)';
    ctx.lineWidth = 0.8 + rand() * 1.1;
    ctx.beginPath();
    ctx.moveTo(irisR * 0.36, 0);
    ctx.lineTo(irisR * (0.72 + rand() * 0.2), 0);
    ctx.stroke();
    ctx.rotate(-a);
  }
  ctx.restore();

  // Pupil
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = '#0d0c10';
  ctx.fill();

  // Crisp studio catchlights
  ctx.beginPath();
  ctx.ellipse(cx - irisR * 0.32, cy - irisR * 0.34, irisR * 0.16, irisR * 0.12, -0.4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx + irisR * 0.28, cy + irisR * 0.28, irisR * 0.06, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.52)';
  ctx.fill();

  const tex = configureTexture(canvas, { srgb: true, anisotropy, wrap: false });
  textureCache.set(key, tex);
  return tex;
}

/**
 * Generates a soft feathered elliptical ground contact shadow texture.
 */
export function getContactShadowTexture(): THREE.CanvasTexture {
  const key = 'contact_shadow_v1';
  const existing = textureCache.get(key);
  if (existing) return existing;

  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(10, 12, 18, 0.42)');
  grad.addColorStop(0.45, 'rgba(10, 12, 18, 0.20)');
  grad.addColorStop(0.75, 'rgba(10, 12, 18, 0.06)');
  grad.addColorStop(1, 'rgba(10, 12, 18, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = configureTexture(canvas, { srgb: true, wrap: false, anisotropy: 1 });
  textureCache.set(key, tex);
  return tex;
}

/**
 * Subtle matte studio floor micro-grain texture.
 */
export function getStudioFloorTexture(isDark: boolean, anisotropy = 4): THREE.CanvasTexture {
  const key = isDark ? 'studio_floor_dark' : 'studio_floor_light';
  const existing = textureCache.get(key);
  if (existing) return existing;

  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  const rand = pseudoRand(isDark ? 9901 : 4409);
  ctx.fillStyle = isDark ? '#181a20' : '#efeff2';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const alpha = isDark ? 0.008 : 0.007;
    ctx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = configureTexture(canvas, { srgb: true, repeatX: 6, repeatY: 6, anisotropy });
  textureCache.set(key, tex);
  return tex;
}

export function disposeTextureCache(): void {
  textureCache.forEach((t) => t.dispose());
  textureCache.clear();
  mapSetCache.forEach((set) => {
    set.map.dispose();
    set.bumpMap.dispose();
    set.roughnessMap.dispose();
  });
  mapSetCache.clear();
}
