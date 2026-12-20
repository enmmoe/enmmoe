import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getGlbBufferFromCache, saveGlbBufferToCache } from '../game/assetCache';
import { OFFICIAL_3D_MODELS, OfficialModelVariant } from './officialModels';
import { FacialExpressionId, GlbInspectionReport } from './types';

export interface LoadedGlbCharacter {
  root: THREE.Group;
  modelRoot: THREE.Group;
  clothingGroup: THREE.Group;
  accessoryGroup: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  clips: THREE.AnimationClip[];
  morphMeshes: THREE.Mesh[];
  dimensions: {
    width: number;
    height: number;
    depth: number;
    headY: number;
  };
  cacheStatus: 'memory' | 'indexeddb' | 'network' | 'file';
  report: GlbInspectionReport;
  playClipByIndex: (index: number) => void;
  applyMorphExpression: (expr: FacialExpressionId) => void;
  dispose: () => void;
}

const MORPH_EXPRESSION_MAP: Record<FacialExpressionId, string[]> = {
  neutral: [],
  smile: ['mouthSmile', 'mouthSmileLeft', 'mouthSmileRight', 'smile', 'happy'],
  laugh: ['mouthSmile', 'mouthSmileLeft', 'mouthSmileRight', 'jawOpen', 'mouthOpen', 'laugh'],
  happy: ['mouthSmile', 'mouthSmileLeft', 'mouthSmileRight', 'cheekSquintLeft', 'cheekSquintRight'],
  surprised: ['jawOpen', 'mouthOpen', 'eyeWideLeft', 'eyeWideRight', 'browInnerUp', 'surprised'],
  sad: ['mouthFrownLeft', 'mouthFrownRight', 'browInnerUp', 'sad'],
  thinking: ['browDownLeft', 'mouthPucker', 'eyeLookUpLeft', 'thinking'],
};

const inFlightGlbFetches = new Map<string, Promise<{ buffer: ArrayBuffer; cacheStatus: 'indexeddb' | 'network' }>>();
const memoryGlbBuffers = new Map<string, ArrayBuffer>();

export interface LoadGlbUrlOptions {
  maxAnisotropy?: number;
  maxTextureSize?: number;
  normalizeHeightMeters?: number;
  onProgress?: (percent: number) => void;
}

/**
 * Downsamples a texture ONLY if the active WebGL GPU strictly cannot fit 4K textures
 * (gl.MAX_TEXTURE_SIZE < width/height). Preserves native 4K on all capable devices.
 */
function guardTextureAgainstMaxSize(tex: THREE.Texture, maxTextureSize: number): void {
  const img = tex.image as { width?: number; height?: number } | undefined;
  if (!img || !img.width || !img.height) return;
  const maxDim = Math.max(img.width, img.height);
  if (maxDim <= maxTextureSize || maxTextureSize <= 0) return;

  try {
    const scale = maxTextureSize / maxDim;
    const targetW = Math.max(64, Math.round(img.width * scale));
    const targetH = Math.max(64, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(tex.image as CanvasImageSource, 0, 0, targetW, targetH);
      tex.image = canvas;
      tex.needsUpdate = true;
    }
  } catch {
    // Keep original texture if canvas resize is unsupported
  }
}

