import { useEffect, useState } from 'react';
import {
  CanonicalPetStage,
  CanonicalStreakCompanion,
  ChatPetAccessoryId,
  ChatPetMetaSnapshot,
  ChatPetMood,
  ChatPetStage,
  ChatPetState,
  ChatStreakState,
  ConversationCompanionState,
  ImageQualityMode,
  MediaPreferences,
  NotificationPreferences,
  ReadingStreakState,
  SocialConversation,
  StoryAudioDefault,
  StreakPetClothingId,
  StreakPetSpecies,
  VideoAutoplayMode,
} from '../types';
import { safeStorage } from './storage';

export const PET_FEED_COOLDOWN_MS = 15_000;
export const PET_HATCH_STREAK_DAYS = 3;
export const PET_STAGE_THRESHOLDS = {
  egg: 0,
  pup: 100,
  bandana_pup: 300,
  vip_pup: 600,
} as const;

export function isReducedMotionPreferred(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
      document.documentElement.classList.contains('reduce-motion')
  );
}

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => isReducedMotionPreferred());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(isReducedMotionPreferred());
    sync();
    if (mql) {
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', sync);
      } else if (typeof (mql as unknown as { addListener?: (fn: () => void) => void }).addListener === 'function') {
        (mql as unknown as { addListener: (fn: () => void) => void }).addListener(sync);
      }
    }
    window.addEventListener('enmmoe:sensory-prefs-changed', sync);
    return () => {
      if (mql) {
        if (typeof mql.removeEventListener === 'function') {
          mql.removeEventListener('change', sync);
        } else if (typeof (mql as unknown as { removeListener?: (fn: () => void) => void }).removeListener === 'function') {
          (mql as unknown as { removeListener: (fn: () => void) => void }).removeListener(sync);
        }
      }
      window.removeEventListener('enmmoe:sensory-prefs-changed', sync);
    };
  }, []);

  return reduced;
}

const READING_STREAK_KEY = 'enmmoe_reading_streak_v1';
const READING_STREAK_ARCHIVE_KEY = 'enmmoe_reading_streak_migrated_v1';
const QUIET_PREFS_KEY = 'enmmoe_quiet_and_sensory_prefs_v1';
const MEDIA_PREFS_KEY = 'enmmoe_media_prefs_v1';
const NOTIFICATION_PREFS_KEY = 'enmmoe_notification_prefs_v1';

let activeReadingStreakUserId = 'user-me';

export function getReadingStreakStorageKey(userId: string = activeReadingStreakUserId): string {
  const clean = typeof userId === 'string' && userId.trim() ? userId.trim() : 'user-me';
  return clean === 'user-me' ? READING_STREAK_KEY : `${READING_STREAK_KEY}:${clean}`;
}

export function setActiveReadingStreakUserId(userId?: string | null): void {
  activeReadingStreakUserId =
    typeof userId === 'string' && userId.trim() ? userId.trim() : 'user-me';
}

export type TextSizeOption = 'small' | 'default' | 'large' | 'xlarge';

export const TEXT_SIZE_OPTIONS: Array<{ id: TextSizeOption; label: string; scale: number }> = [
  { id: 'small', label: 'Small', scale: 0.9 },
  { id: 'default', label: 'Default', scale: 1.0 },
  { id: 'large', label: 'Large', scale: 1.12 },
  { id: 'xlarge', label: 'Extra Large', scale: 1.24 },
];

export interface QuietAndSensoryPrefs {
  quietHoursEnabled: boolean;
  quietHoursStart: string; // HH:MM (24h)
  quietHoursEnd: string; // HH:MM (24h)
  readingStreakNotifs: boolean;
  chatStreakNotifs: boolean;
  soundEffectsEnabled: boolean;
  hapticsEnabled: boolean;
  reduceMotion: boolean;
  reduceTransparency: boolean;
  showStreakBadges: boolean;
  textSize: TextSizeOption;
}

export const DEFAULT_QUIET_PREFS: QuietAndSensoryPrefs = {
  quietHoursEnabled: false,
  quietHoursStart: '22:00',
  quietHoursEnd: '07:00',
  readingStreakNotifs: true,
  chatStreakNotifs: true,
  soundEffectsEnabled: false,
  hapticsEnabled: true,
  reduceMotion: false,
  reduceTransparency: false,
  showStreakBadges: true,
  textSize: 'default',
};

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  likes: true,
  comments: true,
  follows: true,
  messages: true,
  streaks: true,
  achievements: true,
  newEpisodes: true,
};

export const DEFAULT_MEDIA_PREFS: MediaPreferences = {
  imageQuality: 'auto',
  storyAudioDefault: 'muted',
  videoAutoplay: 'wifi',
};

export function normalizeMediaPrefs(raw?: Partial<MediaPreferences> | null): MediaPreferences {
  const imageQuality: ImageQualityMode =
    raw?.imageQuality === 'high' || raw?.imageQuality === 'data_saver' ? raw.imageQuality : 'auto';
  const storyAudioDefault: StoryAudioDefault =
    raw?.storyAudioDefault === 'unmuted' || raw?.storyAudioDefault === 'remember'
      ? raw.storyAudioDefault
      : 'muted';
  const videoAutoplay: VideoAutoplayMode =
    raw?.videoAutoplay === 'always' || raw?.videoAutoplay === 'never'
      ? raw.videoAutoplay
      : 'wifi';
  return { imageQuality, storyAudioDefault, videoAutoplay };
}

