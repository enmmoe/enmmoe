import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import nodemailer from 'nodemailer';
import {
  ALLOW_PREVIEW_AUTH,
  AuthenticatedRequest,
  USING_EPHEMERAL_SESSION_SECRET,
  authCredentialsByUserId,
  extractBearerToken,
  findCredentialByIdentifier,
  hashPassword,
  issueSessionToken,
  loadActiveSessions,
  loadAuthCredentials,
  requireAuth,
  resolveAuthorizedUserId,
  revokeSession,
  serializeActiveSessions,
  serializeAuthCredentials,
  verifyPassword,
  verifySessionToken,
} from './server/auth.js';
import {
  buildObjectStorageKey,
  getMediaStorageConfig,
  signPrivateMediaAccess,
  validateInlineMediaPayload,
  validateUploadMetadata,
} from './server/storage.js';
import { getProductionInfraStatus, logEvent } from './server/infra.js';

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const app = express();
const PORT = 3000;

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
  next();
});

app.use(express.json({ limit: '25mb' }));

// Lightweight zero-dependency sliding-window rate limiter
function createRateLimiter(options: {
  windowMs: number;
  max: number;
  keyFn?: (req: express.Request) => string;
  message?: string;
}): express.RequestHandler {
  const hits = new Map<string, number[]>();
  return (req, res, next) => {
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const rawKey = options.keyFn
      ? options.keyFn(req)
      : String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local')
          .split(',')[0]
          .trim();
    const key = rawKey || 'local';
    const prev = (hits.get(key) || []).filter((ts) => ts > cutoff);
    if (prev.length >= options.max) {
      return res.status(429).json({
        error: options.message || 'Too many requests. Please wait a moment and try again.',
      });
    }
    prev.push(now);
    hits.set(key, prev);
    if (hits.size > 5000) {
      for (const [k, list] of hits.entries()) {
        if (list.every((ts) => ts <= cutoff)) hits.delete(k);
      }
    }
    next();
  };
}

const getClientIp = (req: express.Request): string =>
  String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local')
    .split(',')[0]
    .trim();

const emailSendVerifyLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 5,
  keyFn: (req) => `${getClientIp(req)}:${String(req.body?.email || '').trim().toLowerCase()}`,
  message: 'Too many verification code requests. Please wait a few minutes.',
});
const emailVerifyCodeLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 10,
  keyFn: (req) => `${getClientIp(req)}:${String(req.body?.email || '').trim().toLowerCase()}`,
  message: 'Too many verification attempts. Please request a new code later.',
});
const emailSendMessageLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 10,
  message: 'Too many email messages sent. Please wait a few minutes.',
});
const reportsLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 20,
  message: 'Too many reports submitted. Please try again later.',
});
const streakRestoreLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 10,
  message: 'Too many streak restore attempts. Please wait a few minutes.',
});
const messagesSendLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: 'You are sending messages too quickly. Please slow down.',
});
const i18nBatchLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 20,
  message: 'Too many UI translation requests. Please wait a moment.',
});
const storyInteractionLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: 'Too many story interactions. Please slow down.',
});
const translateLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  keyFn: (req) => `${(req as AuthenticatedRequest).auth?.userId || getClientIp(req)}`,
  message: 'Too many translation requests. Please wait a moment.',
});
const gameImageLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 15,
  keyFn: (req) => `${(req as AuthenticatedRequest).auth?.userId || getClientIp(req)}`,
  message: 'Too many image generation requests. Please wait a few minutes.',
});
const rewardLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 15,
  keyFn: (req) => `${(req as AuthenticatedRequest).auth?.userId || getClientIp(req)}`,
  message: 'Too many reward requests. Please wait a moment.',
});
const telegramLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 20,
  keyFn: (req) => `${(req as AuthenticatedRequest).auth?.userId || getClientIp(req)}`,
  message: 'Too many Telegram integration requests. Please wait a few minutes.',
});
const profileViewLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  keyFn: (req) => `${(req as AuthenticatedRequest).auth?.userId || getClientIp(req)}`,
  message: 'Too many profile view requests. Please slow down.',
});

// Serve local Apple iOS emoji PNG assets cleanly in both dev and production
app.use(
  '/emoji/apple/64',
  express.static(path.join(process.cwd(), 'node_modules/emoji-datasource-apple/img/apple/64'), {
    maxAge: '30d',
    immutable: true,
  })
);

// Date key & Streak helpers (timezone-aware via client YYYY-MM-DD clamped to ±1 day of server UTC)
function formatServerDateKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getPreviousDateKeyServer(dateKey: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!parts) return formatServerDateKey(new Date(Date.now() - 86400000));
  const ms = Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]), 12, 0, 0);
  const prev = new Date(ms - 86400000);
  const y = prev.getUTCFullYear();
  const m = String(prev.getUTCMonth() + 1).padStart(2, '0');
  const d = String(prev.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getNextDateKeyServer(dateKey: string): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!parts) return formatServerDateKey(new Date(Date.now() + 86400000));
  const ms = Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]), 12, 0, 0);
  const next = new Date(ms + 86400000);
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, '0');
  const d = String(next.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeDateKey(raw: unknown): string {
  const serverToday = formatServerDateKey();
  if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    const candidate = raw.trim();
    const minKey = getPreviousDateKeyServer(serverToday);
    const maxKey = getNextDateKeyServer(serverToday);
    if (candidate >= minKey && candidate <= maxKey) {
      return candidate;
    }
  }
  return serverToday;
}

function isStreakStillActive(lastCompletedDate: string | undefined, todayKey: string): boolean {
  if (!lastCompletedDate) return false;
  return (
    lastCompletedDate === todayKey ||
    lastCompletedDate === getPreviousDateKeyServer(todayKey) ||
    lastCompletedDate === getNextDateKeyServer(todayKey)
  );
}

const SERVER_PET_LEVEL_XP_THRESHOLDS = [0, 50, 130, 250, 420, 650, 950, 1350];
const SERVER_PET_ACCESSORY_DEFS: Array<{ id: string; unlockLevel: number; unlockStreak?: number }> = [
  { id: 'none', unlockLevel: 1 },
  { id: 'blue_collar', unlockLevel: 2, unlockStreak: 2 },
  { id: 'star_tag', unlockLevel: 3, unlockStreak: 5 },
  { id: 'tiny_glasses', unlockLevel: 4, unlockStreak: 7 },
  { id: 'cozy_scarf', unlockLevel: 5, unlockStreak: 14 },
  { id: 'royal_crown', unlockLevel: 6, unlockStreak: 30 },
];
const SERVER_ALLOWED_PET_ACCESSORIES = new Set(SERVER_PET_ACCESSORY_DEFS.map((d) => d.id));

function getServerPetLevelAndStage(xp: number): { level: number; stage: string } {
  const safeXp = Math.max(0, Math.floor(Number(xp) || 0));
  let level = 1;
  for (let i = 0; i < SERVER_PET_LEVEL_XP_THRESHOLDS.length; i++) {
    if (safeXp >= SERVER_PET_LEVEL_XP_THRESHOLDS[i]) {
      level = i + 1;
    } else {
      break;
    }
  }
  const topThreshold = SERVER_PET_LEVEL_XP_THRESHOLDS[SERVER_PET_LEVEL_XP_THRESHOLDS.length - 1];
  if (safeXp >= topThreshold) {
    level = SERVER_PET_LEVEL_XP_THRESHOLDS.length + Math.floor((safeXp - topThreshold) / 500);
  }
  const stage =
    level >= 5
      ? 'guardian'
      : level === 4
      ? 'companion'
      : level === 3
      ? 'playful'
      : level === 2
      ? 'curious'
      : 'kitten';
  return { level, stage };
}

function getServerUnlockedAccessories(level: number, longestStreak: number = 0): string[] {
  const out: string[] = [];
  for (const def of SERVER_PET_ACCESSORY_DEFS) {
    if (level >= def.unlockLevel || (def.unlockStreak && longestStreak >= def.unlockStreak)) {
      out.push(def.id);
    }
  }
  return out.length > 0 ? out : ['none'];
}

function normalizeServerPetState(raw: any, longestStreak: number = 0) {
  const xp = Math.max(0, Math.floor(Number(raw?.xp || 0)));
  const { level, stage } = getServerPetLevelAndStage(xp);
  const unlockedSet = new Set<string>([
    'none',
    ...getServerUnlockedAccessories(level, longestStreak),
    ...(Array.isArray(raw?.unlockedAccessories)
      ? raw.unlockedAccessories.map(String).filter((id: string) => SERVER_ALLOWED_PET_ACCESSORIES.has(id))
      : []),
  ]);
  const unlockedAccessories = SERVER_PET_ACCESSORY_DEFS.map((d) => d.id).filter((id) =>
    unlockedSet.has(id)
  );
  const equippedAccessory =
    typeof raw?.equippedAccessory === 'string' && unlockedSet.has(raw.equippedAccessory)
      ? raw.equippedAccessory
      : 'none';

  return {
    name: typeof raw?.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 24) : 'Mochi',
    xp,
    level,
    stage,
    equippedAccessory,
    unlockedAccessories,
    totalMessagesCount: Math.max(0, Number(raw?.totalMessagesCount || 0)),
    totalMediaSharedCount: Math.max(0, Number(raw?.totalMediaSharedCount || 0)),
    totalMutualDays: Math.max(0, Number(raw?.totalMutualDays || 0)),
    dailyXpByDate: raw?.dailyXpByDate && typeof raw.dailyXpByDate === 'object' ? raw.dailyXpByDate : {},
    lastInteractionAt: typeof raw?.lastInteractionAt === 'number' ? raw.lastInteractionAt : undefined,
    lastPettedBy: typeof raw?.lastPettedBy === 'string' ? raw.lastPettedBy : undefined,
    lastPettedAt: typeof raw?.lastPettedAt === 'number' ? raw.lastPettedAt : undefined,
    moodOverrideUntil: typeof raw?.moodOverrideUntil === 'number' ? raw.moodOverrideUntil : undefined,
    updatedAt: typeof raw?.updatedAt === 'number' ? raw.updatedAt : Date.now(),
  };
}

// ==================== SHARED CONVERSATION PET (INDEPENDENT FROM STREAK CAT) ====================
const SERVER_COMPANION_LEVEL_THRESHOLDS = [0, 40, 100, 190, 320, 500, 740, 1050];
const SERVER_COMPANION_SPECIES_DEFAULTS: Record<string, string> = {
  lumi_sprite: 'Pip',
  mochi_fox: 'Kiko',
  boba_bear: 'Boba',
  astro_bunny: 'Nova',
};
const SERVER_ALLOWED_COMPANION_SPECIES = new Set(Object.keys(SERVER_COMPANION_SPECIES_DEFAULTS));
const SERVER_COMPANION_ACCESSORIES: Array<{ id: string; unlockLevel: number }> = [
  { id: 'none', unlockLevel: 1 },
  { id: 'sky_beanie', unlockLevel: 2 },
  { id: 'leaf_sprout', unlockLevel: 3 },
  { id: 'headphones', unlockLevel: 4 },
  { id: 'star_glasses', unlockLevel: 5 },
  { id: 'cozy_hoodie', unlockLevel: 6 },
];
const SERVER_ALLOWED_COMPANION_ACCESSORIES = new Set(SERVER_COMPANION_ACCESSORIES.map((a) => a.id));
const SERVER_COMPANION_THOUGHT_TOPICS = ['chat', 'treat', 'music', 'play', 'nap', 'love'] as const;

function getServerCompanionLevelAndStage(xp: number): { level: number; stage: string } {
  const safeXp = Math.max(0, Math.floor(Number(xp) || 0));
  let level = 1;
  for (let i = 0; i < SERVER_COMPANION_LEVEL_THRESHOLDS.length; i++) {
    if (safeXp >= SERVER_COMPANION_LEVEL_THRESHOLDS[i]) {
      level = i + 1;
    } else {
      break;
    }
  }
  const topThreshold = SERVER_COMPANION_LEVEL_THRESHOLDS[SERVER_COMPANION_LEVEL_THRESHOLDS.length - 1];
  if (safeXp >= topThreshold) {
    level = SERVER_COMPANION_LEVEL_THRESHOLDS.length + Math.floor((safeXp - topThreshold) / 400);
  }
  const stage =
    level >= 6
      ? 'legend'
      : level === 5
      ? 'guardian'
      : level === 4
      ? 'buddy'
      : level === 3
      ? 'sprout'
      : 'hatchling';
  return { level, stage };
}

function normalizeServerCompanionPetState(raw: any) {
  const species =
    typeof raw?.species === 'string' && SERVER_ALLOWED_COMPANION_SPECIES.has(raw.species)
      ? raw.species
      : 'lumi_sprite';
  const xp = Math.max(0, Math.floor(Number(raw?.xp || 0)));
  const { level, stage } = getServerCompanionLevelAndStage(xp);
  const computedUnlocked = SERVER_COMPANION_ACCESSORIES.filter((a) => level >= a.unlockLevel).map((a) => a.id);
  const unlockedSet = new Set<string>([
    'none',
    ...computedUnlocked,
    ...(Array.isArray(raw?.unlockedAccessories)
      ? raw.unlockedAccessories.map(String).filter((id: string) => SERVER_ALLOWED_COMPANION_ACCESSORIES.has(id))
      : []),
  ]);
  const unlockedAccessories = SERVER_COMPANION_ACCESSORIES.map((d) => d.id).filter((id) =>
    unlockedSet.has(id)
  );
  const equippedAccessory =
    typeof raw?.equippedAccessory === 'string' && unlockedSet.has(raw.equippedAccessory)
      ? raw.equippedAccessory
      : 'none';
  const thoughtTopic =
    typeof raw?.thoughtTopic === 'string' &&
    (SERVER_COMPANION_THOUGHT_TOPICS as readonly string[]).includes(raw.thoughtTopic)
      ? raw.thoughtTopic
      : 'chat';
  const recentActivities = Array.isArray(raw?.recentActivities)
    ? raw.recentActivities
        .filter((a: any) => a && typeof a.id === 'string' && typeof a.action === 'string')
        .slice(0, 15)
    : [];

  return {
    name:
      typeof raw?.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, 24)
        : SERVER_COMPANION_SPECIES_DEFAULTS[species] || 'Pip',
    species,
    xp,
    level,
    stage,
    happiness: Math.min(100, Math.max(0, Math.round(Number(raw?.happiness ?? 78)))),
    energy: Math.min(100, Math.max(0, Math.round(Number(raw?.energy ?? 85)))),
    equippedAccessory,
    unlockedAccessories,
    thoughtTopic,
    totalInteractionsCount: Math.max(0, Number(raw?.totalInteractionsCount || 0)),
    totalPatsCount: Math.max(0, Number(raw?.totalPatsCount || 0)),
    totalFeedsCount: Math.max(0, Number(raw?.totalFeedsCount || 0)),
    totalPlaysCount: Math.max(0, Number(raw?.totalPlaysCount || 0)),
    dailyCareByDate: raw?.dailyCareByDate && typeof raw.dailyCareByDate === 'object' ? raw.dailyCareByDate : {},
    recentActivities,
    lastCareByUserId: typeof raw?.lastCareByUserId === 'string' ? raw.lastCareByUserId : undefined,
    lastInteractionAt: typeof raw?.lastInteractionAt === 'number' ? raw.lastInteractionAt : undefined,
    lastFedAt: typeof raw?.lastFedAt === 'number' ? raw.lastFedAt : undefined,
    lastPlayedAt: typeof raw?.lastPlayedAt === 'number' ? raw.lastPlayedAt : undefined,
    moodOverride: typeof raw?.moodOverride === 'string' ? raw.moodOverride : undefined,
    moodOverrideUntil: typeof raw?.moodOverrideUntil === 'number' ? raw.moodOverrideUntil : undefined,
    updatedAt: typeof raw?.updatedAt === 'number' ? raw.updatedAt : Date.now(),
  };
}

function applyConversationActivityProgression(
  conv: any,
  senderId: string,
  memberIds: string[],
  msg: any,
  clientDateKey: unknown
) {
  let streakExtendedToday = false;
  let xpGained = 0;
  let leveledUp = false;

  if (!conv.isRequest || conv.requestStatus === 'accepted') {
    const now = Date.now();
    const dateKey = normalizeDateKey(clientDateKey);
    const prevStreak = conv.chatStreak || { currentStreak: 0, longestStreak: 0, lastSentDateByUser: {} };
    const lastSentDateByUser = { ...(prevStreak.lastSentDateByUser || {}), [senderId]: dateKey };
    const activeMembersToday = memberIds.filter((mid) => lastSentDateByUser[mid] === dateKey).length;
    const requiredMembers = Math.max(2, Math.min(memberIds.length || 2, 2));

    let nextCount = Number(prevStreak.currentStreak || 0);
    let nextLastCompleted = prevStreak.lastCompletedDate;
    if (nextLastCompleted && !isStreakStillActive(nextLastCompleted, dateKey)) {
      nextCount = 0;
    }

    if (
      activeMembersToday >= requiredMembers &&
      (!nextLastCompleted || nextLastCompleted < dateKey)
    ) {
      const yesterday = getPreviousDateKeyServer(dateKey);
      nextCount = nextLastCompleted === yesterday ? nextCount + 1 : 1;
      nextLastCompleted = dateKey;
      streakExtendedToday = true;
    }

    const longestStreak = Math.max(Number(prevStreak.longestStreak || 0), nextCount);
    conv.chatStreak = {
      currentStreak: nextCount,
      longestStreak,
      lastCompletedDate: nextLastCompleted,
      lastSentDateByUser,
      updatedAt: now,
    };

    // Real conversation activity drives Shared Cat Pet growth (anti-spam daily cap + mutual bonus)
    const prevPet = normalizeServerPetState(conv.petState, longestStreak);
    const prevLevel = prevPet.level;
    const prevDaily = { ...(prevPet.dailyXpByDate || {}) };

    // Keep last 14 days cleanly
    const trimmedDaily: Record<string, any> = {};
    for (const key of Object.keys(prevDaily).sort().slice(-14)) {
      trimmedDaily[key] = prevDaily[key];
    }

    const dayEntry = trimmedDaily[dateKey] || {
      xp: 0,
      senders: {},
      mutualBonusAwarded: false,
      streakBonusAwarded: false,
    };
    const nextSenders = { ...(dayEntry.senders || {}) };
    const senderMsgToday = Number(nextSenders[senderId] || 0) + 1;
    nextSenders[senderId] = senderMsgToday;

    const DAILY_PET_XP_CAP = 60;
    let dayXpRemaining = Math.max(0, DAILY_PET_XP_CAP - Number(dayEntry.xp || 0));

    const addBoundedXp = (amount: number) => {
      if (amount <= 0 || dayXpRemaining <= 0) return;
      const grant = Math.min(amount, dayXpRemaining);
      xpGained += grant;
      dayXpRemaining -= grant;
    };

    // Bounded per-message XP (first 3 messages grant +3, 4th-6th grant +1 -> max 12 solo XP/user/day)
    if (senderMsgToday <= 3) {
      addBoundedXp(3);
    } else if (senderMsgToday <= 6) {
      addBoundedXp(1);
    }

    // Eligible shared content bonus (photo, video, voice, audio, file, story reply, forwarded)
    const isMediaOrContent = Boolean(
      (msg?.mediaType && msg.mediaType !== 'text') ||
        msg?.mediaUrl ||
        msg?.storyReply ||
        msg?.isForwarded
    );
    if (isMediaOrContent && senderMsgToday <= 2) {
      addBoundedXp(4);
    }

    // Mutual reply bonus once per calendar day when >= 2 participants participate today
    let mutualBonusAwarded = Boolean(dayEntry.mutualBonusAwarded);
    let totalMutualDays = prevPet.totalMutualDays;
    if (activeMembersToday >= requiredMembers && !mutualBonusAwarded) {
      addBoundedXp(20);
      mutualBonusAwarded = true;
      totalMutualDays += 1;
    }

    // Streak continuation celebration bonus once per calendar day
    let streakBonusAwarded = Boolean(dayEntry.streakBonusAwarded);
    if (streakExtendedToday && !streakBonusAwarded) {
      addBoundedXp(15);
      streakBonusAwarded = true;
    }

    trimmedDaily[dateKey] = {
      xp: Number(dayEntry.xp || 0) + xpGained,
      senders: nextSenders,
      mutualBonusAwarded,
      streakBonusAwarded,
    };

    const nextXp = prevPet.xp + xpGained;
    const nextPet = normalizeServerPetState(
      {
        ...prevPet,
        xp: nextXp,
        totalMessagesCount: prevPet.totalMessagesCount + 1,
        totalMediaSharedCount: prevPet.totalMediaSharedCount + (isMediaOrContent ? 1 : 0),
        totalMutualDays,
        dailyXpByDate: trimmedDaily,
        lastInteractionAt: now,
        moodOverrideUntil:
          streakExtendedToday || nextXp > prevPet.xp
            ? Math.max(prevPet.moodOverrideUntil || 0, now + (streakExtendedToday ? 4 * 3600 * 1000 : 25000))
            : prevPet.moodOverrideUntil,
        updatedAt: now,
      },
      longestStreak
    );

    leveledUp = nextPet.level > prevLevel;
    conv.petState = nextPet;
  }

  return {
    chatStreak: conv.chatStreak,
    petState: conv.petState,
    streakExtendedToday,
    xpGained,
    leveledUp,
  };
}

// Health & infrastructure readiness endpoints (non-secret status only)
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', app: 'enmmoe' });
});

app.get('/api/infra/status', (req, res) => {
  const header = req.headers.authorization;
  const token =
    typeof header === 'string' && header.toLowerCase().startsWith('bearer ')
      ? header.slice(7).trim()
      : null;
  const session = verifySessionToken(token);
  if (!session || session.role !== 'admin') {
    return res.json({ success: true, status: 'ok' });
  }
  res.json({
    success: true,
    ...getProductionInfraStatus(),
    auth: {
      ephemeralSessionSecret: USING_EPHEMERAL_SESSION_SECRET,
      previewAutoSessionEnabled: ALLOW_PREVIEW_AUTH,
    },
  });
});

// ================= AUTHENTICATION & SESSIONS =================
const authLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 25,
  message: 'Too many authentication attempts. Please wait a few minutes.',
});

