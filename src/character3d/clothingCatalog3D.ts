import { FabricKind } from './textures';
import { OfficialModelVariant } from './officialModels';
import { Outfit3DSelection } from '../game/types';

export type GarmentSlot = 'top' | 'bottom' | 'shoes';

export type TopSilhouette =
  | 'none'
  | 'tshirt'
  | 'crewneck'
  | 'hoodie'
  | 'blazer'
  | 'blouse'
  | 'jacket';

export type BottomSilhouette =
  | 'none'
  | 'trousers'
  | 'jeans'
  | 'wide_pants'
  | 'pleated_skirt';

export type ShoesSilhouette =
  | 'none'
  | 'sneakers'
  | 'boots'
  | 'loafers';

export interface Garment3DRiggingSpec {
  slot: GarmentSlot;
  nodeName: string;
  primaryBones: string[];
  surfaceClearanceMm: number;
}

export interface TopGarmentItem {
  id: string;
  name: string;
  silhouette: TopSilhouette;
  fabric: FabricKind;
  color: string;
  trimColor: string;
  compatibleWith: OfficialModelVariant[];
  riggingSpec: Garment3DRiggingSpec;
}

export interface BottomGarmentItem {
  id: string;
  name: string;
  silhouette: BottomSilhouette;
  fabric: FabricKind;
  color: string;
  trimColor: string;
  compatibleWith: OfficialModelVariant[];
  riggingSpec: Garment3DRiggingSpec;
}

export interface ShoesGarmentItem {
  id: string;
  name: string;
  silhouette: ShoesSilhouette;
  fabric: FabricKind;
  color: string;
  soleColor: string;
  compatibleWith: OfficialModelVariant[];
  riggingSpec: Garment3DRiggingSpec;
}

export interface CompleteOutfitPreset {
  id: string;
  name: string;
  swatchPrimary: string;
  swatchSecondary: string;
  compatibleWith: OfficialModelVariant[];
  topId: string;
  bottomId: string;
  shoesId: string;
}

export const TOP_GARMENTS_3D: TopGarmentItem[] = [
  {
    id: 'top_knit_cream',
    name: 'Cream Knit',
    silhouette: 'crewneck',
    fabric: 'knit',
    color: '#F2ECE4',
    trimColor: '#DDD2C5',
    compatibleWith: ['woman', 'man'],
    riggingSpec: {
      slot: 'top',
      nodeName: 'garment_top_knit_cream',
      primaryBones: ['Spine', 'Chest', 'UpperChest', 'Shoulder_L', 'Shoulder_R', 'UpperArm_L', 'UpperArm_R'],
      surfaceClearanceMm: 14,
    },
  },
  {
    id: 'top_blazer_navy',
    name: 'Midnight Blazer',
    silhouette: 'blazer',
    fabric: 'wool',
    color: '#1D273B',
    trimColor: '#F5F6F8',
    compatibleWith: ['woman', 'man'],
    riggingSpec: {
      slot: 'top',
      nodeName: 'garment_top_blazer_navy',
      primaryBones: ['Spine', 'Chest', 'UpperChest', 'Shoulder_L', 'Shoulder_R', 'UpperArm_L', 'UpperArm_R'],
      surfaceClearanceMm: 17,
    },
  },
  {
    id: 'top_tee_white',
    name: 'Crisp White Tee',
    silhouette: 'tshirt',
    fabric: 'cotton',
    color: '#F6F7F9',
    trimColor: '#E2E5EA',
    compatibleWith: ['woman', 'man'],
    riggingSpec: {
      slot: 'top',
      nodeName: 'garment_top_tee_white',
      primaryBones: ['Spine', 'Chest', 'UpperChest', 'Shoulder_L', 'Shoulder_R', 'UpperArm_L', 'UpperArm_R'],
      surfaceClearanceMm: 12,
    },
  },
  {
    id: 'top_tee_obsidian',
    name: 'Charcoal Tee',
    silhouette: 'tshirt',
    fabric: 'cotton',
    color: '#23262D',
    trimColor: '#363A44',
    compatibleWith: ['woman', 'man'],
    riggingSpec: {
      slot: 'top',
      nodeName: 'garment_top_tee_obsidian',
      primaryBones: ['Spine', 'Chest', 'UpperChest', 'Shoulder_L', 'Shoulder_R', 'UpperArm_L', 'UpperArm_R'],
      surfaceClearanceMm: 12,
    },
  },
  {
    id: 'top_hoodie_slate',
    name: 'Slate Blue Hoodie',
    silhouette: 'hoodie',
    fabric: 'fleece',
    color: '#34527A',
    trimColor: '#E6EEF8',
    compatibleWith: ['woman', 'man'],
    riggingSpec: {
      slot: 'top',
      nodeName: 'garment_top_hoodie_slate',
      primaryBones: ['Spine', 'Chest', 'UpperChest', 'Shoulder_L', 'Shoulder_R', 'UpperArm_L', 'UpperArm_R'],
      surfaceClearanceMm: 18,
    },
  },
  {
    id: 'top_jacket_olive',
    name: 'Studio Overshirt',
    silhouette: 'jacket',
    fabric: 'canvas',
    color: '#3B483E',
    trimColor: '#1E2420',
    compatibleWith: ['woman', 'man'],
    riggingSpec: {
      slot: 'top',
      nodeName: 'garment_top_jacket_olive',
      primaryBones: ['Spine', 'Chest', 'UpperChest', 'Shoulder_L', 'Shoulder_R', 'UpperArm_L', 'UpperArm_R'],
      surfaceClearanceMm: 16,
    },
  },
  {
    id: 'top_blouse_sky',
    name: 'Sky Atelier Shirt',
    silhouette: 'blouse',
    fabric: 'cotton',
    color: '#D5E5F6',
    trimColor: '#FFFFFF',
    compatibleWith: ['woman'],
    riggingSpec: {
      slot: 'top',
      nodeName: 'garment_top_blouse_sky',
      primaryBones: ['Spine', 'Chest', 'UpperChest', 'Shoulder_L', 'Shoulder_R', 'UpperArm_L', 'UpperArm_R'],
      surfaceClearanceMm: 13,
    },
  },
  {
    id: 'top_base_none',
    name: 'Base Scan',
    silhouette: 'none',
    fabric: 'cotton',
    color: '#C7C3BE',
    trimColor: '#A9A49E',
    compatibleWith: ['woman', 'man'],
    riggingSpec: {
      slot: 'top',
      nodeName: 'garment_top_none',
      primaryBones: [],
      surfaceClearanceMm: 0,
    },
  },
];

