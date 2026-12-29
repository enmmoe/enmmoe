import {
  CompanionActivityEntry,
  CompanionPetAccessoryId,
  CompanionPetMood,
  CompanionPetSpecies,
  CompanionPetStage,
  ConversationCompanionState,
} from '../types';

export const COMPANION_LEVEL_XP_THRESHOLDS = [0, 40, 100, 190, 320, 500, 740, 1050];

export interface CompanionSpeciesDefinition {
  id: CompanionPetSpecies;
  defaultName: string;
}

export const COMPANION_SPECIES_DEFS: CompanionSpeciesDefinition[] = [
  { id: 'maltese_pup', defaultName: 'Mochi' },
  { id: 'ember_fox', defaultName: 'Ember' },
  { id: 'lumi_sprite', defaultName: 'Pip' },
  { id: 'mochi_fox', defaultName: 'Kiko' },
  { id: 'boba_bear', defaultName: 'Boba' },
  { id: 'astro_bunny', defaultName: 'Nova' },
];

export interface CompanionAccessoryDefinition {
  id: CompanionPetAccessoryId;
  unlockLevel: number;
}

export const COMPANION_ACCESSORY_DEFS: CompanionAccessoryDefinition[] = [
  { id: 'none', unlockLevel: 1 },
  { id: 'bandana', unlockLevel: 2 },
  { id: 'scarf', unlockLevel: 3 },
  { id: 'shades', unlockLevel: 4 },
  { id: 'hoodie', unlockLevel: 5 },
  { id: 'crown', unlockLevel: 6 },
];

export function getCompanionStageForLevel(level: number): CompanionPetStage {
  if (level >= 6) return 'vip_pup';
  if (level >= 4) return 'bandana_pup';
  if (level >= 2) return 'pup';
  return 'egg';
}

export function getCompanionProgressSummary(xp: number = 0): {
  xp: number;
  level: number;
  stage: CompanionPetStage;
  currentLevelFloorXp: number;
  nextLevelXp: number;
  progressPercent: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
} {
  const safeXp = Math.max(0, Math.floor(Number(xp) || 0));
  let level = 1;
  for (let i = 0; i < COMPANION_LEVEL_XP_THRESHOLDS.length; i++) {
    if (safeXp >= COMPANION_LEVEL_XP_THRESHOLDS[i]) {
      level = i + 1;
    } else {
      break;
    }
  }
  const topThreshold =
    COMPANION_LEVEL_XP_THRESHOLDS[COMPANION_LEVEL_XP_THRESHOLDS.length - 1];
  if (safeXp >= topThreshold) {
    level =
      COMPANION_LEVEL_XP_THRESHOLDS.length +
      Math.floor((safeXp - topThreshold) / 400);
  }

  const baseIdx = level - 1;
  const currentLevelFloorXp =
    baseIdx < COMPANION_LEVEL_XP_THRESHOLDS.length
      ? COMPANION_LEVEL_XP_THRESHOLDS[baseIdx]
      : topThreshold + (baseIdx - (COMPANION_LEVEL_XP_THRESHOLDS.length - 1)) * 400;
  const nextLevelXp =
    baseIdx + 1 < COMPANION_LEVEL_XP_THRESHOLDS.length
      ? COMPANION_LEVEL_XP_THRESHOLDS[baseIdx + 1]
      : currentLevelFloorXp + 400;

  const span = Math.max(1, nextLevelXp - currentLevelFloorXp);
  const xpIntoLevel = Math.max(0, safeXp - currentLevelFloorXp);
  const progressPercent = Math.min(
    100,
    Math.max(0, Math.round((xpIntoLevel / span) * 100))
  );

  return {
    xp: safeXp,
    level,
    stage: getCompanionStageForLevel(level),
    currentLevelFloorXp,
    nextLevelXp,
    progressPercent,
    xpIntoLevel,
    xpForNextLevel: Math.max(0, nextLevelXp - safeXp),
  };
}

export function getUnlockedCompanionAccessories(
  level: number
): CompanionPetAccessoryId[] {
  const out = COMPANION_ACCESSORY_DEFS.filter((d) => level >= d.unlockLevel).map(
    (d) => d.id
  );
  return out.length > 0 ? out : ['none'];
}

