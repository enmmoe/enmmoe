import * as THREE from 'three';
import {
  BOTTOM_GARMENTS_3D,
  BottomGarmentItem,
  SHOES_GARMENTS_3D,
  ShoesGarmentItem,
  TOP_GARMENTS_3D,
  TopGarmentItem,
} from './clothingCatalog3D';
import { OfficialModelVariant } from './officialModels';
import { getFabricPbrMaps } from './textures';
import { Outfit3DSelection } from '../game/types';

interface PolarRing {
  y: number;
  cx: number;
  cz: number;
  radii: Float32Array; // length = SECTOR_COUNT
}

interface ArmRing {
  t: number; // 0 = shoulder, 1 = wrist
  center: THREE.Vector3;
  axis: THREE.Vector3;
  uAxis: THREE.Vector3;
  vAxis: THREE.Vector3;
  radii: Float32Array; // length = ARM_SECTOR_COUNT
}

interface FootFootprint {
  side: 'left' | 'right';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  cx: number;
  cz: number;
  width: number;
  length: number;
  ankleY: number;
  ankleRadius: number;
  instepHeight: number;
}

export interface BodyContourProfile {
  variant: OfficialModelVariant;
  height: number;
  crotchY: number;
  hipY: number;
  waistY: number;
  chestY: number;
  armpitY: number;
  shoulderY: number;
  neckBaseY: number;
  torsoRings: PolarRing[];
  leftLegRings: PolarRing[];
  rightLegRings: PolarRing[];
  leftArmRings: ArmRing[];
  rightArmRings: ArmRing[];
  leftFoot: FootFootprint;
  rightFoot: FootFootprint;
}

const TORSO_SECTORS = 36;
const LEG_SECTORS = 26;
const ARM_SECTORS = 22;

const profileCache = new WeakMap<THREE.Object3D, BodyContourProfile>();

function buildSectorAngles(count: number): Float32Array {
  const arr = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    arr[i] = (i / count) * Math.PI * 2;
  }
  return arr;
}

const TORSO_ANGLES = buildSectorAngles(TORSO_SECTORS);
const LEG_ANGLES = buildSectorAngles(LEG_SECTORS);
const ARM_ANGLES = buildSectorAngles(ARM_SECTORS);

function fillAndSmoothRadii(raw: Float32Array, fallbackRadius: number, passes = 2): Float32Array {
  const n = raw.length;
  const filled = new Float32Array(n);

  let validCount = 0;
  let sumValid = 0;
  for (let i = 0; i < n; i++) {
    if (raw[i] > 0.005) {
      validCount++;
      sumValid += raw[i];
    }
  }
  const avg = validCount > 0 ? sumValid / validCount : fallbackRadius;

  // Interpolate missing sectors from nearest valid neighbors
  for (let i = 0; i < n; i++) {
    if (raw[i] > 0.005) {
      filled[i] = raw[i];
      continue;
    }
    let prevDist = 1;
    let prevVal = avg;
    for (let step = 1; step < n; step++) {
      const idx = (i - step + n) % n;
      if (raw[idx] > 0.005) {
        prevDist = step;
        prevVal = raw[idx];
        break;
      }
    }
    let nextDist = 1;
    let nextVal = avg;
    for (let step = 1; step < n; step++) {
      const idx = (i + step) % n;
      if (raw[idx] > 0.005) {
        nextDist = step;
        nextVal = raw[idx];
        break;
      }
    }
    const w = nextDist / (prevDist + nextDist);
    filled[i] = prevVal * w + nextVal * (1 - w);
  }

  let cur = filled;
  for (let p = 0; p < passes; p++) {
    const next = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const l = cur[(i - 1 + n) % n];
      const c = cur[i];
      const r = cur[(i + 1) % n];
      // Strictly never dip below raw sampled vertex radius (prevents clipping)
      next[i] = Math.max(raw[i], l * 0.24 + c * 0.52 + r * 0.24);
    }
    cur = next;
  }

  return cur;
}

/**
 * Extracts real polar body contours from the loaded GLB mesh once and caches it per modelRoot.
 */