export function normalizeNotificationPrefs(
  raw?: Partial<NotificationPreferences> | null
): NotificationPreferences {
  return {
    likes: raw?.likes !== false,
    comments: raw?.comments !== false,
    follows: raw?.follows !== false,
    messages: raw?.messages !== false,
    streaks: raw?.streaks !== false,
    achievements: raw?.achievements !== false,
    newEpisodes: raw?.newEpisodes !== false,
  };
}

export function loadMediaPrefs(): MediaPreferences {
  const stored = safeStorage.getJSON<Partial<MediaPreferences>>(MEDIA_PREFS_KEY, {});
  return normalizeMediaPrefs(stored);
}

export function saveMediaPrefs(partial: Partial<MediaPreferences>): MediaPreferences {
  const merged = normalizeMediaPrefs({ ...loadMediaPrefs(), ...partial });
  safeStorage.setJSON(MEDIA_PREFS_KEY, merged);
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('enmmoe:media-prefs-changed', { detail: merged }));
    }
  } catch {}
  return merged;
}

export function loadNotificationPrefs(): NotificationPreferences {
  const stored = safeStorage.getJSON<Partial<NotificationPreferences>>(NOTIFICATION_PREFS_KEY, {});
  return normalizeNotificationPrefs(stored);
}

export function saveNotificationPrefs(
  partial: Partial<NotificationPreferences>
): NotificationPreferences {
  const merged = normalizeNotificationPrefs({ ...loadNotificationPrefs(), ...partial });
  safeStorage.setJSON(NOTIFICATION_PREFS_KEY, merged);
  try {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('enmmoe:notif-prefs-changed', { detail: merged }));
    }
  } catch {}
  return merged;
}

export function shouldAutoplayVideo(mode: VideoAutoplayMode = loadMediaPrefs().videoAutoplay): boolean {
  if (mode === 'never') return false;
  if (mode === 'always') return true;
  if (typeof navigator === 'undefined') return true;
  const conn = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string; type?: string } }).connection;
  if (conn?.saveData) return false;
  if (conn?.type && (conn.type === 'cellular' || conn.type === 'bluetooth')) return false;
  if (conn?.effectiveType && (conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g')) {
    return false;
  }
  return true;
}

/**
 * Returns YYYY-MM-DD in local calendar time.
 */
export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns the previous calendar date key (YYYY-MM-DD) using UTC noon math to avoid DST edge cases.
 */
export function getPreviousDateKey(dateKey: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!parts) return getLocalDateKey(new Date(Date.now() - 86400000));
  const ms = Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]), 12, 0, 0);
  const prev = new Date(ms - 86400000);
  const y = prev.getUTCFullYear();
  const m = String(prev.getUTCMonth() + 1).padStart(2, '0');
  const d = String(prev.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getNextDateKey(dateKey: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!parts) return getLocalDateKey(new Date(Date.now() + 86400000));
  const ms = Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]), 12, 0, 0);
  const next = new Date(ms + 86400000);
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, '0');
  const d = String(next.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Checks whether a streak's lastCompletedDate is still active (today, yesterday, or 1-day-ahead cross-timezone).
 */
export function isStreakActive(lastCompletedDate?: string, todayKey = getLocalDateKey()): boolean {
  if (!lastCompletedDate) return false;
  return (
    lastCompletedDate === todayKey ||
    lastCompletedDate === getPreviousDateKey(todayKey) ||
    lastCompletedDate === getNextDateKey(todayKey)
  );
}

/**
 * Returns the active display count of a reading or chat streak (0 if expired).
 */
export function getEffectiveStreakCount(
  streak?: Pick<ReadingStreakState | ChatStreakState, 'currentStreak' | 'lastCompletedDate'> | null
): number {
  if (!streak || !streak.currentStreak || streak.currentStreak <= 0) return 0;
  return isStreakActive(streak.lastCompletedDate) ? streak.currentStreak : 0;
}

/**
 * Formats reading duration cleanly (no fake numbers).
 */
export function formatReadingDuration(totalSeconds: number = 0): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  if (safe === 0) return '0m';
  const totalMinutes = Math.max(1, Math.floor(safe / 60));
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export function loadQuietPrefs(): QuietAndSensoryPrefs {
  const stored = safeStorage.getJSON<Partial<QuietAndSensoryPrefs>>(QUIET_PREFS_KEY, {});
  return {
    ...DEFAULT_QUIET_PREFS,
    ...stored,
  };
}

export function applyTextSizeToDocument(textSize?: TextSizeOption) {
  if (typeof document === 'undefined') return;
  const safe: TextSizeOption =
    textSize === 'small' || textSize === 'large' || textSize === 'xlarge' ? textSize : 'default';
  document.documentElement.setAttribute('data-text-size', safe);
}

export function saveQuietPrefs(prefs: Partial<QuietAndSensoryPrefs>): QuietAndSensoryPrefs {
  const merged: QuietAndSensoryPrefs = {
    ...loadQuietPrefs(),
    ...prefs,
  };
  safeStorage.setJSON(QUIET_PREFS_KEY, merged);
  try {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('reduce-motion', Boolean(merged.reduceMotion));
      document.documentElement.classList.toggle(
        'reduce-transparency',
        Boolean(merged.reduceTransparency)
      );
      applyTextSizeToDocument(merged.textSize);
    }
    window.dispatchEvent(new CustomEvent('enmmoe:sensory-prefs-changed', { detail: merged }));
  } catch {}
  return merged;
}