app.post('/api/auth/register', authLimiter, (req, res) => {
  const { name, username, email, password } = req.body || {};
  const cleanName = typeof name === 'string' ? name.trim().slice(0, 60) : '';
  const cleanUsername =
    typeof username === 'string'
      ? username.trim().toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 32)
      : '';
  const cleanEmail =
    typeof email === 'string' && email.trim() ? email.replace(/[\r\n]/g, '').trim().toLowerCase() : undefined;
  const cleanPassword = typeof password === 'string' ? password : '';

  if (!cleanName || !cleanUsername || cleanUsername.length < 2) {
    return res.status(400).json({ error: 'Display name and username (min 2 chars) are required.' });
  }
  if (cleanPassword.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  }
  if (cleanEmail && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 254)) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }
  const usernameTakenInDirectory = Array.from(serverUserDirectory.values()).some(
    (entry) => entry.username && entry.username.trim().toLowerCase() === cleanUsername
  );
  if (
    findCredentialByIdentifier(cleanUsername) ||
    usernameTakenInDirectory ||
    (cleanEmail && findCredentialByIdentifier(cleanEmail))
  ) {
    return res.status(409).json({ error: 'An account with that username or email already exists.' });
  }

  const userId = `user-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const { hash, salt } = hashPassword(cleanPassword);
  authCredentialsByUserId.set(userId, {
    userId,
    username: cleanUsername,
    email: cleanEmail,
    passwordHash: hash,
    salt,
    role: 'user',
    createdAt: Date.now(),
  });
  serverUserDirectory.set(userId, {
    id: userId,
    name: cleanName,
    username: cleanUsername,
    avatar: '',
    isVerified: false,
  });
  const { token, session } = issueSessionToken({ userId, username: cleanUsername, role: 'user' });
  saveSocialDb();
  logEvent('info', 'auth.register', { userId, username: cleanUsername });

  res.status(201).json({
    success: true,
    token,
    user: { id: userId, name: cleanName, username: cleanUsername, email: cleanEmail, role: session.role },
    expiresAt: session.expiresAt,
  });
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  const { identifier, password } = req.body || {};
  const cleanId = typeof identifier === 'string' ? identifier.trim() : '';
  const cleanPassword = typeof password === 'string' ? password : '';
  if (!cleanId || !cleanPassword) {
    return res.status(400).json({ error: 'Username/email and password are required.' });
  }

  const cred = findCredentialByIdentifier(cleanId);
  if (!cred || !verifyPassword(cleanPassword, cred.salt, cred.passwordHash)) {
    logEvent('warn', 'auth.login_failed', { identifier: cleanId.slice(0, 64) });
    return res.status(401).json({ error: 'Invalid credentials.' });
  }

  const dir = serverUserDirectory.get(cred.userId);
  const { token, session } = issueSessionToken({
    userId: cred.userId,
    username: cred.username,
    role: cred.role,
  });
  saveSocialDb();
  logEvent('info', 'auth.login', { userId: cred.userId });

  res.json({
    success: true,
    token,
    user: {
      id: cred.userId,
      name: dir?.name || cred.username,
      username: cred.username,
      email: cred.email,
      avatar: dir?.avatar || '',
      isVerified: Boolean(dir?.isVerified),
      role: cred.role,
    },
    expiresAt: session.expiresAt,
  });
});

// Safe one-time account claiming for existing demo accounts without credentials yet.
// In production, claiming pre-existing accounts is disabled unless an owner-issued CLAIM_SECRET is provided.
app.post('/api/auth/claim', authLimiter, (req, res) => {
  if (!ALLOW_PREVIEW_AUTH) {
    const expectedSecret = process.env.CLAIM_SECRET?.trim() || '';
    const providedSecret = String(req.headers['x-claim-secret'] || '').trim();
    const secretOk =
      expectedSecret.length >= 16 &&
      providedSecret.length === expectedSecret.length &&
      crypto.timingSafeEqual(Buffer.from(expectedSecret, 'utf8'), Buffer.from(providedSecret, 'utf8'));
    if (!secretOk) {
      return res.status(403).json({
        error: 'Account claiming is disabled in production without owner-approved ownership verification.',
      });
    }
  }
  const { userId, password, email } = req.body || {};
  const uid = typeof userId === 'string' ? userId.trim() : '';
  const cleanPassword = typeof password === 'string' ? password : '';
  if (!uid || cleanPassword.length < 8) {
    return res.status(400).json({ error: 'Valid userId and password (min 8 chars) are required.' });
  }
  if (!serverUserDirectory.has(uid)) {
    return res.status(404).json({ error: 'Account not found.' });
  }
  if (authCredentialsByUserId.has(uid)) {
    return res.status(409).json({ error: 'This account has already been claimed. Please sign in.' });
  }
  const cleanEmail =
    typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && email.trim().length <= 254
      ? email.trim().toLowerCase()
      : undefined;
  if (cleanEmail && findCredentialByIdentifier(cleanEmail)) {
    return res.status(409).json({ error: 'That email address is already linked to another account.' });
  }
  const dir = serverUserDirectory.get(uid)!;
  const { hash, salt } = hashPassword(cleanPassword);
  authCredentialsByUserId.set(uid, {
    userId: uid,
    username: dir.username || uid,
    email: cleanEmail,
    passwordHash: hash,
    salt,
    role: 'user',
    createdAt: Date.now(),
    claimedAt: Date.now(),
  });
  const { token, session } = issueSessionToken({ userId: uid, username: dir.username || uid, role: 'user' });
  saveSocialDb();
  logEvent('info', 'auth.account_claimed', { userId: uid });

  res.json({
    success: true,
    token,
    user: { id: uid, name: dir.name, username: dir.username, email: cleanEmail, avatar: dir.avatar, isVerified: dir.isVerified, role: 'user' },
    expiresAt: session.expiresAt,
  });
});

// Dev/preview-only session issuer so preview stays immediately usable; disabled in production!
app.post('/api/auth/dev-session', authLimiter, (req, res) => {
  if (!ALLOW_PREVIEW_AUTH) {
    return res.status(403).json({ error: 'Preview sessions are disabled in production.' });
  }
  const rawUid = typeof req.body?.userId === 'string' && req.body.userId.trim() ? req.body.userId.trim() : 'user-me';
  const safeUid = rawUid.slice(0, 64).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeUid) {
    return res.status(400).json({ error: 'Invalid userId.' });
  }
  // Never allow dev-session to bypass an already password-claimed account in real use
  if (authCredentialsByUserId.has(safeUid)) {
    return res.status(409).json({ error: 'Account requires password sign-in.' });
  }
  const dir = serverUserDirectory.get(safeUid);
  const username = dir?.username || (safeUid === 'user-me' ? 'alex_creator' : safeUid);
  const { token, session } = issueSessionToken({ userId: safeUid, username, role: 'user' });
  saveSocialDb();
  res.json({
    success: true,
    token,
    user: {
      id: safeUid,
      username,
      name: dir?.name || 'Alex',
      role: 'user',
    },
    expiresAt: session.expiresAt,
    previewOnly: true,
  });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const dir = serverUserDirectory.get(auth.userId);
  const cred = authCredentialsByUserId.get(auth.userId);
  res.json({
    success: true,
    user: {
      id: auth.userId,
      username: auth.username,
      name: dir?.name || auth.username,
      email: cred?.email,
      avatar: dir?.avatar || '',
      isVerified: Boolean(dir?.isVerified),
      role: auth.role,
    },
  });
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  revokeSession(auth.sessionId);
  saveSocialDb();
  logEvent('info', 'auth.logout', { userId: auth.userId });
  res.json({ success: true });
});

// ================= MEDIA STORAGE POLICY ENDPOINTS =================
app.get('/api/media/config', (_req, res) => {
  res.json({ success: true, storage: getMediaStorageConfig() });
});

app.post('/api/media/upload-policy', requireAuth, (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const check = validateUploadMetadata(req.body || {});
  if (check.ok === false) {
    return res.status(400).json({ error: (check as { ok: false; error: string }).error });
  }
  const cfg = getMediaStorageConfig();
  const objectKey = buildObjectStorageKey({
    visibility: check.visibility,
    ownerId: auth.userId,
    mimeType: check.mimeType,
    purpose: typeof req.body?.purpose === 'string' ? req.body.purpose : 'upload',
  });
  const signedAccess =
    check.visibility === 'private' ? signPrivateMediaAccess(objectKey, auth.userId, 300) : null;

  res.json({
    success: true,
    objectKey,
    visibility: check.visibility,
    maxBytes: check.maxBytes,
    provider: cfg.provider,
    bucketConfigured: cfg.bucketConfigured,
    signedAccess,
    note: cfg.bucketConfigured
      ? 'Ready for presigned upload via configured object storage provider.'
      : 'Object storage bucket not configured yet. Configure STORAGE_PROVIDER and STORAGE_BUCKET to enable direct uploads.',
  });
});

// ================= MESSAGING & STORIES SERVER AUTHORITY =================

interface ServerUserPrivacy {
  userId: string;
  showActivityStatus: boolean;
  readReceiptsEnabled: boolean;
  typingIndicatorsEnabled: boolean;
  allowMessagesFrom: 'everyone' | 'following' | 'nobody';
  storyDefaultAudience: 'everyone' | 'subscribers' | 'close_friends';
  storyReplyPermission: 'everyone' | 'subscribers' | 'off';
  saveStoriesToArchive: boolean;
  followingIds: string[];
  blockedUserIds: string[];
  mutedUserIds: string[];
  closeFriendIds: string[];
  hiddenStoryUserIds: string[];
  mutedStoryAuthorIds: string[];
  quietHoursEnabled?: boolean;
  quietHoursStart?: string;
  quietHoursEnd?: string;
  readingStreakNotifs?: boolean;
  chatStreakNotifs?: boolean;
  soundEffectsEnabled?: boolean;
  hapticsEnabled?: boolean;
  reduceMotion?: boolean;
  reduceTransparency?: boolean;
  showStreakBadges?: boolean;
  profileViewsEnabled?: boolean;
  preferredLanguage?: string;
}

interface ServerReadingStreak {
  currentStreak: number;
  longestStreak: number;
  lastCompletedDate?: string;
  dailyCompletedKeys: Record<string, string[]>;
  totalEpisodesCompleted: number;
  totalReadingSeconds: number;
  graceRestoreUsedAt?: number;
  lastGraceRestoreDate?: string;
  updatedAt: number;
}

const serverUserReadingStreaks = new Map<string, ServerReadingStreak>();

function getOrCreateReadingStreak(userId: string): ServerReadingStreak {
  const existing = serverUserReadingStreaks.get(userId);
  if (existing) return existing;
  const created: ServerReadingStreak = {
    currentStreak: 0,
    longestStreak: 0,
    dailyCompletedKeys: {},
    totalEpisodesCompleted: 0,
    totalReadingSeconds: 0,
    updatedAt: Date.now(),
  };
  serverUserReadingStreaks.set(userId, created);
  return created;
}

const serverUserDirectory = new Map<
  string,
  { id: string; name: string; username: string; avatar: string; isVerified?: boolean }
>([
  [
    'user-me',
    {
      id: 'user-me',
      name: 'Alex',
      username: 'alex_creator',
      avatar: '',
      isVerified: false,
    },
  ],
  [
    'user-1',
    {
      id: 'user-1',
      name: 'Elena Rostova',
      username: 'elena_sound',
      avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=300&auto=format&fit=crop&q=80',
      isVerified: true,
    },
  ],
  [
    'user-2',
    {
      id: 'user-2',
      name: 'Marcus Vance',
      username: 'marcus_lens',
      avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=300&auto=format&fit=crop&q=80',
      isVerified: true,
    },
  ],
  [
    'user-3',
    {
      id: 'user-3',
      name: 'Chloe Kim',
      username: 'chloe_art',
      avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=300&auto=format&fit=crop&q=80',
      isVerified: true,
    },
  ],
  [
    'user-4',
    {
      id: 'user-4',
      name: 'Tariq Al-Mansoor',
      username: 'tariq_tech',
      avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=300&auto=format&fit=crop&q=80',
      isVerified: true,
    },
  ],
  [
    'user-5',
    {
      id: 'user-5',
      name: 'Selamawit Bekele',
      username: 'selam_vibe',
      avatar: 'https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?w=300&auto=format&fit=crop&q=80',
      isVerified: true,
    },
  ],
  [
    'user-6',
    {
      id: 'user-6',
      name: 'Mina Park',
      username: 'mina_sketch',
      avatar: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=300&auto=format&fit=crop&q=80',
      isVerified: false,
    },
  ],
]);

const serverUsersPrivacy = new Map<string, ServerUserPrivacy>([
  [
    'user-me',
    {
      userId: 'user-me',
      showActivityStatus: true,
      readReceiptsEnabled: true,
      typingIndicatorsEnabled: true,
      allowMessagesFrom: 'everyone',
      storyDefaultAudience: 'everyone',
      storyReplyPermission: 'everyone',
      saveStoriesToArchive: true,
      followingIds: ['user-1', 'user-2', 'user-3', 'user-4', 'user-5'],
      blockedUserIds: [],
      mutedUserIds: [],
      closeFriendIds: ['user-1', 'user-3'],
      hiddenStoryUserIds: [],
      mutedStoryAuthorIds: [],
    },
  ],
  [
    'user-1',
    {
      userId: 'user-1',
      showActivityStatus: true,
      readReceiptsEnabled: true,
      typingIndicatorsEnabled: true,
      allowMessagesFrom: 'everyone',
      storyDefaultAudience: 'everyone',
      storyReplyPermission: 'everyone',
      saveStoriesToArchive: true,
      followingIds: ['user-me', 'user-3'],
      blockedUserIds: [],
      mutedUserIds: [],
      closeFriendIds: ['user-me'],
      hiddenStoryUserIds: [],
      mutedStoryAuthorIds: [],
    },
  ],
]);

function getOrCreateUserPrivacy(userId: string): ServerUserPrivacy {
  const existing = serverUsersPrivacy.get(userId);
  if (existing) return existing;
  const created: ServerUserPrivacy = {
    userId,
    showActivityStatus: true,
    readReceiptsEnabled: true,
    typingIndicatorsEnabled: true,
    allowMessagesFrom: 'everyone',
    storyDefaultAudience: 'everyone',
    storyReplyPermission: 'everyone',
    saveStoriesToArchive: true,
    followingIds: [],
    blockedUserIds: [],
    mutedUserIds: [],
    closeFriendIds: [],
    hiddenStoryUserIds: [],
    mutedStoryAuthorIds: [],
    profileViewsEnabled: true,
  };
  serverUsersPrivacy.set(userId, created);
  return created;
}

function sanitizeSafeLink(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return null;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const u = new URL(withProto);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname || !u.hostname.includes('.')) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function validateMediaSource(raw: unknown, mediaType: string): string | null {
  if (mediaType === 'text') return '';
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;
  if (s.startsWith('/')) return s;
  if (s.startsWith('https://') || s.startsWith('http://')) return s;
  if (s.startsWith('data:image/jpeg;base64,') || s.startsWith('data:image/png;base64,') || s.startsWith('data:image/webp;base64,') || s.startsWith('data:image/gif;base64,')) {
    if (s.length > 8 * 1024 * 1024) return null;
    return s;
  }
  if (
    mediaType === 'video' &&
    (s.startsWith('data:video/mp4;base64,') ||
      s.startsWith('data:video/webm;base64,') ||
      s.startsWith('data:video/quicktime;base64,'))
  ) {
    if (s.length > 18 * 1024 * 1024) return null;
    return s;
  }
  return null;
}

// Track live WebSocket connections per userId for real presence
const onlineUserSockets = new Map<string, Set<WebSocket>>();
const socketUserIds = new Map<WebSocket, string>();

function isUserVisiblyOnline(userId: string): boolean {
  const priv = getOrCreateUserPrivacy(userId);
  if (!priv.showActivityStatus) return false;
  const sockets = onlineUserSockets.get(userId);
  return Boolean(sockets && sockets.size > 0);
}

function getVisibleOnlineUserIds(): string[] {
  const ids: string[] = [];
  for (const [uid, sockets] of onlineUserSockets.entries()) {
    if (sockets.size > 0 && getOrCreateUserPrivacy(uid).showActivityStatus) {
      ids.push(uid);
    }
  }
  return ids;
}

function broadcastSocialEvent(payload: Record<string, any>, targetUserIds?: string[]) {
  const raw = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState !== WebSocket.OPEN) return;
    if (targetUserIds && targetUserIds.length > 0) {
      const uid = socketUserIds.get(client);
      if (!uid || !targetUserIds.includes(uid)) return;
    }
    client.send(raw);
  });
}

function getConversationMemberIds(conv: any): string[] {
  if (Array.isArray(conv?.memberIds) && conv.memberIds.length > 0) {
    return Array.from(new Set(conv.memberIds.map(String)));
  }
  const participantIds = (conv?.participants || []).map((p: any) => String(p.id));
  return Array.from(new Set(['user-me', ...participantIds]));
}

// Initial seeded Direct Conversations (with explicit memberIds for multi-account sync)
const serverConversations: any[] = [
  {
    id: 'conv-1',
    type: 'direct',
    memberIds: ['user-me', 'user-1'],
    participants: [
      {
        id: 'user-1',
        name: 'Elena Rostova',
        username: 'elena_sound',
        avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
        isVerified: true,
        isOnline: false,
        lastSeen: 'Active recently',
      },
    ],
    unreadCount: 0,
    isPinned: true,
    isRequest: false,
    messages: [
      {
        id: 'msg-1-1',
        conversationId: 'conv-1',
        senderId: 'user-me',
        senderName: 'Alex',
        senderUsername: 'alex_creator',
        senderAvatar: '',
        text: 'Hey Elena! Loved your studio story preview today. That bassline sounds monstrous!',
        timestamp: Date.now() - 1000 * 60 * 120,
        status: 'read',
        seenAt: Date.now() - 1000 * 60 * 115,
      },
      {
        id: 'msg-1-2',
        conversationId: 'conv-1',
        senderId: 'user-1',
        senderName: 'Elena Rostova',
        senderUsername: 'elena_sound',
        senderAvatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
        text: 'Thank you Alex! We spent 4 hours routing the tape delay pedals. Totally worth it 😊',
        timestamp: Date.now() - 1000 * 60 * 90,
        status: 'read',
        reactions: { 'user-me': '❤️' },
      },
      {
        id: 'msg-1-3',
        conversationId: 'conv-1',
        senderId: 'user-me',
        senderName: 'Alex',
        senderUsername: 'alex_creator',
        senderAvatar: '',
        text: 'Are you going to showcase it during the live set this weekend?',
        timestamp: Date.now() - 1000 * 60 * 45,
        status: 'read',
        seenAt: Date.now() - 1000 * 60 * 40,
      },
      {
        id: 'msg-1-4',
        conversationId: 'conv-1',
        senderId: 'user-1',
        senderName: 'Elena Rostova',
        senderUsername: 'elena_sound',
        senderAvatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
        text: 'Sent you the new master audio stems! Check the synth lead track on 1:42 🎧',
        timestamp: Date.now() - 1000 * 60 * 15,
        status: 'read',
        reactions: { 'user-me': '🔥' },
      },
    ],
  },
  {
    id: 'conv-2',
    type: 'direct',
    memberIds: ['user-me', 'user-3'],
    participants: [
      {
        id: 'user-3',
        name: 'Chloe Kim',
        username: 'chloe_art',
        avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=150&auto=format&fit=crop&q=80',
        isVerified: true,
        isOnline: false,
        lastSeen: 'Active recently',
      },
    ],
    unreadCount: 1,
    isPinned: false,
    isRequest: false,
    messages: [
      {
        id: 'msg-2-1',
        conversationId: 'conv-2',
        senderId: 'user-me',
        senderName: 'Alex',
        senderUsername: 'alex_creator',
        senderAvatar: '',
        text: 'Hey Chloe, the glass refraction render is unbelievable!',
        timestamp: Date.now() - 1000 * 60 * 180,
        status: 'read',
        seenAt: Date.now() - 1000 * 60 * 165,
      },
      {
        id: 'msg-2-2',
        conversationId: 'conv-2',
        senderId: 'user-3',
        senderName: 'Chloe Kim',
        senderUsername: 'chloe_art',
        senderAvatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=150&auto=format&fit=crop&q=80',
        text: 'Would love your feedback on the 3D typography layout for enmmoe Creator Summit! 🎨',
        timestamp: Date.now() - 1000 * 60 * 30,
        status: 'delivered',
      },
    ],
  },
  {
    id: 'conv-3',
    type: 'group',
    title: 'Global Creators Hub 🚀',
    memberIds: ['user-me', 'user-1', 'user-2', 'user-5'],
    participants: [
      {
        id: 'user-1',
        name: 'Elena Rostova',
        username: 'elena_sound',
        avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
        isVerified: true,
        isOnline: false,
      },
      {
        id: 'user-2',
        name: 'Marcus Vance',
        username: 'marcus_lens',
        avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
        isVerified: true,
        isOnline: false,
      },
      {
        id: 'user-5',
        name: 'Selamawit Bekele',
        username: 'selam_vibe',
        avatar: 'https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?w=150&auto=format&fit=crop&q=80',
        isVerified: true,
        isOnline: false,
      },
    ],
    unreadCount: 0,
    isRequest: false,
    messages: [
      {
        id: 'msg-3-1',
        conversationId: 'conv-3',
        senderId: 'user-me',
        senderName: 'Alex',
        senderUsername: 'alex_creator',
        senderAvatar: '',
        text: 'Sounds amazing! Let me send the stage concept art 🎨',
        timestamp: Date.now() - 1000 * 60 * 42,
        status: 'read',
        seenAt: Date.now() - 1000 * 60 * 38,
      },
    ],
  },
  {
    id: 'conv-4',
    type: 'direct',
    memberIds: ['user-me', 'user-2'],
    participants: [
      {
        id: 'user-2',
        name: 'Marcus Vance',
        username: 'marcus_lens',
        avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
        isVerified: true,
        isOnline: false,
        lastSeen: 'Active recently',
      },
    ],
    unreadCount: 0,
    isRequest: false,
    messages: [
      {
        id: 'msg-4-1',
        conversationId: 'conv-4',
        senderId: 'user-me',
        senderName: 'Alex',
        senderUsername: 'alex_creator',
        senderAvatar: '',
        text: 'Hey Marcus, are you free for a quick live session tomorrow?',
        timestamp: Date.now() - 1000 * 60 * 8,
        status: 'sent',
      },
    ],
  },
  {
    id: 'conv-req-1',
    type: 'direct',
    memberIds: ['user-me', 'user-6'],
    isRequest: true,
    requestStatus: 'pending',
    participants: [
      {
        id: 'user-6',
        name: 'Mina Park',
        username: 'mina_sketch',
        avatar: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=150&auto=format&fit=crop&q=80',
        isVerified: false,
        isOnline: false,
        lastSeen: 'Active recently',
      },
    ],
    unreadCount: 1,
    messages: [
      {
        id: 'msg-req-1',
        conversationId: 'conv-req-1',
        senderId: 'user-6',
        senderName: 'Mina Park',
        senderUsername: 'mina_sketch',
        senderAvatar: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=150&auto=format&fit=crop&q=80',
        text: 'Hi Alex! I loved your latest series banner — would you be open to an illustration collab?',
        timestamp: Date.now() - 1000 * 60 * 50,
        status: 'delivered',
      },
    ],
  },
];

serverConversations.forEach((c) => {
  c.memberIds = getConversationMemberIds(c);
  c.lastMessage = c.messages[c.messages.length - 1];
});

const SOCIAL_DB_DIR = path.join(process.cwd(), '.data');
const SOCIAL_DB_FILE = path.join(SOCIAL_DB_DIR, 'social-db.json');

const dailyRewardByUser = new Map<string, { lastClaimTimestamp: number; streakDays: number }>();
const storeHeartsByUser = new Map<string, { lastClaimTimestamp: number }>();
const telegramVerifiedAtByUser = new Map<string, number>();

const PROFILE_VIEW_RETENTION_DAYS = 30;
const PROFILE_VIEW_RETENTION_MS = PROFILE_VIEW_RETENTION_DAYS * 24 * 60 * 60 * 1000;
const MAX_PROFILE_VIEWS_PER_OWNER = 500;

interface ServerProfileViewRecord {
  viewerId: string;
  lastViewedAt: number;
}

// Indexed in memory by profile ownerId (mirrors profile_views composite PK (profile_owner_id, viewer_id))
const serverProfileViews = new Map<string, ServerProfileViewRecord[]>();

function isValidAccountId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.length > 100 ||
    trimmed === '__proto__' ||
    trimmed === 'constructor' ||
    trimmed === 'prototype' ||
    !/^[a-zA-Z0-9._-]+$/.test(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

function isBlockedBetweenUsers(userA: string, userB: string): boolean {
  const privA = getOrCreateUserPrivacy(userA);
  const privB = getOrCreateUserPrivacy(userB);
  return privA.blockedUserIds.includes(userB) || privB.blockedUserIds.includes(userA);
}

function pruneProfileViewList(ownerId: string, list: ServerProfileViewRecord[], now = Date.now()): ServerProfileViewRecord[] {
  const cutoff = now - PROFILE_VIEW_RETENTION_MS;
  const deduped = new Map<string, number>();
  for (const row of list) {
    if (!row || typeof row.viewerId !== 'string' || typeof row.lastViewedAt !== 'number') continue;
    const viewerId = row.viewerId.trim();
    if (!viewerId || viewerId === ownerId) continue;
    if (row.lastViewedAt < cutoff || !Number.isFinite(row.lastViewedAt)) continue;
    const prev = deduped.get(viewerId);
    if (prev === undefined || row.lastViewedAt > prev) {
      deduped.set(viewerId, row.lastViewedAt);
    }
  }
  return Array.from(deduped.entries())
    .map(([viewerId, lastViewedAt]) => ({ viewerId, lastViewedAt }))
    .sort((a, b) => b.lastViewedAt - a.lastViewedAt)
    .slice(0, MAX_PROFILE_VIEWS_PER_OWNER);
}

function getPrunedProfileViews(ownerId: string, now = Date.now()): ServerProfileViewRecord[] {
  const existing = serverProfileViews.get(ownerId);
  if (!existing || existing.length === 0) return [];
  const pruned = pruneProfileViewList(ownerId, existing, now);
  if (pruned.length === 0) {
    serverProfileViews.delete(ownerId);
  } else {
    serverProfileViews.set(ownerId, pruned);
  }
  return pruned;
}

function saveSocialDb() {
  try {
    if (!fs.existsSync(SOCIAL_DB_DIR)) {
      fs.mkdirSync(SOCIAL_DB_DIR, { recursive: true });
    }
    const now = Date.now();
    const serializedProfileViews: Array<[string, ServerProfileViewRecord[]]> = [];
    for (const [ownerId, list] of serverProfileViews.entries()) {
      const pruned = pruneProfileViewList(ownerId, list, now);
      if (pruned.length > 0) {
        serializedProfileViews.push([ownerId, pruned]);
      }
    }
    const payload = {
      conversations: serverConversations,
      userDirectory: Array.from(serverUserDirectory.entries()),
      privacyByUser: Array.from(serverUsersPrivacy.entries()),
      readingStreaksByUser: Array.from(serverUserReadingStreaks.entries()),
      profileViewsByOwner: serializedProfileViews,
      reports: serverReports.slice(0, 200),
      authCredentials: serializeAuthCredentials(),
      activeSessions: serializeActiveSessions(),
      dailyRewardByUser: Array.from(dailyRewardByUser.entries()),
      storeHeartsByUser: Array.from(storeHeartsByUser.entries()),
      telegramVerifiedAtByUser: Array.from(telegramVerifiedAtByUser.entries()),
    };
    const tmpFile = `${SOCIAL_DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmpFile, SOCIAL_DB_FILE);
  } catch (err) {
    console.error('[SocialDB] Failed saving social DB:', err);
  }
}