export async function parseGlbArrayBuffer(params: {
  buffer: ArrayBuffer;
  sourceName: string;
  fileSizeBytes: number;
  cacheStatus: LoadedGlbCharacter['cacheStatus'];
  options?: LoadGlbUrlOptions;
}): Promise<LoadedGlbCharacter> {
  const { buffer, sourceName, fileSizeBytes, cacheStatus, options } = params;
  const maxAnisotropy = Math.max(1, Math.min(8, options?.maxAnisotropy ?? 4));
  const maxTextureSize = options?.maxTextureSize ?? 4096;

  // GLTFLoader.parse mutates/consumes slices safely, pass a clean copy when buffer is reused from memory
  const loader = new GLTFLoader();
  const gltf = await new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>(
    (resolve, reject) => {
      loader.parse(
        buffer.slice(0),
        '',
        (result) => resolve(result),
        (err) => reject(err)
      );
    }
  );

  const wrapperRoot = new THREE.Group();
  wrapperRoot.name = `glb_wrapper_${sourceName}`;
  const modelRoot = gltf.scene;
  modelRoot.name = `glb_model_${sourceName}`;
  wrapperRoot.add(modelRoot);

  let meshCount = 0;
  let triangleCount = 0;
  const matSet = new Set<THREE.Material>();
  const texSet = new Set<THREE.Texture>();
  const boneNames = new Set<string>();
  const morphNames = new Set<string>();
  const morphMeshes: THREE.Mesh[] = [];
  let hasSkinning = false;

  modelRoot.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      boneNames.add(obj.name || 'bone');
    }
    const skinned = obj as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh) {
      hasSkinning = true;
      if (skinned.skeleton?.bones) {
        skinned.skeleton.bones.forEach((b) => boneNames.add(b.name || 'bone'));
      }
    }
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      meshCount++;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (mesh.geometry) {
        const idx = mesh.geometry.index;
        triangleCount += idx
          ? Math.floor(idx.count / 3)
          : Math.floor((mesh.geometry.attributes.position?.count || 0) / 3);
      }
      if (mesh.morphTargetDictionary) {
        const keys = Object.keys(mesh.morphTargetDictionary);
        if (keys.length > 0) {
          morphMeshes.push(mesh);
          keys.forEach((k) => morphNames.add(k));
        }
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((mat) => {
        if (!mat) return;
        matSet.add(mat);
        const std = mat as THREE.MeshStandardMaterial;
        if (std.isMeshStandardMaterial) {
          std.envMapIntensity = Math.max(std.envMapIntensity ?? 1, 0.92);
          const configureTex = (t: THREE.Texture | null | undefined, isColor: boolean) => {
            if (!t) return;
            t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            t.anisotropy = maxAnisotropy;
            t.minFilter = THREE.LinearMipmapLinearFilter;
            t.magFilter = THREE.LinearFilter;
            t.generateMipmaps = true;
            guardTextureAgainstMaxSize(t, maxTextureSize);
            t.needsUpdate = true;
            texSet.add(t);
          };
          configureTex(std.map, true);
          configureTex(std.emissiveMap, true);
          configureTex(std.normalMap, false);
          configureTex(std.roughnessMap, false);
          configureTex(std.metalnessMap, false);
          std.needsUpdate = true;
        }
      });
    }
  });

  // Preserve exact real-world height when realistic (0.8m–2.4m), or normalize oversized custom uploads
  modelRoot.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(modelRoot);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  if (rawSize.y > 0.001) {
    const desired = options?.normalizeHeightMeters;
    if (desired && desired > 0) {
      modelRoot.scale.multiplyScalar(desired / rawSize.y);
      modelRoot.updateMatrixWorld(true);
    } else if (rawSize.y < 0.8 || rawSize.y > 2.4) {
      modelRoot.scale.multiplyScalar(1.72 / rawSize.y);
      modelRoot.updateMatrixWorld(true);
    }
  }

  const finalBox = new THREE.Box3().setFromObject(modelRoot);
  const finalSize = new THREE.Vector3();
  const finalCenter = new THREE.Vector3();
  finalBox.getSize(finalSize);
  finalBox.getCenter(finalCenter);

  // Center X/Z at 0 and stand feet flush on y = 0
  modelRoot.position.x -= finalCenter.x;
  modelRoot.position.z -= finalCenter.z;
  modelRoot.position.y -= finalBox.min.y;
  modelRoot.updateMatrixWorld(true);

  const clothingGroup = new THREE.Group();
  clothingGroup.name = 'fitted_3d_clothing';
  wrapperRoot.add(clothingGroup);

  const accessoryGroup = new THREE.Group();
  accessoryGroup.name = 'optional_accessories';
  wrapperRoot.add(accessoryGroup);

  const clips = gltf.animations || [];
  const mixer = clips.length > 0 ? new THREE.AnimationMixer(modelRoot) : null;
  let activeAction: THREE.AnimationAction | null = null;
  if (mixer && clips.length > 0) {
    activeAction = mixer.clipAction(clips[0]);
    activeAction.play();
  }

  const warnings: string[] = [];
  const recommendations: string[] = [];
  const hasFacialRig = morphNames.size > 0;
  const hasModularWardrobe = meshCount >= 4;

  if (!hasSkinning) {
    warnings.push(
      'No skeletal bones/skinning detected (0 bones) — whole-body turning, hover/stride bob & idle sway are active instead of joint bending.'
    );
    recommendations.push(
      'Rig a copy with a humanoid skeleton (Mixamo / Blender Rigify) to unlock full limb & walking cycles.'
    );
  }
  if (!hasFacialRig) {
    warnings.push(
      'No facial blendshapes detected (0 morph targets) — facial expression overlays remain neutral on the 3D head mesh.'
    );
    recommendations.push(
      'Add ARKit-compatible blendshapes (eyeBlink, mouthSmile, jawOpen) to enable live 3D expressions.'
    );
  }
  if (clips.length === 0) {
    warnings.push('No embedded animation clips found in GLB.');
    recommendations.push('Embed Idle/Walk/Wave GLTF AnimationClips in the rigged export.');
  }
  if (!hasModularWardrobe) {
    warnings.push(
      'Single fused mesh (1 mesh primitive) — Boutique outfits are not swapped onto this geometry to prevent clipping.'
    );
    recommendations.push(
      'Split garments into Top, Outerwear, Bottom, and Shoes meshes for modular 3D wardrobe swaps.'
    );
  }

  const report: GlbInspectionReport = {
    sourceName,
    sourceKind: 'glb',
    fileSizeBytes,
    meshCount,
    triangleCount,
    materialCount: matSet.size,
    embeddedTextureCount: texSet.size,
    boneCount: boneNames.size,
    boneSample: Array.from(boneNames).slice(0, 12),
    morphTargetNames: Array.from(morphNames).slice(0, 24),
    animationClipNames: clips.map((c, i) => c.name || `Clip ${i + 1}`),
    hasSkinning,
    hasFacialRig,
    hasModularWardrobe,
    warnings,
    recommendations,
  };

  const playClipByIndex = (index: number) => {
    if (!mixer || index < 0 || index >= clips.length) return;
    const next = mixer.clipAction(clips[index]);
    if (activeAction && activeAction !== next) {
      activeAction.fadeOut(0.35);
    }
    next.reset().fadeIn(0.35).play();
    activeAction = next;
  };

  const applyMorphExpression = (expr: FacialExpressionId) => {
    const targets = MORPH_EXPRESSION_MAP[expr] || [];
    morphMeshes.forEach((mesh) => {
      if (!mesh.morphTargetDictionary || !mesh.morphTargetInfluences) return;
      Object.entries(mesh.morphTargetDictionary).forEach(([name, idx]) => {
        const lower = name.toLowerCase();
        const hit = targets.some((t) => lower.includes(t.toLowerCase()));
        mesh.morphTargetInfluences![idx] = hit ? 0.85 : 0;
      });
    });
  };

  const dispose = () => {
    if (mixer) mixer.stopAllAction();
    // Dispose fitted clothing geometries/materials first without disposing shared textures.ts caches
    while (clothingGroup.children.length > 0) {
      const child = clothingGroup.children.pop()!;
      child.traverse((obj) => {
        const cm = obj as THREE.Mesh;
        if (cm.isMesh) {
          cm.geometry?.dispose();
          const cmMats = Array.isArray(cm.material) ? cm.material : [cm.material];
          cmMats.forEach((mt) => mt?.dispose());
        }
      });
    }
    wrapperRoot.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mt) => {
          const sm = mt as THREE.MeshStandardMaterial;
          sm.map?.dispose();
          sm.normalMap?.dispose();
          sm.roughnessMap?.dispose();
          sm.metalnessMap?.dispose();
          sm.emissiveMap?.dispose();
          mt?.dispose();
        });
      }
    });
  };

  return {
    root: wrapperRoot,
    modelRoot,
    clothingGroup,
    accessoryGroup,
    mixer,
    clips,
    morphMeshes,
    dimensions: {
      width: finalSize.x,
      height: finalSize.y,
      depth: finalSize.z,
      headY: finalSize.y * 0.905,
    },
    cacheStatus,
    report,
    playClipByIndex,
    applyMorphExpression,
    dispose,
  };
}