function parseMinutesOfDay(hhmm: string | undefined, fallbackMinutes: number): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!match) return fallbackMinutes;
  const h = Math.min(23, Math.max(0, Number(match[1])));
  const m = Math.min(59, Math.max(0, Number(match[2])));
  return h * 60 + m;
}

/**
 * Determines whether the current local time falls inside the configured Quiet Hours window.
 * Supports overnight spans such as 22:00 -> 07:00 as well as daytime spans.
 */
export function isWithinQuietHours(
  prefs: Pick<QuietAndSensoryPrefs, 'quietHoursEnabled' | 'quietHoursStart' | 'quietHoursEnd'> = loadQuietPrefs(),
  now: Date = new Date()
): boolean {
  if (!prefs?.quietHoursEnabled) return false;
  const startMin = parseMinutesOfDay(prefs.quietHoursStart, 22 * 60);
  const endMin = parseMinutesOfDay(prefs.quietHoursEnd, 7 * 60);
  const curMin = now.getHours() * 60 + now.getMinutes();

  if (startMin === endMin) return true;
  if (startMin < endMin) {
    return curMin >= startMin && curMin < endMin;
  }
  // Overnight window (e.g. 22:00 -> 07:00)
  return curMin >= startMin || curMin < endMin;
}

export function loadReadingStreakState(userId?: string): ReadingStreakState {
  const raw = safeStorage.getJSON<Partial<ReadingStreakState>>(
    getReadingStreakStorageKey(userId),
    {}
  );
  return {
    currentStreak: Number(raw.currentStreak || 0),
    longestStreak: Number(raw.longestStreak || 0),
    lastCompletedDate: raw.lastCompletedDate,
    dailyCompletedKeys: raw.dailyCompletedKeys || {},
    totalEpisodesCompleted: Number(raw.totalEpisodesCompleted || 0),
    totalReadingSeconds: Number(raw.totalReadingSeconds || 0),
    graceRestoreUsedAt: raw.graceRestoreUsedAt,
    lastGraceRestoreDate: raw.lastGraceRestoreDate,
    updatedAt: raw.updatedAt,
  };
}

/**
 * Returns the last 7 local calendar days (oldest -> today) with completion counts.
 */
export function getLast7DaysReadingHistory(
  streak?: ReadingStreakState | null,
  today: Date = new Date()
): Array<{ dateKey: string; label: string; completedCount: number; isToday: boolean }> {
  const keys: Array<{ dateKey: string; label: string; completedCount: number; isToday: boolean }> = [];
  const todayKey = getLocalDateKey(today);
  let cursorKey = todayKey;
  const collected: string[] = [cursorKey];
  for (let i = 0; i < 6; i++) {
    cursorKey = getPreviousDateKey(cursorKey);
    collected.unshift(cursorKey);
  }
  const dayLetters = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const daily = streak?.dailyCompletedKeys || {};
  for (const dk of collected) {
    const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dk);
    const dt = parts
      ? new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]))
      : today;
    keys.push({
      dateKey: dk,
      label: dayLetters[dt.getDay()],
      completedCount: Array.isArray(daily[dk]) ? daily[dk].length : 0,
      isToday: dk === todayKey,
    });
  }
  return keys;
}

/**
 * Returns true if the user missed exactly 1 day and has not used their 30-day grace restore.
 */
export function canRestoreReadingStreak(
  streak?: ReadingStreakState | null,
  todayKey: string = getLocalDateKey()
): boolean {
  if (!streak || !streak.currentStreak || streak.currentStreak <= 0) return false;
  const yesterday = getPreviousDateKey(todayKey);
  const twoDaysAgo = getPreviousDateKey(yesterday);
  if (streak.lastCompletedDate !== twoDaysAgo) return false;
  const cooldownMs = 30 * 24 * 60 * 60 * 1000;
  if (streak.graceRestoreUsedAt && Date.now() - streak.graceRestoreUsedAt < cooldownMs) {
    return false;
  }
  return true;
}

/**
 * Applies a forgiving 1-day grace restore locally and broadcasts updated reading streak.
 */
export function applyLocalGraceRestore(
  todayKey: string = getLocalDateKey(),
  userId?: string
): ReadingStreakState | null {
  const current = loadReadingStreakState(userId);
  if (!canRestoreReadingStreak(current, todayKey)) return null;
  const next: ReadingStreakState = {
    ...current,
    lastCompletedDate: getPreviousDateKey(todayKey),
    graceRestoreUsedAt: Date.now(),
    lastGraceRestoreDate: todayKey,
    updatedAt: Date.now(),
  };
  return saveReadingStreakState(next, userId);
}

export function saveReadingStreakState(
  state: ReadingStreakState,
  userId?: string
): ReadingStreakState {
  safeStorage.setJSON(getReadingStreakStorageKey(userId), state);
  try {
    window.dispatchEvent(new CustomEvent('enmmoe:reading-streak-updated', { detail: state }));
  } catch {}
  return state;
}

/**
 * Records a completed episode/chapter (>= 1 chapter daily qualifies Reading Streak).
 * Monotonic: extends streak at most +1 per local calendar day.
 */