function loadSocialDb() {
  try {
    if (!fs.existsSync(SOCIAL_DB_FILE)) {
      saveSocialDb();
      return;
    }
    const raw = fs.readFileSync(SOCIAL_DB_FILE, 'utf8');
    if (!raw.trim()) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.userDirectory)) {
      for (const [id, entry] of parsed.userDirectory) {
        if (id && entry) serverUserDirectory.set(String(id), entry);
      }
    }
    if (Array.isArray(parsed.privacyByUser)) {
      for (const [id, entry] of parsed.privacyByUser) {
        if (id && entry) serverUsersPrivacy.set(String(id), entry);
      }
    }
    if (Array.isArray(parsed.readingStreaksByUser)) {
      for (const [id, entry] of parsed.readingStreaksByUser) {
        if (id && entry) serverUserReadingStreaks.set(String(id), entry);
      }
    }
    if (Array.isArray(parsed.profileViewsByOwner)) {
      const now = Date.now();
      for (const row of parsed.profileViewsByOwner) {
        if (Array.isArray(row) && typeof row[0] === 'string' && Array.isArray(row[1])) {
          const ownerId = isValidAccountId(row[0]);
          if (!ownerId) continue;
          const pruned = pruneProfileViewList(ownerId, row[1], now);
          if (pruned.length > 0) {
            serverProfileViews.set(ownerId, pruned);
          }
        }
      }
    }
    if (Array.isArray(parsed.dailyRewardByUser)) {
      for (const [id, entry] of parsed.dailyRewardByUser) {
        if (id && entry && typeof entry.lastClaimTimestamp === 'number') {
          dailyRewardByUser.set(String(id), {
            lastClaimTimestamp: entry.lastClaimTimestamp,
            streakDays: Number(entry.streakDays || 1),
          });
        }
      }
    }
    if (Array.isArray(parsed.storeHeartsByUser)) {
      for (const [id, entry] of parsed.storeHeartsByUser) {
        if (id && entry && typeof entry.lastClaimTimestamp === 'number') {
          storeHeartsByUser.set(String(id), { lastClaimTimestamp: entry.lastClaimTimestamp });
        }
      }
    }
    if (Array.isArray(parsed.telegramVerifiedAtByUser)) {
      for (const [id, ts] of parsed.telegramVerifiedAtByUser) {
        if (id && typeof ts === 'number') {
          telegramVerifiedAtByUser.set(String(id), ts);
        }
      }
    }
    if (Array.isArray(parsed.reports)) {
      serverReports.length = 0;
      for (const r of parsed.reports) {
        if (r && r.id) serverReports.push(r);
      }
    }
    loadAuthCredentials(parsed.authCredentials);
    loadActiveSessions(parsed.activeSessions);
    if (Array.isArray(parsed.conversations)) {
      serverConversations.length = 0;
      for (const c of parsed.conversations) {
        if (c && c.id) {
          c.memberIds = getConversationMemberIds(c);
          c.messages = Array.isArray(c.messages) ? c.messages : [];
          c.lastMessage = c.messages[c.messages.length - 1];
          serverConversations.push(c);
        }
      }
    }
  } catch (err) {
    console.error('[SocialDB] Failed loading social DB, continuing with defaults:', err);
  }
}

loadSocialDb();

// Initial Seeded Stories (includes grouped multi-story slides + expired archived stories)
const serverStories: any[] = [
  {
    id: 'story-1',
    authorId: 'user-1',
    authorName: 'Elena Rostova',
    authorUsername: 'elena_sound',
    authorAvatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
    authorVerified: true,
    mediaUrl: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=800&auto=format&fit=crop&q=80',
    mediaType: 'photo',
    caption: 'Live modular synthesizer rehearsal in Berlin! 🔥 Sound on! 🎧',
    musicTitle: 'Cyber Twilight Pulse',
    musicArtist: 'Elena Sound',
    location: 'Berlin Club Quarter',
    createdAt: Date.now() - 3600000 * 2,
    expiresAt: Date.now() + 3600000 * 22,
    audience: 'everyone',
    replyPermission: 'everyone',
    isSeen: false,
    isArchived: true,
    viewsCount: 142,
    likesCount: 24,
    likedByIds: [],
    viewers: [
      {
        userId: 'user-3',
        name: 'Chloe Kim',
        username: 'chloe_art',
        avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=150&auto=format&fit=crop&q=80',
        viewedAt: Date.now() - 3600000,
        reactedEmoji: '🔥',
        liked: true,
      },
    ],
    reactions: [{ userId: 'user-3', emoji: '🔥' }],
  },
  {
    id: 'story-1b',
    authorId: 'user-1',
    authorName: 'Elena Rostova',
    authorUsername: 'elena_sound',
    authorAvatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
    authorVerified: true,
    mediaUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=800&auto=format&fit=crop&q=80',
    mediaType: 'photo',
    caption: 'Drop feedback below for tonight’s midnight setlist!',
    createdAt: Date.now() - 3600000 * 1,
    expiresAt: Date.now() + 3600000 * 23,
    audience: 'everyone',
    replyPermission: 'everyone',
    isSeen: false,
    isArchived: true,
    viewsCount: 98,
    likesCount: 18,
    likedByIds: [],
    viewers: [],
    stickers: [
      {
        id: 'stk-q-1',
        type: 'question',
        x: 50,
        y: 52,
        question: 'Which synth track should I open with?',
        responses: [],
      },
    ],
  },
  {
    id: 'story-2',
    authorId: 'user-3',
    authorName: 'Chloe Kim',
    authorUsername: 'chloe_art',
    authorAvatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=150&auto=format&fit=crop&q=80',
    authorVerified: true,
    mediaUrl: 'https://images.unsplash.com/photo-1607604276583-eef5d076aa5f?w=800&auto=format&fit=crop&q=80',
    mediaType: 'photo',
    caption: 'Finished rendering my new 3D holographic installation! Thoughts? ✨',
    createdAt: Date.now() - 3600000 * 4,
    expiresAt: Date.now() + 3600000 * 20,
    audience: 'everyone',
    replyPermission: 'everyone',
    isSeen: false,
    isArchived: true,
    viewsCount: 289,
    likesCount: 41,
    likedByIds: [],
    viewers: [],
    poll: {
      question: 'Should I make this an animated wallpaper pack?',
      optionA: 'Yes, please! 😍',
      optionB: 'Make it a VR space 🌌',
      votesA: 34,
      votesB: 28,
      voterVotes: {},
    },
  },
  {
    id: 'story-3',
    authorId: 'user-2',
    authorName: 'Marcus Vance',
    authorUsername: 'marcus_lens',
    authorAvatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
    authorVerified: true,
    mediaUrl: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=800&auto=format&fit=crop&q=80',
    mediaType: 'photo',
    caption: 'Sunrise over Banff national park at -12°C. Totally worth it 🏔️',
    location: 'Banff, Alberta',
    createdAt: Date.now() - 3600000 * 7,
    expiresAt: Date.now() + 3600000 * 17,
    audience: 'everyone',
    replyPermission: 'everyone',
    isSeen: true,
    isArchived: true,
    viewsCount: 198,
    likesCount: 33,
    likedByIds: [],
    viewers: [],
  },
  {
    id: 'story-4',
    authorId: 'user-5',
    authorName: 'Selamawit Bekele',
    authorUsername: 'selam_vibe',
    authorAvatar: 'https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?w=150&auto=format&fit=crop&q=80',
    authorVerified: true,
    mediaUrl: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?w=800&auto=format&fit=crop&q=80',
    mediaType: 'photo',
    caption: 'Traditional coffee ceremony vibes today in Bole ☕✨ Enjoying the aroma!',
    location: 'Addis Ababa',
    createdAt: Date.now() - 3600000 * 8,
    expiresAt: Date.now() + 3600000 * 16,
    audience: 'everyone',
    replyPermission: 'everyone',
    isSeen: true,
    isArchived: true,
    viewsCount: 165,
    likesCount: 29,
    likedByIds: [],
    viewers: [],
  },
  // Owner archived expired stories (accessible via Archive & Highlights for user-me)
  {
    id: 'story-arch-1',
    authorId: 'user-me',
    authorName: 'Alex',
    authorUsername: 'alex_creator',
    authorAvatar: '',
    mediaUrl: 'https://images.unsplash.com/photo-1488646953014-85cb44e25828?w=800&auto=format&fit=crop&q=80',
    mediaType: 'photo',
    caption: 'Tokyo sketch walks — Shibuya sunset notebook',
    location: 'Tokyo, Japan',
    createdAt: Date.now() - 86400000 * 12,
    expiresAt: Date.now() - 86400000 * 11,
    audience: 'everyone',
    replyPermission: 'everyone',
    isSeen: true,
    isArchived: true,
    viewsCount: 312,
    likesCount: 52,
    likedByIds: ['user-1', 'user-3'],
    viewers: [
      {
        userId: 'user-1',
        name: 'Elena Rostova',
        username: 'elena_sound',
        avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
        viewedAt: Date.now() - 86400000 * 11.8,
        liked: true,
      },
    ],
  },
  {
    id: 'story-arch-2',
    authorId: 'user-me',
    authorName: 'Alex',
    authorUsername: 'alex_creator',
    authorAvatar: '',
    mediaUrl: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800&auto=format&fit=crop&q=80',
    mediaType: 'photo',
    caption: 'Color study for Episode 14 cover art ✨',
    location: 'San Francisco Studio',
    createdAt: Date.now() - 86400000 * 6,
    expiresAt: Date.now() - 86400000 * 5,
    audience: 'everyone',
    replyPermission: 'everyone',
    isSeen: true,
    isArchived: true,
    viewsCount: 245,
    likesCount: 38,
    likedByIds: ['user-2'],
    viewers: [],
  },
];

const serverHighlights: any[] = [
  {
    id: 'hl-1',
    ownerId: 'user-me',
    title: 'Travel ✈️',
    coverImage: 'https://images.unsplash.com/photo-1488646953014-85cb44e25828?w=300&auto=format&fit=crop&q=80',
    storyIds: ['story-arch-1', 'story-3'],
    createdAt: Date.now() - 86400000 * 30,
  },
  {
    id: 'hl-2',
    ownerId: 'user-me',
    title: 'Design Lab 💡',
    coverImage: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=300&auto=format&fit=crop&q=80',
    storyIds: ['story-arch-2', 'story-2'],
    createdAt: Date.now() - 86400000 * 10,
  },
  {
    id: 'hl-3',
    ownerId: 'user-me',
    title: 'Sound & Beat 🎵',
    coverImage: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=300&auto=format&fit=crop&q=80',
    storyIds: ['story-1'],
    createdAt: Date.now() - 86400000 * 5,
  },
];

const serverReports: any[] = [];
const storyReportedByUser = new Map<string, Set<string>>();

function isStoryVisibleOnServer(story: any, viewerId: string, now = Date.now()): boolean {
  if (story.expiresAt <= now) return false;
  const viewerPriv = getOrCreateUserPrivacy(viewerId);
  if (viewerId !== story.authorId) {
    if (viewerPriv.blockedUserIds.includes(story.authorId)) return false;
    const authorPriv = getOrCreateUserPrivacy(story.authorId);
    if (authorPriv.blockedUserIds.includes(viewerId)) return false;
    if ((story.hiddenFromIds || []).includes(viewerId)) return false;
    const reportedSet = storyReportedByUser.get(viewerId);
    if (reportedSet?.has(story.id)) return false;
    if (story.audience === 'subscribers' && !viewerPriv.followingIds.includes(story.authorId)) {
      return false;
    }
    if (story.audience === 'close_friends' && !authorPriv.closeFriendIds.includes(viewerId)) {
      return false;
    }
  }
  return true;
}

function formatConversationForViewer(conv: any, viewerId: string) {
  const viewerPriv = getOrCreateUserPrivacy(viewerId);
  const memberIds = getConversationMemberIds(conv);
  const otherMemberIds = memberIds.filter((id) => id !== viewerId);

  const storedParticipantsById = new Map<string, any>(
    (conv.participants || []).map((p: any) => [String(p.id), p])
  );

  const rawParticipants =
    otherMemberIds.length > 0
      ? otherMemberIds.map((pid) => {
          const dir = serverUserDirectory.get(pid);
          const stored = storedParticipantsById.get(pid);
          return {
            id: pid,
            name: stored?.name || dir?.name || 'Creator',
            username: stored?.username || dir?.username || 'creator',
            avatar: stored?.avatar || dir?.avatar || '',
            isVerified: stored?.isVerified ?? dir?.isVerified,
            lastSeen: stored?.lastSeen || 'Active recently',
          };
        })
      : conv.participants || [];

  const partner = rawParticipants[0];
  const partnerId = partner?.id;
  const isBlockedByMe = partnerId ? viewerPriv.blockedUserIds.includes(partnerId) : false;
  const partnerPriv = partnerId ? getOrCreateUserPrivacy(partnerId) : null;
  const isBlockedByThem = partnerPriv ? partnerPriv.blockedUserIds.includes(viewerId) : false;

  const updatedParticipants = rawParticipants.map((p: any) => ({
    ...p,
    isOnline: !isBlockedByMe && !isBlockedByThem ? isUserVisiblyOnline(p.id) : false,
  }));

  const viewerSeesReceipts = viewerPriv.readReceiptsEnabled;
  const formattedMessages = (conv.messages || [])
    .filter(
      (m: any) => !Array.isArray(m.deletedForUserIds) || !m.deletedForUserIds.includes(viewerId)
    )
    .map((m: any) => {
      if (!viewerSeesReceipts && m.senderId === viewerId && m.status === 'read') {
        return { ...m, status: 'delivered', seenAt: undefined };
      }
      return m;
    });

  const formattedLastMsg = formattedMessages[formattedMessages.length - 1];
  const computedUnreadCount =
    formattedLastMsg?.senderId === viewerId ? 0 : Number(conv.unreadCount || 0);

  const canHavePet = !conv.isRequest || conv.requestStatus === 'accepted';
  const normalizedPetState = canHavePet
    ? normalizeServerPetState(conv.petState, conv.chatStreak?.longestStreak || 0)
    : undefined;
  const normalizedCompanionPet = canHavePet
    ? normalizeServerCompanionPetState(conv.companionPet)
    : undefined;

  return {
    ...conv,
    memberIds,
    participants: updatedParticipants,
    isBlockedByMe,
    isBlockedByThem,
    isMuted: viewerPriv.mutedUserIds.includes(partnerId) || Boolean(conv.isMuted),
    unreadCount: computedUnreadCount,
    messages: formattedMessages,
    lastMessage: formattedLastMsg,
    petState: normalizedPetState,
    companionPet: normalizedCompanionPet,
  };
}

function isStoryAccessibleForInteraction(story: any, viewerId: string): boolean {
  if (isStoryVisibleOnServer(story, viewerId, Date.now())) return true;
  if (viewerId === story.authorId) return true;
  // Allow viewing/interacting with expired stories only if featured in a highlight and not blocked/hidden/restricted
  const inHighlight = serverHighlights.some((h) => Array.isArray(h.storyIds) && h.storyIds.includes(story.id));
  if (!inHighlight) return false;
  const viewerPriv = getOrCreateUserPrivacy(viewerId);
  const authorPriv = getOrCreateUserPrivacy(story.authorId);
  if (viewerPriv.blockedUserIds.includes(story.authorId)) return false;
  if (authorPriv.blockedUserIds.includes(viewerId)) return false;
  if ((story.hiddenFromIds || []).includes(viewerId)) return false;
  if (story.audience === 'subscribers' && !viewerPriv.followingIds.includes(story.authorId)) return false;
  if (story.audience === 'close_friends' && !authorPriv.closeFriendIds.includes(viewerId)) return false;
  return true;
}

function formatStoryForViewer(story: any, viewerId: string) {
  const isOwner = story.authorId === viewerId;
  const viewerEntry = (story.viewers || []).find((v: any) => v.userId === viewerId);
  const sanitized: any = {
    ...story,
    isSeen: Boolean(viewerEntry) || Boolean(story.isSeen),
  };
  if (story.poll?.voterVotes) {
    const { voterVotes, ...pollRest } = story.poll;
    sanitized.poll = {
      ...pollRest,
      userVote: voterVotes[viewerId],
      ...(isOwner ? { voterVotes } : {}),
    };
  }
  if (!isOwner) {
    // Keep aggregate counts and caller's own state; hide private viewer lists & other users' replies
    delete sanitized.viewers;
    delete sanitized.hiddenFromIds;
    if (Array.isArray(story.likedByIds)) {
      sanitized.likedByIds = story.likedByIds.includes(viewerId) ? [viewerId] : [];
    }
    if (Array.isArray(story.reactions)) {
      sanitized.reactions = story.reactions.filter((r: any) => r.userId === viewerId);
    }
    if (Array.isArray(story.stickers)) {
      sanitized.stickers = story.stickers.map((st: any) => {
        if (st?.type === 'question' && Array.isArray(st.responses)) {
          return { ...st, responses: st.responses.filter((r: any) => r.userId === viewerId) };
        }
        if (st?.type === 'slider' && st.sliderValues) {
          return {
            ...st,
            sliderValues: st.sliderValues[viewerId] !== undefined ? { [viewerId]: st.sliderValues[viewerId] } : {},
          };
        }
        if (st?.type === 'countdown' && Array.isArray(st.reminderUserIds)) {
          return {
            ...st,
            reminderUserIds: st.reminderUserIds.includes(viewerId) ? [viewerId] : [],
          };
        }
        return st;
      });
    }
  }
  return sanitized;
}