export function extractBodyProfile(
  modelRoot: THREE.Object3D,
  variant: OfficialModelVariant
): BodyContourProfile {
  const cached = profileCache.get(modelRoot);
  if (cached) return cached;

  const isMan = variant === 'man';
  const defaultH = isMan ? 1.8 : 1.68;

  // Collect all vertices in wrapperRoot space (modelRoot already stands with feet at y=0, centered X/Z=0)
  const parent = modelRoot.parent;
  if (parent) parent.updateMatrixWorld(true);
  else modelRoot.updateMatrixWorld(true);

  const invParent = parent ? parent.matrixWorld.clone().invert() : new THREE.Matrix4();
  const relMat = new THREE.Matrix4();
  const v = new THREE.Vector3();

  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];

  let maxY = 0;

  modelRoot.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const posAttr = mesh.geometry.getAttribute('position');
    if (!posAttr) return;

    relMat.multiplyMatrices(invParent, mesh.matrixWorld);
    const total = posAttr.count;
    // Subsample evenly up to ~65k verts per character for fast <5ms fitting while hitting every surface
    const step = total > 65000 ? Math.max(1, Math.floor(total / 65000)) : 1;

    for (let i = 0; i < total; i += step) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(relMat);
      xs.push(v.x);
      ys.push(v.y);
      zs.push(v.z);
      if (v.y > maxY) maxY = v.y;
    }
  });

  const height = maxY > 1.2 ? maxY : defaultH;
  const crotchY = isMan ? height * 0.402 : height * 0.405;
  const hipY = height * 0.495;
  const waistY = isMan ? height * 0.595 : height * 0.592;
  const chestY = isMan ? height * 0.725 : height * 0.72;
  const armpitY = isMan ? height * 0.755 : height * 0.755;
  const shoulderY = isMan ? height * 0.822 : height * 0.818;
  const neckBaseY = isMan ? height * 0.848 : height * 0.844;

  // Continuous arm exclusion X threshold so waist/hip contours never step sharply
  const getTorsoArmCutoffX = (y: number): number => {
    if (y >= armpitY) {
      const t = Math.min(1, (y - armpitY) / Math.max(0.02, shoulderY - armpitY));
      return (isMan ? 0.235 : 0.205) + t * (isMan ? 0.03 : 0.025);
    }
    if (y >= waistY) {
      const t = (y - waistY) / Math.max(0.02, armpitY - waistY);
      return (isMan ? 0.205 : 0.185) + t * (isMan ? 0.03 : 0.02);
    }
    const hipT = Math.max(0, Math.min(1, (waistY - y) / Math.max(0.02, waistY - hipY)));
    return (isMan ? 0.205 : 0.185) + hipT * (isMan ? 0.025 : 0.035);
  };

  const count = ys.length;

  const sampleTorsoRing = (yTarget: number, halfBand = 0.018): PolarRing => {
    const cutoff = getTorsoArmCutoffX(yTarget);
    let sumX = 0;
    let sumZ = 0;
    let nPts = 0;

    for (let i = 0; i < count; i++) {
      const y = ys[i];
      if (Math.abs(y - yTarget) > halfBand) continue;
      if (Math.abs(xs[i]) > cutoff) continue;
      sumX += xs[i];
      sumZ += zs[i];
      nPts++;
    }

    const cx = nPts > 0 ? sumX / nPts : 0;
    const cz = nPts > 0 ? sumZ / nPts : isMan ? -0.01 : 0.01;
    const raw = new Float32Array(TORSO_SECTORS);

    for (let i = 0; i < count; i++) {
      const y = ys[i];
      if (Math.abs(y - yTarget) > halfBand) continue;
      if (Math.abs(xs[i]) > cutoff) continue;
      const dx = xs[i] - cx;
      const dz = zs[i] - cz;
      const r = Math.hypot(dx, dz);
      let ang = Math.atan2(dz, dx);
      if (ang < 0) ang += Math.PI * 2;
      const sec = Math.min(TORSO_SECTORS - 1, Math.floor((ang / (Math.PI * 2)) * TORSO_SECTORS));
      if (r > raw[sec]) raw[sec] = r;
    }

    return {
      y: yTarget,
      cx,
      cz,
      radii: fillAndSmoothRadii(raw, isMan ? 0.15 : 0.125, 2),
    };
  };

  const torsoRings: PolarRing[] = [];
  const torsoLevels = 20;
  const torsoMinY = crotchY;
  const torsoMaxY = neckBaseY;
  for (let li = 0; li < torsoLevels; li++) {
    const y = torsoMinY + (li / (torsoLevels - 1)) * (torsoMaxY - torsoMinY);
    torsoRings.push(sampleTorsoRing(y, 0.02));
  }

  const sampleLegRings = (side: 'left' | 'right'): PolarRing[] => {
    const rings: PolarRing[] = [];
    const legLevels = 16;
    const yStart = height * 0.058;
    const yEnd = crotchY + 0.015;
    for (let li = 0; li < legLevels; li++) {
      const yTarget = yStart + (li / (legLevels - 1)) * (yEnd - yStart);
      let sumX = 0;
      let sumZ = 0;
      let nPts = 0;
      for (let i = 0; i < count; i++) {
        if (Math.abs(ys[i] - yTarget) > 0.022) continue;
        if (side === 'left' ? xs[i] <= 0.018 : xs[i] >= -0.018) continue;
        if (Math.abs(xs[i]) > 0.29) continue; // exclude low hands
        sumX += xs[i];
        sumZ += zs[i];
        nPts++;
      }
      const fallbackCx = side === 'left' ? 0.12 : -0.12;
      const cx = nPts > 0 ? sumX / nPts : fallbackCx;
      const cz = nPts > 0 ? sumZ / nPts : -0.02;
      const raw = new Float32Array(LEG_SECTORS);
      for (let i = 0; i < count; i++) {
        if (Math.abs(ys[i] - yTarget) > 0.022) continue;
        if (side === 'left' ? xs[i] <= 0.018 : xs[i] >= -0.018) continue;
        if (Math.abs(xs[i]) > 0.29) continue;
        const dx = xs[i] - cx;
        const dz = zs[i] - cz;
        const r = Math.hypot(dx, dz);
        if (r > 0.16) continue;
        let ang = Math.atan2(dz, dx);
        if (ang < 0) ang += Math.PI * 2;
        const sec = Math.min(LEG_SECTORS - 1, Math.floor((ang / (Math.PI * 2)) * LEG_SECTORS));
        if (r > raw[sec]) raw[sec] = r;
      }
      rings.push({
        y: yTarget,
        cx,
        cz,
        radii: fillAndSmoothRadii(raw, 0.068, 2),
      });
    }
    return rings;
  };

  const sampleArmRings = (side: 'left' | 'right'): ArmRing[] => {
    const sign = side === 'left' ? 1 : -1;
    const shoulderPt = new THREE.Vector3(
      sign * (isMan ? 0.215 : 0.175),
      isMan ? height * 0.788 : height * 0.785,
      isMan ? -0.024 : -0.012
    );
    const wristPt = new THREE.Vector3(
      sign * (isMan ? 0.485 : 0.395),
      isMan ? height * 0.515 : height * 0.51,
      isMan ? 0.022 : 0.02
    );
    const armVec = new THREE.Vector3().subVectors(wristPt, shoulderPt);
    const armLenSq = armVec.lengthSq();
    const axis = armVec.clone().normalize();
    const refUp = new THREE.Vector3(0, 1, 0);
    const uAxis = new THREE.Vector3().crossVectors(refUp, axis).normalize();
    const vAxis = new THREE.Vector3().crossVectors(axis, uAxis).normalize();

    const rings: ArmRing[] = [];
    const stations = 10;
    const tmp = new THREE.Vector3();

    for (let si = 0; si < stations; si++) {
      const t = si / (stations - 1);
      const center = shoulderPt.clone().lerp(wristPt, t);
      const raw = new Float32Array(ARM_SECTORS);

      for (let i = 0; i < count; i++) {
        if (sign > 0 ? xs[i] < shoulderPt.x * 0.96 : xs[i] > shoulderPt.x * 0.96) continue;
        if (ys[i] < wristPt.y - 0.04 || ys[i] > shoulderY + 0.025) continue;
        tmp.set(xs[i], ys[i], zs[i]).sub(shoulderPt);
        const proj = tmp.dot(armVec) / armLenSq;
        if (Math.abs(proj - t) > 0.095) continue;

        const radialVec = tmp.sub(armVec.clone().multiplyScalar(proj));
        const du = radialVec.dot(uAxis);
        const dv = radialVec.dot(vAxis);
        const r = Math.hypot(du, dv);
        // Reject chest/head/collarbone spillover near shoulder (t ~ 0)
        const maxAllowedR = (isMan ? 0.072 : 0.058) * (1 - t * 0.32);
        if (r > maxAllowedR) continue;

        let ang = Math.atan2(dv, du);
        if (ang < 0) ang += Math.PI * 2;
        const sec = Math.min(ARM_SECTORS - 1, Math.floor((ang / (Math.PI * 2)) * ARM_SECTORS));
        if (r > raw[sec]) raw[sec] = r;
      }

      rings.push({
        t,
        center,
        axis,
        uAxis,
        vAxis,
        radii: fillAndSmoothRadii(raw, isMan ? 0.052 : 0.042, 2),
      });
    }

    return rings;
  };

  const sampleFoot = (side: 'left' | 'right', legRings: PolarRing[]): FootFootprint => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let maxFootY = 0;

    for (let i = 0; i < count; i++) {
      if (ys[i] > height * 0.068) continue;
      if (side === 'left' ? xs[i] <= 0.025 : xs[i] >= -0.025) continue;
      if (Math.abs(xs[i]) > 0.34) continue;
      if (xs[i] < minX) minX = xs[i];
      if (xs[i] > maxX) maxX = xs[i];
      if (zs[i] < minZ) minZ = zs[i];
      if (zs[i] > maxZ) maxZ = zs[i];
      if (ys[i] > maxFootY) maxFootY = ys[i];
    }

    if (!Number.isFinite(minX)) {
      const sign = side === 'left' ? 1 : -1;
      minX = sign > 0 ? 0.09 : -0.22;
      maxX = sign > 0 ? 0.22 : -0.09;
      minZ = -0.11;
      maxZ = 0.16;
      maxFootY = 0.095;
    }

    const ankleRing = legRings[0];
    let ankleAvgR = 0;
    for (let k = 0; k < ankleRing.radii.length; k++) ankleAvgR += ankleRing.radii[k];
    ankleAvgR /= ankleRing.radii.length;

    return {
      side,
      minX,
      maxX,
      minZ,
      maxZ,
      cx: (minX + maxX) * 0.5,
      cz: (minZ + maxZ) * 0.5,
      width: maxX - minX,
      length: maxZ - minZ,
      ankleY: ankleRing.y,
      ankleRadius: ankleAvgR,
      instepHeight: Math.max(0.088, maxFootY),
    };
  };

  const leftLegRings = sampleLegRings('left');
  const rightLegRings = sampleLegRings('right');

  const profile: BodyContourProfile = {
    variant,
    height,
    crotchY,
    hipY,
    waistY,
    chestY,
    armpitY,
    shoulderY,
    neckBaseY,
    torsoRings,
    leftLegRings,
    rightLegRings,
    leftArmRings: sampleArmRings('left'),
    rightArmRings: sampleArmRings('right'),
    leftFoot: sampleFoot('left', leftLegRings),
    rightFoot: sampleFoot('right', rightLegRings),
  };

  profileCache.set(modelRoot, profile);
  return profile;
}

