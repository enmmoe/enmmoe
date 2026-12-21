import * as THREE from 'three';

function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  return [c, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  opts: {
    srgb?: boolean;
    repeatX?: number;
    repeatY?: number;
    anisotropy?: number;
    clamp?: boolean;
  } = {}
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  const wrap = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  if (opts.repeatX || opts.repeatY) {
    tex.repeat.set(opts.repeatX ?? 1, opts.repeatY ?? 1);
  }
  tex.anisotropy = Math.max(1, Math.min(8, opts.anisotropy ?? 4));
  tex.needsUpdate = true;
  return tex;
}

export interface DistrictTexturePack {
  asphalt: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  plazaTile: THREE.CanvasTexture;
  grass: THREE.CanvasTexture;
  brickRed: THREE.CanvasTexture;
  concreteWarm: THREE.CanvasTexture;
  concreteSlate: THREE.CanvasTexture;
  travertine: THREE.CanvasTexture;
  windowGridDay: THREE.CanvasTexture;
  windowGridEmissive: THREE.CanvasTexture;
  awningStripeCafe: THREE.CanvasTexture;
  awningStripeBakery: THREE.CanvasTexture;
  makeSign: (title: string, subtitle: string, bg: string, fg: string, accent?: string) => THREE.CanvasTexture;
  makeShopWindow: (theme: 'cafe' | 'boutique' | 'studio' | 'mart' | 'ramen') => THREE.CanvasTexture;
  dispose: () => void;
}

