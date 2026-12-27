import { safeStorage } from './storage';
import { IS_PRODUCTION_BUILD } from './socialSync';
import {
  UNIQUE_WEBTOONS,
  WebtoonItem,
  getCanonicalWebtoonId,
  resolveWebtoonById,
} from '../data/webtoonData';

export const SUBSCRIBED_WEBTOONS_KEY = 'enmmoe_subscribed_webtoons_v1';
export const LIKED_WEBTOONS_KEY = 'enmmoe_liked_webtoons_v1';
export const LIKED_EPISODES_KEY = 'enmmoe_liked_episodes_v1';
export const WEBTOON_PREFS_MIGRATION_KEY = 'enmmoe_webtoon_prefs_migrated_to_user_v1';

export const READING_PROGRESS_STORAGE_KEY = 'enmmoe_reading_progress_v1';
export const READING_PROGRESS_MIGRATION_KEY = 'enmmoe_reading_progress_migrated_to_user_v1';
export const READER_PREFS_KEY = 'enmmoe_reader_prefs_v1';
export const READER_PREFS_MIGRATION_KEY = 'enmmoe_reader_prefs_migrated_to_user_v1';
export const CHAPTER_COMMENTS_KEY = 'enmmoe_chapter_comments_v1';
export const CHAPTER_COMMENTS_MIGRATION_KEY = 'enmmoe_chapter_comments_migrated_to_user_v1';
export const SERIES_RATINGS_KEY = 'enmmoe_series_ratings_v1';
export const SERIES_RATINGS_MIGRATION_KEY = 'enmmoe_series_ratings_migrated_to_user_v1';
export const SAVED_POST_IDS_KEY = 'enmmoe_saved_post_ids_v1';
export const PINNED_ACHIEVEMENTS_KEY = 'enmmoe_pinned_achievements_v1';

export const DEFAULT_SUBSCRIBED_WEBTOONS: Record<string, boolean> = {
  'otherworldly-family-man': true,
  'down-to-earth': true,
  'father-i-dont-want-marriage': true,
};

export function getDefaultSubscribedWebtoons(): Record<string, boolean> {
  return IS_PRODUCTION_BUILD ? {} : { ...DEFAULT_SUBSCRIBED_WEBTOONS };
}

let activeWebtoonInteractionsUserId = '';

function normalizeUserId(userId?: string | null): string {
  return typeof userId === 'string' && userId.trim() ? userId.trim() : '';
}

export function setActiveWebtoonInteractionsUserId(userId?: string | null): void {
  activeWebtoonInteractionsUserId = normalizeUserId(userId);
}

export function getActiveWebtoonInteractionsUserId(): string {
  return activeWebtoonInteractionsUserId;
}

export function getWebtoonPrefsStorageKey(
  baseKey: string,
  userId: string = activeWebtoonInteractionsUserId
): string {
  const clean = normalizeUserId(userId);
  return clean ? `${baseKey}:user:${clean}` : '';
}

export function getScopedReadingProgressKey(
  userId: string = activeWebtoonInteractionsUserId
): string {
  return getWebtoonPrefsStorageKey(READING_PROGRESS_STORAGE_KEY, userId);
}

/**
 * Non-destructively copies a single legacy unscoped storage entry into the first
 * authenticated user's account-scoped key without deleting existing localStorage data.
 */
export function ensureLegacyKeyMigratedToUser<T>(
  baseKey: string,
  migrationKey: string,
  userId: string,
  isValidValue?: (val: unknown) => val is T
): void {
  const clean = normalizeUserId(userId);
  if (!clean) return;
  const scopedKey = getWebtoonPrefsStorageKey(baseKey, clean);
  if (!scopedKey || safeStorage.getItem(scopedKey) !== null) return;

  const claimedBy = safeStorage.getItem(migrationKey);
  if (claimedBy && claimedBy !== clean) return;

  const legacy = safeStorage.getJSON<T | null>(baseKey, null);
  if (legacy === null) return;
  if (isValidValue && !isValidValue(legacy)) return;

  safeStorage.setJSON(scopedKey, legacy);
  safeStorage.setItem(migrationKey, clean);
}

export function loadSavedPostIds(userId: string = activeWebtoonInteractionsUserId): string[] {
  const key = getWebtoonPrefsStorageKey(SAVED_POST_IDS_KEY, userId);
  if (!key) return [];
  const raw = safeStorage.getJSON<unknown>(key, []);
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(raw.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))
  );
}