export function recordChapterCompletion(
  webtoonId: string,
  episodeId: string,
  dateKey: string = getLocalDateKey(),
  userId?: string
): {
  state: ReadingStreakState;
  streakExtendedToday: boolean;
  episodeRecordedForDay: boolean;
} {
  const current = loadReadingStreakState(userId);
  const completionKey = `${webtoonId}:${episodeId}`;
  const prevDaily = { ...(current.dailyCompletedKeys || {}) };

  // Retain last 14 days of completion keys to keep storage tiny
  const trimmedDaily: Record<string, string[]> = {};
  Object.keys(prevDaily)
    .sort()
    .slice(-14)
    .forEach((k) => {
      trimmedDaily[k] = prevDaily[k];
    });

  const todayList = Array.isArray(trimmedDaily[dateKey]) ? [...trimmedDaily[dateKey]] : [];
  const episodeRecordedForDay = !todayList.includes(completionKey);
  if (episodeRecordedForDay) {
    todayList.push(completionKey);
    trimmedDaily[dateKey] = todayList;
  }

  let nextStreak = current.currentStreak || 0;
  let streakExtendedToday = false;
  let nextLastDate = current.lastCompletedDate;

  if (current.lastCompletedDate !== dateKey) {
    const yesterday = getPreviousDateKey(dateKey);
    if (current.lastCompletedDate === yesterday) {
      nextStreak = nextStreak + 1;
    } else {
      nextStreak = 1;
    }
    nextLastDate = dateKey;
    streakExtendedToday = true;
  }

  const nextState: ReadingStreakState = {
    currentStreak: nextStreak,
    longestStreak: Math.max(current.longestStreak || 0, nextStreak),
    lastCompletedDate: nextLastDate,
    dailyCompletedKeys: trimmedDaily,
    totalEpisodesCompleted: episodeRecordedForDay
      ? (current.totalEpisodesCompleted || 0) + 1
      : current.totalEpisodesCompleted || 0,
    totalReadingSeconds: current.totalReadingSeconds || 0,
    updatedAt: Date.now(),
  };

  saveReadingStreakState(nextState, userId);
  return {
    state: nextState,
    streakExtendedToday,
    episodeRecordedForDay,
  };
}

export function addReadingSeconds(deltaSeconds: number, userId?: string): ReadingStreakState {
  const safeDelta = Math.max(0, Math.min(3600, Math.round(deltaSeconds)));
  const current = loadReadingStreakState(userId);
  if (safeDelta <= 0) return current;
  const next: ReadingStreakState = {
    ...current,
    totalReadingSeconds: (current.totalReadingSeconds || 0) + safeDelta,
    updatedAt: Date.now(),
  };
  return saveReadingStreakState(next, userId);
}

/**
 * Pure computation of mutual daily reply Chat Streak for a conversation.
 * Both active direct participants (or >= 2 distinct members in a group) must send
 * at least 1 real message on the same calendar date to earn/extend the streak for that day.
 */
export function computeUpdatedChatStreak(
  prevStreak: ChatStreakState | undefined,
  senderId: string,
  memberIds: string[],
  dateKey: string,
  requiredParticipantsCount: number = 2
): { nextStreak: ChatStreakState; extendedToday: boolean } {
  const prevMap = { ...(prevStreak?.lastSentDateByUser || {}) };
  prevMap[senderId] = dateKey;

  const uniqueActiveMembers = Array.from(new Set(memberIds.filter(Boolean)));
  const threshold = Math.max(2, Math.min(requiredParticipantsCount, uniqueActiveMembers.length || 2));
  const membersActiveToday = uniqueActiveMembers.filter((uid) => prevMap[uid] === dateKey).length;

  let currentStreak = prevStreak?.currentStreak || 0;
  let longestStreak = prevStreak?.longestStreak || 0;
  let lastCompletedDate = prevStreak?.lastCompletedDate;
  let extendedToday = false;

  // Check if streak had already lapsed (> 1 day gap before today)
  if (lastCompletedDate && !isStreakActive(lastCompletedDate, dateKey)) {
    currentStreak = 0;
  }

  if (membersActiveToday >= threshold && lastCompletedDate !== dateKey) {
    const yesterday = getPreviousDateKey(dateKey);
    if (lastCompletedDate === yesterday) {
      currentStreak += 1;
    } else {
      currentStreak = 1;
    }
    lastCompletedDate = dateKey;
    longestStreak = Math.max(longestStreak, currentStreak);
    extendedToday = true;
  }

  return {
    nextStreak: {
      currentStreak,
      longestStreak,
      lastCompletedDate,
      lastSentDateByUser: prevMap,
      updatedAt: Date.now(),
    },
    extendedToday,
  };
}

export interface ChatStreakDetailInfo {
  status: 'active' | 'at_risk' | 'expired' | 'none';
  displayCount: number;
  lastCount: number;
  longestStreak: number;
  mySentToday: boolean;
  partnerSentToday: boolean;
  activeMembersToday: number;
  hoursUntilReset: number;
  restoreAvailable: boolean;
}

/**
 * Evaluates a conversation's Chat Streak status honestly for cards, pills, and sheets.
 * Uses local calendar day boundaries matching mutual daily reply tracking.
 */