function interpolatePolarRing(rings: PolarRing[], targetY: number): PolarRing {
  if (targetY <= rings[0].y) return rings[0];
  const last = rings[rings.length - 1];
  if (targetY >= last.y) return last;

  for (let i = 0; i < rings.length - 1; i++) {
    const a = rings[i];
    const b = rings[i + 1];
    if (targetY >= a.y && targetY <= b.y) {
      const t = (targetY - a.y) / Math.max(0.0001, b.y - a.y);
      const n = a.radii.length;
      const radii = new Float32Array(n);
      for (let s = 0; s < n; s++) {
        radii[s] = a.radii[s] * (1 - t) + b.radii[s] * t;
      }
      return {
        y: targetY,
        cx: a.cx * (1 - t) + b.cx * t,
        cz: a.cz * (1 - t) + b.cz * t,
        radii,
      };
    }
  }
  return last;
}

interface LoftRingPoint {
  positions: Float32Array; // count * 3
}

function buildLoftedSurface(
  rings: LoftRingPoint[],
  sectors: number,
  options: { capTopInnerOffset?: number; capBottomInnerOffset?: number } = {}
): THREE.BufferGeometry {
  const ringCount = rings.length;
  const cols = sectors + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < ringCount; r++) {
    const vCoord = r / Math.max(1, ringCount - 1);
    const pts = rings[r].positions;
    for (let s = 0; s <= sectors; s++) {
      const idx = (s % sectors) * 3;
      positions.push(pts[idx], pts[idx + 1], pts[idx + 2]);
      uvs.push(s / sectors, vCoord);
    }
  }

  for (let r = 0; r < ringCount - 1; r++) {
    for (let s = 0; s < sectors; s++) {
      const a = r * cols + s;
      const b = r * cols + s + 1;
      const c = (r + 1) * cols + s + 1;
      const d = (r + 1) * cols + s;
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  // Optional inward-tucked hem/collar thickness lip so openings look substantial, not paper-thin
  if (options.capTopInnerOffset && ringCount >= 2) {
    const topPts = rings[ringCount - 1].positions;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let s = 0; s < sectors; s++) {
      cx += topPts[s * 3];
      cy += topPts[s * 3 + 1];
      cz += topPts[s * 3 + 2];
    }
    cx /= sectors;
    cy /= sectors;
    cz /= sectors;

    const baseStart = positions.length / 3;
    for (let s = 0; s <= sectors; s++) {
      const idx = (s % sectors) * 3;
      const dx = topPts[idx] - cx;
      const dz = topPts[idx + 2] - cz;
      const len = Math.max(0.001, Math.hypot(dx, dz));
      const scale = Math.max(0.3, (len - options.capTopInnerOffset) / len);
      positions.push(
        cx + dx * scale,
        topPts[idx + 1] - 0.006,
        cz + dz * scale
      );
      uvs.push(s / sectors, 1);
    }
    const topStart = (ringCount - 1) * cols;
    for (let s = 0; s < sectors; s++) {
      const o0 = topStart + s;
      const o1 = topStart + s + 1;
      const i0 = baseStart + s;
      const i1 = baseStart + s + 1;
      indices.push(o0, i0, o1);
      indices.push(o1, i0, i1);
    }
  }

  if (options.capBottomInnerOffset && ringCount >= 2) {
    const botPts = rings[0].positions;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let s = 0; s < sectors; s++) {
      cx += botPts[s * 3];
      cy += botPts[s * 3 + 1];
      cz += botPts[s * 3 + 2];
    }
    cx /= sectors;
    cy /= sectors;
    cz /= sectors;

    const baseStart = positions.length / 3;
    for (let s = 0; s <= sectors; s++) {
      const idx = (s % sectors) * 3;
      const dx = botPts[idx] - cx;
      const dz = botPts[idx + 2] - cz;
      const len = Math.max(0.001, Math.hypot(dx, dz));
      const scale = Math.max(0.3, (len - options.capBottomInnerOffset) / len);
      positions.push(
        cx + dx * scale,
        botPts[idx + 1] + 0.005,
        cz + dz * scale
      );
      uvs.push(s / sectors, 0);
    }
    for (let s = 0; s < sectors; s++) {
      const o0 = s;
      const o1 = s + 1;
      const i0 = baseStart + s;
      const i1 = baseStart + s + 1;
      indices.push(o0, o1, i0);
      indices.push(o1, i1, i0);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeFabricMaterial(
  itemColor: string,
  fabric: TopGarmentItem['fabric'],
  roughnessOverride?: number
): THREE.MeshStandardMaterial {
  const maps = getFabricPbrMaps(fabric, 4);
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(itemColor),
    map: maps.map,
    bumpMap: maps.bumpMap,
    bumpScale: fabric === 'knit' ? 0.006 : fabric === 'denim' ? 0.0045 : 0.003,
    roughnessMap: maps.roughnessMap,
    roughness: roughnessOverride ?? (fabric === 'leather' ? 0.44 : fabric === 'wool' ? 0.88 : 0.84),
    metalness: fabric === 'leather' ? 0.06 : 0.01,
    side: THREE.DoubleSide,
  });
}

