export type CharacterGender = 'male' | 'female';

export type TopStyleId = 'tshirt' | 'shirt' | 'sweater' | 'polo';
export type OuterwearStyleId = 'none' | 'hoodie' | 'denim_jacket' | 'blazer' | 'bomber';
export type BottomStyleId = 'trousers' | 'jeans' | 'chinos' | 'pleated_skirt';
export type ShoesStyleId = 'sneakers' | 'loafers' | 'boots' | 'hightops';
export type AccessoryStyleId = 'none' | 'glasses' | 'headphones' | 'necklace' | 'watch';

export type FacialExpressionId =
  | 'neutral'
  | 'smile'
  | 'laugh'
  | 'happy'
  | 'surprised'
  | 'sad'
  | 'thinking';

export type CharacterAnimationId =
  | 'idle'
  | 'walk'
  | 'sit'
  | 'turn_head'
  | 'look_around'
  | 'wave'
  | 'laugh'
  | 'talk';

export interface SwatchOption {
  id: string;
  label: string;
  hex: string;
}

export interface StyleOption<T extends string> {
  id: T;
  label: string;
  subtitle?: string;
}

export interface CharacterAppearance {
  skinTone: string;
  hairColor: string;
  eyeColor: string;
}

export interface OutfitConfig {
  topStyle: TopStyleId;
  topColor: string;
  outerwearStyle: OuterwearStyleId;
  outerwearColor: string;
  bottomStyle: BottomStyleId;
  bottomColor: string;
  shoesStyle: ShoesStyleId;
  shoesColor: string;
  accessoryStyle: AccessoryStyleId;
  accessoryColor: string;
}

export interface GlbInspectionReport {
  sourceName: string;
  sourceKind: 'procedural' | 'glb';
  fileSizeBytes?: number;
  meshCount: number;
  triangleCount: number;
  materialCount: number;
  embeddedTextureCount: number;
  boneCount: number;
  boneSample: string[];
  morphTargetNames: string[];
  animationClipNames: string[];
  hasSkinning: boolean;
  hasFacialRig: boolean;
  hasModularWardrobe: boolean;
  warnings: string[];
  recommendations: string[];
}

export interface CharacterPresetInfo {
  gender: CharacterGender;
  name: string;
  koreanName: string;
  role: string;
  heightLabel: string;
}

export const CHARACTER_PRESETS: Record<CharacterGender, CharacterPresetInfo> = {
  male: {
    gender: 'male',
    name: 'Min-jun Seo',
    koreanName: '서민준',
    role: 'Studio Male Model',
    heightLabel: '181 cm',
  },
  female: {
    gender: 'female',
    name: 'Ji-yeon Kang',
    koreanName: '강지연',
    role: 'Studio Female Model',
    heightLabel: '167 cm',
  },
};

export const TOP_STYLES: StyleOption<TopStyleId>[] = [
  { id: 'tshirt', label: 'Cotton Tee' },
  { id: 'shirt', label: 'Collared Shirt' },
  { id: 'sweater', label: 'Ribbed Sweater' },
  { id: 'polo', label: 'Knit Polo' },
];

export const OUTERWEAR_STYLES: StyleOption<OuterwearStyleId>[] = [
  { id: 'none', label: 'None' },
  { id: 'hoodie', label: 'Zip Hoodie' },
  { id: 'denim_jacket', label: 'Denim Jacket' },
  { id: 'blazer', label: 'Tailored Blazer' },
  { id: 'bomber', label: 'Bomber Jacket' },
];

export const BOTTOM_STYLES: StyleOption<BottomStyleId>[] = [
  { id: 'trousers', label: 'Trousers' },
  { id: 'jeans', label: 'Straight Jeans' },
  { id: 'chinos', label: 'Relaxed Chinos' },
  { id: 'pleated_skirt', label: 'Pleated Skirt' },
];

export const SHOES_STYLES: StyleOption<ShoesStyleId>[] = [
  { id: 'sneakers', label: 'Low Sneakers' },
  { id: 'loafers', label: 'Loafers' },
  { id: 'boots', label: 'Ankle Boots' },
  { id: 'hightops', label: 'High-Tops' },
];

export const ACCESSORY_STYLES: StyleOption<AccessoryStyleId>[] = [
  { id: 'none', label: 'None' },
  { id: 'glasses', label: 'Eyeglasses' },
  { id: 'headphones', label: 'Headphones' },
  { id: 'necklace', label: 'Silver Chain' },
  { id: 'watch', label: 'Wristwatch' },
];

export const CLOTHING_COLORS: SwatchOption[] = [
  { id: 'ivory', label: 'Ivory', hex: '#EDEAE4' },
  { id: 'stone', label: 'Stone', hex: '#CFCAC2' },
  { id: 'slate', label: 'Slate', hex: '#64748B' },
  { id: 'navy', label: 'Midnight Navy', hex: '#23324D' },
  { id: 'denim', label: 'Indigo Denim', hex: '#3B587A' },
  { id: 'cobalt', label: 'Studio Blue', hex: '#2B6CB0' },
  { id: 'charcoal', label: 'Charcoal', hex: '#2B2D33' },
  { id: 'obsidian', label: 'Obsidian', hex: '#1B1C20' },
  { id: 'camel', label: 'Camel', hex: '#B58D63' },
  { id: 'burgundy', label: 'Burgundy', hex: '#6D2E3B' },
  { id: 'rose', label: 'Dusty Rose', hex: '#C28B94' },
  { id: 'plum', label: 'Soft Plum', hex: '#5D4E75' },
];