export function createDefaultCompanionPetState(
  species: CompanionPetSpecies = 'maltese_pup'
): ConversationCompanionState {
  const speciesDef =
    COMPANION_SPECIES_DEFS.find((s) => s.id === species) ||
    COMPANION_SPECIES_DEFS[0];
  return {
    name: speciesDef.defaultName,
    species: speciesDef.id,
    xp: 0,
    level: 1,
    stage: 'egg',
    happiness: 78,
    energy: 85,
    equippedAccessory: 'none',
    unlockedAccessories: ['none'],
    thoughtTopic: 'chat',
    totalInteractionsCount: 0,
    totalPatsCount: 0,
    totalFeedsCount: 0,
    totalPlaysCount: 0,
    dailyCareByDate: {},
    recentActivities: [],
    updatedAt: Date.now(),
  };
}

export function normalizeCompanionPetState(
  raw: Partial<ConversationCompanionState> | undefined | null
): ConversationCompanionState {
  const validSpecies: CompanionPetSpecies =
    raw?.species === 'maltese_pup' ||
    raw?.species === 'ember_fox' ||
    raw?.species === 'lumi_sprite' ||
    raw?.species === 'mochi_fox' ||
    raw?.species === 'boba_bear' ||
    raw?.species === 'astro_bunny'
      ? raw.species
      : 'maltese_pup';

  const progress = getCompanionProgressSummary(raw?.xp || 0);
  const computedUnlocked = getUnlockedCompanionAccessories(progress.level);
  const existingUnlocked = Array.isArray(raw?.unlockedAccessories)
    ? raw.unlockedAccessories
    : [];
  const unlockedSet = new Set<CompanionPetAccessoryId>([
    'none',
    ...computedUnlocked,
    ...existingUnlocked,
  ]);
  const unlockedAccessories = COMPANION_ACCESSORY_DEFS.map((d) => d.id).filter(
    (id) => unlockedSet.has(id)
  );
  const equippedAccessory: CompanionPetAccessoryId =
    raw?.equippedAccessory && unlockedSet.has(raw.equippedAccessory)
      ? raw.equippedAccessory
      : 'none';

  const validThought =
    raw?.thoughtTopic === 'chat' ||
    raw?.thoughtTopic === 'treat' ||
    raw?.thoughtTopic === 'music' ||
    raw?.thoughtTopic === 'play' ||
    raw?.thoughtTopic === 'nap' ||
    raw?.thoughtTopic === 'love'
      ? raw.thoughtTopic
      : 'chat';

  const recentActivities: CompanionActivityEntry[] = Array.isArray(
    raw?.recentActivities
  )
    ? raw.recentActivities
        .filter((a): a is CompanionActivityEntry => Boolean(a && a.id && a.action))
        .slice(0, 15)
    : [];

  return {
    name:
      typeof raw?.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, 24)
        : createDefaultCompanionPetState(validSpecies).name,
    species: validSpecies,
    xp: progress.xp,
    level: progress.level,
    stage: progress.stage,
    happiness: Math.min(100, Math.max(0, Math.round(Number(raw?.happiness ?? 78)))),
    energy: Math.min(100, Math.max(0, Math.round(Number(raw?.energy ?? 85)))),
    equippedAccessory,
    unlockedAccessories,
    thoughtTopic: validThought,
    totalInteractionsCount: Math.max(0, Number(raw?.totalInteractionsCount || 0)),
    totalPatsCount: Math.max(0, Number(raw?.totalPatsCount || 0)),
    totalFeedsCount: Math.max(0, Number(raw?.totalFeedsCount || 0)),
    totalPlaysCount: Math.max(0, Number(raw?.totalPlaysCount || 0)),
    dailyCareByDate: raw?.dailyCareByDate || {},
    recentActivities,
    lastCareByUserId: raw?.lastCareByUserId,
    lastInteractionAt: raw?.lastInteractionAt,
    lastFedAt: raw?.lastFedAt,
    lastPlayedAt: raw?.lastPlayedAt,
    moodOverride: raw?.moodOverride,
    moodOverrideUntil: raw?.moodOverrideUntil,
    updatedAt: raw?.updatedAt || Date.now(),
  };
}

export function getEffectiveCompanionMood(
  pet: ConversationCompanionState | undefined | null,
  nowMs: number = Date.now()
): CompanionPetMood {
  const safe = normalizeCompanionPetState(pet);
  if (safe.moodOverride && safe.moodOverrideUntil && safe.moodOverrideUntil > nowMs) {
    return safe.moodOverride;
  }
  if (safe.energy <= 28) return 'sleepy';
  if (safe.happiness <= 35) return 'hungry';
  if (safe.happiness >= 80 && safe.energy >= 60) return 'joyful';
  if (safe.energy >= 55) return 'playful';
  return 'curious';
}