function buildTopGarmentMeshGroup(
  item: TopGarmentItem,
  profile: BodyContourProfile
): THREE.Group {
  const group = new THREE.Group();
  group.name = item.riggingSpec.nodeName;
  group.userData = { garmentSlot: 'top', itemId: item.id, riggingSpec: item.riggingSpec };
  if (item.silhouette === 'none') return group;

  const isMan = profile.variant === 'man';
  const mainMat = makeFabricMaterial(item.color, item.fabric);
  const trimMat = makeFabricMaterial(item.trimColor, item.fabric, 0.88);

  const isOuter = item.silhouette === 'blazer' || item.silhouette === 'jacket' || item.silhouette === 'hoodie';
  const baseEase = Math.max(0.015, item.riggingSpec.surfaceClearanceMm * 0.001 + 0.003);

  // Torso vertical extent (overlaps cleanly over waistband with zero midriff/shorts peek)
  const hemY =
    item.silhouette === 'blazer' || item.silhouette === 'jacket'
      ? profile.hipY + 0.01
      : profile.waistY - 0.072;
  const topY = profile.neckBaseY - 0.015;

  const ringCount = 15;
  const torsoLoft: LoftRingPoint[] = [];

  // Layer Top cleanly outside Bottom waistband & skirt yoke across entire waist zone (+28mm)
  for (let ri = 0; ri < ringCount; ri++) {
    const t = ri / (ringCount - 1);
    const y = hemY + t * (topY - hemY);
    const sampled = interpolatePolarRing(profile.torsoRings, y);
    const pts = new Float32Array(TORSO_SECTORS * 3);

    const waistOverlap = Math.max(0, 1 - t * 1.65);
    const hemFlare = Math.pow(waistOverlap, 0.7) * (isOuter ? 0.018 : 0.014);
    const chestDrape = Math.sin(t * Math.PI) * (isOuter ? 0.007 : 0.003);

    for (let s = 0; s < TORSO_SECTORS; s++) {
      const ang = TORSO_ANGLES[s];
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);

      let vertexY = y;
      if (ri === ringCount - 1 && sinA > 0) {
        const frontFactor = Math.pow(sinA, 1.4);
        const neckDrop =
          item.silhouette === 'blazer'
            ? 0.072
            : item.silhouette === 'tshirt' || item.silhouette === 'blouse'
            ? 0.048
            : 0.032;
        vertexY -= frontFactor * neckDrop;
      }

      const r = sampled.radii[s] + baseEase + hemFlare + chestDrape;
      pts[s * 3] = sampled.cx + cosA * r;
      pts[s * 3 + 1] = vertexY;
      pts[s * 3 + 2] = sampled.cz + sinA * r;
    }
    torsoLoft.push({ positions: pts });
  }

  const torsoGeo = buildLoftedSurface(torsoLoft, TORSO_SECTORS, {
    capTopInnerOffset: 0.012,
    capBottomInnerOffset: 0.008,
  });
  const torsoMesh = new THREE.Mesh(torsoGeo, mainMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  group.add(torsoMesh);

  // Sculpted rib hem cuff cleanly below/outside torso hem
  if (item.silhouette === 'crewneck' || item.silhouette === 'hoodie') {
    const botPts = torsoLoft[0].positions;
    const ribLoft: LoftRingPoint[] = [0, 1].map((idx) => {
      const copy = new Float32Array(botPts.length);
      for (let i = 0; i < copy.length; i += 3) {
        copy[i] = botPts[i] * 1.012;
        copy[i + 1] = botPts[i + 1] + (idx === 0 ? -0.022 : 0.006);
        copy[i + 2] = botPts[i + 2] * 1.012;
      }
      return { positions: copy };
    });
    const ribMesh = new THREE.Mesh(
      buildLoftedSurface(ribLoft, TORSO_SECTORS, { capBottomInnerOffset: 0.008 }),
      trimMat
    );
    ribMesh.castShadow = true;
    group.add(ribMesh);
  }

  // Collar band / hoodie hood / tailored blazer neckline + tonal buttons
  if (item.silhouette === 'blazer' || item.silhouette === 'jacket') {
    const neckPts = torsoLoft[torsoLoft.length - 1].positions;
    const collarLoft: LoftRingPoint[] = [0, 1].map((step) => {
      const p = new Float32Array(neckPts.length);
      for (let i = 0; i < neckPts.length; i += 3) {
        p[i] = neckPts[i] * 1.012;
        p[i + 1] = neckPts[i + 1] + (step === 0 ? -0.018 : 0.012);
        p[i + 2] = neckPts[i + 2] * 1.012;
      }
      return { positions: p };
    });
    const blazerCollar = new THREE.Mesh(
      buildLoftedSurface(collarLoft, TORSO_SECTORS),
      mainMat
    );
    group.add(blazerCollar);

    const buttonMat = new THREE.MeshStandardMaterial({
      color: 0x15171c,
      roughness: 0.35,
      metalness: 0.5,
    });
    for (let bi = 0; bi < 2; bi++) {
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.006, 12), buttonMat);
      btn.rotation.x = Math.PI / 2;
      btn.position.set(
        0,
        profile.waistY + 0.02 + bi * 0.064,
        (isMan ? 0.148 : 0.132) + baseEase + 0.008
      );
      group.add(btn);
    }
  } else if (item.silhouette === 'hoodie') {
    const hoodMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.098, 0.036, 12, 24, Math.PI * 1.4),
      mainMat
    );
    hoodMesh.rotation.x = Math.PI * 0.42;
    hoodMesh.rotation.z = Math.PI * 0.78;
    hoodMesh.position.set(0, profile.neckBaseY - 0.025, isMan ? -0.048 : -0.04);
    hoodMesh.castShadow = true;
    group.add(hoodMesh);

    [-0.028, 0.028].forEach((dx) => {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.1, 8), trimMat);
      cord.position.set(dx, profile.chestY + 0.075, (isMan ? 0.132 : 0.12) + baseEase + 0.003);
      group.add(cord);
    });
  } else {
    const neckPts = torsoLoft[torsoLoft.length - 1].positions;
    const neckLoft: LoftRingPoint[] = [0, 1].map((step) => {
      const p = new Float32Array(neckPts.length);
      for (let i = 0; i < neckPts.length; i += 3) {
        p[i] = neckPts[i] * 1.008;
        p[i + 1] = neckPts[i + 1] + (step === 0 ? -0.012 : 0.008);
        p[i + 2] = neckPts[i + 2] * 1.008;
      }
      return { positions: p };
    });
    const collarMesh = new THREE.Mesh(buildLoftedSurface(neckLoft, TORSO_SECTORS), trimMat);
    group.add(collarMesh);
  }

  // Sleeves fitted symmetrically along real arm trajectories
  const isShortSleeve = item.silhouette === 'tshirt';
  const maxStationIdx = isShortSleeve ? 4 : 8;
  const sleeveEase = isOuter ? 0.016 : 0.012;

  const buildSleeve = (armRings: ArmRing[]) => {
    const stations = armRings.slice(0, maxStationIdx + 1);
    const sleeveLoft: LoftRingPoint[] = stations.map((ar, idx) => {
      const pts = new Float32Array(ARM_SECTORS * 3);
      const tArm = idx / Math.max(1, stations.length - 1);
      const elbowEase = Math.sin(tArm * Math.PI) * 0.01;
      const flare = idx === stations.length - 1 ? 0.004 : idx === 0 ? 0.006 : 0.002;
      for (let s = 0; s < ARM_SECTORS; s++) {
        const ang = ARM_ANGLES[s];
        const r = Math.min(isMan ? 0.074 : 0.06, ar.radii[s]) + sleeveEase + flare + elbowEase;
        const px =
          ar.center.x +
          ar.uAxis.x * Math.cos(ang) * r +
          ar.vAxis.x * Math.sin(ang) * r;
        const py =
          ar.center.y +
          ar.uAxis.y * Math.cos(ang) * r +
          ar.vAxis.y * Math.sin(ang) * r;
        const pz =
          ar.center.z +
          ar.uAxis.z * Math.cos(ang) * r +
          ar.vAxis.z * Math.sin(ang) * r;
        pts[s * 3] = px;
        pts[s * 3 + 1] = py;
        pts[s * 3 + 2] = pz;
      }
      return { positions: pts };
    });

    const sleeveGeo = buildLoftedSurface(sleeveLoft, ARM_SECTORS, {
      capBottomInnerOffset: 0.01,
    });
    const sleeveMesh = new THREE.Mesh(sleeveGeo, mainMat);
    sleeveMesh.castShadow = true;
    sleeveMesh.receiveShadow = true;
    group.add(sleeveMesh);

    // Tailored symmetrical shoulder cap using average station-1 radius (never bloated!)
    const refSt = stations[1] || stations[0];
    let avgR = 0;
    for (let k = 0; k < refSt.radii.length; k++) avgR += refSt.radii[k];
    avgR /= refSt.radii.length;
    const capRadius = Math.min(isMan ? 0.078 : 0.064, avgR + sleeveEase + 0.012);
    const capMesh = new THREE.Mesh(new THREE.SphereGeometry(capRadius, 14, 10), mainMat);
    capMesh.position.copy(stations[0].center);
    capMesh.scale.set(0.96, 0.88, 0.96);
    capMesh.castShadow = true;
    group.add(capMesh);
  };

  buildSleeve(profile.leftArmRings);
  buildSleeve(profile.rightArmRings);

  return group;
}