export function saveSavedPostIds(
  postIds: string[],
  userId: string = activeWebtoonInteractionsUserId
): void {
  const key = getWebtoonPrefsStorageKey(SAVED_POST_IDS_KEY, userId);
  if (!key) return;
  const cleanIds = Array.from(
    new Set(
      (postIds || []).filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    )
  );
  safeStorage.setJSON(key, cleanIds);
}

export function loadPinnedAchievementIds(
  userId: string = activeWebtoonInteractionsUserId
): string[] {
  const key = getWebtoonPrefsStorageKey(PINNED_ACHIEVEMENTS_KEY, userId);
  if (!key) return [];
  const raw = safeStorage.getJSON<unknown>(key, []);
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(raw.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))
  ).slice(0, 4);
}

export function savePinnedAchievementIds(
  achievementIds: string[],
  userId: string = activeWebtoonInteractionsUserId
): void {
  const key = getWebtoonPrefsStorageKey(PINNED_ACHIEVEMENTS_KEY, userId);
  if (!key) return;
  const cleanIds = Array.from(
    new Set(
      (achievementIds || []).filter(
        (id): id is string => typeof id === 'string' && id.trim().length > 0
      )
    )
  ).slice(0, 4);
  safeStorage.setJSON(key, cleanIds);
}

export function getAccountScopedCleanupKeys(userId?: string | null): string[] {
  const clean = normalizeUserId(userId);
  if (!clean) return [];
  return [
    getScopedReadingProgressKey(clean),
    getWebtoonPrefsStorageKey(SUBSCRIBED_WEBTOONS_KEY, clean),
    getWebtoonPrefsStorageKey(LIKED_WEBTOONS_KEY, clean),
    getWebtoonPrefsStorageKey(LIKED_EPISODES_KEY, clean),
    getWebtoonPrefsStorageKey(READER_PREFS_KEY, clean),
    getWebtoonPrefsStorageKey(CHAPTER_COMMENTS_KEY, clean),
    getWebtoonPrefsStorageKey(SERIES_RATINGS_KEY, clean),
    getWebtoonPrefsStorageKey(SAVED_POST_IDS_KEY, clean),
    getWebtoonPrefsStorageKey(PINNED_ACHIEVEMENTS_KEY, clean),
  ].filter(Boolean);
}

function sanitizeBooleanMap(
  raw: Record<string, boolean> | null | undefined,
  canonicalizeKey: boolean
): Record<string, boolean> {
  if (!raw || typeof raw !== 'object') return {};
  const cleaned: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== 'boolean') continue;
    const normalizedKey = canonicalizeKey ? getCanonicalWebtoonId(key) : key;
    if (canonicalizeKey) {
      // Preserve explicit true/false without creating alias duplicates
      cleaned[normalizedKey] = value;
    } else if (value) {
      cleaned[normalizedKey] = true;
    }
  }
  return cleaned;
}

/**
 * Safely copies legacy unscoped webtoon preferences into the first returning user's
 * account-scoped keys once without deleting existing localStorage keys.
 */
function ensureLegacyWebtoonPrefsMigrated(userId: string): void {
  const clean = normalizeUserId(userId);
  if (!clean) return;

  const scopedSubKey = getWebtoonPrefsStorageKey(SUBSCRIBED_WEBTOONS_KEY, clean);
  const scopedLikedKey = getWebtoonPrefsStorageKey(LIKED_WEBTOONS_KEY, clean);
  const scopedEpKey = getWebtoonPrefsStorageKey(LIKED_EPISODES_KEY, clean);

  const hasAnyScoped =
    safeStorage.getItem(scopedSubKey) !== null ||
    safeStorage.getItem(scopedLikedKey) !== null ||
    safeStorage.getItem(scopedEpKey) !== null;
  if (hasAnyScoped) return;

  const claimedBy = safeStorage.getItem(WEBTOON_PREFS_MIGRATION_KEY);
  if (claimedBy && claimedBy !== clean) return;

  const legacySub = safeStorage.getJSON<Record<string, boolean> | null>(
    SUBSCRIBED_WEBTOONS_KEY,
    null
  );
  const legacyLiked = safeStorage.getJSON<Record<string, boolean> | null>(
    LIKED_WEBTOONS_KEY,
    null
  );
  const legacyEpisodes = safeStorage.getJSON<Record<string, boolean> | null>(
    LIKED_EPISODES_KEY,
    null
  );

  if (!legacySub && !legacyLiked && !legacyEpisodes) return;

  if (legacySub) {
    safeStorage.setJSON(scopedSubKey, sanitizeBooleanMap(legacySub, true));
  }
  if (legacyLiked) {
    safeStorage.setJSON(scopedLikedKey, sanitizeBooleanMap(legacyLiked, true));
  }
  if (legacyEpisodes) {
    safeStorage.setJSON(scopedEpKey, sanitizeBooleanMap(legacyEpisodes, false));
  }
  safeStorage.setItem(WEBTOON_PREFS_MIGRATION_KEY, clean);
}