export function createDistrictTexturePack(anisotropy = 4): DistrictTexturePack {
  const created: THREE.CanvasTexture[] = [];
  const track = (t: THREE.CanvasTexture) => {
    created.push(t);
    return t;
  };

  // Asphalt road grain
  const [asphC, asph] = makeCanvas(512);
  const rngA = createRng(1101);
  asph.fillStyle = '#383C44';
  asph.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9500; i++) {
    const x = rngA() * 512;
    const y = rngA() * 512;
    const v = 42 + Math.floor(rngA() * 34);
    asph.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    asph.fillRect(x, y, 2, 2);
  }
  for (let i = 0; i < 18; i++) {
    const y = rngA() * 512;
    asph.fillStyle = 'rgba(255,255,255,0.025)';
    asph.fillRect(0, y, 512, 3 + rngA() * 14);
  }
  const asphalt = track(finalizeTexture(asphC, { repeatX: 18, repeatY: 3, anisotropy }));

  // Granite Seoul sidewalk pavers
  const [swC, sw] = makeCanvas(512);
  const rngS = createRng(2203);
  sw.fillStyle = '#C9C9C4';
  sw.fillRect(0, 0, 512, 512);
  const paver = 64;
  for (let row = 0; row < 8; row++) {
    const off = (row % 2) * 32;
    for (let col = -1; col < 9; col++) {
      const shade = 192 + Math.floor(rngS() * 24);
      const warm = Math.floor((rngS() - 0.5) * 8);
      sw.fillStyle = `rgb(${shade + warm},${shade + warm - 1},${shade - 3})`;
      sw.fillRect(col * paver + off + 2, row * paver + 2, paver - 4, paver - 4);
      sw.strokeStyle = 'rgba(90,94,102,0.34)';
      sw.lineWidth = 2;
      sw.strokeRect(col * paver + off + 1, row * paver + 1, paver - 2, paver - 2);
    }
  }
  for (let i = 0; i < 3200; i++) {
    sw.fillStyle = rngS() > 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(60,64,72,0.08)';
    sw.fillRect(rngS() * 512, rngS() * 512, 2, 2);
  }
  const sidewalk = track(finalizeTexture(swC, { repeatX: 28, repeatY: 28, anisotropy }));

  // Central Plaza warm limestone tiles
  const [plC, pl] = makeCanvas(512);
  const rngP = createRng(3307);
  pl.fillStyle = '#DED8CC';
  pl.fillRect(0, 0, 512, 512);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const base = 216 + Math.floor(rngP() * 18);
      pl.fillStyle = `rgb(${base},${base - 6},${base - 17})`;
      pl.fillRect(c * 128 + 3, r * 128 + 3, 122, 122);
      pl.strokeStyle = 'rgba(130,122,108,0.28)';
      pl.lineWidth = 3;
      pl.strokeRect(c * 128 + 1.5, r * 128 + 1.5, 125, 125);
    }
  }
  const plazaTile = track(finalizeTexture(plC, { repeatX: 5, repeatY: 5, anisotropy }));

  // Park grass lawn
  const [grC, gr] = makeCanvas(512);
  const rngG = createRng(4409);
  gr.fillStyle = '#6A935A';
  gr.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 5500; i++) {
    const x = rngG() * 512;
    const y = rngG() * 512;
    const g = 115 + Math.floor(rngG() * 55);
    const r = Math.floor(g * 0.68 + rngG() * 14);
    const b = Math.floor(g * 0.56);
    gr.fillStyle = `rgba(${r},${g},${b},0.65)`;
    gr.fillRect(x, y, 2 + rngG() * 2, 4 + rngG() * 4);
  }
  const grass = track(finalizeTexture(grC, { repeatX: 6, repeatY: 6, anisotropy }));

  // Seongsu warm red brick facade
  const [brC, br] = makeCanvas(512);
  const rngB = createRng(5501);
  br.fillStyle = '#B8AAA0'; // mortar
  br.fillRect(0, 0, 512, 512);
  const bh = 24;
  const bw = 64;
  for (let row = 0; row < 22; row++) {
    const off = (row % 2) * (bw / 2);
    for (let col = -1; col < 10; col++) {
      const rr = 152 + Math.floor(rngB() * 34);
      const gg = 76 + Math.floor(rngB() * 26);
      const bb = 62 + Math.floor(rngB() * 22);
      br.fillStyle = `rgb(${rr},${gg},${bb})`;
      br.fillRect(col * bw + off + 2, row * bh + 2, bw - 4, bh - 4);
    }
  }
  const brickRed = track(finalizeTexture(brC, { repeatX: 2.2, repeatY: 2, anisotropy }));

  // Warm Korean concrete / stucco
  const [coC, co] = makeCanvas(512);
  const rngC = createRng(6607);
  co.fillStyle = '#E6E1D8';
  co.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 128) {
    co.strokeStyle = 'rgba(130,124,116,0.2)';
    co.lineWidth = 2;
    co.beginPath();
    co.moveTo(0, y);
    co.lineTo(512, y);
    co.stroke();
  }
  for (let x = 0; x < 512; x += 256) {
    co.beginPath();
    co.moveTo(x, 0);
    co.lineTo(x, 512);
    co.stroke();
  }
  for (let i = 0; i < 4000; i++) {
    co.fillStyle = rngC() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(90,86,80,0.05)';
    co.fillRect(rngC() * 512, rngC() * 512, 2, 2);
  }
  const concreteWarm = track(finalizeTexture(coC, { repeatX: 2, repeatY: 2, anisotropy }));

  // Cool slate modern facade
  const [slC, sl] = makeCanvas(512);
  const rngSl = createRng(7703);
  sl.fillStyle = '#7F8A96';
  sl.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 64) {
    sl.fillStyle = 'rgba(40,48,58,0.18)';
    sl.fillRect(0, y, 512, 2);
  }
  for (let i = 0; i < 2400; i++) {
    sl.fillStyle = rngSl() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(20,25,32,0.06)';
    sl.fillRect(rngSl() * 512, rngSl() * 512, 3, 2);
  }
  const concreteSlate = track(finalizeTexture(slC, { repeatX: 2, repeatY: 2, anisotropy }));

  // Travertine stone facade (Boutique)
  const [trC, tr] = makeCanvas(512);
  const rngTr = createRng(8801);
  tr.fillStyle = '#EFEAE0';
  tr.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 90; i++) {
    const y = rngTr() * 512;
    tr.fillStyle = `rgba(195,182,162,${0.08 + rngTr() * 0.14})`;
    tr.fillRect(0, y, 512, 2 + rngTr() * 4);
  }
  for (let r = 0; r < 8; r++) {
    tr.fillStyle = 'rgba(150,140,126,0.22)';
    tr.fillRect(0, r * 64, 512, 2);
  }
  const travertine = track(finalizeTexture(trC, { repeatX: 2, repeatY: 1.5, anisotropy }));

  // Apartment / office window grid (albedo + emissive)
  const [wgC, wg] = makeCanvas(512);
  const [weC, we] = makeCanvas(512);
  const rngW = createRng(9907);
  wg.fillStyle = '#2A3442';
  wg.fillRect(0, 0, 512, 512);
  we.fillStyle = '#000000';
  we.fillRect(0, 0, 512, 512);

  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const x = c * 128 + 18;
      const y = r * 128 + 20;
      const w = 92;
      const h = 84;
      const grad = wg.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, '#5A7898');
      grad.addColorStop(0.55, '#3E556E');
      grad.addColorStop(1, '#263445');
      wg.fillStyle = grad;
      wg.fillRect(x, y, w, h);

      // Curtain / interior suggestion
      wg.fillStyle = 'rgba(255,255,255,0.12)';
      wg.fillRect(x + 6, y + 6, w * 0.25, h - 12);
      wg.strokeStyle = '#1E242E';
      wg.lineWidth = 4;
      wg.strokeRect(x, y, w, h);
      wg.beginPath();
      wg.moveTo(x + w / 2, y);
      wg.lineTo(x + w / 2, y + h);
      wg.stroke();

      // Warm lit window emissive mask (some rooms lit at night)
      if (rngW() > 0.36) {
        const warm = rngW() > 0.25;
        we.fillStyle = warm ? '#FFE2A8' : '#CFE6FF';
        we.fillRect(x + 4, y + 4, w - 8, h - 8);
        we.fillStyle = 'rgba(0,0,0,0.45)';
        we.fillRect(x + w / 2 - 2, y, 4, h);
      }
    }
  }
  const windowGridDay = track(finalizeTexture(wgC, { anisotropy }));
  const windowGridEmissive = track(finalizeTexture(weC, { anisotropy }));

  // Striped café & bakery awnings
  const buildAwning = (c1: string, c2: string) => {
    const [ac, ctx] = makeCanvas(256, 128);
    for (let x = 0; x < 256; x += 32) {
      ctx.fillStyle = (x / 32) % 2 === 0 ? c1 : c2;
      ctx.fillRect(x, 0, 32, 128);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(0, 108, 256, 20);
    return track(finalizeTexture(ac, { repeatX: 2.2, repeatY: 1, anisotropy }));
  };
  const awningStripeCafe = buildAwning('#2F5243', '#F5EFE6');
  const awningStripeBakery = buildAwning('#1E3A5F', '#F7F3EA');

  const makeSign = (
    title: string,
    subtitle: string,
    bg: string,
    fg: string,
    accent = '#0A84FF'
  ): THREE.CanvasTexture => {
    const [c, ctx] = makeCanvas(512, 128);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 14, 128);
    ctx.fillStyle = fg;
    ctx.font = '700 44px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 260, subtitle ? 50 : 64);
    if (subtitle) {
      ctx.globalAlpha = 0.82;
      ctx.font = '500 26px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(subtitle, 260, 92);
      ctx.globalAlpha = 1;
    }
    return track(finalizeTexture(c, { clamp: true, anisotropy }));
  };

  const makeShopWindow = (
    theme: 'cafe' | 'boutique' | 'studio' | 'mart' | 'ramen'
  ): THREE.CanvasTexture => {
    const [c, ctx] = makeCanvas(512, 256);
    if (theme === 'cafe') {
      const g = ctx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, '#5E4635');
      g.addColorStop(0.55, '#C89D6C');
      g.addColorStop(1, '#3D2E24');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 256);
      // Warm pendant lamps
      [110, 256, 402].forEach((lx) => {
        ctx.strokeStyle = '#1E1610';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(lx, 0);
        ctx.lineTo(lx, 58);
        ctx.stroke();
        const halo = ctx.createRadialGradient(lx, 68, 4, lx, 68, 52);
        halo.addColorStop(0, 'rgba(255,244,205,0.95)');
        halo.addColorStop(1, 'rgba(255,214,140,0)');
        ctx.fillStyle = halo;
        ctx.fillRect(lx - 52, 16, 104, 104);
      });
      // Bar counter + pastry display
      ctx.fillStyle = '#4B372A';
      ctx.fillRect(32, 152, 448, 86);
      ctx.fillStyle = 'rgba(255,250,240,0.45)';
      ctx.fillRect(280, 118, 170, 38);
      // Window mullions
      ctx.fillStyle = '#23201E';
      ctx.fillRect(168, 0, 8, 256);
      ctx.fillRect(336, 0, 8, 256);
    } else if (theme === 'boutique') {
      ctx.fillStyle = '#EFECE6';
      ctx.fillRect(0, 0, 512, 256);
      ctx.fillStyle = '#DFD8CC';
      ctx.fillRect(0, 188, 512, 68);
      // Minimal clothing rack + silhouettes
      ctx.strokeStyle = '#24272D';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(64, 74);
      ctx.lineTo(240, 74);
      ctx.stroke();
      const colors = ['#203048', '#D7CBB9', '#7C8A98', '#E9E4DC'];
      colors.forEach((col, i) => {
        ctx.fillStyle = col;
        ctx.fillRect(82 + i * 38, 80, 26, 76);
      });
      // Display podium right
      ctx.fillStyle = '#D5CDC0';
      ctx.fillRect(332, 130, 104, 58);
      ctx.fillStyle = '#2C3A4F';
      ctx.fillRect(362, 64, 44, 66);
      ctx.fillStyle = '#1B1D22';
      ctx.fillRect(252, 0, 8, 256);
    } else if (theme === 'studio') {
      ctx.fillStyle = '#2A2F38';
      ctx.fillRect(0, 0, 512, 256);
      // Softbox glow
      const sb = ctx.createRadialGradient(170, 120, 12, 170, 120, 140);
      sb.addColorStop(0, 'rgba(220,238,255,0.92)');
      sb.addColorStop(1, 'rgba(42,47,56,0)');
      ctx.fillStyle = sb;
      ctx.fillRect(20, 0, 320, 256);
      // Framed prints on wall
      [310, 385, 445].forEach((fx) => {
        ctx.fillStyle = '#F2F4F7';
        ctx.fillRect(fx, 56, 48, 66);
        ctx.fillStyle = '#7596BC';
        ctx.fillRect(fx + 6, 62, 36, 54);
      });
      ctx.fillStyle = '#181B22';
      ctx.fillRect(252, 0, 10, 256);
    } else if (theme === 'mart') {
      ctx.fillStyle = '#F5FAFF';
      ctx.fillRect(0, 0, 512, 256);
      // Bright Seoul convenience store cooler aisles
      ctx.fillStyle = '#0A84FF';
      ctx.fillRect(0, 0, 512, 26);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#E3EEF9' : '#D4E4F5';
        ctx.fillRect(24 + i * 78, 46, 66, 152);
        for (let r = 0; r < 4; r++) {
          ctx.fillStyle = ['#4E8DF5', '#34C759', '#FF9F0A', '#FF453A'][((i + r) % 4)];
          ctx.fillRect(30 + i * 78, 62 + r * 32, 54, 14);
        }
      }
      ctx.fillStyle = '#DCE2EA';
      ctx.fillRect(0, 206, 512, 50);
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, 256);
      g.addColorStop(0, '#5A3A28');
      g.addColorStop(1, '#2D1E16');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 256);
      // Warm noren curtain top
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = '#24364C';
        ctx.fillRect(16 + i * 124, 0, 110, 68);
        ctx.fillStyle = '#F4EFE6';
        ctx.fillRect(58 + i * 124, 24, 26, 20);
      }
      // Glow lanterns
      [120, 256, 392].forEach((lx) => {
        const lh = ctx.createRadialGradient(lx, 125, 6, lx, 125, 60);
        lh.addColorStop(0, 'rgba(255,220,160,0.9)');
        lh.addColorStop(1, 'rgba(255,160,80,0)');
        ctx.fillStyle = lh;
        ctx.fillRect(lx - 60, 65, 120, 120);
      });
    }
    // Crisp glass diagonal reflection
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.moveTo(40, 0);
    ctx.lineTo(130, 0);
    ctx.lineTo(60, 256);
    ctx.lineTo(-10, 256);
    ctx.closePath();
    ctx.fill();
    return track(finalizeTexture(c, { clamp: true, anisotropy }));
  };

  return {
    asphalt,
    sidewalk,
    plazaTile,
    grass,
    brickRed,
    concreteWarm,
    concreteSlate,
    travertine,
    windowGridDay,
    windowGridEmissive,
    awningStripeCafe,
    awningStripeBakery,
    makeSign,
    makeShopWindow,
    dispose: () => {
      created.forEach((t) => t.dispose());
    },
  };
}
