export type OfficialModelVariant = 'man' | 'woman';

export interface OfficialModelSpec {
  id: OfficialModelVariant;
  gender: 'male' | 'female';
  label: string;
  koreanLabel: string;
  localUrl: string;
  url: string;
  cacheKey: string;
  heightMeters: number;
  vertexCount: number;
  triangleCount: number;
  textureResolution: string;
  summary: string;
}

export const OFFICIAL_3D_MODELS: Record<OfficialModelVariant, OfficialModelSpec> = {
  man: {
    id: 'man',
    gender: 'male',
    label: 'Man',
    koreanLabel: '남성 베이스',
    localUrl: '/models/man-base-character.glb',
    url: 'https://enmmoe.vercel.app/models/man-base-character.glb',
    cacheKey: 'enmmoe_official_glb_man_v1',
    heightMeters: 1.8,
    vertexCount: 143446,
    triangleCount: 262348,
    textureResolution: '4096×4096 PBR (BaseColor, Normal, MetallicRoughness)',
    summary: 'Single static unrigged 4K mesh (0 bones, 0 morphs, 0 clips)',
  },
  woman: {
    id: 'woman',
    gender: 'female',
    label: 'Woman',
    koreanLabel: '여성 베이스',
    localUrl: '/models/woman-base-character.glb',
    url: 'https://enmmoe.vercel.app/models/woman-base-character.glb',
    cacheKey: 'enmmoe_official_glb_woman_v1',
    heightMeters: 1.68,
    vertexCount: 166130,
    triangleCount: 305702,
    textureResolution: '4096×4096 PBR (BaseColor, Normal, MetallicRoughness)',
    summary: 'Single static unrigged 4K mesh (0 bones, 0 morphs, 0 clips)',
  },
};

export interface RiggingWorkflowStep {
  stage: string;
  title: string;
  details: string;
  preservesOriginals: boolean;
}

export const COMPATIBLE_RIGGING_WORKFLOW: RiggingWorkflowStep[] = [
  {
    stage: 'Step 1 — Non-Destructive Copy',
    title: 'Duplicate original .glb in Blender (keep raw Vercel GLBs untouched)',
    details:
      'Import man-base-character.glb / woman-base-character.glb into Blender 4.x, keep geometry topology + 4K UV maps intact, and work strictly on a copy named *-rigged.glb.',
    preservesOriginals: true,
  },
  {
    stage: 'Step 2 — Humanoid Armature & Weights',
    title: 'Mixamo Auto-Rigger or Blender Rigify (Hips → Spine → Head + Limbs)',
    details:
      'Bind a standard humanoid skeleton with skin weights (JOINTS_0, WEIGHTS_0) and export glTF 2.0 animations (Idle, Walk, TurnLeft, TurnRight, Wave) so THREE.AnimationMixer drives true joint motion automatically.',
    preservesOriginals: true,
  },
  {
    stage: 'Step 3 — Facial Blendshapes',
    title: 'Add ARKit / Standard Morph Targets on the Face Mesh',
    details:
      'Add shape keys (eyeBlinkLeft/Right, mouthSmileLeft/Right, jawOpen, browInnerUp, mouthFrownLeft/Right) so our existing glbLoader.applyMorphExpression() can animate expressions natively.',
    preservesOriginals: true,
  },
  {
    stage: 'Step 4 — Modular Wardrobe Separation',
    title: 'Split Garments Into Named Sub-Meshes',
    details:
      'Separate fused body + clothes into distinct nodes (Body_Base, Hair, Top, Outerwear, Bottom, Shoes) with hidden base skin masks under clothes so Boutique swaps cause zero clipping.',
    preservesOriginals: true,
  },
];