export const BOTTOM_GARMENTS_3D: BottomGarmentItem[] = [
  {
    id: 'bottom_trousers_charcoal',
    name: 'Tailored Trousers',
    silhouette: 'trousers',
    fabric: 'wool',
    color: '#252830',
    trimColor: '#181A20',
    compatibleWith: ['woman', 'man'],
    riggingSpec: {
      slot: 'bottom',
      nodeName: 'garment_bottom_trousers_charcoal',
      primaryBones: ['Hips', 'Thigh_L', 'Thigh_R', 'Shin_L', 'Shin_R'],
      surfaceClearanceMm: 14,
    },
  },
  {
    id: 'bottom_jeans_indigo',
    name: 'Indigo Denim',
    silhouette: 'jeans',
    fabric: 'denim',
    color: '#2F4668',
    trimColor: '#8B6D4B',
    compatibleWith: ['woman', 'man'],
    riggingSpec: {
      slot: 'bottom',
      nodeName: 'garment_bottom_jeans_indigo',
      primaryBones: ['Hips', 'Thigh_L', 'Thigh_R', 'Shin_L', 'Shin_R'],
      surfaceClearanceMm: 14,
    },
  },
  {
    id: 'bottom_wide_sand',
    name: 'Sand Wide Pants',
    silhouette: 'wide_pants',
    fabric: 'cotton',
    color: '#D7CBB9',
    trimColor: '#B5A690',
    compatibleWith: ['woman', 'man'],
    riggingSpec: {
      slot: 'bottom',
      nodeName: 'garment_bottom_wide_sand',
      primaryBones: ['Hips', 'Thigh_L', 'Thigh_R', 'Shin_L', 'Shin_R'],
      surfaceClearanceMm: 17,
    },
  },
  {
    id: 'bottom_pants_black',
    name: 'Black Slacks',
    silhouette: 'trousers',
    fabric: 'wool',
    color: '#18191D',
    trimColor: '#2E3138',
    compatibleWith: ['woman', 'man'],
    riggingSpec: {
      slot: 'bottom',
      nodeName: 'garment_bottom_pants_black',
      primaryBones: ['Hips', 'Thigh_L', 'Thigh_R', 'Shin_L', 'Shin_R'],
      surfaceClearanceMm: 14,
    },
  },
  {
    id: 'bottom_skirt_pleated_navy',
    name: 'Navy Midi Skirt',
    silhouette: 'pleated_skirt',
    fabric: 'wool',
    color: '#1E2A3F',
    trimColor: '#141D2C',
    compatibleWith: ['woman'],
    riggingSpec: {
      slot: 'bottom',
      nodeName: 'garment_bottom_skirt_navy',
      primaryBones: ['Hips', 'Thigh_L', 'Thigh_R'],
      surfaceClearanceMm: 18,
    },
  },
  {
    id: 'bottom_skirt_oat',
    name: 'Oat Pleated Skirt',
    silhouette: 'pleated_skirt',
    fabric: 'cotton',
    color: '#E5DDD0',
    trimColor: '#C9BEA9',
    compatibleWith: ['woman'],
    riggingSpec: {
      slot: 'bottom',
      nodeName: 'garment_bottom_skirt_oat',
      primaryBones: ['Hips', 'Thigh_L', 'Thigh_R'],
      surfaceClearanceMm: 18,
    },
  },
  {
    id: 'bottom_base_none',
    name: 'Base Shorts',
    silhouette: 'none',
    fabric: 'cotton',
    color: '#3A3A3E',
    trimColor: '#242428',
    compatibleWith: ['woman', 'man'],
    riggingSpec: {
      slot: 'bottom',
      nodeName: 'garment_bottom_none',
      primaryBones: [],
      surfaceClearanceMm: 0,
    },
  },
];