export function getChatStreakStatus(
  streak: ChatStreakState | undefined | null,
  myUserId: string,
  partnerUserId?: string,
  now: Date = new Date(),
  memberIds?: string[],
  lastRestoreAt?: number
): ChatStreakDetailInfo {
  const todayKey = getLocalDateKey(now);
  const yesterdayKey = getPreviousDateKey(todayKey);
  const nextKey = getNextDateKey(todayKey);
  const sentMap = streak?.lastSentDateByUser || {};
  const mySentToday = sentMap[myUserId] === todayKey || sentMap[myUserId] === nextKey;
  const partnerSentToday = partnerUserId
    ? sentMap[partnerUserId] === todayKey || sentMap[partnerUserId] === nextKey
    : false;
  const activeMembersToday = Array.isArray(memberIds) && memberIds.length > 0
    ? memberIds.filter((id) => sentMap[id] === todayKey || sentMap[id] === nextKey).length
    : (mySentToday ? 1 : 0) + (partnerSentToday ? 1 : 0);

  const lastCount = streak?.currentStreak || 0;
  const longestStreak = Math.max(streak?.longestStreak || 0, lastCount);

  const nextMidnight = new Date(now);
  nextMidnight.setHours(24, 0, 0, 0);
  const hoursUntilReset = Math.max(1, Math.ceil((nextMidnight.getTime() - now.getTime()) / 3600000));

  if (!streak || (!lastCount && !streak.lastCompletedDate)) {
    return {
      status: 'none',
      displayCount: 0,
      lastCount: 0,
      longestStreak: 0,
      mySentToday,
      partnerSentToday,
      activeMembersToday,
      hoursUntilReset,
      restoreAvailable: false,
    };
  }

  if ((streak.lastCompletedDate === todayKey || streak.lastCompletedDate === nextKey) && lastCount > 0) {
    return {
      status: 'active',
      displayCount: lastCount,
      lastCount,
      longestStreak,
      mySentToday,
      partnerSentToday,
      activeMembersToday,
      hoursUntilReset,
      restoreAvailable: false,
    };
  }

  if (streak.lastCompletedDate === yesterdayKey && lastCount > 0) {
    return {
      status: 'at_risk',
      displayCount: lastCount,
      lastCount,
      longestStreak,
      mySentToday,
      partnerSentToday,
      activeMembersToday,
      hoursUntilReset,
      restoreAvailable: false,
    };
  }

  const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
  const cooldownClear = !lastRestoreAt || now.getTime() - lastRestoreAt >= thirtyDaysMs;

  return {
    status: 'expired',
    displayCount: 0,
    lastCount,
    longestStreak,
    mySentToday,
    partnerSentToday,
    activeMembersToday,
    hoursUntilReset,
    restoreAvailable: lastCount > 0 && cooldownClear,
  };
}

export interface PetAccessoryDefinition {
  id: StreakPetClothingId;
  unlockLevel: number;
  unlockXp: number;
  unlockStreak?: number;
}

export const PET_ACCESSORY_DEFS: PetAccessoryDefinition[] = [
  { id: 'none', unlockLevel: 1, unlockXp: 0 },
  { id: 'bandana', unlockLevel: 2, unlockXp: 100, unlockStreak: 3 },
  { id: 'scarf', unlockLevel: 3, unlockXp: 200, unlockStreak: 5 },
  { id: 'shades', unlockLevel: 4, unlockXp: 300, unlockStreak: 7 },
  { id: 'hoodie', unlockLevel: 5, unlockXp: 450, unlockStreak: 14 },
  { id: 'crown', unlockLevel: 6, unlockXp: 600, unlockStreak: 30 },
];

export const PET_CLOTHING_DEFS = PET_ACCESSORY_DEFS;

export const PET_LEVEL_XP_THRESHOLDS = [0, 100, 200, 300, 450, 600, 900, 1250];

export function normalizeClothingId(rawId?: string | null): StreakPetClothingId {
  switch ((rawId || '').trim()) {
    case 'bandana':
    case 'blue_collar':
    case 'star_tag':
    case 'sky_beanie':
      return 'bandana';
    case 'shades':
    case 'tiny_glasses':
    case 'star_glasses':
    case 'headphones':
      return 'shades';
    case 'scarf':
    case 'cozy_scarf':
    case 'leaf_sprout':
      return 'scarf';
    case 'hoodie':
    case 'cozy_hoodie':
    case 'beanie':
      return 'hoodie';
    case 'crown':
    case 'royal_crown':
      return 'crown';
    default:
      return 'none';
  }
}

export function normalizePetSpecies(rawSpecies?: string | null): StreakPetSpecies {
  if (rawSpecies === 'ember_fox' || rawSpecies === 'mochi_fox') return 'ember_fox';
  return 'maltese_pup';
}

export function getCanonicalPetStage(
  xp: number = 0,
  longestStreak: number = 0,
  rawStage?: string | null
): CanonicalPetStage {
  const safeXp = Math.max(0, Math.floor(Number(xp) || 0));
  if (safeXp >= PET_STAGE_THRESHOLDS.vip_pup) return 'vip_pup';
  if (safeXp >= PET_STAGE_THRESHOLDS.bandana_pup) return 'bandana_pup';
  if (safeXp >= PET_STAGE_THRESHOLDS.pup || longestStreak >= PET_HATCH_STREAK_DAYS) return 'pup';
  if (rawStage === 'vip_pup' || rawStage === 'guardian') return 'vip_pup';
  if (rawStage === 'bandana_pup' || rawStage === 'playful' || rawStage === 'companion') return 'bandana_pup';
  if (rawStage === 'pup' || rawStage === 'curious') return 'pup';
  return 'egg';
}

export function getPetStageNumber(stage: CanonicalPetStage): 0 | 1 | 2 | 3 {
  switch (stage) {
    case 'vip_pup':
      return 3;
    case 'bandana_pup':
      return 2;
    case 'pup':
      return 1;
    default:
      return 0;
  }
}