// 1. Bootstrap messaging, stories, archive & highlights for the authenticated viewer
app.get('/api/social/bootstrap', requireAuth, (req, res) => {
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, req.query.userId);
  if (!userId) return;
  const now = Date.now();
  const priv = getOrCreateUserPrivacy(userId);
  const readingStreak = getOrCreateReadingStreak(userId);

  const visibleConversations = serverConversations
    .filter((c) => getConversationMemberIds(c).includes(userId))
    .map((c) => formatConversationForViewer(c, userId));
  const visibleStories = serverStories
    .filter((s) => isStoryVisibleOnServer(s, userId, now))
    .map((s) => formatStoryForViewer(s, userId));
  const archiveStories = serverStories
    .filter((s) => s.authorId === userId && s.isArchived !== false)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((s) => formatStoryForViewer(s, userId));

  res.json({
    success: true,
    privacy: priv,
    readingStreak,
    onlineUserIds: getVisibleOnlineUserIds(),
    conversations: visibleConversations,
    stories: visibleStories,
    archiveStories,
    highlights: serverHighlights,
  });
});

// 2. Persist user privacy & story/message/quiet-hours controls
app.post('/api/users/privacy', requireAuth, (req, res) => {
  const { userId: claimedUserId, name, username, avatar, isVerified, ...updates } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;
  const userId = uid;
  const priv = getOrCreateUserPrivacy(uid);
  const prevActivity = priv.showActivityStatus;

  if (typeof name === 'string' || typeof username === 'string' || typeof avatar === 'string') {
    const existingDir = serverUserDirectory.get(uid);
    serverUserDirectory.set(uid, {
      id: uid,
      name: typeof name === 'string' && name.trim() ? name.trim() : existingDir?.name || 'Creator',
      username:
        typeof username === 'string' && username.trim()
          ? username.trim()
          : existingDir?.username || uid,
      avatar: typeof avatar === 'string' ? avatar : existingDir?.avatar || '',
      isVerified: typeof isVerified === 'boolean' ? isVerified : existingDir?.isVerified,
    });
  }

  if (typeof updates.showActivityStatus === 'boolean') priv.showActivityStatus = updates.showActivityStatus;
  if (typeof updates.readReceiptsEnabled === 'boolean') priv.readReceiptsEnabled = updates.readReceiptsEnabled;
  if (typeof updates.typingIndicatorsEnabled === 'boolean') priv.typingIndicatorsEnabled = updates.typingIndicatorsEnabled;
  if (updates.allowMessagesFrom === 'everyone' || updates.allowMessagesFrom === 'following' || updates.allowMessagesFrom === 'nobody') {
    priv.allowMessagesFrom = updates.allowMessagesFrom;
  }
  if (updates.storyDefaultAudience === 'everyone' || updates.storyDefaultAudience === 'subscribers' || updates.storyDefaultAudience === 'close_friends') {
    priv.storyDefaultAudience = updates.storyDefaultAudience;
  }
  if (updates.storyReplyPermission === 'everyone' || updates.storyReplyPermission === 'subscribers' || updates.storyReplyPermission === 'off') {
    priv.storyReplyPermission = updates.storyReplyPermission;
  }
  if (typeof updates.saveStoriesToArchive === 'boolean') priv.saveStoriesToArchive = updates.saveStoriesToArchive;
  const sanitizeIdList = (arr: unknown): string[] =>
    Array.isArray(arr)
      ? Array.from(
          new Set(
            arr
              .map((item) => String(item).trim().slice(0, 100))
              .filter((id) => id && id !== '__proto__' && id !== 'constructor' && id !== 'prototype')
          )
        ).slice(0, 500)
      : [];
  if (Array.isArray(updates.followingIds)) priv.followingIds = sanitizeIdList(updates.followingIds);
  if (Array.isArray(updates.blockedUserIds)) priv.blockedUserIds = sanitizeIdList(updates.blockedUserIds);
  if (Array.isArray(updates.mutedUserIds)) priv.mutedUserIds = sanitizeIdList(updates.mutedUserIds);
  if (Array.isArray(updates.closeFriendIds)) priv.closeFriendIds = sanitizeIdList(updates.closeFriendIds);
  if (Array.isArray(updates.hiddenStoryUserIds)) priv.hiddenStoryUserIds = sanitizeIdList(updates.hiddenStoryUserIds);
  if (Array.isArray(updates.mutedStoryAuthorIds)) priv.mutedStoryAuthorIds = sanitizeIdList(updates.mutedStoryAuthorIds);
  if (typeof updates.quietHoursEnabled === 'boolean') priv.quietHoursEnabled = updates.quietHoursEnabled;
  if (typeof updates.quietHoursStart === 'string' && /^\d{1,2}:\d{2}$/.test(updates.quietHoursStart)) {
    priv.quietHoursStart = updates.quietHoursStart;
  }
  if (typeof updates.quietHoursEnd === 'string' && /^\d{1,2}:\d{2}$/.test(updates.quietHoursEnd)) {
    priv.quietHoursEnd = updates.quietHoursEnd;
  }
  if (typeof updates.readingStreakNotifs === 'boolean') priv.readingStreakNotifs = updates.readingStreakNotifs;
  if (typeof updates.chatStreakNotifs === 'boolean') priv.chatStreakNotifs = updates.chatStreakNotifs;
  if (typeof updates.soundEffectsEnabled === 'boolean') priv.soundEffectsEnabled = updates.soundEffectsEnabled;
  if (typeof updates.hapticsEnabled === 'boolean') priv.hapticsEnabled = updates.hapticsEnabled;
  if (typeof updates.reduceMotion === 'boolean') priv.reduceMotion = updates.reduceMotion;
  if (typeof updates.reduceTransparency === 'boolean') priv.reduceTransparency = updates.reduceTransparency;
  if (typeof updates.showStreakBadges === 'boolean') priv.showStreakBadges = updates.showStreakBadges;
  if (typeof updates.profileViewsEnabled === 'boolean') priv.profileViewsEnabled = updates.profileViewsEnabled;
  if (
    typeof updates.preferredLanguage === 'string' &&
    SUPPORTED_I18N_CODES.has(updates.preferredLanguage.trim().toLowerCase())
  ) {
    priv.preferredLanguage = updates.preferredLanguage.trim().toLowerCase();
  }

  saveSocialDb();

  if (prevActivity !== priv.showActivityStatus) {
    broadcastSocialEvent({
      type: 'dm:presence',
      onlineUserIds: getVisibleOnlineUserIds(),
      updatedUserId: userId,
      isOnline: isUserVisiblyOnline(uid),
    });
  }

  res.json({ success: true, privacy: priv });
});

// 2b. Profile Views — Record authenticated profile visit (strictly private & reciprocal)
app.post('/api/profiles/:profileId/view', requireAuth, profileViewLimiter, (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const viewerId = auth.userId;
  const profileOwnerId = isValidAccountId(req.params.profileId);

  if (!profileOwnerId) {
    return res.status(400).json({ error: 'Invalid profile ID.' });
  }
  if (viewerId === profileOwnerId) {
    return res.json({ success: true, recorded: false, reason: 'self_view' });
  }
  if (!serverUserDirectory.has(profileOwnerId)) {
    return res.status(404).json({ error: 'Profile not found.' });
  }
  if (isBlockedBetweenUsers(viewerId, profileOwnerId)) {
    return res.json({ success: true, recorded: false, reason: 'restricted' });
  }

  const viewerPriv = getOrCreateUserPrivacy(viewerId);
  const ownerPriv = getOrCreateUserPrivacy(profileOwnerId);
  if (viewerPriv.profileViewsEnabled === false || ownerPriv.profileViewsEnabled === false) {
    return res.json({ success: true, recorded: false, reason: 'privacy_disabled' });
  }

  const now = Date.now();
  const current = getPrunedProfileViews(profileOwnerId, now);
  const existingIdx = current.findIndex((entry) => entry.viewerId === viewerId);
  if (existingIdx >= 0) {
    current[existingIdx] = { viewerId, lastViewedAt: now };
  } else {
    current.push({ viewerId, lastViewedAt: now });
  }
  const updated = pruneProfileViewList(profileOwnerId, current, now);
  serverProfileViews.set(profileOwnerId, updated);
  saveSocialDb();

  return res.json({
    success: true,
    recorded: true,
    lastViewedAt: now,
  });
});

function buildProfileViewsPayload(ownerId: string) {
  const ownerPriv = getOrCreateUserPrivacy(ownerId);
  if (ownerPriv.profileViewsEnabled === false) {
    return {
      success: true,
      enabled: false,
      retentionDays: PROFILE_VIEW_RETENTION_DAYS,
      totalVisitors: 0,
      visitors: [] as Array<{
        id: string;
        name: string;
        username: string;
        avatar: string;
        isVerified: boolean;
        lastViewedAt: number;
      }>,
    };
  }

  const now = Date.now();
  const records = getPrunedProfileViews(ownerId, now);
  const visitors = records
    .filter((entry) => {
      if (!entry.viewerId || entry.viewerId === ownerId) return false;
      if (!serverUserDirectory.has(entry.viewerId)) return false;
      if (isBlockedBetweenUsers(ownerId, entry.viewerId)) return false;
      const viewerPriv = getOrCreateUserPrivacy(entry.viewerId);
      if (viewerPriv.profileViewsEnabled === false) return false;
      return true;
    })
    .sort((a, b) => b.lastViewedAt - a.lastViewedAt)
    .map((entry) => {
      const dir = serverUserDirectory.get(entry.viewerId)!;
      return {
        id: dir.id,
        name: dir.name,
        username: dir.username,
        avatar: dir.avatar || '',
        isVerified: Boolean(dir.isVerified),
        lastViewedAt: entry.lastViewedAt,
      };
    });

  return {
    success: true,
    enabled: true,
    retentionDays: PROFILE_VIEW_RETENTION_DAYS,
    totalVisitors: visitors.length,
    visitors,
  };
}

// 2c. Profile Views — Retrieve own visitor history (authenticated owner only)
app.get('/api/profiles/views', requireAuth, (req, res) => {
  const ownerId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, req.query.userId);
  if (!ownerId) return;
  return res.json(buildProfileViewsPayload(ownerId));
});

// Explicit owner-checked variant prevents cross-account access attempts
app.get('/api/profiles/:profileId/views', requireAuth, (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const targetOwnerId = isValidAccountId(req.params.profileId);
  if (!targetOwnerId) {
    return res.status(400).json({ error: 'Invalid profile ID.' });
  }
  if (targetOwnerId !== auth.userId) {
    return res.status(403).json({
      error: 'Forbidden: you can only view your own profile visitor history.',
    });
  }
  return res.json(buildProfileViewsPayload(auth.userId));
});

// 3. Start or retrieve DM / group conversation (privacy-enforced)
app.post('/api/messages/conversation', requireAuth, (req, res) => {
  const { userId: claimedUserId, targetUserId, targetUserData, title, participantIds } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;
  const senderPriv = getOrCreateUserPrivacy(uid);

  if (Array.isArray(participantIds) && participantIds.length > 0) {
    const cleanIds = participantIds
      .map(String)
      .filter((id: string) => id !== uid && !senderPriv.blockedUserIds.includes(id));
    if (cleanIds.length === 0) {
      return res.status(400).json({ error: 'Select at least one eligible participant.' });
    }
    const convId = `conv-grp-${Date.now()}`;
    const memberIds = Array.from(new Set([uid, ...cleanIds]));
    const participants = memberIds
      .filter((id) => id !== uid)
      .map((pid: string) => {
        const dir = serverUserDirectory.get(pid);
        return {
          id: pid,
          name: dir?.name || 'Creator',
          username: dir?.username || 'creator',
          avatar: dir?.avatar || '',
          isVerified: dir?.isVerified,
          isOnline: isUserVisiblyOnline(pid),
        };
      });
    const newGroup = {
      id: convId,
      type: 'group',
      title: String(title || 'Creators Group').slice(0, 60),
      memberIds,
      participants,
      unreadCount: 0,
      isRequest: false,
      messages: [],
    };
    serverConversations.unshift(newGroup);
    saveSocialDb();
    broadcastSocialEvent({ type: 'dm:conversation', conversationId: newGroup.id }, memberIds);
    return res.json({ success: true, conversation: formatConversationForViewer(newGroup, uid) });
  }

  const targetId = String(targetUserId || '');
  if (!targetId) {
    return res.status(400).json({ error: 'targetUserId is required.' });
  }

  if (targetUserData?.name || targetUserData?.username) {
    const existingDir = serverUserDirectory.get(targetId);
    serverUserDirectory.set(targetId, {
      id: targetId,
      name: targetUserData.name || existingDir?.name || 'Creator',
      username: targetUserData.username || existingDir?.username || 'creator',
      avatar: targetUserData.avatar || existingDir?.avatar || '',
      isVerified: targetUserData.isVerified ?? existingDir?.isVerified,
    });
  }

  const targetPriv = getOrCreateUserPrivacy(targetId);
  if (senderPriv.blockedUserIds.includes(targetId) || targetPriv.blockedUserIds.includes(uid)) {
    return res.status(403).json({ error: 'Messaging is unavailable because this account is blocked.' });
  }

  const existing = serverConversations.find((c) => {
    if (c.type !== 'direct') return false;
    const members = getConversationMemberIds(c);
    return members.includes(uid) && members.includes(targetId);
  });
  if (existing) {
    return res.json({ success: true, conversation: formatConversationForViewer(existing, uid) });
  }

  if (targetPriv.allowMessagesFrom === 'nobody') {
    return res.status(403).json({ error: 'This user does not accept new messages.' });
  }

  const isSubscriber = targetPriv.followingIds.includes(uid) || senderPriv.followingIds.includes(targetId);
  const shouldRouteToRequests = targetPriv.allowMessagesFrom === 'following' && !isSubscriber;

  const dir = serverUserDirectory.get(targetId);
  const newConv = {
    id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'direct',
    memberIds: Array.from(new Set([uid, targetId])),
    participants: [
      {
        id: targetId,
        name: targetUserData?.name || dir?.name || 'Creator',
        username: targetUserData?.username || dir?.username || 'creator',
        avatar: targetUserData?.avatar || dir?.avatar || '',
        isVerified: targetUserData?.isVerified ?? dir?.isVerified,
        isOnline: isUserVisiblyOnline(targetId),
        lastSeen: 'Active recently',
      },
    ],
    unreadCount: 0,
    isRequest: shouldRouteToRequests,
    requestStatus: shouldRouteToRequests ? 'pending' : undefined,
    messages: [],
  };

  serverConversations.unshift(newConv);
  saveSocialDb();
  broadcastSocialEvent({ type: 'dm:conversation', conversationId: newConv.id }, newConv.memberIds);
  res.json({ success: true, conversation: formatConversationForViewer(newConv, uid) });
});

// 4. Send Direct Message
app.post('/api/messages/send', requireAuth, messagesSendLimiter, (req, res) => {
  const {
    conversationId,
    senderId: claimedSenderId,
    senderName,
    senderUsername,
    senderAvatar,
    text,
    mediaType,
    mediaUrl,
    voiceDuration,
    replyTo,
    storyReply,
    isForwarded,
    forwardedFrom,
    bubbleStyle,
    clientDateKey,
  } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedSenderId);
  if (!uid) return;
  const cleanText = typeof text === 'string' ? text.trim() : '';
  const cleanMediaUrl = typeof mediaUrl === 'string' ? mediaUrl.trim() : '';
  if (!conversationId || (!cleanText && !cleanMediaUrl && !storyReply)) {
    return res.status(400).json({ error: 'conversationId and non-empty message content are required.' });
  }
  if (cleanMediaUrl) {
    const mediaCheck = validateInlineMediaPayload(cleanMediaUrl, 'dm');
    if (mediaCheck.ok === false) {
      return res.status(413).json({ error: (mediaCheck as { ok: false; error: string }).error });
    }
  }

  const conv = serverConversations.find((c) => c.id === conversationId);
  if (!conv) {
    return res.status(404).json({ error: 'Conversation not found.' });
  }

  const memberIds = getConversationMemberIds(conv);
  if (!memberIds.includes(uid)) {
    return res.status(403).json({ error: 'You are not a participant in this conversation.' });
  }

  if (senderName || senderUsername || senderAvatar) {
    const existingDir = serverUserDirectory.get(uid);
    serverUserDirectory.set(uid, {
      id: uid,
      name: senderName || existingDir?.name || 'User',
      username: senderUsername || existingDir?.username || uid,
      avatar: senderAvatar || existingDir?.avatar || '',
      isVerified: existingDir?.isVerified,
    });
  }

  const senderPriv = getOrCreateUserPrivacy(uid);
  const peerIds = memberIds.filter((id) => id !== uid);
  for (const pid of peerIds) {
    const pPriv = getOrCreateUserPrivacy(pid);
    if (senderPriv.blockedUserIds.includes(pid) || pPriv.blockedUserIds.includes(uid)) {
      return res.status(403).json({ error: 'Cannot send messages to a blocked account.' });
    }
    if (conv.type === 'direct' && pPriv.allowMessagesFrom === 'nobody') {
      return res.status(403).json({ error: 'This user has disabled incoming messages.' });
    }
  }

  const allowedMediaTypes = new Set(['text', 'image', 'video', 'voice', 'file', 'gif', 'sticker']);
  const safeMediaType =
    typeof mediaType === 'string' && allowedMediaTypes.has(mediaType) ? mediaType : undefined;
  const isForwardedMsg = Boolean(isForwarded || (forwardedFrom && forwardedFrom.messageId));

  const dir = serverUserDirectory.get(uid);
  const msg: Record<string, any> = {
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    conversationId,
    senderId: uid,
    senderName: senderName || dir?.name || 'User',
    senderUsername: senderUsername || dir?.username || 'user',
    senderAvatar: senderAvatar || dir?.avatar || '',
    text: cleanText.slice(0, 2000),
    mediaType: safeMediaType,
    mediaUrl: cleanMediaUrl || undefined,
    voiceDuration:
      typeof voiceDuration === 'number' && Number.isFinite(voiceDuration) ? voiceDuration : undefined,
    timestamp: Date.now(),
    status: 'sent',
    replyTo:
      !isForwardedMsg && replyTo
        ? { id: String(replyTo.id), text: String(replyTo.text), senderName: String(replyTo.senderName) }
        : undefined,
    storyReply: storyReply || undefined,
    isForwarded: isForwardedMsg ? true : undefined,
    forwardedFrom:
      isForwardedMsg && forwardedFrom
        ? {
            messageId: String(forwardedFrom.messageId || ''),
            senderId: forwardedFrom.senderId ? String(forwardedFrom.senderId) : undefined,
            senderName: forwardedFrom.senderName ? String(forwardedFrom.senderName) : undefined,
            originalTimestamp:
              typeof forwardedFrom.originalTimestamp === 'number'
                ? forwardedFrom.originalTimestamp
                : undefined,
          }
        : undefined,
    bubbleStyle: bubbleStyle || 'default',
  };

  conv.messages.push(msg);
  conv.lastMessage = msg;
  conv.unreadCount = (conv.unreadCount || 0) + 1;
  conv.isTyping = false;
  conv.typingUserId = undefined;
  conv.typingUserName = undefined;

  const progression = applyConversationActivityProgression(
    conv,
    uid,
    memberIds,
    msg,
    clientDateKey
  );

  saveSocialDb();

  broadcastSocialEvent(
    {
      type: 'dm:message',
      conversationId,
      message: msg,
      chatStreak: progression.chatStreak,
      petState: progression.petState,
    },
    memberIds
  );

  if (progression.chatStreak || progression.petState) {
    broadcastSocialEvent(
      {
        type: 'dm:streak',
        conversationId,
        chatStreak: progression.chatStreak,
        petState: progression.petState,
        streakExtendedToday: progression.streakExtendedToday,
        xpGained: progression.xpGained,
        leveledUp: progression.leveledUp,
      },
      memberIds
    );
  }

  res.json({
    success: true,
    message: msg,
    chatStreak: progression.chatStreak,
    petState: progression.petState,
    streakExtendedToday: progression.streakExtendedToday,
    xpGained: progression.xpGained,
    leveledUp: progression.leveledUp,
  });
});

// 4b. Shared Cat Pet interaction (pet, equip unlocked accessory, or rename — synchronized via WebSocket)
app.post('/api/messages/pet/interact', requireAuth, messagesSendLimiter, (req, res) => {
  const { conversationId, userId: claimedUserId, action, accessoryId, name } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;
  if (!conversationId || typeof conversationId !== 'string') {
    return res.status(400).json({ error: 'conversationId is required.' });
  }

  const conv = serverConversations.find((c) => c.id === conversationId);
  if (!conv) {
    return res.status(404).json({ error: 'Conversation not found.' });
  }

  const memberIds = getConversationMemberIds(conv);
  if (!memberIds.includes(uid)) {
    return res.status(403).json({ error: 'You are not a participant in this conversation.' });
  }
  if (conv.isRequest && conv.requestStatus !== 'accepted') {
    return res.status(400).json({ error: 'Accept the message request before interacting with the pet.' });
  }
  for (const pid of memberIds) {
    if (pid !== uid && isBlockedBetweenUsers(uid, pid)) {
      return res.status(403).json({ error: 'Pet interaction is unavailable because this account is blocked.' });
    }
  }

  const longestStreak = Number(conv.chatStreak?.longestStreak || 0);
  const pet = normalizeServerPetState(conv.petState, longestStreak);
  const now = Date.now();

  if (action === 'pet') {
    pet.lastPettedBy = uid;
    pet.lastPettedAt = now;
    pet.moodOverrideUntil = now + 2 * 60 * 1000;
    pet.updatedAt = now;
  } else if (action === 'equip') {
    const cleanAcc = typeof accessoryId === 'string' ? accessoryId.trim() : '';
    if (!SERVER_ALLOWED_PET_ACCESSORIES.has(cleanAcc)) {
      return res.status(400).json({ error: 'Invalid pet accessory.' });
    }
    if (!pet.unlockedAccessories.includes(cleanAcc)) {
      return res.status(403).json({ error: 'This accessory is not unlocked yet.' });
    }
    pet.equippedAccessory = cleanAcc;
    pet.updatedAt = now;
  } else if (action === 'rename') {
    const cleanName = typeof name === 'string' ? name.replace(/[\r\n]+/g, ' ').trim().slice(0, 24) : '';
    if (!cleanName) {
      return res.status(400).json({ error: 'Pet name cannot be empty.' });
    }
    pet.name = cleanName;
    pet.updatedAt = now;
  } else {
    return res.status(400).json({ error: 'Unsupported pet action.' });
  }

  conv.petState = pet;
  saveSocialDb();

  broadcastSocialEvent(
    {
      type: 'dm:pet',
      conversationId,
      petState: pet,
      actorId: uid,
      action,
    },
    memberIds
  );

  return res.json({ success: true, petState: pet });
});