export function loadSubscribedWebtoons(
  userId: string = activeWebtoonInteractionsUserId
): Record<string, boolean> {
  const clean = normalizeUserId(userId);
  if (!clean) {
    return getDefaultSubscribedWebtoons();
  }
  ensureLegacyWebtoonPrefsMigrated(clean);
  const stored = safeStorage.getJSON<Record<string, boolean> | null>(
    getWebtoonPrefsStorageKey(SUBSCRIBED_WEBTOONS_KEY, clean),
    null
  );
  if (!stored) {
    return getDefaultSubscribedWebtoons();
  }
  return sanitizeBooleanMap(stored, true);
}

export function saveSubscribedWebtoons(
  map: Record<string, boolean>,
  userId: string = activeWebtoonInteractionsUserId
): void {
  const key = getWebtoonPrefsStorageKey(SUBSCRIBED_WEBTOONS_KEY, userId);
  if (!key) return;
  safeStorage.setJSON(key, sanitizeBooleanMap(map, true));
}

export function isWebtoonSubscribed(
  subscribedMap: Record<string, boolean> | undefined,
  webtoonId: string,
  fallbackDefault?: boolean
): boolean {
  const canonicalId = getCanonicalWebtoonId(webtoonId);
  if (subscribedMap && canonicalId in subscribedMap) {
    return Boolean(subscribedMap[canonicalId]);
  }
  if (subscribedMap && webtoonId in subscribedMap) {
    return Boolean(subscribedMap[webtoonId]);
  }
  if (IS_PRODUCTION_BUILD) {
    return false;
  }
  if (typeof fallbackDefault === 'boolean') {
    return fallbackDefault;
  }
  return Boolean(resolveWebtoonById(canonicalId)?.isSubscribed);
}

export function toggleWebtoonSubscription(
  current: Record<string, boolean>,
  webtoonId: string
): {
  nextMap: Record<string, boolean>;
  canonicalId: string;
  isSubscribed: boolean;
} {
  const canonicalId = getCanonicalWebtoonId(webtoonId);
  const currentVal = isWebtoonSubscribed(current, canonicalId);
  const nextVal = !currentVal;
  const cleaned = sanitizeBooleanMap(current, true);
  cleaned[canonicalId] = nextVal;
  return {
    nextMap: cleaned,
    canonicalId,
    isSubscribed: nextVal,
  };
}

export function loadLikedWebtoons(
  userId: string = activeWebtoonInteractionsUserId
): Record<string, boolean> {
  const clean = normalizeUserId(userId);
  if (!clean) return {};
  ensureLegacyWebtoonPrefsMigrated(clean);
  const stored = safeStorage.getJSON<Record<string, boolean> | null>(
    getWebtoonPrefsStorageKey(LIKED_WEBTOONS_KEY, clean),
    null
  );
  if (!stored || typeof stored !== 'object') return {};
  const cleaned: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(stored)) {
    if (value === true) {
      cleaned[getCanonicalWebtoonId(key)] = true;
    }
  }
  return cleaned;
}

export function saveLikedWebtoons(
  map: Record<string, boolean>,
  userId: string = activeWebtoonInteractionsUserId
): void {
  const key = getWebtoonPrefsStorageKey(LIKED_WEBTOONS_KEY, userId);
  if (!key) return;
  const cleaned: Record<string, boolean> = {};
  for (const [k, value] of Object.entries(map || {})) {
    if (value === true) {
      cleaned[getCanonicalWebtoonId(k)] = true;
    }
  }
  safeStorage.setJSON(key, cleaned);
}

export function isWebtoonLiked(
  likedMap: Record<string, boolean> | undefined,
  webtoonId: string
): boolean {
  if (!likedMap) return false;
  const canonicalId = getCanonicalWebtoonId(webtoonId);
  return Boolean(likedMap[canonicalId] ?? likedMap[webtoonId]);
}

export function toggleWebtoonLike(
  current: Record<string, boolean>,
  webtoonId: string
): {
  nextMap: Record<string, boolean>;
  canonicalId: string;
  isLiked: boolean;
} {
  const canonicalId = getCanonicalWebtoonId(webtoonId);
  const wasLiked = isWebtoonLiked(current, canonicalId);
  const nextMap: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(current || {})) {
    if (value === true) {
      const normalized = getCanonicalWebtoonId(key);
      if (normalized !== canonicalId) {
        nextMap[normalized] = true;
      }
    }
  }
  if (!wasLiked) {
    nextMap[canonicalId] = true;
  }
  return {
    nextMap,
    canonicalId,
    isLiked: !wasLiked,
  };
}