export const SHOE_COLORS: SwatchOption[] = [
  { id: 'chalk', label: 'Chalk White', hex: '#E9E6E0' },
  { id: 'obsidian', label: 'Black Leather', hex: '#1E1F24' },
  { id: 'espresso', label: 'Espresso', hex: '#4A342A' },
  { id: 'cognac', label: 'Cognac', hex: '#8A5A3A' },
  { id: 'slate', label: 'Slate Grey', hex: '#5B6270' },
  { id: 'navy', label: 'Deep Navy', hex: '#23324D' },
];

export const ACCESSORY_COLORS: SwatchOption[] = [
  { id: 'silver', label: 'Brushed Silver', hex: '#C9CDD4' },
  { id: 'graphite', label: 'Graphite', hex: '#343840' },
  { id: 'champagne', label: 'Champagne Gold', hex: '#CBB187' },
  { id: 'cobalt', label: 'Studio Blue', hex: '#0A84FF' },
  { id: 'tortoise', label: 'Amber Frame', hex: '#6E472D' },
];

export const SKIN_TONES: SwatchOption[] = [
  { id: 'porcelain', label: 'Porcelain', hex: '#F3D6C4' },
  { id: 'peach', label: 'Fair Warm', hex: '#EBC5AC' },
  { id: 'apricot', label: 'Natural Peach', hex: '#E0B293' },
  { id: 'honey', label: 'Golden Honey', hex: '#C99672' },
  { id: 'caramel', label: 'Warm Caramel', hex: '#A97450' },
  { id: 'deep', label: 'Rich Espresso', hex: '#7A4F36' },
];

export const HAIR_COLORS: SwatchOption[] = [
  { id: 'black', label: 'Ink Black', hex: '#1F1C20' },
  { id: 'espresso', label: 'Dark Espresso', hex: '#352622' },
  { id: 'chestnut', label: 'Chestnut', hex: '#5B3A2C' },
  { id: 'honey', label: 'Ash Blonde', hex: '#A88966' },
  { id: 'silver', label: 'Silver Mist', hex: '#9EA7B5' },
  { id: 'plum', label: 'Night Plum', hex: '#4B3A57' },
];

export const EYE_COLORS: SwatchOption[] = [
  { id: 'dark_brown', label: 'Espresso Brown', hex: '#3B2820' },
  { id: 'amber', label: 'Warm Amber', hex: '#7B4F2C' },
  { id: 'slate_blue', label: 'Slate Blue', hex: '#3D5F8A' },
  { id: 'charcoal', label: 'Smoke Grey', hex: '#4F5866' },
  { id: 'violet', label: 'Soft Violet', hex: '#5A4A82' },
];

export const EXPRESSION_OPTIONS: StyleOption<FacialExpressionId>[] = [
  { id: 'neutral', label: 'Neutral' },
  { id: 'smile', label: 'Smile' },
  { id: 'laugh', label: 'Laugh' },
  { id: 'happy', label: 'Happy' },
  { id: 'surprised', label: 'Surprised' },
  { id: 'sad', label: 'Sad' },
  { id: 'thinking', label: 'Thinking' },
];

export const ANIMATION_OPTIONS: StyleOption<CharacterAnimationId>[] = [
  { id: 'idle', label: 'Stand' },
  { id: 'walk', label: 'Walk' },
  { id: 'sit', label: 'Sit' },
  { id: 'turn_head', label: 'Turn Head' },
  { id: 'look_around', label: 'Look Around' },
  { id: 'wave', label: 'Wave' },
  { id: 'laugh', label: 'Laugh' },
  { id: 'talk', label: 'Talk' },
];

export const DEFAULT_APPEARANCE: Record<CharacterGender, CharacterAppearance> = {
  male: {
    skinTone: '#E0B293',
    hairColor: '#1F1C20',
    eyeColor: '#3B2820',
  },
  female: {
    skinTone: '#EBC5AC',
    hairColor: '#352622',
    eyeColor: '#3B2820',
  },
};

export const DEFAULT_OUTFITS: Record<CharacterGender, OutfitConfig> = {
  male: {
    topStyle: 'tshirt',
    topColor: '#EDEAE4',
    outerwearStyle: 'denim_jacket',
    outerwearColor: '#2B2D33',
    bottomStyle: 'jeans',
    bottomColor: '#3B587A',
    shoesStyle: 'sneakers',
    shoesColor: '#E9E6E0',
    accessoryStyle: 'watch',
    accessoryColor: '#C9CDD4',
  },
  female: {
    topStyle: 'sweater',
    topColor: '#EDEAE4',
    outerwearStyle: 'blazer',
    outerwearColor: '#23324D',
    bottomStyle: 'trousers',
    bottomColor: '#CFCAC2',
    shoesStyle: 'loafers',
    shoesColor: '#4A342A',
    accessoryStyle: 'necklace',
    accessoryColor: '#C9CDD4',
  },
};