// 4c. NEW Shared Conversation Pet interaction (independent from Streak Cat & chatStreak)
app.post('/api/messages/companion/interact', requireAuth, messagesSendLimiter, (req, res) => {
  const { conversationId, userId: claimedUserId, action, accessoryId, name, species, clientDateKey } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;
  if (!conversationId || typeof conversationId !== 'string') {
    return res.status(400).json({ error: 'conversationId is required.' });
  }

  const conv = serverConversations.find((c) => c.id === conversationId);
  if (!conv) {
    return res.status(404).json({ error: 'Conversation not found.' });
  }

  const memberIds = getConversationMemberIds(conv);
  if (!memberIds.includes(uid)) {
    return res.status(403).json({ error: 'You are not a participant in this conversation.' });
  }
  if (conv.isRequest && conv.requestStatus !== 'accepted') {
    return res.status(400).json({ error: 'Accept the message request before interacting with the companion.' });
  }
  for (const pid of memberIds) {
    if (pid !== uid && isBlockedBetweenUsers(uid, pid)) {
      return res.status(403).json({ error: 'Companion interaction is unavailable because this account is blocked.' });
    }
  }

  const companion = normalizeServerCompanionPetState(conv.companionPet);
  const prevLevel = companion.level;
  const now = Date.now();
  const dateKey = normalizeDateKey(clientDateKey);
  const actorDir = serverUserDirectory.get(uid);
  const actorName = actorDir?.name || (req as AuthenticatedRequest).auth?.username || 'Creator';

  const trimmedDaily: Record<string, any> = {};
  for (const k of Object.keys(companion.dailyCareByDate || {}).sort().slice(-14)) {
    trimmedDaily[k] = companion.dailyCareByDate[k];
  }
  const dayEntry = trimmedDaily[dateKey] || {
    xp: 0,
    patsByUser: {},
    feedsByUser: {},
    playsByUser: {},
    napsByUser: {},
  };
  const DAILY_COMPANION_XP_CAP = 90;
  let dayRemaining = Math.max(0, DAILY_COMPANION_XP_CAP - Number(dayEntry.xp || 0));
  let xpGained = 0;

  const grantXp = (amount: number) => {
    if (amount <= 0 || dayRemaining <= 0) return;
    const actual = Math.min(amount, dayRemaining);
    xpGained += actual;
    dayRemaining -= actual;
  };

  if (action === 'pat') {
    const pats = Number(dayEntry.patsByUser?.[uid] || 0) + 1;
    dayEntry.patsByUser = { ...(dayEntry.patsByUser || {}), [uid]: pats };
    if (pats <= 4) grantXp(8);
    companion.happiness = Math.min(100, companion.happiness + 10);
    companion.totalPatsCount += 1;
    companion.totalInteractionsCount += 1;
    companion.moodOverride = 'joyful';
    companion.moodOverrideUntil = now + 90 * 1000;
    const idx = SERVER_COMPANION_THOUGHT_TOPICS.indexOf(companion.thoughtTopic as any);
    companion.thoughtTopic =
      SERVER_COMPANION_THOUGHT_TOPICS[(idx + 1) % SERVER_COMPANION_THOUGHT_TOPICS.length];
  } else if (action === 'feed') {
    const feeds = Number(dayEntry.feedsByUser?.[uid] || 0) + 1;
    dayEntry.feedsByUser = { ...(dayEntry.feedsByUser || {}), [uid]: feeds };
    if (feeds <= 3) grantXp(16);
    companion.happiness = Math.min(100, companion.happiness + 16);
    companion.energy = Math.min(100, companion.energy + 22);
    companion.totalFeedsCount += 1;
    companion.totalInteractionsCount += 1;
    companion.lastFedAt = now;
    companion.moodOverride = 'joyful';
    companion.moodOverrideUntil = now + 2 * 60 * 1000;
    companion.thoughtTopic = 'love';
  } else if (action === 'play') {
    const plays = Number(dayEntry.playsByUser?.[uid] || 0) + 1;
    dayEntry.playsByUser = { ...(dayEntry.playsByUser || {}), [uid]: plays };
    if (plays <= 3) grantXp(18);
    companion.happiness = Math.min(100, companion.happiness + 14);
    companion.energy = Math.max(10, companion.energy - 10);
    companion.totalPlaysCount += 1;
    companion.totalInteractionsCount += 1;
    companion.lastPlayedAt = now;
    companion.moodOverride = 'playful';
    companion.moodOverrideUntil = now + 2 * 60 * 1000;
    companion.thoughtTopic = 'music';
  } else if (action === 'nap') {
    const naps = Number(dayEntry.napsByUser?.[uid] || 0) + 1;
    dayEntry.napsByUser = { ...(dayEntry.napsByUser || {}), [uid]: naps };
    if (naps <= 2) grantXp(12);
    companion.energy = Math.min(100, companion.energy + 35);
    companion.happiness = Math.min(100, companion.happiness + 6);
    companion.totalInteractionsCount += 1;
    companion.moodOverride = 'sleepy';
    companion.moodOverrideUntil = now + 60 * 1000;
    companion.thoughtTopic = 'nap';
  } else if (action === 'equip') {
    const cleanAcc = typeof accessoryId === 'string' ? accessoryId.trim() : '';
    if (!SERVER_ALLOWED_COMPANION_ACCESSORIES.has(cleanAcc)) {
      return res.status(400).json({ error: 'Invalid companion accessory.' });
    }
    if (!companion.unlockedAccessories.includes(cleanAcc)) {
      return res.status(403).json({ error: 'This accessory is not unlocked yet.' });
    }
    companion.equippedAccessory = cleanAcc;
  } else if (action === 'rename') {
    const cleanName = typeof name === 'string' ? name.replace(/[\r\n]+/g, ' ').trim().slice(0, 24) : '';
    if (!cleanName) {
      return res.status(400).json({ error: 'Companion name cannot be empty.' });
    }
    companion.name = cleanName;
  } else if (action === 'species') {
    const cleanSpecies = typeof species === 'string' ? species.trim() : '';
    if (!SERVER_ALLOWED_COMPANION_SPECIES.has(cleanSpecies)) {
      return res.status(400).json({ error: 'Unsupported companion species.' });
    }
    companion.species = cleanSpecies;
    companion.moodOverride = 'curious';
    companion.moodOverrideUntil = now + 60 * 1000;
  } else {
    return res.status(400).json({ error: 'Unsupported companion action.' });
  }

  dayEntry.xp = Number(dayEntry.xp || 0) + xpGained;
  trimmedDaily[dateKey] = dayEntry;

  const activityEntry = {
    id: `cact-${now}-${Math.random().toString(36).slice(2, 6)}`,
    userId: uid,
    userName: actorName,
    action,
    xpDelta: xpGained,
    timestamp: now,
  };

  const nextCompanion = normalizeServerCompanionPetState({
    ...companion,
    xp: companion.xp + xpGained,
    dailyCareByDate: trimmedDaily,
    recentActivities: [activityEntry, ...(companion.recentActivities || [])].slice(0, 15),
    lastCareByUserId: uid,
    lastInteractionAt: now,
    updatedAt: now,
  });

  const leveledUp = nextCompanion.level > prevLevel;
  conv.companionPet = nextCompanion;
  saveSocialDb();

  broadcastSocialEvent(
    {
      type: 'dm:companion',
      conversationId,
      companionPet: nextCompanion,
      actorId: uid,
      action,
      xpGained,
      leveledUp,
    },
    memberIds
  );

  return res.json({
    success: true,
    companionPet: nextCompanion,
    xpGained,
    leveledUp,
  });
});

// 5. Mark conversation read (enforces readReceiptsEnabled)
app.post('/api/messages/read', requireAuth, (req, res) => {
  const { conversationId, readerId: claimedReaderId } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedReaderId);
  if (!uid) return;
  const conv = serverConversations.find((c) => c.id === conversationId);
  if (!conv) {
    return res.status(404).json({ error: 'Conversation not found.' });
  }

  // Opening an unaccepted message request or spam thread MUST NOT mark it as seen or clear unread state
  if (conv.isRequest && conv.requestStatus !== 'accepted') {
    return res.json({
      success: true,
      receiptVisible: false,
      blockedByRequest: true,
    });
  }

  const memberIds = getConversationMemberIds(conv);
  if (!memberIds.includes(uid)) {
    return res.status(403).json({ error: 'You are not a participant in this conversation.' });
  }
  const readerPriv = getOrCreateUserPrivacy(uid);
  const partnerId = memberIds.find((id) => id !== uid);
  const partnerPriv = partnerId ? getOrCreateUserPrivacy(partnerId) : null;
  const allowSeenReceipt = readerPriv.readReceiptsEnabled && (partnerPriv ? partnerPriv.readReceiptsEnabled : true);
  const seenAt = Date.now();

  conv.unreadCount = 0;
  conv.messages = conv.messages.map((m: any) => {
    if (m.senderId !== uid && m.status !== 'read') {
      return {
        ...m,
        status: allowSeenReceipt ? 'read' : 'delivered',
        seenAt: allowSeenReceipt ? seenAt : undefined,
      };
    }
    return m;
  });
  conv.lastMessage = conv.messages[conv.messages.length - 1];
  saveSocialDb();

  broadcastSocialEvent(
    {
      type: 'dm:read',
      conversationId,
      readerId: uid,
      seenAt: allowSeenReceipt ? seenAt : undefined,
      receiptVisible: allowSeenReceipt,
    },
    memberIds
  );

  res.json({ success: true, receiptVisible: allowSeenReceipt, seenAt });
});

// 6. React to message
app.post('/api/messages/react', requireAuth, (req, res) => {
  const { conversationId, messageId, userId: claimedUserId, emoji } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;
  const userId = uid;
  const conv = serverConversations.find((c) => c.id === conversationId);
  if (!conv) return res.status(404).json({ error: 'Conversation not found.' });

  const reactMembers = getConversationMemberIds(conv);
  if (!reactMembers.includes(uid)) {
    return res.status(403).json({ error: 'You are not a participant in this conversation.' });
  }

  const msg = conv.messages.find((m: any) => m.id === messageId);
  if (!msg) return res.status(404).json({ error: 'Message not found.' });

  msg.reactions = msg.reactions || {};
  if (msg.reactions[userId] === emoji) {
    delete msg.reactions[userId];
  } else if (emoji) {
    msg.reactions[userId] = String(emoji).slice(0, 8);
  }
  saveSocialDb();

  broadcastSocialEvent(
    {
      type: 'dm:reaction',
      conversationId,
      messageId,
      userId,
      reactions: msg.reactions,
    },
    getConversationMemberIds(conv)
  );

  res.json({ success: true, reactions: msg.reactions });
});

// 6b. Pin / Unpin message inside a conversation
app.post('/api/messages/pin', requireAuth, (req, res) => {
  const { conversationId, messageId, userId: claimedUserId, pinned } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;
  const conv = serverConversations.find((c) => c.id === conversationId);
  if (!conv) return res.status(404).json({ error: 'Conversation not found.' });

  const memberIds = getConversationMemberIds(conv);
  if (!memberIds.includes(uid)) {
    return res.status(403).json({ error: 'You are not a participant in this conversation.' });
  }

  const msg = conv.messages.find((m: any) => m.id === messageId);
  if (!msg) return res.status(404).json({ error: 'Message not found.' });

  const nextPinned = typeof pinned === 'boolean' ? pinned : !Boolean(msg.isPinned);
  msg.isPinned = nextPinned;
  msg.pinnedBy = nextPinned ? uid : undefined;
  msg.pinnedAt = nextPinned ? Date.now() : undefined;
  saveSocialDb();

  broadcastSocialEvent(
    {
      type: 'dm:pin',
      conversationId,
      messageId,
      isPinned: msg.isPinned,
      pinnedBy: msg.pinnedBy,
      pinnedAt: msg.pinnedAt,
    },
    memberIds
  );

  res.json({
    success: true,
    messageId,
    isPinned: msg.isPinned,
    pinnedBy: msg.pinnedBy,
    pinnedAt: msg.pinnedAt,
  });
});

// 6c. Record Reading Streak (1+ completed episode/chapter daily) and reading duration
app.post('/api/streaks/reading', requireAuth, (req, res) => {
  const { userId: claimedUserId, webtoonId, episodeId, dateKey, deltaSeconds } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;
  const streak = getOrCreateReadingStreak(uid);
  const todayKey = normalizeDateKey(dateKey);

  if (typeof deltaSeconds === 'number' && Number.isFinite(deltaSeconds) && deltaSeconds > 0) {
    streak.totalReadingSeconds += Math.min(3600, Math.round(deltaSeconds));
  }

  let streakExtendedToday = false;
  if (webtoonId && episodeId) {
    const completionKey = `${String(webtoonId)}:${String(episodeId)}`;
    streak.dailyCompletedKeys = streak.dailyCompletedKeys || {};
    const list = Array.isArray(streak.dailyCompletedKeys[todayKey])
      ? streak.dailyCompletedKeys[todayKey]
      : [];
    if (!list.includes(completionKey)) {
      list.push(completionKey);
      streak.dailyCompletedKeys[todayKey] = list;
      streak.totalEpisodesCompleted = (streak.totalEpisodesCompleted || 0) + 1;
    }

    if (streak.lastCompletedDate !== todayKey) {
      const yesterday = getPreviousDateKeyServer(todayKey);
      streak.currentStreak =
        streak.lastCompletedDate === yesterday ? (streak.currentStreak || 0) + 1 : 1;
      streak.lastCompletedDate = todayKey;
      streak.longestStreak = Math.max(streak.longestStreak || 0, streak.currentStreak);
      streakExtendedToday = true;
    }
  }

  streak.updatedAt = Date.now();
  saveSocialDb();

  res.json({
    success: true,
    readingStreak: streak,
    streakExtendedToday,
  });
});

// 6d. Forgiving 1-day Reading Streak Grace Restore (once per 30 days)
app.post('/api/streaks/restore', requireAuth, streakRestoreLimiter, (req, res) => {
  const { userId: claimedUserId, dateKey } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;
  const streak = getOrCreateReadingStreak(uid);
  const todayKey = normalizeDateKey(dateKey);
  const yesterday = getPreviousDateKeyServer(todayKey);
  const twoDaysAgo = getPreviousDateKeyServer(yesterday);

  if (!streak.currentStreak || streak.currentStreak <= 0 || streak.lastCompletedDate !== twoDaysAgo) {
    return res.status(400).json({ error: 'No recently lapsed streak is eligible for grace restore.' });
  }
  const cooldownMs = 30 * 24 * 60 * 60 * 1000;
  if (streak.graceRestoreUsedAt && Date.now() - streak.graceRestoreUsedAt < cooldownMs) {
    return res.status(429).json({ error: 'Grace restore can only be used once every 30 days.' });
  }

  streak.lastCompletedDate = yesterday;
  streak.graceRestoreUsedAt = Date.now();
  streak.lastGraceRestoreDate = todayKey;
  streak.updatedAt = Date.now();
  saveSocialDb();

  res.json({ success: true, readingStreak: streak });
});

// 7. Delete message (enforces membership + sender ownership for delete_for_everyone; per-user isolation for delete_for_me)
app.delete('/api/messages/:convId/:msgId', requireAuth, (req, res) => {
  const { convId, msgId } = req.params;
  const userId = resolveAuthorizedUserId(
    req as AuthenticatedRequest,
    res,
    req.query.userId || req.body?.userId
  );
  if (!userId) return;
  const rawMode = String(req.query.mode || req.body?.mode || 'delete_for_me');
  const isDeleteForEveryone = rawMode === 'delete_for_everyone' || rawMode === 'unsend';
  const normalizedMode: 'delete_for_everyone' | 'delete_for_me' = isDeleteForEveryone
    ? 'delete_for_everyone'
    : 'delete_for_me';

  const conv = serverConversations.find((c) => c.id === convId);
  if (!conv) return res.status(404).json({ error: 'Conversation not found.' });

  const memberIds = getConversationMemberIds(conv);
  if (!memberIds.includes(userId)) {
    return res.status(403).json({ error: 'You are not a participant in this conversation.' });
  }

  const msgIdx = conv.messages.findIndex((m: any) => m.id === msgId);
  if (msgIdx === -1) return res.status(404).json({ error: 'Message not found.' });

  const msg = conv.messages[msgIdx];
  if (normalizedMode === 'delete_for_everyone') {
    if (msg.senderId !== userId) {
      return res.status(403).json({
        error: 'Only the sender can delete this message for everyone.',
      });
    }
    conv.messages.splice(msgIdx, 1);
    conv.lastMessage = conv.messages[conv.messages.length - 1];
    saveSocialDb();

    broadcastSocialEvent(
      {
        type: 'dm:delete',
        conversationId: convId,
        messageId: msgId,
        mode: 'delete_for_everyone',
        deletedByUserId: userId,
        lastMessage: conv.lastMessage || null,
      },
      memberIds
    );

    return res.json({
      success: true,
      messageId: msgId,
      mode: 'delete_for_everyone',
      deletedForEveryone: true,
    });
  }

  const prevDeletedFor = Array.isArray(msg.deletedForUserIds) ? msg.deletedForUserIds : [];
  if (!prevDeletedFor.includes(userId)) {
    msg.deletedForUserIds = [...prevDeletedFor, userId];
  }
  saveSocialDb();

  broadcastSocialEvent(
    {
      type: 'dm:delete',
      conversationId: convId,
      messageId: msgId,
      mode: 'delete_for_me',
      deletedByUserId: userId,
    },
    [userId]
  );

  return res.json({
    success: true,
    messageId: msgId,
    mode: 'delete_for_me',
    deletedForEveryone: false,
  });
});

// 8. Message Request actions (Accept / Decline / Block / Spam / Restore)
app.post('/api/messages/request-action', requireAuth, (req, res) => {
  const { conversationId, userId: claimedUserId, action } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;
  const idx = serverConversations.findIndex((c) => c.id === conversationId);
  if (idx === -1) return res.status(404).json({ error: 'Request not found.' });

  const conv = serverConversations[idx];
  const memberIds = getConversationMemberIds(conv);
  if (!memberIds.includes(uid)) {
    return res.status(403).json({ error: 'You are not a participant in this conversation.' });
  }

  const partnerId = memberIds.find((id) => id !== uid) || conv.participants?.[0]?.id;
  if (action === 'accept') {
    conv.isRequest = false;
    conv.requestStatus = 'accepted';
    saveSocialDb();
    broadcastSocialEvent({ type: 'dm:conversation', conversationId: conv.id }, memberIds);
    return res.json({ success: true, conversation: formatConversationForViewer(conv, uid) });
  }
  if (action === 'spam') {
    conv.isRequest = true;
    conv.requestStatus = 'spam';
    saveSocialDb();
    broadcastSocialEvent({ type: 'dm:conversation', conversationId: conv.id }, memberIds);
    return res.json({ success: true, conversation: formatConversationForViewer(conv, uid) });
  }
  if (action === 'restore') {
    conv.isRequest = true;
    conv.requestStatus = 'pending';
    saveSocialDb();
    broadcastSocialEvent({ type: 'dm:conversation', conversationId: conv.id }, memberIds);
    return res.json({ success: true, conversation: formatConversationForViewer(conv, uid) });
  }
  if (action === 'block' && partnerId) {
    const priv = getOrCreateUserPrivacy(uid);
    if (!priv.blockedUserIds.includes(partnerId)) {
      priv.blockedUserIds.push(partnerId);
    }
    serverConversations.splice(idx, 1);
    saveSocialDb();
    broadcastSocialEvent({ type: 'dm:conversation', conversationId: conv.id }, memberIds);
    return res.json({ success: true, blockedUserId: partnerId });
  }
  // Decline / delete single request
  serverConversations.splice(idx, 1);
  saveSocialDb();
  broadcastSocialEvent({ type: 'dm:conversation', conversationId: conv.id }, memberIds);
  return res.json({ success: true, removed: true });
});

// 8b. Bulk Delete Message Requests / Spam
app.post('/api/messages/requests/delete-all', requireAuth, (req, res) => {
  const { userId: claimedUserId, scope = 'requests', conversationIds } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;
  const idFilterSet = Array.isArray(conversationIds) && conversationIds.length > 0
    ? new Set(conversationIds.map((id: unknown) => String(id)))
    : null;

  const deletedIds: string[] = [];
  const affectedMembers = new Set<string>([uid]);

  for (let i = serverConversations.length - 1; i >= 0; i -= 1) {
    const conv = serverConversations[i];
    const memberIds = getConversationMemberIds(conv);
    if (!memberIds.includes(uid)) continue;

    const isPendingRequest = Boolean(
      conv.isRequest && conv.requestStatus !== 'accepted' && conv.requestStatus !== 'spam'
    );
    const isSpamRequest = conv.requestStatus === 'spam';

    const shouldDelete = idFilterSet
      ? idFilterSet.has(conv.id) && (isPendingRequest || isSpamRequest)
      : scope === 'spam'
      ? isSpamRequest
      : isPendingRequest;

    if (shouldDelete) {
      deletedIds.push(conv.id);
      memberIds.forEach((m) => affectedMembers.add(m));
      serverConversations.splice(i, 1);
    }
  }

  saveSocialDb();
  if (deletedIds.length > 0) {
    broadcastSocialEvent(
      { type: 'dm:conversation', conversationId: deletedIds[0], deletedIds },
      Array.from(affectedMembers)
    );
  }
  return res.json({ success: true, deletedIds });
});

// 9. Block / Unblock / Mute user sync
app.post('/api/messages/block', requireAuth, (req, res) => {
  const { userId: claimedUserId, targetUserId, block } = req.body || {};
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!userId) return;
  if (!targetUserId) return res.status(400).json({ error: 'targetUserId is required.' });
  const priv = getOrCreateUserPrivacy(userId);
  if (block) {
    if (!priv.blockedUserIds.includes(String(targetUserId))) {
      priv.blockedUserIds.push(String(targetUserId));
    }
  } else {
    priv.blockedUserIds = priv.blockedUserIds.filter((id) => id !== String(targetUserId));
  }
  saveSocialDb();
  broadcastSocialEvent({
    type: 'dm:presence',
    onlineUserIds: getVisibleOnlineUserIds(),
  });
  res.json({ success: true, blockedUserIds: priv.blockedUserIds });
});