function isValidGlbBinary(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 12) return false;
  const view = new DataView(buffer);
  // Magic header "glTF" (0x46546C67 little-endian)
  return view.getUint32(0, true) === 0x46546c67;
}

async function fetchGlbBufferWithFallback(
  urls: string[],
  onProgress?: (percent: number) => void
): Promise<{ buffer: ArrayBuffer; resolvedUrl: string }> {
  let lastErr: unknown = null;

  for (const url of urls) {
    try {
      const response = await fetch(url, { mode: 'cors', cache: 'force-cache' });
      if (!response.ok) {
        lastErr = new Error(`HTTP ${response.status} while loading ${url}`);
        continue;
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html')) {
        // Ignore SPA HTML 404 rewrites when /models/*.glb isn't hosted on this origin
        lastErr = new Error(`Received HTML instead of GLB from ${url}`);
        continue;
      }

      const contentLength = Number(response.headers.get('content-length') || 0);
      let buffer: ArrayBuffer;

      if (response.body && contentLength > 0) {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.byteLength;
            onProgress?.(Math.min(99, Math.round((received / contentLength) * 100)));
          }
        }
        const merged = new Uint8Array(received);
        let offset = 0;
        for (const chunk of chunks) {
          merged.set(chunk, offset);
          offset += chunk.byteLength;
        }
        buffer = merged.buffer;
      } else {
        buffer = await response.arrayBuffer();
      }

      if (!isValidGlbBinary(buffer)) {
        lastErr = new Error(`Invalid binary glTF header from ${url}`);
        continue;
      }

      return { buffer, resolvedUrl: url };
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('Unable to load official GLB asset');
}