export function getPetStageForLevel(level: number): CanonicalPetStage {
  if (level >= 6) return 'vip_pup';
  if (level >= 4) return 'bandana_pup';
  if (level >= 2) return 'pup';
  return 'egg';
}

export function getPetProgressSummary(
  xp: number = 0,
  longestStreak: number = 0
): {
  xp: number;
  level: number;
  stage: CanonicalPetStage;
  stageNumber: 0 | 1 | 2 | 3;
  currentLevelFloorXp: number;
  nextLevelXp: number;
  currentStageFloorXp: number;
  nextAppearanceXp: number;
  nextAppearanceStage: CanonicalPetStage | null;
  xpToNextAppearance: number;
  progressPercent: number;
  stageProgressPercent: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
} {
  const safeXp = Math.max(0, Math.floor(Number(xp) || 0));
  let level = 1;
  for (let i = 0; i < PET_LEVEL_XP_THRESHOLDS.length; i++) {
    if (safeXp >= PET_LEVEL_XP_THRESHOLDS[i]) {
      level = i + 1;
    } else {
      break;
    }
  }
  const topThreshold = PET_LEVEL_XP_THRESHOLDS[PET_LEVEL_XP_THRESHOLDS.length - 1];
  const extraLevels = safeXp >= topThreshold ? Math.floor((safeXp - topThreshold) / 350) : 0;
  if (extraLevels > 0) {
    level = PET_LEVEL_XP_THRESHOLDS.length + extraLevels;
  }

  const baseIdx = level - 1;
  const currentLevelFloorXp =
    baseIdx < PET_LEVEL_XP_THRESHOLDS.length
      ? PET_LEVEL_XP_THRESHOLDS[baseIdx]
      : topThreshold + (baseIdx - (PET_LEVEL_XP_THRESHOLDS.length - 1)) * 350;
  const nextLevelXp =
    baseIdx + 1 < PET_LEVEL_XP_THRESHOLDS.length
      ? PET_LEVEL_XP_THRESHOLDS[baseIdx + 1]
      : currentLevelFloorXp + 350;

  const span = Math.max(1, nextLevelXp - currentLevelFloorXp);
  const xpIntoLevel = Math.max(0, safeXp - currentLevelFloorXp);
  const progressPercent = Math.min(100, Math.max(0, Math.round((xpIntoLevel / span) * 100)));

  const stage = getCanonicalPetStage(safeXp, longestStreak);
  const stageNumber = getPetStageNumber(stage);

  let currentStageFloorXp: number = 0;
  let nextAppearanceXp: number = PET_STAGE_THRESHOLDS.pup;
  let nextAppearanceStage: CanonicalPetStage | null = 'pup';

  if (stage === 'egg') {
    currentStageFloorXp = PET_STAGE_THRESHOLDS.egg;
    nextAppearanceXp = PET_STAGE_THRESHOLDS.pup;
    nextAppearanceStage = 'pup';
  } else if (stage === 'pup') {
    currentStageFloorXp = safeXp >= PET_STAGE_THRESHOLDS.pup ? PET_STAGE_THRESHOLDS.pup : 0;
    nextAppearanceXp = PET_STAGE_THRESHOLDS.bandana_pup;
    nextAppearanceStage = 'bandana_pup';
  } else if (stage === 'bandana_pup') {
    currentStageFloorXp = PET_STAGE_THRESHOLDS.bandana_pup;
    nextAppearanceXp = PET_STAGE_THRESHOLDS.vip_pup;
    nextAppearanceStage = 'vip_pup';
  } else {
    currentStageFloorXp = PET_STAGE_THRESHOLDS.vip_pup;
    const step = Math.floor((safeXp - PET_STAGE_THRESHOLDS.vip_pup) / 300) + 1;
    nextAppearanceXp = PET_STAGE_THRESHOLDS.vip_pup + step * 300;
    nextAppearanceStage = null;
  }

  const stageSpan = Math.max(1, nextAppearanceXp - currentStageFloorXp);
  const stageProgressPercent = Math.min(
    100,
    Math.max(0, Math.round(((safeXp - currentStageFloorXp) / stageSpan) * 100))
  );

  return {
    xp: safeXp,
    level,
    stage,
    stageNumber,
    currentLevelFloorXp,
    nextLevelXp,
    currentStageFloorXp,
    nextAppearanceXp,
    nextAppearanceStage,
    xpToNextAppearance: Math.max(0, nextAppearanceXp - safeXp),
    progressPercent,
    stageProgressPercent,
    xpIntoLevel,
    xpForNextLevel: Math.max(0, nextLevelXp - safeXp),
  };
}

export function getUnlockedPetAccessories(
  level: number,
  longestStreak: number = 0,
  xp: number = 0
): StreakPetClothingId[] {
  const unlocked: StreakPetClothingId[] = [];
  for (const def of PET_ACCESSORY_DEFS) {
    if (
      level >= def.unlockLevel ||
      xp >= def.unlockXp ||
      (def.unlockStreak && longestStreak >= def.unlockStreak)
    ) {
      unlocked.push(def.id);
    }
  }
  return unlocked.length > 0 ? unlocked : ['none'];
}