// 10. Create Story (validation, deduplication, audience & archive)
app.post('/api/stories', requireAuth, (req, res) => {
  const body = req.body || {};
  const authorId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, body.authorId);
  if (!authorId) return;
  const mediaType = body.mediaType === 'video' ? 'video' : body.mediaType === 'text' ? 'text' : 'photo';

  const validatedMediaUrl = validateMediaSource(body.mediaUrl, mediaType);
  if (validatedMediaUrl === null) {
    return res.status(400).json({ error: 'Unsupported or oversized story media payload.' });
  }
  const inlineCheck = validateInlineMediaPayload(validatedMediaUrl, 'story');
  if (inlineCheck.ok === false) {
    return res.status(413).json({ error: (inlineCheck as { ok: false; error: string }).error });
  }

  // Deduplication check inside recent 30 seconds window
  if (body.mediaHash) {
    const dup = serverStories.find(
      (s) =>
        s.authorId === authorId &&
        s.mediaHash === body.mediaHash &&
        Date.now() - s.createdAt < 30000
    );
    if (dup) {
      return res.json({ success: true, story: formatStoryForViewer(dup, authorId), deduplicated: true });
    }
  }

  // Validate any link stickers safely
  const sanitizedStickers = Array.isArray(body.stickers)
    ? body.stickers
        .map((st: any) => {
          if (st?.type === 'link') {
            const safeUrl = sanitizeSafeLink(st.url);
            if (!safeUrl) return null;
            return { ...st, url: safeUrl };
          }
          return st;
        })
        .filter(Boolean)
    : [];

  const now = Date.now();
  const dir = serverUserDirectory.get(authorId);
  const newStory = {
    id: `story-${now}-${Math.random().toString(36).slice(2, 6)}`,
    authorId,
    authorName: body.authorName || dir?.name || 'Alex',
    authorUsername: body.authorUsername || dir?.username || 'alex_creator',
    authorAvatar: body.authorAvatar || dir?.avatar || '',
    authorVerified: Boolean(body.authorVerified ?? dir?.isVerified),
    mediaUrl: validatedMediaUrl,
    thumbnailUrl: typeof body.thumbnailUrl === 'string' ? body.thumbnailUrl : validatedMediaUrl,
    mediaType,
    backgroundGradient: body.backgroundGradient || undefined,
    cropTransform: body.cropTransform || undefined,
    drawingDataUrl:
      typeof body.drawingDataUrl === 'string' && body.drawingDataUrl.startsWith('data:image/png;base64,')
        ? body.drawingDataUrl
        : undefined,
    textOverlays: Array.isArray(body.textOverlays) ? body.textOverlays : [],
    stickers: sanitizedStickers,
    caption: typeof body.caption === 'string' ? body.caption.trim().slice(0, 300) : undefined,
    location: typeof body.location === 'string' ? body.location.trim().slice(0, 80) : undefined,
    poll: body.poll
      ? {
          question: String(body.poll.question || '').slice(0, 120),
          optionA: String(body.poll.optionA || 'Yes').slice(0, 60),
          optionB: String(body.poll.optionB || 'No').slice(0, 60),
          votesA: 0,
          votesB: 0,
          voterVotes: {},
        }
      : undefined,
    audience: body.audience || 'everyone',
    hiddenFromIds: Array.isArray(body.hiddenFromIds) ? body.hiddenFromIds.map(String) : [],
    replyPermission: body.replyPermission || 'everyone',
    isArchived: body.saveToArchive !== false,
    mediaHash: body.mediaHash || undefined,
    createdAt: now,
    expiresAt: now + 24 * 3600 * 1000,
    canEditUntil: now + 15 * 60 * 1000, // 15-minute eligible metadata edit window
    isSeen: false,
    viewsCount: 0,
    likesCount: 0,
    likedByIds: [],
    viewers: [],
    reactions: [],
  };

  serverStories.unshift(newStory);
  broadcastSocialEvent({ type: 'story:created', storyId: newStory.id, authorId });
  res.json({ success: true, story: formatStoryForViewer(newStory, authorId) });
});

// 11. Edit eligible Story metadata shortly after posting (preserves views/reactions/votes)
app.patch('/api/stories/:id', requireAuth, (req, res) => {
  const { id } = req.params;
  const { userId: claimedUserId, caption, location, audience, hiddenFromIds, replyPermission } = req.body || {};
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!userId) return;
  const story = serverStories.find((s) => s.id === id);
  if (!story) return res.status(404).json({ error: 'Story not found.' });
  if (story.authorId !== userId) return res.status(403).json({ error: 'Not authorized to edit this story.' });
  if (story.canEditUntil && Date.now() > story.canEditUntil) {
    return res.status(400).json({ error: 'The 15-minute post-publish edit window has ended.' });
  }

  if (typeof caption === 'string') story.caption = caption.trim().slice(0, 300);
  if (typeof location === 'string') story.location = location.trim().slice(0, 80) || undefined;
  if (audience === 'everyone' || audience === 'subscribers' || audience === 'close_friends') {
    story.audience = audience;
  }
  if (Array.isArray(hiddenFromIds)) story.hiddenFromIds = hiddenFromIds.map(String);
  if (replyPermission === 'everyone' || replyPermission === 'subscribers' || replyPermission === 'off') {
    story.replyPermission = replyPermission;
  }

  broadcastSocialEvent({ type: 'story:updated', storyId: id });
  res.json({ success: true, story: formatStoryForViewer(story, String(userId)) });
});

// 12. Delete Story
app.delete('/api/stories/:id', requireAuth, (req, res) => {
  const { id } = req.params;
  const userId = resolveAuthorizedUserId(
    req as AuthenticatedRequest,
    res,
    req.query.userId || req.body?.userId
  );
  if (!userId) return;
  const idx = serverStories.findIndex((s) => s.id === id);
  if (idx === -1) return res.status(404).json({ error: 'Story not found.' });
  if (serverStories[idx].authorId !== userId) {
    return res.status(403).json({ error: 'Only the story author can delete this story.' });
  }
  serverStories.splice(idx, 1);
  // Remove from highlights referencing it
  serverHighlights.forEach((h) => {
    h.storyIds = (h.storyIds || []).filter((sid: string) => sid !== id);
  });
  broadcastSocialEvent({ type: 'story:deleted', storyId: id });
  res.json({ success: true, deletedId: id });
});

// 13. Record Story View + Viewer Entry
app.post('/api/stories/:id/view', requireAuth, storyInteractionLimiter, (req, res) => {
  const { id } = req.params;
  const { userId: claimedUserId, name, username, avatar } = req.body || {};
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!userId) return;
  const story = serverStories.find((s) => s.id === id);
  if (!story) return res.status(404).json({ error: 'Story not found.' });
  if (!isStoryAccessibleForInteraction(story, userId)) {
    return res.status(403).json({ error: 'You do not have permission to view this story.' });
  }
  const dir = serverUserDirectory.get(userId);
  const auth = (req as AuthenticatedRequest).auth!;

  story.viewers = story.viewers || [];
  const existing = story.viewers.find((v: any) => v.userId === userId);
  if (!existing && userId !== story.authorId) {
    story.viewers.unshift({
      userId,
      name: String(dir?.name || name || auth.username).slice(0, 60),
      username: String(dir?.username || username || auth.username).slice(0, 40),
      avatar: String(dir?.avatar || avatar || '').slice(0, 500),
      viewedAt: Date.now(),
    });
    story.viewsCount = (story.viewsCount || 0) + 1;
  }
  if (userId === story.authorId) {
    story.isSeen = true;
  }
  res.json({ success: true, story: formatStoryForViewer(story, userId) });
});

// 14. Like Story
app.post('/api/stories/:id/like', requireAuth, storyInteractionLimiter, (req, res) => {
  const { id } = req.params;
  const { userId: claimedUserId, name, username, avatar } = req.body || {};
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!userId) return;
  const story = serverStories.find((s) => s.id === id);
  if (!story) return res.status(404).json({ error: 'Story not found.' });
  if (!isStoryAccessibleForInteraction(story, userId)) {
    return res.status(403).json({ error: 'You do not have permission to interact with this story.' });
  }
  const dir = serverUserDirectory.get(userId);
  const auth = (req as AuthenticatedRequest).auth!;

  story.likedByIds = story.likedByIds || [];
  const hasLiked = story.likedByIds.includes(userId);
  if (hasLiked) {
    story.likedByIds = story.likedByIds.filter((uid: string) => uid !== userId);
  } else {
    story.likedByIds.push(userId);
  }
  story.likesCount = story.likedByIds.length;

  story.viewers = story.viewers || [];
  const v = story.viewers.find((entry: any) => entry.userId === userId);
  if (v) {
    v.liked = !hasLiked;
  } else if (userId !== story.authorId) {
    story.viewers.unshift({
      userId,
      name: String(dir?.name || name || auth.username).slice(0, 60),
      username: String(dir?.username || username || auth.username).slice(0, 40),
      avatar: String(dir?.avatar || avatar || '').slice(0, 500),
      viewedAt: Date.now(),
      liked: !hasLiked,
    });
  }

  const isOwner = story.authorId === userId;
  res.json({
    success: true,
    likesCount: story.likesCount,
    liked: !hasLiked,
    likedByIds: isOwner ? story.likedByIds : !hasLiked ? [userId] : [],
  });
});

// 15. React to Story
app.post('/api/stories/:id/react', requireAuth, storyInteractionLimiter, (req, res) => {
  const { id } = req.params;
  const { userId: claimedUserId, emoji, name, username, avatar } = req.body || {};
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!userId) return;
  const cleanEmoji = typeof emoji === 'string' ? emoji.trim().slice(0, 16) : '';
  if (!cleanEmoji) return res.status(400).json({ error: 'Valid reaction emoji is required.' });

  const story = serverStories.find((s) => s.id === id);
  if (!story) return res.status(404).json({ error: 'Story not found.' });
  if (!isStoryAccessibleForInteraction(story, userId)) {
    return res.status(403).json({ error: 'You do not have permission to react to this story.' });
  }
  const dir = serverUserDirectory.get(userId);
  const auth = (req as AuthenticatedRequest).auth!;

  story.reactions = story.reactions || [];
  const existingIdx = story.reactions.findIndex((r: any) => r.userId === userId);
  if (existingIdx >= 0) story.reactions[existingIdx].emoji = cleanEmoji;
  else story.reactions.push({ userId, emoji: cleanEmoji });

  story.viewers = story.viewers || [];
  const v = story.viewers.find((entry: any) => entry.userId === userId);
  if (v) v.reactedEmoji = cleanEmoji;
  else if (userId !== story.authorId) {
    story.viewers.unshift({
      userId,
      name: String(dir?.name || name || auth.username).slice(0, 60),
      username: String(dir?.username || username || auth.username).slice(0, 40),
      avatar: String(dir?.avatar || avatar || '').slice(0, 500),
      viewedAt: Date.now(),
      reactedEmoji: cleanEmoji,
    });
  }
  const isOwner = story.authorId === userId;
  res.json({
    success: true,
    reactions: isOwner ? story.reactions : story.reactions.filter((r: any) => r.userId === userId),
  });
});

// 16. Vote on Story Poll (persisted vote breakdown)
app.post('/api/stories/:id/poll', requireAuth, storyInteractionLimiter, (req, res) => {
  const { id } = req.params;
  const { userId: claimedUserId, option } = req.body || {};
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!userId) return;
  const story = serverStories.find((s) => s.id === id);
  if (!story || !story.poll) return res.status(404).json({ error: 'Story poll not found.' });
  if (!isStoryAccessibleForInteraction(story, userId)) {
    return res.status(403).json({ error: 'You do not have permission to vote on this story.' });
  }
  if (option !== 'A' && option !== 'B') return res.status(400).json({ error: 'Invalid option.' });

  story.poll.voterVotes = story.poll.voterVotes || {};
  const prevVote = story.poll.voterVotes[userId];
  if (prevVote !== option) {
    if (prevVote === 'A') story.poll.votesA = Math.max(0, (story.poll.votesA || 0) - 1);
    if (prevVote === 'B') story.poll.votesB = Math.max(0, (story.poll.votesB || 0) - 1);
    if (option === 'A') story.poll.votesA = (story.poll.votesA || 0) + 1;
    if (option === 'B') story.poll.votesB = (story.poll.votesB || 0) + 1;
    story.poll.voterVotes[userId] = option;
  }
  const { voterVotes, ...pollRest } = story.poll;
  const isOwner = story.authorId === userId;
  res.json({
    success: true,
    poll: { ...pollRest, userVote: option, ...(isOwner ? { voterVotes } : {}) },
  });
});