export const SHOES_GARMENTS_3D: ShoesGarmentItem[] = [
  {
    id: 'shoes_sneakers_white',
    name: 'White Sneakers',
    silhouette: 'sneakers',
    fabric: 'leather',
    color: '#F4F5F7',
    soleColor: '#D6D9E0',
    compatibleWith: ['woman', 'man'],
    riggingSpec: {
      slot: 'shoes',
      nodeName: 'garment_shoes_sneakers_white',
      primaryBones: ['Foot_L', 'Foot_R', 'Toe_L', 'Toe_R'],
      surfaceClearanceMm: 15,
    },
  },
  {
    id: 'shoes_sneakers_obsidian',
    name: 'Obsidian Sneakers',
    silhouette: 'sneakers',
    fabric: 'leather',
    color: '#202228',
    soleColor: '#F1F2F5',
    compatibleWith: ['woman', 'man'],
    riggingSpec: {
      slot: 'shoes',
      nodeName: 'garment_shoes_sneakers_obsidian',
      primaryBones: ['Foot_L', 'Foot_R', 'Toe_L', 'Toe_R'],
      surfaceClearanceMm: 15,
    },
  },
  {
    id: 'shoes_boots_black',
    name: 'Chelsea Boots',
    silhouette: 'boots',
    fabric: 'leather',
    color: '#191A1E',
    soleColor: '#101114',
    compatibleWith: ['woman', 'man'],
    riggingSpec: {
      slot: 'shoes',
      nodeName: 'garment_shoes_boots_black',
      primaryBones: ['Shin_L', 'Shin_R', 'Foot_L', 'Foot_R'],
      surfaceClearanceMm: 16,
    },
  },
  {
    id: 'shoes_loafers_espresso',
    name: 'Espresso Loafers',
    silhouette: 'loafers',
    fabric: 'leather',
    color: '#463026',
    soleColor: '#221712',
    compatibleWith: ['woman', 'man'],
    riggingSpec: {
      slot: 'shoes',
      nodeName: 'garment_shoes_loafers_espresso',
      primaryBones: ['Foot_L', 'Foot_R', 'Toe_L', 'Toe_R'],
      surfaceClearanceMm: 14,
    },
  },
  {
    id: 'shoes_base_none',
    name: 'Barefoot Scan',
    silhouette: 'none',
    fabric: 'canvas',
    color: '#D4B6A4',
    soleColor: '#B89785',
    compatibleWith: ['woman', 'man'],
    riggingSpec: {
      slot: 'shoes',
      nodeName: 'garment_shoes_none',
      primaryBones: [],
      surfaceClearanceMm: 0,
    },
  },
];