export function createDefaultPetState(name = 'Mochi'): ChatPetState {
  return {
    name,
    species: 'maltese_pup',
    xp: 0,
    level: 1,
    stage: 'egg',
    equippedAccessory: 'none',
    unlockedAccessories: ['none'],
    totalMessagesCount: 0,
    totalMediaSharedCount: 0,
    totalMutualDays: 0,
    dailyXpByDate: {},
    visibleInChat: true,
    position: { x: 0, y: 0 },
    updatedAt: Date.now(),
  };
}

function readPetMeta(raw: Partial<ChatPetState> | undefined | null): ChatPetMetaSnapshot {
  const dailyMeta = (raw?.dailyXpByDate as Record<string, unknown> | undefined)?._meta;
  if (dailyMeta && typeof dailyMeta === 'object') {
    return dailyMeta as ChatPetMetaSnapshot;
  }
  return {};
}

export function normalizeChatPetState(
  raw: Partial<ChatPetState> | undefined | null,
  longestStreak: number = 0
): ChatPetState & {
  species: StreakPetSpecies;
  stage: CanonicalPetStage;
  equippedAccessory: StreakPetClothingId;
  unlockedAccessories: StreakPetClothingId[];
} {
  const meta = readPetMeta(raw);
  const progress = getPetProgressSummary(raw?.xp || 0, longestStreak);
  const computedUnlocked = getUnlockedPetAccessories(progress.level, longestStreak, progress.xp);
  const existingUnlocked = Array.isArray(raw?.unlockedAccessories)
    ? raw.unlockedAccessories.map((id) => normalizeClothingId(String(id)))
    : [];
  const unlockedSet = new Set<StreakPetClothingId>(['none', ...computedUnlocked, ...existingUnlocked]);
  const unlockedAccessories = PET_ACCESSORY_DEFS.map((d) => d.id).filter((id) =>
    unlockedSet.has(id)
  );
  const normalizedEquipped = normalizeClothingId(
    raw?.equippedAccessory ? String(raw.equippedAccessory) : undefined
  );
  const equippedAccessory: StreakPetClothingId = unlockedSet.has(normalizedEquipped)
    ? normalizedEquipped
    : 'none';
  const species = normalizePetSpecies(raw?.species || meta.species);

  return {
    name: typeof raw?.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 24) : 'Mochi',
    species,
    xp: progress.xp,
    level: progress.level,
    stage: progress.stage,
    equippedAccessory,
    unlockedAccessories,
    totalMessagesCount: Math.max(0, Number(raw?.totalMessagesCount || 0)),
    totalMediaSharedCount: Math.max(0, Number(raw?.totalMediaSharedCount || 0)),
    totalMutualDays: Math.max(0, Number(raw?.totalMutualDays || 0)),
    dailyXpByDate: raw?.dailyXpByDate || {},
    lastInteractionAt: raw?.lastInteractionAt,
    lastFedAt: raw?.lastFedAt ?? meta.lastFedAt,
    lastRestoreAt: raw?.lastRestoreAt ?? meta.lastRestoreAt,
    lastPettedBy: raw?.lastPettedBy,
    lastPettedAt: raw?.lastPettedAt,
    moodOverrideUntil: raw?.moodOverrideUntil,
    visibleInChat: raw?.visibleInChat ?? meta.visibleInChat ?? true,
    position: raw?.position ?? meta.position ?? { x: 0, y: 0 },
    updatedAt: raw?.updatedAt || Date.now(),
  };
}

export function getEffectiveChatPetMood(
  pet: Partial<ChatPetState> | undefined | null,
  streakStatus: ChatStreakDetailInfo['status'],
  nowMs: number = Date.now()
): ChatPetMood {
  if (streakStatus === 'expired') return 'frozen';
  if (streakStatus === 'at_risk') return 'at_risk';
  if (pet?.moodOverrideUntil && pet.moodOverrideUntil > nowMs) return 'excited';
  if (streakStatus === 'active') return 'happy';
  if (pet?.lastInteractionAt && nowMs - pet.lastInteractionAt > 36 * 3600 * 1000) {
    return 'sleepy';
  }
  return 'cozy';
}

const COMPANION_POSITION_STORAGE_KEY = 'social_conv_companion_pos';

export function loadStoredCompanionPosition(convId: string): { x: number; y: number } {
  if (!convId) return { x: 0, y: 0 };
  const map = safeStorage.getJSON<Record<string, { x: number; y: number }>>(
    COMPANION_POSITION_STORAGE_KEY,
    {}
  );
  const pos = map[convId];
  if (pos && typeof pos.x === 'number' && typeof pos.y === 'number') {
    return { x: pos.x, y: pos.y };
  }
  return { x: 0, y: 0 };
}

export function saveStoredCompanionPosition(convId: string, position: { x: number; y: number }): void {
  if (!convId) return;
  const map = safeStorage.getJSON<Record<string, { x: number; y: number }>>(
    COMPANION_POSITION_STORAGE_KEY,
    {}
  );
  map[convId] = { x: Math.round(position.x), y: Math.round(position.y) };
  safeStorage.setJSON(COMPANION_POSITION_STORAGE_KEY, map);
}

/**
 * Single source of truth resolver unifying `petState`, legacy `companionPet`,
 * `chatStreak`, visibility, and drag position into one canonical companion model.
 */