// 17. Answer Story Question Box
app.post('/api/stories/:id/question', requireAuth, storyInteractionLimiter, (req, res) => {
  const { id } = req.params;
  const { stickerId, userId: claimedUserId, name, username, avatar, answer } = req.body || {};
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!userId) return;
  const cleanAnswer = typeof answer === 'string' ? answer.trim().slice(0, 240) : '';
  if (!cleanAnswer) return res.status(400).json({ error: 'Answer cannot be empty.' });

  const story = serverStories.find((s) => s.id === id);
  if (!story) return res.status(404).json({ error: 'Story not found.' });
  if (!isStoryAccessibleForInteraction(story, userId)) {
    return res.status(403).json({ error: 'You do not have permission to answer this story.' });
  }

  const sticker = (story.stickers || []).find((st: any) => st.id === stickerId && st.type === 'question');
  if (!sticker) return res.status(404).json({ error: 'Question sticker not found.' });

  const dir = serverUserDirectory.get(userId);
  const auth = (req as AuthenticatedRequest).auth!;
  sticker.responses = sticker.responses || [];
  sticker.responses.unshift({
    id: `qres-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userId,
    name: String(dir?.name || name || auth.username).slice(0, 60),
    username: String(dir?.username || username || auth.username).slice(0, 40),
    avatar: String(dir?.avatar || avatar || '').slice(0, 500),
    answer: cleanAnswer,
    createdAt: Date.now(),
  });

  const isOwner = story.authorId === userId;
  res.json({
    success: true,
    responses: isOwner ? sticker.responses : sticker.responses.filter((r: any) => r.userId === userId),
  });
});

// 18. Emoji Slider & Countdown Reminder
app.post('/api/stories/:id/sticker-interact', requireAuth, storyInteractionLimiter, (req, res) => {
  const { id } = req.params;
  const { stickerId, userId: claimedUserId, sliderValue, toggleReminder } = req.body || {};
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!userId) return;
  const story = serverStories.find((s) => s.id === id);
  if (!story) return res.status(404).json({ error: 'Story not found.' });
  if (!isStoryAccessibleForInteraction(story, userId)) {
    return res.status(403).json({ error: 'You do not have permission to interact with this story.' });
  }
  const sticker = (story.stickers || []).find((st: any) => st.id === stickerId);
  if (!sticker) return res.status(404).json({ error: 'Sticker not found.' });

  const isOwner = story.authorId === userId;
  if (sticker.type === 'slider' && typeof sliderValue === 'number' && Number.isFinite(sliderValue)) {
    sticker.sliderValues = sticker.sliderValues || {};
    sticker.sliderValues[userId] = Math.max(0, Math.min(100, Math.round(sliderValue)));
    return res.json({
      success: true,
      sliderValues: isOwner ? sticker.sliderValues : { [userId]: sticker.sliderValues[userId] },
    });
  }

  if (sticker.type === 'countdown' && toggleReminder) {
    sticker.reminderUserIds = sticker.reminderUserIds || [];
    if (sticker.reminderUserIds.includes(userId)) {
      sticker.reminderUserIds = sticker.reminderUserIds.filter((x: string) => x !== userId);
    } else {
      sticker.reminderUserIds.push(userId);
    }
    return res.json({
      success: true,
      reminderUserIds: isOwner
        ? sticker.reminderUserIds
        : sticker.reminderUserIds.includes(userId)
        ? [userId]
        : [],
    });
  }

  res.status(400).json({ error: 'Invalid sticker interaction.' });
});

// 19. Reply to Story -> Enforces replyPermission & routes into DM conversation
app.post('/api/stories/:id/reply', requireAuth, messagesSendLimiter, (req, res) => {
  const { id } = req.params;
  const { senderId: claimedSenderId, senderName, senderUsername, senderAvatar, replyText } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedSenderId);
  if (!uid) return;
  const cleanText = typeof replyText === 'string' ? replyText.trim().slice(0, 1000) : '';
  if (!cleanText) return res.status(400).json({ error: 'Reply cannot be empty.' });

  const story = serverStories.find((s) => s.id === id);
  if (!story) return res.status(404).json({ error: 'Story not found.' });
  if (!isStoryAccessibleForInteraction(story, uid)) {
    return res.status(403).json({ error: 'You cannot reply to this story.' });
  }

  const senderPriv = getOrCreateUserPrivacy(uid);
  const authorPriv = getOrCreateUserPrivacy(story.authorId);

  if (senderPriv.blockedUserIds.includes(story.authorId) || authorPriv.blockedUserIds.includes(uid)) {
    return res.status(403).json({ error: 'You cannot reply to this story.' });
  }
  if (story.replyPermission === 'off') {
    return res.status(403).json({ error: 'Replies are turned off for this story.' });
  }
  if (story.replyPermission === 'subscribers' && story.authorId !== uid && !senderPriv.followingIds.includes(story.authorId)) {
    return res.status(403).json({ error: 'Only subscribers can reply to this story.' });
  }

  const senderDir = serverUserDirectory.get(uid);
  const auth = (req as AuthenticatedRequest).auth!;
  let conv = serverConversations.find((c) => {
    if (c.type !== 'direct') return false;
    const members = getConversationMemberIds(c);
    return members.includes(uid) && members.includes(story.authorId);
  });
  if (!conv) {
    const dir = serverUserDirectory.get(story.authorId);
    conv = {
      id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'direct',
      memberIds: Array.from(new Set([uid, story.authorId])),
      participants: [
        {
          id: story.authorId,
          name: story.authorName || dir?.name || 'Creator',
          username: story.authorUsername || dir?.username || 'creator',
          avatar: story.authorAvatar || dir?.avatar || '',
          isVerified: story.authorVerified,
          isOnline: isUserVisiblyOnline(story.authorId),
        },
      ],
      unreadCount: 0,
      isRequest: false,
      messages: [],
    };
    serverConversations.unshift(conv);
  }

  const msg = {
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    conversationId: conv.id,
    senderId: uid,
    senderName: String(senderDir?.name || senderName || auth.username).slice(0, 60),
    senderUsername: String(senderDir?.username || senderUsername || auth.username).slice(0, 40),
    senderAvatar: String(senderDir?.avatar || senderAvatar || '').slice(0, 500),
    text: cleanText,
    timestamp: Date.now(),
    status: 'sent',
    storyReply: {
      storyId: story.id,
      thumbnailUrl: story.thumbnailUrl || story.mediaUrl,
      authorName: story.authorName,
      mediaType: story.mediaType,
    },
  };
  conv.messages.push(msg);
  conv.lastMessage = msg;
  const replyMemberIds = getConversationMemberIds(conv);
  const progression = applyConversationActivityProgression(
    conv,
    uid,
    replyMemberIds,
    msg,
    req.body?.clientDateKey
  );
  saveSocialDb();

  broadcastSocialEvent(
    {
      type: 'dm:message',
      conversationId: conv.id,
      message: msg,
      chatStreak: progression.chatStreak,
      petState: progression.petState,
    },
    replyMemberIds
  );
  if (progression.chatStreak || progression.petState) {
    broadcastSocialEvent(
      {
        type: 'dm:streak',
        conversationId: conv.id,
        chatStreak: progression.chatStreak,
        petState: progression.petState,
        streakExtendedToday: progression.streakExtendedToday,
        xpGained: progression.xpGained,
        leveledUp: progression.leveledUp,
      },
      replyMemberIds
    );
  }
  res.json({
    success: true,
    conversationId: conv.id,
    message: msg,
    chatStreak: progression.chatStreak,
    petState: progression.petState,
    streakExtendedToday: progression.streakExtendedToday,
    xpGained: progression.xpGained,
    leveledUp: progression.leveledUp,
  });
});

// 20. Story Archive & Highlights CRUD
app.get('/api/stories/archive', requireAuth, (req, res) => {
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, req.query.userId);
  if (!userId) return;
  const archived = serverStories
    .filter((s) => s.authorId === userId && s.isArchived !== false)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((s) => formatStoryForViewer(s, userId));
  res.json({ success: true, archiveStories: archived });
});

app.post('/api/highlights', requireAuth, storyInteractionLimiter, (req, res) => {
  const { ownerId: claimedOwnerId, title, coverImage, storyIds } = req.body || {};
  const ownerId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedOwnerId);
  if (!ownerId) return;
  const cleanTitle = typeof title === 'string' ? title.trim().slice(0, 40) : '';
  if (!cleanTitle || !Array.isArray(storyIds) || storyIds.length === 0) {
    return res.status(400).json({ error: 'Title and at least one story are required.' });
  }
  const cleanStoryIds = Array.from(new Set(storyIds.map(String).filter(Boolean))).slice(0, 100);
  if (cleanStoryIds.length === 0) {
    return res.status(400).json({ error: 'At least one valid story ID is required.' });
  }
  for (const sid of cleanStoryIds) {
    const st = serverStories.find((s) => s.id === sid);
    if (!st) return res.status(404).json({ error: 'Referenced story not found.' });
    if (st.authorId !== ownerId) {
      return res.status(403).json({ error: 'You can only add your own stories to a highlight.' });
    }
  }
  const safeCover = coverImage ? validateMediaSource(coverImage, 'photo') : null;
  if (coverImage && !safeCover) {
    return res.status(400).json({ error: 'Invalid highlight cover image URL.' });
  }
  const firstStory = serverStories.find((s) => s.id === cleanStoryIds[0]);
  const highlight = {
    id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ownerId,
    title: cleanTitle,
    coverImage: safeCover || firstStory?.thumbnailUrl || firstStory?.mediaUrl || '',
    storyIds: cleanStoryIds,
    createdAt: Date.now(),
  };
  serverHighlights.unshift(highlight);
  res.json({ success: true, highlight });
});

app.patch('/api/highlights/:id', requireAuth, storyInteractionLimiter, (req, res) => {
  const { id } = req.params;
  const { ownerId: claimedOwnerId, title, coverImage, storyIds } = req.body || {};
  const ownerId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedOwnerId);
  if (!ownerId) return;
  const hl = serverHighlights.find((h) => h.id === id);
  if (!hl) return res.status(404).json({ error: 'Highlight not found.' });
  if (hl.ownerId !== ownerId) return res.status(403).json({ error: 'Forbidden: you do not own this highlight.' });

  if (Array.isArray(storyIds) && storyIds.length > 0) {
    const cleanStoryIds = Array.from(new Set(storyIds.map(String).filter(Boolean))).slice(0, 100);
    for (const sid of cleanStoryIds) {
      const st = serverStories.find((s) => s.id === sid);
      if (!st) return res.status(404).json({ error: 'Referenced story not found.' });
      if (st.authorId !== ownerId && !(hl.storyIds || []).includes(sid)) {
        return res.status(403).json({ error: 'You can only add your own stories to a highlight.' });
      }
    }
    hl.storyIds = cleanStoryIds;
  }
  if (typeof title === 'string' && title.trim()) hl.title = title.trim().slice(0, 40);
  if (typeof coverImage === 'string' && coverImage.trim()) {
    const safeCover = validateMediaSource(coverImage, 'photo');
    if (!safeCover) return res.status(400).json({ error: 'Invalid highlight cover image URL.' });
    hl.coverImage = safeCover;
  }

  res.json({ success: true, highlight: hl });
});

app.delete('/api/highlights/:id', requireAuth, storyInteractionLimiter, (req, res) => {
  const { id } = req.params;
  const ownerId = resolveAuthorizedUserId(
    req as AuthenticatedRequest,
    res,
    req.query.userId ?? req.body?.userId
  );
  if (!ownerId) return;
  const idx = serverHighlights.findIndex((h) => h.id === id);
  if (idx === -1) return res.status(404).json({ error: 'Highlight not found.' });
  if (serverHighlights[idx].ownerId !== ownerId) {
    return res.status(403).json({ error: 'Forbidden: you do not own this highlight.' });
  }
  serverHighlights.splice(idx, 1);
  res.json({ success: true, deletedId: id });
});

// 21. Moderation Report endpoint (Messages & Stories)
app.post('/api/reports', requireAuth, reportsLimiter, (req, res) => {
  const { reporterId: claimedReporterId, targetType, targetId, reason, notes } = req.body || {};
  const reporterId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedReporterId);
  if (!reporterId) return;
  if (!targetType || !targetId || !reason) {
    return res.status(400).json({ error: 'targetType, targetId, and reason are required.' });
  }
  const report = {
    id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    reporterId: String(reporterId).slice(0, 100),
    targetType: String(targetType).trim().slice(0, 40),
    targetId: String(targetId).trim().slice(0, 120),
    reason: String(reason).trim().slice(0, 200),
    notes: typeof notes === 'string' ? notes.trim().slice(0, 500) : undefined,
    createdAt: Date.now(),
  };
  serverReports.unshift(report);
  if (serverReports.length > 200) serverReports.pop();
  if (targetType === 'story') {
    if (!storyReportedByUser.has(String(reporterId))) {
      storyReportedByUser.set(String(reporterId), new Set());
    }
    storyReportedByUser.get(String(reporterId))!.add(String(targetId));
  }
  saveSocialDb();
  res.json({ success: true, report });
});

// Server-Side In-Memory Fast Cache & Deduplication Map
const serverTranslationCache = new Map<string, string>();
const serverPendingRequests = new Map<string, Promise<string>>();

const TRANSLATION_LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  es: 'Spanish (Español)',
  fr: 'French (Français)',
  de: 'German (Deutsch)',
  pt: 'Portuguese (Português)',
  it: 'Italian (Italiano)',
  ru: 'Russian (Русский)',
  ja: 'Japanese (日本語)',
  ko: 'Korean (한국어)',
  zh: 'Simplified Chinese (简体中文)',
  id: 'Indonesian (Bahasa Indonesia)',
  th: 'Thai (ไทย)',
  vi: 'Vietnamese (Tiếng Việt)',
  tr: 'Turkish (Türkçe)',
  ar: 'Arabic (العربية)',
  hi: 'Hindi (हिन्दी)',
  fil: 'Filipino / Tagalog',
  pl: 'Polish (Polski)',
  nl: 'Dutch (Nederlands)',
  am: 'Amharic (አማርኛ)',
  uk: 'Ukrainian (Українська)',
  my: 'Burmese / Myanmar (မြန်မာဘာသာ)',
  ti: 'Tigrinya (ትግርኛ)',
  om: 'Oromo (Afaan Oromoo)',
  so: 'Somali (Soomaali)',
  fa: 'Persian (فارسی)',
  ur: 'Urdu (اردو)',
  bn: 'Bengali (বাংলা)',
  sw: 'Swahili (Kiswahili)',
};

const SUPPORTED_I18N_CODES = new Set(Object.keys(TRANSLATION_LANGUAGE_NAMES));

// Google Cloud Translation v2 uses 'tl' for Tagalog/Filipino and 'zh-CN' for Simplified Chinese.
const GOOGLE_TRANSLATE_CODE_MAP: Record<string, string> = {
  fil: 'tl',
  zh: 'zh-CN',
};

// Persistent disk cache for static UI string translations (never stores private user messages).
const I18N_CACHE_DIR = path.join(process.cwd(), 'data');
const I18N_CACHE_FILE = path.join(I18N_CACHE_DIR, 'i18n-cache.json');
const uiI18nCache = new Map<string, string>();

try {
  if (fs.existsSync(I18N_CACHE_FILE)) {
    const raw = JSON.parse(fs.readFileSync(I18N_CACHE_FILE, 'utf8'));
    if (raw && typeof raw === 'object') {
      for (const [k, v] of Object.entries(raw)) {
        if (typeof v === 'string') uiI18nCache.set(k, v);
      }
    }
  }
} catch {
  // ignore corrupted cache file on boot
}

let i18nCacheSaveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleI18nCacheSave() {
  if (i18nCacheSaveTimer) return;
  i18nCacheSaveTimer = setTimeout(() => {
    i18nCacheSaveTimer = null;
    try {
      fs.mkdirSync(I18N_CACHE_DIR, { recursive: true });
      const obj: Record<string, string> = {};
      let count = 0;
      for (const [k, v] of uiI18nCache.entries()) {
        obj[k] = v;
        if (++count >= 25000) break;
      }
      fs.writeFileSync(I18N_CACHE_FILE, JSON.stringify(obj), 'utf8');
    } catch {
      // non-fatal if filesystem is read-only
    }
  }, 800);
}

// Shield brand names, placeholders, @mentions, and URLs before sending to Google Cloud Translation.
function shieldTranslatableText(input: string): { shielded: string; tokens: string[] } {
  const tokens: string[] = [];
  const pattern = /(https?:\/\/[^\s]+|\{\{[^}]+\}\}|\{[^}]+\}|@[a-zA-Z0-9_.]+|\benmmoe\b)/gi;
  const shielded = input.replace(pattern, (match) => {
    const idx = tokens.length;
    tokens.push(match);
    return `__ENMTOK_${idx}__`;
  });
  return { shielded, tokens };
}

function restoreTranslatableText(translated: string, tokens: string[]): string {
  return translated.replace(/__\s*ENMTOK_(\d+)\s*__/gi, (_match, rawIdx) => {
    const idx = Number(rawIdx);
    return Number.isInteger(idx) && tokens[idx] !== undefined ? tokens[idx] : _match;
  });
}

// Public non-secret status endpoint for Google Cloud Translation configuration.
app.get('/api/i18n/status', (_req, res) => {
  const apiKey = process.env.GOOGLE_CLOUD_TRANSLATE_API_KEY?.trim() || '';
  const missingEnv: string[] = [];
  if (!apiKey) missingEnv.push('GOOGLE_CLOUD_TRANSLATE_API_KEY');
  res.json({
    provider: 'google_cloud_translate',
    configured: Boolean(apiKey),
    missingEnv,
    supportedCount: SUPPORTED_I18N_CODES.size,
    supportedLanguages: Array.from(SUPPORTED_I18N_CODES),
    cachedEntries: uiI18nCache.size,
  });
});

// Secure server-side Google Cloud Translation v2 batch endpoint for static UI localization.
// Strictly separated from user-generated content and never leaks API keys to the client.
app.post('/api/i18n/translate-batch', requireAuth, i18nBatchLimiter, async (req, res) => {
  const apiKey = process.env.GOOGLE_CLOUD_TRANSLATE_API_KEY?.trim() || '';
  if (!apiKey) {
    return res.status(503).json({
      provider: 'google_cloud_translate',
      configured: false,
      missingEnv: ['GOOGLE_CLOUD_TRANSLATE_API_KEY'],
      error:
        'Google Cloud Translation API is not configured. Add GOOGLE_CLOUD_TRANSLATE_API_KEY in server environment secrets and enable Cloud Translation API billing.',
    });
  }

  const { targetLanguage, sourceLanguage = 'en', items } = req.body || {};
  const target = typeof targetLanguage === 'string' ? targetLanguage.trim().toLowerCase() : '';
  const source = typeof sourceLanguage === 'string' ? sourceLanguage.trim().toLowerCase() : 'en';

  if (!SUPPORTED_I18N_CODES.has(target) || !SUPPORTED_I18N_CODES.has(source)) {
    return res.status(400).json({ error: 'Unsupported source or target language code.' });
  }
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    return res.status(400).json({ error: 'items must be a non-empty array of at most 50 entries.' });
  }

  const cleanItems: Array<{ key: string; text: string }> = [];
  for (const item of items) {
    if (
      !item ||
      typeof item.key !== 'string' ||
      !item.key.trim() ||
      item.key.length > 120 ||
      typeof item.text !== 'string' ||
      !item.text.trim() ||
      item.text.length > 500
    ) {
      return res.status(400).json({ error: 'Each item requires a valid key and text (max 500 chars).' });
    }
    cleanItems.push({ key: item.key.trim(), text: item.text.trim() });
  }

  if (target === source) {
    const out: Record<string, string> = {};
    cleanItems.forEach((it) => {
      out[it.key] = it.text;
    });
    return res.json({ provider: 'google_cloud_translate', targetLanguage: target, translations: out, cachedCount: cleanItems.length });
  }

  const translations: Record<string, string> = {};
  const toFetch: Array<{ key: string; text: string; cacheKey: string; shielded: string; tokens: string[] }> = [];
  let cachedCount = 0;

  for (const item of cleanItems) {
    const cacheKey = `${source}:${target}:${item.text}`;
    const cached = uiI18nCache.get(cacheKey);
    if (cached !== undefined) {
      translations[item.key] = cached;
      cachedCount++;
    } else {
      const { shielded, tokens } = shieldTranslatableText(item.text);
      toFetch.push({ key: item.key, text: item.text, cacheKey, shielded, tokens });
    }
  }

  if (toFetch.length === 0) {
    return res.json({ provider: 'google_cloud_translate', targetLanguage: target, translations, cachedCount });
  }

  const googleTarget = GOOGLE_TRANSLATE_CODE_MAP[target] || target;
  const googleSource = GOOGLE_TRANSLATE_CODE_MAP[source] || source;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const upstreamRes = await fetch(
      `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          q: toFetch.map((it) => it.shielded),
          source: googleSource,
          target: googleTarget,
          format: 'text',
        }),
      }
    );

    const payload = await upstreamRes.json().catch(() => ({}));
    if (!upstreamRes.ok) {
      const upstreamMsg = payload?.error?.message || `Google Cloud Translation error (${upstreamRes.status})`;
      return res.status(upstreamRes.status === 429 ? 429 : 502).json({
        provider: 'google_cloud_translate',
        configured: true,
        error: upstreamMsg,
      });
    }

    const translatedList: Array<{ translatedText?: string }> =
      payload?.data?.translations || [];
    if (translatedList.length !== toFetch.length) {
      return res.status(502).json({
        provider: 'google_cloud_translate',
        configured: true,
        error: 'Incomplete translation batch returned by Google Cloud Translation.',
      });
    }

    for (let i = 0; i < toFetch.length; i++) {
      const item = toFetch[i];
      const rawOut = String(translatedList[i]?.translatedText || '').trim();
      if (!rawOut) {
        return res.status(502).json({
          provider: 'google_cloud_translate',
          configured: true,
          error: 'Empty translation returned by Google Cloud Translation.',
        });
      }
      const restored = restoreTranslatableText(rawOut, item.tokens);
      uiI18nCache.set(item.cacheKey, restored);
      translations[item.key] = restored;
    }

    scheduleI18nCacheSave();

    return res.json({
      provider: 'google_cloud_translate',
      targetLanguage: target,
      translations,
      cachedCount,
    });
  } catch (err: any) {
    const isTimeout = err?.name === 'AbortError';
    return res.status(isTimeout ? 504 : 502).json({
      provider: 'google_cloud_translate',
      configured: true,
      error: isTimeout
        ? 'Google Cloud Translation request timed out.'
        : 'Could not reach Google Cloud Translation service.',
    });
  } finally {
    clearTimeout(timeoutId);
  }
});

// Lazy Gemini Client with correct User-Agent header
let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return geminiClient;
}

// Helper: Sleep for retries
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Translation endpoint (real Gemini-backed translation service; zero mock dictionaries)
app.post('/api/translate', requireAuth, translateLimiter, async (req, res) => {
  const { messageId, text, sourceLanguage, targetLanguage } = req.body || {};
  if (typeof text !== 'string' || !text.trim() || typeof targetLanguage !== 'string' || !targetLanguage.trim()) {
    return res.status(400).json({ error: 'Text and targetLanguage are required.' });
  }
  if (text.trim().length > 4000) {
    return res.status(400).json({ error: 'Text exceeds the 4000 character translation limit.' });
  }

  const cleanText = text.trim();
  const normalizedTarget = targetLanguage.trim().toLowerCase();

  // Detect clear non-Latin script markers when sourceLanguage is auto or omitted
  let detectedSource = typeof sourceLanguage === 'string' ? sourceLanguage.trim().toLowerCase() : 'auto';
  if (!detectedSource || detectedSource === 'auto') {
    if (/[\uAC00-\uD7AF\u1100-\u11FF]/.test(cleanText)) detectedSource = 'ko';
    else if (/[\u3040-\u309F\u30A0-\u30FF]/.test(cleanText)) detectedSource = 'ja';
    else if (/[\u4E00-\u9FFF]/.test(cleanText)) detectedSource = 'zh';
    else if (/[\u0600-\u06FF]/.test(cleanText)) detectedSource = 'ar';
    else if (/[\u0900-\u097F]/.test(cleanText)) detectedSource = 'hi';
    else if (/[\u0E00-\u0E7F]/.test(cleanText)) detectedSource = 'th';
    else if (/[\u1200-\u137F]/.test(cleanText)) detectedSource = 'am';
    else if (/[\u1000-\u109F\uAA60-\uAA7F]/.test(cleanText)) detectedSource = 'my';
    else if (/[\u0400-\u04FF]/.test(cleanText)) detectedSource = /[іїєґ]/i.test(cleanText) ? 'uk' : 'ru';
    else detectedSource = 'auto';
  }

  // Only short-circuit immediately if detected non-Latin or explicit source equals target
  if (detectedSource !== 'auto' && detectedSource === normalizedTarget) {
    return res.json({
      originalText: text,
      originalLanguage: detectedSource,
      targetLanguage: normalizedTarget,
      translatedText: text,
      cached: true,
    });
  }

  const msgCacheKey = messageId ? `${messageId}:${normalizedTarget}` : null;
  const textCacheKey = `${cleanText.toLowerCase()}:${normalizedTarget}`;

  if (msgCacheKey && serverTranslationCache.has(msgCacheKey)) {
    return res.json({
      originalText: text,
      originalLanguage: detectedSource,
      targetLanguage: normalizedTarget,
      translatedText: serverTranslationCache.get(msgCacheKey)!,
      cached: true,
    });
  }

  if (serverTranslationCache.has(textCacheKey)) {
    const cachedVal = serverTranslationCache.get(textCacheKey)!;
    if (msgCacheKey) serverTranslationCache.set(msgCacheKey, cachedVal);
    return res.json({
      originalText: text,
      originalLanguage: detectedSource,
      targetLanguage: normalizedTarget,
      translatedText: cachedVal,
      cached: true,
    });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: 'Translation service is not configured. Missing GEMINI_API_KEY.',
    });
  }

  const requestKey = msgCacheKey || textCacheKey;
  if (serverPendingRequests.has(requestKey)) {
    try {
      const translatedText = await serverPendingRequests.get(requestKey)!;
      return res.json({
        originalText: text,
        originalLanguage: detectedSource,
        targetLanguage: normalizedTarget,
        translatedText,
        cached: true,
      });
    } catch (err: any) {
      return res.status(502).json({
        error: err?.message || 'Translation failed. Please try again.',
      });
    }
  }

  const translatePromise = (async (): Promise<string> => {
    const targetLangName = TRANSLATION_LANGUAGE_NAMES[normalizedTarget] || normalizedTarget;
    const sourceHint =
      detectedSource !== 'auto' && TRANSLATION_LANGUAGE_NAMES[detectedSource]
        ? ` from ${TRANSLATION_LANGUAGE_NAMES[detectedSource]}`
        : '';

    const prompt = `Translate the following chat message${sourceHint} naturally into ${targetLangName}. Preserve all emojis, @mentions, numbers, URLs, and casual tone. If the message is already in ${targetLangName}, return it in natural ${targetLangName}. Output ONLY the translated message text with no surrounding quotes or explanations.\n\nMessage:\n${cleanText}`;

    const modelsToTry = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
    let lastError: unknown = null;

    for (const modelName of modelsToTry) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await ai.models.generateContent({
            model: modelName,
            contents: prompt,
          });

          const out = response.text?.trim();
          if (out) {
            return out.replace(/^["“]|["”]$/g, '').trim();
          }
          lastError = new Error('Empty translation response from model.');
        } catch (err: any) {
          lastError = err;
          const msg = String(err?.message || '');
          const isTransient =
            err?.status === 'UNAVAILABLE' ||
            err?.status === 503 ||
            err?.status === 429 ||
            msg.includes('503') ||
            msg.includes('high demand');
          if (isTransient && attempt === 0) {
            await sleep(450);
            continue;
          }
          break;
        }
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Translation service unavailable.');
  })();

  serverPendingRequests.set(requestKey, translatePromise);

  try {
    const translatedText = await translatePromise;
    if (msgCacheKey) serverTranslationCache.set(msgCacheKey, translatedText);
    serverTranslationCache.set(textCacheKey, translatedText);

    return res.json({
      originalText: text,
      originalLanguage: detectedSource,
      targetLanguage: normalizedTarget,
      translatedText,
      cached: false,
    });
  } catch (err: any) {
    console.error('[translate] upstream error:', err?.message || err);
    return res.status(502).json({
      error: 'Translation failed. Please try again.',
    });
  } finally {
    serverPendingRequests.delete(requestKey);
  }
});

// ================= ENMMOE 2D WEBTOON GAME IMAGE GENERATION API =================

const ALLOWED_GAME_ASPECT_RATIOS = new Set(['1:1', '3:4', '4:3', '9:16', '16:9']);
const ALLOWED_REF_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);

app.get('/api/game/image-status', (_req, res) => {
  const hasKey = Boolean(process.env.GEMINI_API_KEY?.trim());
  res.json({
    available: hasKey,
    model: 'gemini-3.1-flash-lite-image',
    reason: hasKey
      ? 'Server API key detected; image generation can be requested manually.'
      : 'No Gemini image API key configured on server. Using illustrated 2D webtoon engine & IndexedDB cache.',
  });
});

app.post('/api/game/generate-image', requireAuth, gameImageLimiter, async (req, res) => {
  const {
    assetId,
    prompt,
    aspectRatio = '3:4',
    referenceImageDataUrl,
  } = req.body || {};

  if (typeof assetId !== 'string' || !assetId.trim() || assetId.length > 160) {
    return res.status(400).json({ error: 'Valid assetId is required.' });
  }
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 2000) {
    return res.status(400).json({ error: 'Valid illustration prompt is required.' });
  }

  const cleanAspect = ALLOWED_GAME_ASPECT_RATIOS.has(aspectRatio) ? aspectRatio : '3:4';
  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      available: false,
      error:
        'Gemini image generation is unavailable because no API key is configured in Settings > Secrets.',
    });
  }

  try {
    const parts: Array<
      | { text: string }
      | { inlineData: { data: string; mimeType: string } }
    > = [];

    if (typeof referenceImageDataUrl === 'string' && referenceImageDataUrl.startsWith('data:')) {
      const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
        referenceImageDataUrl.trim()
      );
      if (match && ALLOWED_REF_MIMES.has(match[1]) && match[2].length < 8_000_000) {
        parts.push({
          inlineData: {
            mimeType: match[1],
            data: match[2],
          },
        });
      }
    }

    parts.push({
      text: `Korean romance/comedy webtoon illustration style, clean fine ink line art, soft pastel color palette, warm cinematic Seoul lighting, smooth cel shading, expressive eyes, consistent proportions. ${prompt.trim()}`,
    });

    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite-image',
      contents: { parts },
      config: {
        imageConfig: {
          aspectRatio: cleanAspect,
        },
      },
    });

    let generatedDataUrl: string | null = null;
    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data) {
        const mime = part.inlineData.mimeType || 'image/png';
        generatedDataUrl = `data:${mime};base64,${part.inlineData.data}`;
        break;
      }
    }

    if (!generatedDataUrl) {
      return res.status(502).json({
        available: false,
        error: 'Image model returned no image bytes. Please retry or use local webtoon illustration mode.',
      });
    }

    return res.json({
      available: true,
      assetId: assetId.trim(),
      dataUrl: generatedDataUrl,
      source: 'gemini',
    });
  } catch (err: any) {
    const status = typeof err?.status === 'number' ? err.status : 502;
    const message = String(err?.message || 'Gemini image generation unavailable.');
    const isQuotaOrBilling =
      status === 429 ||
      status === 403 ||
      status === 400 ||
      message.includes('RESOURCE_EXHAUSTED') ||
      message.includes('PERMISSION_DENIED') ||
      message.includes('limit: 0');

    return res.status(status >= 400 && status < 600 ? status : 502).json({
      available: false,
      error: isQuotaOrBilling
        ? 'Gemini image generation requires a billing-enabled API key in Settings > Secrets. Illustrated 2D Korean webtoon mode and IndexedDB caching remain fully active.'
        : 'Gemini image service could not complete this request right now. Tap Retry to try again.',
    });
  }
});

