import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FacialExpressionId, GlbInspectionReport } from './types';

export interface LoadedGlbCharacter {
  root: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  clips: THREE.AnimationClip[];
  morphMeshes: THREE.Mesh[];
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

/**
 * Loads and deeply inspects a user-supplied .glb / .gltf File directly in-browser.
 * Never fabricates unsupported capabilities; reports exact bones, blendshapes, and clips.
 */
export async function loadAndInspectGlbFile(file: File): Promise<LoadedGlbCharacter> {
  const buffer = await file.arrayBuffer();
  const loader = new GLTFLoader();

  const gltf = await new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>((resolve, reject) => {
    loader.parse(
      buffer,
      '',
      (result) => resolve(result),
      (err) => reject(err)
    );
  });

  const root = gltf.scene;
  root.name = `uploaded_glb_${file.name}`;

  // Inspect geometry, materials, textures, bones, morph targets
  let meshCount = 0;
  let triangleCount = 0;
  const matSet = new Set<THREE.Material>();
  const texSet = new Set<THREE.Texture>();
  const boneNames = new Set<string>();
  const morphNames = new Set<string>();
  const morphMeshes: THREE.Mesh[] = [];
  let hasSkinning = false;

  root.traverse((obj) => {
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
          std.envMapIntensity = Math.max(std.envMapIntensity ?? 1, 0.9);
          if (std.map) {
            std.map.colorSpace = THREE.SRGBColorSpace;
            texSet.add(std.map);
          }
          if (std.normalMap) texSet.add(std.normalMap);
          if (std.roughnessMap) texSet.add(std.roughnessMap);
          if (std.metalnessMap) texSet.add(std.metalnessMap);
          std.needsUpdate = true;
        }
      });
    }
  });

  // Normalize scale to ~1.72m human height & ground feet flush at y = 0
  root.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(root);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  if (rawSize.y > 0.001) {
    const targetHeight = 1.72;
    const scale = targetHeight / rawSize.y;
    root.scale.setScalar(scale);
    root.updateMatrixWorld(true);
  }
  const scaledBox = new THREE.Box3().setFromObject(root);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);
  root.position.x -= scaledCenter.x;
  root.position.z -= scaledCenter.z;
  root.position.y -= scaledBox.min.y;

  const clips = gltf.animations || [];
  const mixer = clips.length > 0 ? new THREE.AnimationMixer(root) : null;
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
    warnings.push('No skeletal skinning detected — body animations require a rigged skeleton.');
    recommendations.push('Export the character with a humanoid armature (Mixamo / Ready Player Me / Blender Rigify).');
  }
  if (!hasFacialRig) {
    warnings.push('No facial morph targets / blendshapes found in this .glb.');
    recommendations.push('Add ARKit-style blendshapes (eyeBlinkLeft, mouthSmileLeft, jawOpen, browInnerUp) for facial expressions.');
  }
  if (clips.length === 0) {
    warnings.push('No embedded animation clips were found in this .glb.');
    recommendations.push('Embed idle, walk, wave, sit, and talk AnimationClips or retarget from Mixamo.');
  }
  if (!hasModularWardrobe) {
    warnings.push('Character appears to be a single fused mesh — individual clothing swaps cannot hide base garments cleanly.');
    recommendations.push('Split clothing into named separate meshes (Top, Jacket, Bottom, Shoes, Accessories) for zero-clipping swaps.');
  }

  const report: GlbInspectionReport = {
    sourceName: file.name,
    sourceKind: 'glb',
    fileSizeBytes: file.size,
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
    root.traverse((obj) => {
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
          mt?.dispose();
        });
      }
    });
  };

  return {
    root,
    mixer,
    clips,
    morphMeshes,
    report,
    playClipByIndex,
    applyMorphExpression,
    dispose,
  };
}