export function resolveConversationCompanion(
  conversation: SocialConversation | null | undefined,
  currentUserId: string,
  options?: {
    now?: Date;
    visibleInChat?: boolean;
    position?: { x: number; y: number };
  }
): CanonicalStreakCompanion {
  const now = options?.now || new Date();
  const nowMs = now.getTime();
  const convId = conversation?.id || 'default';
  const partner = conversation?.participants?.[0];
  const memberIds = Array.from(
    new Set([currentUserId, ...(conversation?.participants || []).map((p) => p.id)].filter(Boolean))
  );

  const rawPet = conversation?.petState;
  const rawLegacy = conversation?.companionPet as Partial<ConversationCompanionState> | undefined;
  const longestStreak = Math.max(
    conversation?.chatStreak?.longestStreak || 0,
    conversation?.chatStreak?.currentStreak || 0
  );

  const meta = readPetMeta(rawPet);
  const mergedName =
    typeof rawPet?.name === 'string' && rawPet.name.trim() && rawPet.name.trim() !== 'Mochi'
      ? rawPet.name.trim().slice(0, 24)
      : typeof rawLegacy?.name === 'string' && rawLegacy.name.trim()
      ? rawLegacy.name.trim().slice(0, 24)
      : typeof rawPet?.name === 'string' && rawPet.name.trim()
      ? rawPet.name.trim().slice(0, 24)
      : 'Mochi';

  const mergedXp = Math.max(Number(rawPet?.xp || 0), Number(rawLegacy?.xp || 0));
  const mergedPet = normalizeChatPetState(
    {
      ...rawPet,
      name: mergedName,
      xp: mergedXp,
      species: rawPet?.species || meta.species || (rawLegacy?.species as StreakPetSpecies | undefined),
      equippedAccessory: rawPet?.equippedAccessory || (rawLegacy?.equippedAccessory as ChatPetAccessoryId | undefined),
      lastFedAt: rawPet?.lastFedAt ?? meta.lastFedAt ?? rawLegacy?.lastFedAt,
      lastInteractionAt: rawPet?.lastInteractionAt ?? rawLegacy?.lastInteractionAt,
    },
    longestStreak
  );

  const streakInfo = getChatStreakStatus(
    conversation?.chatStreak,
    currentUserId,
    partner?.id,
    now,
    memberIds,
    mergedPet.lastRestoreAt
  );
  const progress = getPetProgressSummary(mergedPet.xp, longestStreak);
  const mood = getEffectiveChatPetMood(mergedPet, streakInfo.status, nowMs);
  const isFrozen = streakInfo.status === 'expired';
  const isHatched = progress.stageNumber >= 1 || streakInfo.longestStreak >= PET_HATCH_STREAK_DAYS;
  const daysUntilHatch = isHatched
    ? 0
    : Math.max(0, PET_HATCH_STREAK_DAYS - streakInfo.displayCount);

  const hiddenMap = safeStorage.getJSON<Record<string, boolean>>('social_conv_companion_hidden', {});
  const visibleInChat =
    options?.visibleInChat !== undefined
      ? options.visibleInChat
      : mergedPet.visibleInChat !== undefined
      ? Boolean(mergedPet.visibleInChat) && !hiddenMap[convId]
      : !hiddenMap[convId];

  const position = options?.position || mergedPet.position || loadStoredCompanionPosition(convId);
  const lastFedAt = mergedPet.lastFedAt;
  const feedCooldownEndsAt = lastFedAt ? lastFedAt + PET_FEED_COOLDOWN_MS : 0;

  return {
    id: `pet:${convId}`,
    name: mergedPet.name,
    species: mergedPet.species,
    stage: progress.stage,
    stageNumber: progress.stageNumber,
    level: progress.level,
    xp: progress.xp,
    currentThresholdXp: progress.currentStageFloorXp,
    nextThresholdXp: progress.nextAppearanceXp,
    xpToNextAppearance: progress.xpToNextAppearance,
    nextAppearanceStage: progress.nextAppearanceStage,
    progressPercent: progress.stageProgressPercent,
    equippedClothing: mergedPet.equippedAccessory,
    unlockedClothing: mergedPet.unlockedAccessories,
    mood,
    status: streakInfo.status,
    streakDays: streakInfo.displayCount,
    lastCount: streakInfo.lastCount,
    longestStreak: streakInfo.longestStreak,
    mySentToday: streakInfo.mySentToday,
    partnerSentToday: streakInfo.partnerSentToday,
    activeMembersToday: streakInfo.activeMembersToday,
    hoursRemaining: streakInfo.hoursUntilReset,
    visibleInChat,
    position,
    isFrozen,
    isHatched,
    daysUntilHatch,
    lastFedAt,
    feedCooldownEndsAt,
    lastRestoreAt: mergedPet.lastRestoreAt,
    canRestoreStreak: streakInfo.restoreAvailable,
    lastInteractionAt: mergedPet.lastInteractionAt,
    lastPettedAt: mergedPet.lastPettedAt,
    lastPettedBy: mergedPet.lastPettedBy,
    updatedAt: mergedPet.updatedAt,
  };
}

/**
 * Preserves any legacy Profile reading-streak snapshot in an archive key
 * so no user streak history is lost when the Profile UI moves to Messages.
 */
export function archiveLegacyReadingStreakSnapshot(): ReadingStreakState | null {
  const current = loadReadingStreakState();
  if (
    current.currentStreak > 0 ||
    current.longestStreak > 0 ||
    current.totalEpisodesCompleted > 0 ||
    current.totalReadingSeconds > 0
  ) {
    safeStorage.setJSON(READING_STREAK_ARCHIVE_KEY, {
      ...current,
      archivedAt: Date.now(),
    });
  }
  return current;
}