export function getLikedWebtoonItems(
  likedMap: Record<string, boolean> | undefined
): WebtoonItem[] {
  if (!likedMap) return [];
  const seen = new Set<string>();
  const results: WebtoonItem[] = [];
  for (const item of UNIQUE_WEBTOONS) {
    const canonicalId = getCanonicalWebtoonId(item.id);
    if (seen.has(canonicalId)) continue;
    if (isWebtoonLiked(likedMap, canonicalId)) {
      seen.add(canonicalId);
      results.push(item);
    }
  }
  return results;
}

export function getLikedWebtoonItemsFromCatalog(
  likedMap: Record<string, boolean> | undefined,
  catalog: WebtoonItem[]
): WebtoonItem[] {
  if (!likedMap || catalog.length === 0) return [];
  const seen = new Set<string>();
  const results: WebtoonItem[] = [];
  for (const item of catalog) {
    if (seen.has(item.id)) continue;
    if (likedMap[item.id] === true) {
      seen.add(item.id);
      results.push(item);
    }
  }
  return results;
}

export function loadLikedEpisodes(
  userId: string = activeWebtoonInteractionsUserId
): Record<string, boolean> {
  const clean = normalizeUserId(userId);
  if (!clean) return {};
  ensureLegacyWebtoonPrefsMigrated(clean);
  const stored = safeStorage.getJSON<Record<string, boolean> | null>(
    getWebtoonPrefsStorageKey(LIKED_EPISODES_KEY, clean),
    null
  );
  if (!stored || typeof stored !== 'object') return {};
  const cleaned: Record<string, boolean> = {};
  for (const [epId, value] of Object.entries(stored)) {
    if (value === true) {
      cleaned[epId] = true;
    }
  }
  return cleaned;
}

export function saveLikedEpisodes(
  map: Record<string, boolean>,
  userId: string = activeWebtoonInteractionsUserId
): void {
  const key = getWebtoonPrefsStorageKey(LIKED_EPISODES_KEY, userId);
  if (!key) return;
  const cleaned: Record<string, boolean> = {};
  for (const [epId, value] of Object.entries(map || {})) {
    if (value === true) {
      cleaned[epId] = true;
    }
  }
  safeStorage.setJSON(key, cleaned);
}

export function loadUserWebtoonPreferences(userId?: string): {
  subscribedWebtoons: Record<string, boolean>;
  likedWebtoons: Record<string, boolean>;
  likedEpisodes: Record<string, boolean>;
} {
  const clean = normalizeUserId(userId);
  if (!clean) {
    return {
      subscribedWebtoons: getDefaultSubscribedWebtoons(),
      likedWebtoons: {},
      likedEpisodes: {},
    };
  }
  return {
    subscribedWebtoons: loadSubscribedWebtoons(clean),
    likedWebtoons: loadLikedWebtoons(clean),
    likedEpisodes: loadLikedEpisodes(clean),
  };
}

export function toggleEpisodeLike(
  current: Record<string, boolean>,
  episodeId: string
): {
  nextMap: Record<string, boolean>;
  isLiked: boolean;
} {
  const wasLiked = Boolean(current?.[episodeId]);
  const nextMap: Record<string, boolean> = {};
  for (const [id, val] of Object.entries(current || {})) {
    if (val === true && id !== episodeId) {
      nextMap[id] = true;
    }
  }
  if (!wasLiked) {
    nextMap[episodeId] = true;
  }
  return {
    nextMap,
    isLiked: !wasLiked,
  };
}

export function getSeriesBaseLikesCount(webtoon: WebtoonItem): number {
  if (webtoon.isLiveCatalog && !webtoon.hasAggregateStats) {
    return 0;
  }
  const canonical = resolveWebtoonById(webtoon.id) || webtoon;
  const firstEpisodeLikes = canonical.episodes?.[0]?.likes;
  if (typeof firstEpisodeLikes === 'number' && firstEpisodeLikes > 0) {
    return firstEpisodeLikes;
  }
  return 12400;
}

export function getSeriesDisplayLikesCount(
  webtoon: WebtoonItem,
  isLiked: boolean
): number {
  if (webtoon.isLiveCatalog && !webtoon.hasAggregateStats) {
    return isLiked ? 1 : 0;
  }
  return getSeriesBaseLikesCount(webtoon) + (isLiked ? 1 : 0);
}