export const OUTFIT_PRESETS_3D: CompleteOutfitPreset[] = [
  // Woman curated looks
  {
    id: 'outfit_woman_seoul_knit',
    name: 'Seoul Studio Knit',
    swatchPrimary: '#F2ECE4',
    swatchSecondary: '#252830',
    compatibleWith: ['woman'],
    topId: 'top_knit_cream',
    bottomId: 'bottom_trousers_charcoal',
    shoesId: 'shoes_sneakers_white',
  },
  {
    id: 'outfit_woman_atelier_blazer',
    name: 'Atelier Blazer',
    swatchPrimary: '#1D273B',
    swatchSecondary: '#D7CBB9',
    compatibleWith: ['woman'],
    topId: 'top_blazer_navy',
    bottomId: 'bottom_wide_sand',
    shoesId: 'shoes_boots_black',
  },
  {
    id: 'outfit_woman_sky_pleat',
    name: 'Sky Pleated Look',
    swatchPrimary: '#D5E5F6',
    swatchSecondary: '#1E2A3F',
    compatibleWith: ['woman'],
    topId: 'top_blouse_sky',
    bottomId: 'bottom_skirt_pleated_navy',
    shoesId: 'shoes_loafers_espresso',
  },
  {
    id: 'outfit_woman_denim_day',
    name: 'Minimalist Denim',
    swatchPrimary: '#F6F7F9',
    swatchSecondary: '#2F4668',
    compatibleWith: ['woman'],
    topId: 'top_tee_white',
    bottomId: 'bottom_jeans_indigo',
    shoesId: 'shoes_sneakers_white',
  },
  // Man curated looks
  {
    id: 'outfit_man_city_smart',
    name: 'City Tailored',
    swatchPrimary: '#1D273B',
    swatchSecondary: '#252830',
    compatibleWith: ['man'],
    topId: 'top_blazer_navy',
    bottomId: 'bottom_trousers_charcoal',
    shoesId: 'shoes_loafers_espresso',
  },
  {
    id: 'outfit_man_denim_street',
    name: 'Crisp Streetwear',
    swatchPrimary: '#F6F7F9',
    swatchSecondary: '#2F4668',
    compatibleWith: ['man'],
    topId: 'top_tee_white',
    bottomId: 'bottom_jeans_indigo',
    shoesId: 'shoes_sneakers_white',
  },
  {
    id: 'outfit_man_studio_hoodie',
    name: 'Cobalt Lounge',
    swatchPrimary: '#34527A',
    swatchSecondary: '#18191D',
    compatibleWith: ['man'],
    topId: 'top_hoodie_slate',
    bottomId: 'bottom_pants_black',
    shoesId: 'shoes_sneakers_obsidian',
  },
  {
    id: 'outfit_man_overshirt_sand',
    name: 'Olive & Sand',
    swatchPrimary: '#3B483E',
    swatchSecondary: '#D7CBB9',
    compatibleWith: ['man'],
    topId: 'top_jacket_olive',
    bottomId: 'bottom_wide_sand',
    shoesId: 'shoes_boots_black',
  },
];

export function getDefaultOutfit3D(variant: OfficialModelVariant): Outfit3DSelection {
  const preset =
    variant === 'man'
      ? OUTFIT_PRESETS_3D.find((p) => p.id === 'outfit_man_denim_street')!
      : OUTFIT_PRESETS_3D.find((p) => p.id === 'outfit_woman_seoul_knit')!;
  return {
    presetId: preset.id,
    topId: preset.topId,
    bottomId: preset.bottomId,
    shoesId: preset.shoesId,
  };
}

export function getTopsForVariant(variant: OfficialModelVariant): TopGarmentItem[] {
  return TOP_GARMENTS_3D.filter((g) => g.compatibleWith.includes(variant));
}

export function getBottomsForVariant(variant: OfficialModelVariant): BottomGarmentItem[] {
  return BOTTOM_GARMENTS_3D.filter((g) => g.compatibleWith.includes(variant));
}

export function getShoesForVariant(variant: OfficialModelVariant): ShoesGarmentItem[] {
  return SHOES_GARMENTS_3D.filter((g) => g.compatibleWith.includes(variant));
}

export function getOutfitsForVariant(variant: OfficialModelVariant): CompleteOutfitPreset[] {
  return OUTFIT_PRESETS_3D.filter((p) => p.compatibleWith.includes(variant));
}

export function normalizeOutfit3DForVariant(
  raw: Partial<Outfit3DSelection> | undefined,
  variant: OfficialModelVariant
): Outfit3DSelection {
  const defaults = getDefaultOutfit3D(variant);
  if (!raw) return defaults;

  const validTops = getTopsForVariant(variant);
  const validBottoms = getBottomsForVariant(variant);
  const validShoes = getShoesForVariant(variant);

  const topId = validTops.some((t) => t.id === raw.topId) ? raw.topId! : defaults.topId;
  const bottomId = validBottoms.some((b) => b.id === raw.bottomId) ? raw.bottomId! : defaults.bottomId;
  const shoesId = validShoes.some((s) => s.id === raw.shoesId) ? raw.shoesId! : defaults.shoesId;

  const matchingPreset = OUTFIT_PRESETS_3D.find(
    (p) =>
      p.compatibleWith.includes(variant) &&
      p.topId === topId &&
      p.bottomId === bottomId &&
      p.shoesId === shoesId
  );

  return {
    presetId: matchingPreset?.id,
    topId,
    bottomId,
    shoesId,
  };
}