function buildBottomGarmentMeshGroup(
  item: BottomGarmentItem,
  profile: BodyContourProfile
): THREE.Group {
  const group = new THREE.Group();
  group.name = item.riggingSpec.nodeName;
  group.userData = { garmentSlot: 'bottom', itemId: item.id, riggingSpec: item.riggingSpec };
  if (item.silhouette === 'none') return group;

  const mainMat = makeFabricMaterial(item.color, item.fabric);
  const trimMat = makeFabricMaterial(item.trimColor, item.fabric, 0.72);
  const baseEase = item.riggingSpec.surfaceClearanceMm * 0.001;

  // Tailored Waistband + Pelvis shell covering original shorts cleanly
  const waistTopY = profile.waistY + 0.018;

  // Waistband accent ring
  const wbLoft: LoftRingPoint[] = [0, 1].map((step) => {
    const y = waistTopY - 0.032 + step * 0.038;
    const sampled = interpolatePolarRing(profile.torsoRings, y);
    const pts = new Float32Array(TORSO_SECTORS * 3);
    for (let s = 0; s < TORSO_SECTORS; s++) {
      const ang = TORSO_ANGLES[s];
      const r = sampled.radii[s] + baseEase + 0.001;
      pts[s * 3] = sampled.cx + Math.cos(ang) * r;
      pts[s * 3 + 1] = y;
      pts[s * 3 + 2] = sampled.cz + Math.sin(ang) * r;
    }
    return { positions: pts };
  });
  const wbMesh = new THREE.Mesh(
    buildLoftedSurface(wbLoft, TORSO_SECTORS, { capTopInnerOffset: 0.014 }),
    trimMat
  );
  wbMesh.castShadow = true;
  group.add(wbMesh);

  if (item.silhouette === 'pleated_skirt') {
    // Graceful A-line pleated midi skirt: fitted hip yoke transitioning cleanly below Top hem
    const skirtBottomY = profile.height * 0.36;
    const skirtLevels = 12;
    const skirtLoft: LoftRingPoint[] = [];

    for (let ri = 0; ri < skirtLevels; ri++) {
      const t = ri / (skirtLevels - 1);
      const y = skirtBottomY + t * (waistTopY - 0.015 - skirtBottomY);
      const sampled =
        y >= profile.hipY - 0.02
          ? interpolatePolarRing(profile.torsoRings, y)
          : interpolatePolarRing(profile.torsoRings, profile.hipY - 0.02);

      const pts = new Float32Array(TORSO_SECTORS * 3);
      // Keep top 22% (y > hipY) snug under tops so tops never z-fight skirt flare
      const flareT = t > 0.78 ? 0 : Math.pow(1 - t / 0.78, 1.05);
      const flare = flareT * 0.095;

      for (let s = 0; s < TORSO_SECTORS; s++) {
        const ang = TORSO_ANGLES[s];
        const pleatWave = flareT * Math.cos(ang * 16) * 0.0065;
        const r = sampled.radii[s] + baseEase + flare + pleatWave;
        pts[s * 3] = sampled.cx + Math.cos(ang) * r;
        pts[s * 3 + 1] = y;
        pts[s * 3 + 2] = sampled.cz + Math.sin(ang) * r;
      }
      skirtLoft.push({ positions: pts });
    }

    const skirtMesh = new THREE.Mesh(
      buildLoftedSurface(skirtLoft, TORSO_SECTORS, { capBottomInnerOffset: 0.016 }),
      mainMat
    );
    skirtMesh.castShadow = true;
    skirtMesh.receiveShadow = true;
    group.add(skirtMesh);
    return group;
  }

  // Trousers / Jeans / Wide Pants: continuous pelvis coverage down to crotch + seamless leg blend
  const pelvisBotY = profile.crotchY + 0.005;
  const pelvisLevels = 9;
  const pelvisLoft: LoftRingPoint[] = [];
  for (let ri = 0; ri < pelvisLevels; ri++) {
    const t = ri / (pelvisLevels - 1);
    const y = pelvisBotY + t * (waistTopY - 0.015 - pelvisBotY);
    const sampled = interpolatePolarRing(profile.torsoRings, y);
    const pts = new Float32Array(TORSO_SECTORS * 3);
    const extraWide = item.silhouette === 'wide_pants' ? (1 - t) * 0.01 : 0.0;
    // Gently tuck bottom edge inward near crotch so leg tubes wrap cleanly without a skirt ridge
    const botTuck = ri === 0 ? -0.006 : 0;
    for (let s = 0; s < TORSO_SECTORS; s++) {
      const ang = TORSO_ANGLES[s];
      const r = sampled.radii[s] + baseEase + extraWide + botTuck;
      pts[s * 3] = sampled.cx + Math.cos(ang) * r;
      pts[s * 3 + 1] = y;
      pts[s * 3 + 2] = sampled.cz + Math.sin(ang) * r;
    }
    pelvisLoft.push({ positions: pts });
  }
  const pelvisMesh = new THREE.Mesh(buildLoftedSurface(pelvisLoft, TORSO_SECTORS), mainMat);
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  group.add(pelvisMesh);

  // Subtle recessed saddle gusset bridging thighs underneath without protruding forward
  const saddleMesh = new THREE.Mesh(new THREE.SphereGeometry(0.082, 14, 10), mainMat);
  saddleMesh.scale.set(1.05, 0.65, 0.82);
  saddleMesh.position.set(0, profile.crotchY + 0.025, profile.variant === 'man' ? -0.024 : -0.01);
  saddleMesh.castShadow = true;
  group.add(saddleMesh);

  const buildLegTube = (legRings: PolarRing[]) => {
    const legMinY = profile.height * 0.058; // crisp ankle hem above shoe outsole
    const legMaxY = profile.crotchY + 0.045;
    const legLevels = 14;
    const legLoft: LoftRingPoint[] = [];

    for (let ri = 0; ri < legLevels; ri++) {
      const t = ri / (legLevels - 1);
      const y = legMinY + t * (legMaxY - legMinY);
      const sampled = interpolatePolarRing(legRings, Math.min(y, legRings[legRings.length - 1].y));
      const pts = new Float32Array(LEG_SECTORS * 3);

      const calfIdx = Math.max(0, 1 - t);
      const extraDrape =
        item.silhouette === 'wide_pants'
          ? 0.018 + calfIdx * 0.022
          : item.silhouette === 'trousers'
          ? 0.01 + calfIdx * 0.012
          : 0.006 + calfIdx * 0.008;
      const topBlendScale = t > 0.84 ? 1 - (t - 0.84) * 1.4 : 1;

      for (let s = 0; s < LEG_SECTORS; s++) {
        const ang = LEG_ANGLES[s];
        const r = (sampled.radii[s] + baseEase + extraDrape) * topBlendScale;
        pts[s * 3] = sampled.cx + Math.cos(ang) * r;
        pts[s * 3 + 1] = y;
        pts[s * 3 + 2] = sampled.cz + Math.sin(ang) * r;
      }
      legLoft.push({ positions: pts });
    }

    const legMesh = new THREE.Mesh(
      buildLoftedSurface(legLoft, LEG_SECTORS, { capBottomInnerOffset: 0.014 }),
      mainMat
    );
    legMesh.castShadow = true;
    legMesh.receiveShadow = true;
    group.add(legMesh);
  };

  buildLegTube(profile.leftLegRings);
  buildLegTube(profile.rightLegRings);

  return group;
}