/**
 * Fetches or reads cached official GLB binary via Memory -> IndexedDB -> candidate HTTPS URLs,
 * preserving 4K textures with safe WebGL resource limits.
 */
export async function loadGlbFromUrl(
  url: string | string[],
  cacheKey: string,
  options?: LoadGlbUrlOptions
): Promise<LoadedGlbCharacter> {
  const candidateUrls = Array.isArray(url) ? url : [url];
  const primaryName = candidateUrls[0]?.split('/').pop() || cacheKey;

  const memBuf = memoryGlbBuffers.get(cacheKey);
  if (memBuf && isValidGlbBinary(memBuf)) {
    options?.onProgress?.(100);
    return parseGlbArrayBuffer({
      buffer: memBuf,
      sourceName: primaryName,
      fileSizeBytes: memBuf.byteLength,
      cacheStatus: 'memory',
      options,
    });
  }

  let fetchPromise = inFlightGlbFetches.get(cacheKey);
  if (!fetchPromise) {
    fetchPromise = (async () => {
      const cachedIdb = await getGlbBufferFromCache(cacheKey);
      if (cachedIdb && isValidGlbBinary(cachedIdb)) {
        memoryGlbBuffers.set(cacheKey, cachedIdb);
        options?.onProgress?.(100);
        return { buffer: cachedIdb, cacheStatus: 'indexeddb' as const };
      }

      const { buffer, resolvedUrl } = await fetchGlbBufferWithFallback(
        candidateUrls,
        options?.onProgress
      );

      options?.onProgress?.(100);
      memoryGlbBuffers.set(cacheKey, buffer);
      void saveGlbBufferToCache(cacheKey, resolvedUrl, buffer);
      return { buffer, cacheStatus: 'network' as const };
    })().finally(() => {
      inFlightGlbFetches.delete(cacheKey);
    });
    inFlightGlbFetches.set(cacheKey, fetchPromise);
  }

  const { buffer, cacheStatus } = await fetchPromise;
  return parseGlbArrayBuffer({
    buffer,
    sourceName: primaryName,
    fileSizeBytes: buffer.byteLength,
    cacheStatus,
    options,
  });
}

export function loadOfficialGlbCharacter(
  variant: OfficialModelVariant,
  options?: LoadGlbUrlOptions
): Promise<LoadedGlbCharacter> {
  const spec = OFFICIAL_3D_MODELS[variant];
  // Try same-origin /models/*.glb first (when deployed on Vercel), then canonical Vercel HTTPS fallback
  return loadGlbFromUrl([spec.localUrl, spec.url], spec.cacheKey, options);
}

/**
 * Loads and deeply inspects a user-supplied .glb / .gltf File directly in-browser.
 */
export async function loadAndInspectGlbFile(
  file: File,
  options?: LoadGlbUrlOptions
): Promise<LoadedGlbCharacter> {
  const buffer = await file.arrayBuffer();
  return parseGlbArrayBuffer({
    buffer,
    sourceName: file.name,
    fileSizeBytes: file.size,
    cacheStatus: 'file',
    options,
  });
}