// Daily Reward endpoint (Server-authoritative streak & daily Money Points per authenticated user)
app.post('/api/user/daily-reward', requireAuth, rewardLimiter, (req, res) => {
  const userId = (req as AuthenticatedRequest).auth!.userId;
  const now = Date.now();
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;
  const record = dailyRewardByUser.get(userId);

  let newStreak = record?.streakDays || 0;
  let resetOccurred = false;

  if (!record?.lastClaimTimestamp) {
    newStreak = 1;
  } else {
    const elapsed = now - record.lastClaimTimestamp;
    if (elapsed > 48 * 60 * 60 * 1000) {
      newStreak = 1;
      resetOccurred = true;
    } else if (elapsed >= ONE_DAY_MS) {
      newStreak = (newStreak % 7) + 1;
    } else {
      return res.status(400).json({ error: 'Daily reward already claimed today.' });
    }
  }

  const rewardMoneyPointsMap: Record<number, number> = {
    1: 1,
    2: 2,
    3: 3,
    4: 4,
    5: 5,
    6: 6,
    7: 10,
  };

  const awardedMoneyPoints = rewardMoneyPointsMap[newStreak] || 1;
  dailyRewardByUser.set(userId, { lastClaimTimestamp: now, streakDays: newStreak });
  saveSocialDb();

  res.json({
    success: true,
    newStreak,
    awardedMoneyPoints,
    claimTimestamp: now,
    resetOccurred,
  });
});

// Daily Store Free Hearts endpoint (Server-authoritative cooldown per authenticated user)
app.post('/api/store/daily-hearts', requireAuth, rewardLimiter, (req, res) => {
  const userId = (req as AuthenticatedRequest).auth!.userId;
  const now = Date.now();
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;
  const record = storeHeartsByUser.get(userId);

  if (record?.lastClaimTimestamp && now - record.lastClaimTimestamp < ONE_DAY_MS) {
    return res.status(400).json({ error: 'Free Store Hearts already claimed today!' });
  }

  storeHeartsByUser.set(userId, { lastClaimTimestamp: now });
  saveSocialDb();

  res.json({
    success: true,
    awardedHearts: 10,
    claimTimestamp: now,
  });
});

// Telegram Stars invoice creation endpoint
const ALLOWED_TELEGRAM_INVOICE_TYPES = new Set(['hearts', 'coins', 'points', 'vip', 'subscription']);
app.post('/api/telegram/create-invoice', requireAuth, telegramLimiter, (req, res) => {
  const { stars, type, amount } = req.body || {};
  const cleanStars = typeof stars === 'number' && Number.isInteger(stars) && stars > 0 && stars <= 100000 ? stars : null;
  const cleanAmount = typeof amount === 'number' && Number.isInteger(amount) && amount > 0 && amount <= 1000000 ? amount : null;
  const cleanType = typeof type === 'string' ? type.trim().toLowerCase() : '';
  if (!cleanStars || !cleanAmount || !ALLOWED_TELEGRAM_INVOICE_TYPES.has(cleanType)) {
    return res.status(400).json({ error: 'Valid stars, amount, and invoice type are required.' });
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const botConfigured = Boolean(botToken && botToken !== 'MY_TELEGRAM_BOT_TOKEN');
  const invoiceLink = `https://t.me/invoice/enmmoe_${cleanType}_${cleanStars}_stars`;

  res.json({
    success: true,
    invoiceUrl: invoiceLink,
    stars: cleanStars,
    type: cleanType,
    amount: cleanAmount,
    botConfigured,
  });
});

// Telegram Channel Verification endpoint
app.post('/api/telegram/verify-channel', requireAuth, telegramLimiter, async (req, res) => {
  const userId = (req as AuthenticatedRequest).auth!.userId;
  const { telegramUserId, hasOpenedChannel } = req.body || {};
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const botConfigured = Boolean(botToken && botToken !== 'MY_TELEGRAM_BOT_TOKEN');

  if (telegramUserId !== undefined && telegramUserId !== null && String(telegramUserId).trim() !== '') {
    const cleanTgId = String(telegramUserId).trim();
    if (!/^\d{1,20}$/.test(cleanTgId)) {
      return res.status(400).json({ error: 'Invalid Telegram user ID format.' });
    }
    if (botConfigured) {
      try {
        const tgRes = await fetch(
          `https://api.telegram.org/bot${encodeURIComponent(botToken!)}/getChatMember?chat_id=@enmmoe&user_id=${encodeURIComponent(cleanTgId)}`
        );
        const tgData = await tgRes.json();
        if (tgData.ok) {
          const status = tgData.result?.status;
          const isMember = ['creator', 'administrator', 'member'].includes(status);
          if (isMember) {
            const alreadyAwarded = telegramVerifiedAtByUser.has(userId);
            if (!alreadyAwarded) {
              telegramVerifiedAtByUser.set(userId, Date.now());
              saveSocialDb();
            }
            return res.json({
              success: true,
              isMember: true,
              awardedHearts: alreadyAwarded ? 0 : 20,
              alreadyClaimed: alreadyAwarded,
              channel: 'https://t.me/enmmoe',
              verifiedByTelegramApi: true,
            });
          }
          return res.json({
            success: false,
            isMember: false,
            message: 'Please join the @enmmoe Telegram channel first.',
            verifiedByTelegramApi: true,
          });
        }
      } catch (err) {
        console.error('Telegram API channel verification error:', err);
        return res.status(502).json({ error: 'Telegram verification service is temporarily unavailable.' });
      }
    }
  }

  // In production without a configured bot token, do NOT fabricate channel membership verification.
  if (!botConfigured && !ALLOW_PREVIEW_AUTH) {
    return res.status(503).json({
      success: false,
      isMember: false,
      error: 'Telegram bot verification is not configured on this server.',
    });
  }

  if (!hasOpenedChannel) {
    return res.json({
      success: false,
      isMember: false,
      message: 'Please open and join the @enmmoe Telegram channel first.',
      verifiedByTelegramApi: false,
    });
  }

  const alreadyAwarded = telegramVerifiedAtByUser.has(userId);
  if (!alreadyAwarded) {
    telegramVerifiedAtByUser.set(userId, Date.now());
    saveSocialDb();
  }
  res.json({
    success: true,
    isMember: true,
    awardedHearts: alreadyAwarded ? 0 : 20,
    alreadyClaimed: alreadyAwarded,
    channel: 'https://t.me/enmmoe',
    verifiedByTelegramApi: false,
    previewOnly: true,
  });
});

// HTTP server for Express + WebSockets
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

wss.on('connection', (ws, req) => {
  // Support authenticating immediately on upgrade via ?token=<bearer>
  let authenticatedUid: string | null = null;
  try {
    const reqUrl = new URL(req.url || '/', 'http://localhost');
    const qsToken = reqUrl.searchParams.get('token');
    const session = verifySessionToken(qsToken);
    if (session) {
      authenticatedUid = session.userId;
      socketUserIds.set(ws, session.userId);
      if (!onlineUserSockets.has(session.userId)) {
        onlineUserSockets.set(session.userId, new Set());
      }
      onlineUserSockets.get(session.userId)!.add(ws);
    }
  } catch {
    // Wait for social:auth frame
  }

  ws.on('message', (messageData) => {
    try {
      const data = JSON.parse(messageData.toString());

      if (data.type === 'social:auth' || data.type === 'social:identify') {
        const token = typeof data.token === 'string' ? data.token : null;
        const session = token ? verifySessionToken(token) : null;
        const verifiedUid = session?.userId || authenticatedUid;
        if (!verifiedUid) {
          ws.send(JSON.stringify({ type: 'auth:error', error: 'Valid session token required.' }));
          return;
        }
        authenticatedUid = verifiedUid;
        socketUserIds.set(ws, verifiedUid);
        if (!onlineUserSockets.has(verifiedUid)) {
          onlineUserSockets.set(verifiedUid, new Set());
        }
        onlineUserSockets.get(verifiedUid)!.add(ws);
        const priv = getOrCreateUserPrivacy(verifiedUid);
        if (typeof data.showActivityStatus === 'boolean') priv.showActivityStatus = data.showActivityStatus;
        if (typeof data.readReceiptsEnabled === 'boolean') priv.readReceiptsEnabled = data.readReceiptsEnabled;
        if (typeof data.typingIndicatorsEnabled === 'boolean') priv.typingIndicatorsEnabled = data.typingIndicatorsEnabled;

        broadcastSocialEvent({
          type: 'dm:presence',
          onlineUserIds: getVisibleOnlineUserIds(),
        });
      } else if (data.type === 'dm:typing') {
        const senderId = authenticatedUid || socketUserIds.get(ws);
        if (!senderId) return; // Require authenticated socket; never trust client-supplied userId
        const priv = getOrCreateUserPrivacy(senderId);
        if (!priv.typingIndicatorsEnabled) return;
        const conv = serverConversations.find((c) => c.id === data.conversationId);
        if (!conv) return;
        const memberIds = getConversationMemberIds(conv);
        if (!memberIds.includes(senderId)) return;
        const isTyping = Boolean(data.isTyping);
        conv.isTyping = isTyping;
        conv.typingUserId = isTyping ? senderId : undefined;
        conv.typingUserName = isTyping ? String(data.userName || 'Someone').slice(0, 60) : undefined;

        broadcastSocialEvent(
          {
            type: 'dm:typing',
            conversationId: conv.id,
            userId: senderId,
            userName: String(data.userName || 'Someone').slice(0, 60),
            isTyping,
          },
          memberIds
        );
      }
    } catch {
      // Ignore invalid socket payloads
    }
  });

  ws.on('close', () => {
    const uid = socketUserIds.get(ws);
    if (uid) {
      socketUserIds.delete(ws);
      const set = onlineUserSockets.get(uid);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          onlineUserSockets.delete(uid);
        }
      }
      broadcastSocialEvent({
        type: 'dm:presence',
        onlineUserIds: getVisibleOnlineUserIds(),
      });
    }
  });
});

// ================= EMAIL SERVICE & ENDPOINTS =================
interface VerificationRecord {
  code: string;
  expiresAt: number;
  userId?: string;
  attempts: number;
}

const verificationMap = new Map<string, VerificationRecord>();
const verifiedEmailOwners = new Map<string, string>(); // normalizedEmail -> verifiedUserId (or 'unassigned')
const sentEmailLogs: Array<{
  id: string;
  ownerUserId?: string;
  email: string;
  subject: string;
  message: string;
  category: string;
  timestamp: number;
  status: 'delivered' | 'sent';
}> = [];

function timingSafeCodeMatch(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(actual, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// Helper to create nodemailer transporter if credentials exist
function createMailTransporter() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (host && user && pass) {
    return nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
  }
  return null;
}

// 1. Send Email Verification Code (intentionally public for signup verification; rate-limited + CSPRNG)
app.post('/api/email/send-verification', emailSendVerifyLimiter, async (req, res) => {
  const { email, userName } = req.body || {};
  const bearerHeader = req.headers.authorization;
  const sessionToken =
    typeof bearerHeader === 'string' && bearerHeader.toLowerCase().startsWith('bearer ')
      ? bearerHeader.slice(7).trim()
      : null;
  const verifiedSession = verifySessionToken(sessionToken);
  const boundUserId = verifiedSession?.userId;
  if (!email || typeof email !== 'string') {
    return res.status(400).json({ error: 'Valid email address is required' });
  }

  const cleanEmail = email.replace(/[\r\n]/g, '').trim().toLowerCase();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(cleanEmail) || cleanEmail.length > 254) {
    return res.status(400).json({ error: 'Invalid email format' });
  }

  // Generate 6-digit verification code using CSPRNG
  const code = crypto.randomInt(100000, 1000000).toString();
  const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes
  const safeUserName = escapeHtml(typeof userName === 'string' && userName.trim() ? userName.trim() : 'there');

  verificationMap.set(cleanEmail, {
    code,
    expiresAt,
    userId: boundUserId,
    attempts: 0,
  });

  const transporter = createMailTransporter();
  let emailDispatchedViaSmtp = false;

  if (transporter) {
    try {
      await transporter.sendMail({
        from: process.env.SMTP_FROM || `"enmmoe" <no-reply@${process.env.SMTP_HOST}>`,
        to: cleanEmail,
        subject: 'Your enmmoe Verification Code: ' + code,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #e4e4e7; border-radius: 16px; background: #ffffff;">
            <div style="text-align: center; margin-bottom: 20px;">
              <h2 style="color: #0A84FF; margin: 0; font-size: 22px;">enmmoe</h2>
              <p style="color: #71717a; font-size: 13px; margin: 4px 0 0 0;">Email Verification</p>
            </div>
            <p style="color: #27272a; font-size: 14px;">Hi ${safeUserName},</p>
            <p style="color: #52525b; font-size: 14px; line-height: 1.5;">
              Use the 6-digit verification code below to confirm your email in Settings:
            </p>
            <div style="text-align: center; margin: 24px 0;">
              <span style="display: inline-block; font-size: 32px; font-weight: 700; letter-spacing: 6px; padding: 12px 28px; background: #f4f4f5; border-radius: 12px; color: #18181b;">
                ${code}
              </span>
            </div>
            <p style="color: #71717a; font-size: 12px; line-height: 1.4;">
              This code will expire in 10 minutes. If you did not request this code, please disregard this email.
            </p>
          </div>
        `,
      });
      emailDispatchedViaSmtp = true;
    } catch (err) {
      console.error('SMTP send error:', err);
    }
  }

  const exposePreviewCode = !emailDispatchedViaSmtp && process.env.NODE_ENV !== 'production';
  if (exposePreviewCode) {
    console.log(`[Email Verification] Preview code generated for ${cleanEmail} (SMTP unconfigured)`);
  }

  res.json({
    success: true,
    message: `Verification code sent to ${cleanEmail}`,
    email: cleanEmail,
    expiresAt,
    smtpSent: emailDispatchedViaSmtp,
    ...(exposePreviewCode ? { previewCode: code } : {}),
  });
});

// 2. Verify Email Code
app.post('/api/email/verify-code', emailVerifyCodeLimiter, (req, res) => {
  const { email, code } = req.body || {};
  if (!email || typeof email !== 'string' || !code) {
    return res.status(400).json({ error: 'Email and verification code are required' });
  }

  const cleanEmail = email.replace(/[\r\n]/g, '').trim().toLowerCase();
  const cleanCode = code.toString().trim();
  const record = verificationMap.get(cleanEmail);

  if (!record) {
    return res.status(400).json({
      error: 'No pending verification found for this email. Please request a new code.',
    });
  }

  if (Date.now() > record.expiresAt) {
    verificationMap.delete(cleanEmail);
    return res.status(400).json({
      error: 'Verification code has expired. Please request a new code.',
    });
  }

  if (!timingSafeCodeMatch(record.code, cleanCode)) {
    record.attempts = (record.attempts || 0) + 1;
    if (record.attempts >= 5) {
      verificationMap.delete(cleanEmail);
      return res.status(429).json({
        error: 'Too many invalid attempts. Please request a new verification code.',
      });
    }
    return res.status(400).json({
      error: 'Invalid verification code. Please check and try again.',
    });
  }

  // Code is valid! Bind verified email to the authenticated requester if known.
  verificationMap.delete(cleanEmail);
  verifiedEmailOwners.set(cleanEmail, record.userId || 'unassigned');

  // Add welcome confirmation email to logs (scoped to verified owner if known)
  const confirmationLog = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ownerUserId: record.userId,
    email: cleanEmail,
    subject: 'Email Address Verified Successfully',
    message: 'Your email address has been verified and linked to your enmmoe account.',
    category: 'security',
    timestamp: Date.now(),
    status: 'delivered' as const,
  };
  sentEmailLogs.unshift(confirmationLog);
  if (sentEmailLogs.length > 50) sentEmailLogs.pop();

  res.json({
    success: true,
    message: 'Email successfully verified!',
    email: cleanEmail,
    isVerified: true,
  });
});

// 3. Send Message to User's Email (authenticated + rate-limited; prevents open relay)
app.post('/api/email/send-message', requireAuth, emailSendMessageLimiter, async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const { email, subject, message, category } = req.body || {};
  if (!email || typeof email !== 'string' || !subject || typeof subject !== 'string' || !message || typeof message !== 'string') {
    return res.status(400).json({ error: 'Email, subject, and message are required' });
  }

  const cleanEmail = email.replace(/[\r\n]/g, '').trim().toLowerCase();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(cleanEmail) || cleanEmail.length > 254) {
    return res.status(400).json({ error: 'Invalid email format' });
  }

  // Non-admins may only send account notification emails to their own registered or verified email.
  const cred = authCredentialsByUserId.get(auth.userId);
  if (auth.role !== 'admin') {
    const isLinkedEmail = cred?.email && cred.email.toLowerCase() === cleanEmail;
    const isVerifiedByCaller = verifiedEmailOwners.get(cleanEmail) === auth.userId;
    if (!isLinkedEmail && !isVerifiedByCaller) {
      return res.status(403).json({
        error: 'You can only dispatch emails to your own verified or registered email address.',
      });
    }
  }

  const cleanSubject = subject.replace(/[\r\n]/g, ' ').trim().slice(0, 200);
  const cleanMessage = message.trim().slice(0, 4000);
  if (!cleanSubject || !cleanMessage) {
    return res.status(400).json({ error: 'Subject and message cannot be empty' });
  }

  const transporter = createMailTransporter();
  let smtpSent = false;

  if (transporter) {
    try {
      await transporter.sendMail({
        from: process.env.SMTP_FROM || `"enmmoe" <no-reply@${process.env.SMTP_HOST}>`,
        to: cleanEmail,
        subject: cleanSubject,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 540px; margin: 0 auto; padding: 24px; border: 1px solid #e4e4e7; border-radius: 16px; background: #ffffff;">
            <div style="border-bottom: 1px solid #f4f4f5; padding-bottom: 14px; margin-bottom: 16px;">
              <h3 style="color: #0A84FF; margin: 0; font-size: 18px; font-weight: 700;">enmmoe Notification</h3>
              <p style="color: #a1a1aa; font-size: 12px; margin: 4px 0 0 0;">${new Date().toLocaleString()}</p>
            </div>
            <h2 style="color: #18181b; font-size: 18px; margin-top: 0; margin-bottom: 12px;">${escapeHtml(cleanSubject)}</h2>
            <div style="color: #3f3f46; font-size: 14px; line-height: 1.6; white-space: pre-wrap; background: #f9f9fb; padding: 16px; border-radius: 12px; border: 1px solid #f4f4f5;">
              ${escapeHtml(cleanMessage)}
            </div>
            <div style="margin-top: 24px; padding-top: 14px; border-top: 1px solid #f4f4f5; color: #71717a; font-size: 11px;">
              This message was sent to <strong>${escapeHtml(cleanEmail)}</strong> from your enmmoe account settings.
            </div>
          </div>
        `,
      });
      smtpSent = true;
    } catch (err) {
      console.error('Error sending message email via SMTP:', err);
    }
  }

  const logEntry = {
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ownerUserId: auth.userId,
    email: cleanEmail,
    subject: cleanSubject,
    message: cleanMessage,
    category: typeof category === 'string' ? category.slice(0, 40) : 'custom',
    timestamp: Date.now(),
    status: 'delivered' as const,
  };

  sentEmailLogs.unshift(logEntry);
  if (sentEmailLogs.length > 50) sentEmailLogs.pop();

  console.log(`[Email Sent] To: ${cleanEmail} | SMTP: ${smtpSent}`);

  res.json({
    success: true,
    message: `Message dispatched successfully to ${cleanEmail}`,
    log: logEntry,
    smtpSent,
  });
});

// 4. Get Email Sent Logs (restricted to verified owner or admin)
app.get('/api/email/logs', requireAuth, (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const rawEmail = typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : '';
  const cred = authCredentialsByUserId.get(auth.userId);
  const ownedEmail = cred?.email ? cred.email.toLowerCase() : '';

  if (auth.role === 'admin') {
    const logs = rawEmail
      ? sentEmailLogs.filter((l) => l.email === rawEmail)
      : sentEmailLogs;
    return res.json({ success: true, logs });
  }

  if (rawEmail && ownedEmail && rawEmail !== ownedEmail) {
    return res.status(403).json({ error: 'Forbidden: you can only view your own email logs.' });
  }
  if (rawEmail && !ownedEmail) {
    const hasOwnLogForEmail = sentEmailLogs.some((l) => l.email === rawEmail && l.ownerUserId === auth.userId);
    const matchesOtherAccount = Array.from(authCredentialsByUserId.values()).some(
      (c) => c.userId !== auth.userId && c.email?.toLowerCase() === rawEmail
    );
    if (matchesOtherAccount && !hasOwnLogForEmail) {
      return res.status(403).json({ error: 'Forbidden: you can only view your own email logs.' });
    }
  }

  const logs = sentEmailLogs.filter(
    (l) =>
      (l.ownerUserId && l.ownerUserId === auth.userId) ||
      (ownedEmail && l.email === ownedEmail)
  );
  const filtered = rawEmail ? logs.filter((l) => l.email === rawEmail) : logs;
  res.json({
    success: true,
    logs: filtered,
  });
});

async function start() {
  // Always return JSON 404 for unmatched /api/* routes instead of falling through to SPA index.html
  app.use('/api', (req, res) => {
    res.status(404).json({
      error: `API route not found: ${req.method} ${req.originalUrl}`,
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const disableHmr =
      process.env.DISABLE_HMR === 'true' ||
      Boolean(process.env.NG_ALLOWED_HOSTS) ||
      Boolean(
        process.env.APP_URL &&
          process.env.APP_URL !== 'MY_APP_URL' &&
          !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(process.env.APP_URL)
      );
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ...(disableHmr ? { hmr: false, watch: null, ws: false as never } : {}),
      },
      appType: 'spa',
    });
    if (disableHmr) {
      // Vite 6 still injects /@vite/client in middlewareMode even with hmr: false / ws: false,
      // which attempts a WebSocket connection to port 24678 and fails behind single-port proxies.
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').setHeader('Cache-Control', 'no-store').send(`
const sheetsMap = new Map();
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
const cspNonce = "document" in globalThis ? document.querySelector("meta[property=csp-nonce]")?.nonce : void 0;
let lastInsertedStyle;
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    if (cspNonce) style.setAttribute("nonce", cspNonce);
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return { data: {}, accept: noop, acceptExports: noop, dispose: noop, prune: noop, invalidate: noop, on: noop, off: noop, send: noop, decline: noop };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return pathname + "?" + queryToInject + (search ? "&" + search.slice(1) : "") + (hash || "");
}
export class ErrorOverlay extends (globalThis.HTMLElement || class {}) {}
`);
      });
    }
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[enmmoe Server] Running on http://0.0.0.0:${PORT}`);
  });
}

start();