function buildSingleShoe(
  item: ShoesGarmentItem,
  foot: FootFootprint,
  mainMat: THREE.Material,
  soleMat: THREE.Material
): THREE.Group {
  const shoe = new THREE.Group();
  const clearX = 0.016;
  const clearZ = 0.018;

  const width = foot.width + clearX * 2;
  const length = foot.length + clearZ * 2;
  const soleThickness = item.silhouette === 'sneakers' ? 0.026 : 0.02;

  const shape = new THREE.Shape();
  const hw = width * 0.5;
  const hl = length * 0.5;
  const toeR = hw * 0.92;
  const heelR = hw * 0.82;

  shape.moveTo(-heelR, -hl + heelR);
  shape.absarc(0, -hl + heelR, heelR, Math.PI, Math.PI * 2, false);
  shape.lineTo(toeR, hl - toeR);
  shape.absarc(0, hl - toeR, toeR, 0, Math.PI, false);
  shape.closePath();

  const soleGeo = new THREE.ExtrudeGeometry(shape, {
    depth: soleThickness,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 2,
    curveSegments: 14,
  });
  soleGeo.rotateX(Math.PI / 2);

  const soleMesh = new THREE.Mesh(soleGeo, soleMat);
  soleMesh.position.set(foot.cx, soleThickness + 0.004, foot.cz);
  soleMesh.castShadow = true;
  soleMesh.receiveShadow = true;
  shoe.add(soleMesh);

  // Upper foot enclosure covering arch & instep completely
  const upperHeight =
    item.silhouette === 'boots' ? 0.165 : item.silhouette === 'sneakers' ? 0.105 : 0.088;

  const upperGeo = new THREE.ExtrudeGeometry(shape, {
    depth: upperHeight * 0.62,
    bevelEnabled: true,
    bevelThickness: 0.013,
    bevelSize: 0.001,
    bevelSegments: 3,
    curveSegments: 14,
  });
  upperGeo.rotateX(Math.PI / 2);
  upperGeo.scale(0.96, 1, 0.96);

  const upperBase = new THREE.Mesh(upperGeo, mainMat);
  upperBase.position.set(foot.cx, soleThickness + upperHeight * 0.64, foot.cz);
  upperBase.castShadow = true;
  shoe.add(upperBase);

  // Compact ankle collar staying tucked cleanly inside trouser hems
  const collarH = item.silhouette === 'boots' ? 0.15 : item.silhouette === 'sneakers' ? 0.068 : 0.048;
  const collarR = Math.max(foot.ankleRadius + 0.011, hw * 0.64);
  const collarGeo = new THREE.CylinderGeometry(collarR * 0.98, collarR * 1.1, collarH, 20);
  const collarMesh = new THREE.Mesh(collarGeo, mainMat);
  collarMesh.position.set(
    foot.cx,
    soleThickness + collarH * 0.5 + 0.014,
    foot.minZ + collarR * 1.08
  );
  collarMesh.castShadow = true;
  shoe.add(collarMesh);

  if (item.silhouette === 'sneakers') {
    const laceMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.65,
    });
    for (let li = 0; li < 3; li++) {
      const lace = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0032, 0.0032, hw * 0.85, 8),
        laceMat
      );
      lace.rotation.z = Math.PI / 2;
      lace.position.set(
        foot.cx,
        soleThickness + 0.088 + li * 0.006,
        foot.cz + 0.015 + li * 0.022
      );
      shoe.add(lace);
    }
  } else if (item.silhouette === 'loafers') {
    const strap = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.82, 0.01, 0.032),
      mainMat
    );
    strap.position.set(foot.cx, soleThickness + 0.082, foot.cz + 0.018);
    shoe.add(strap);
  }

  return shoe;
}

function buildShoesGarmentMeshGroup(
  item: ShoesGarmentItem,
  profile: BodyContourProfile
): THREE.Group {
  const group = new THREE.Group();
  group.name = item.riggingSpec.nodeName;
  group.userData = { garmentSlot: 'shoes', itemId: item.id, riggingSpec: item.riggingSpec };
  if (item.silhouette === 'none') return group;

  const mainMat = makeFabricMaterial(item.color, item.fabric, 0.42);
  const soleMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(item.soleColor),
    roughness: 0.65,
    metalness: 0.04,
  });

  group.add(buildSingleShoe(item, profile.leftFoot, mainMat, soleMat));
  group.add(buildSingleShoe(item, profile.rightFoot, mainMat, soleMat));
  return group;
}

export function disposeClothingGroup(clothingGroup: THREE.Group): void {
  while (clothingGroup.children.length > 0) {
    const child = clothingGroup.children.pop()!;
    child.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mt) => {
          mt?.dispose();
        });
      }
    });
  }
}

/**
 * Fits and mounts replaceable 3D Top, Bottom, and Shoes geometry onto the loaded official GLB.
 */
export function applyOutfit3DToCharacter(params: {
  clothingGroup: THREE.Group;
  modelRoot: THREE.Object3D;
  variant: OfficialModelVariant;
  outfit?: Outfit3DSelection;
}): void {
  const { clothingGroup, modelRoot, variant, outfit } = params;
  disposeClothingGroup(clothingGroup);

  if (!outfit) return;

  const profile = extractBodyProfile(modelRoot, variant);

  const topItem = TOP_GARMENTS_3D.find((t) => t.id === outfit.topId);
  if (topItem && topItem.silhouette !== 'none') {
    clothingGroup.add(buildTopGarmentMeshGroup(topItem, profile));
  }

  const bottomItem = BOTTOM_GARMENTS_3D.find((b) => b.id === outfit.bottomId);
  if (bottomItem && bottomItem.silhouette !== 'none') {
    clothingGroup.add(buildBottomGarmentMeshGroup(bottomItem, profile));
  }

  const shoesItem = SHOES_GARMENTS_3D.find((s) => s.id === outfit.shoesId);
  if (shoesItem && shoesItem.silhouette !== 'none') {
    clothingGroup.add(buildShoesGarmentMeshGroup(shoesItem, profile));
  }
}
