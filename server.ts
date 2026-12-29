import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import crypto from 'crypto';
import multer from 'multer';
import nodemailer from 'nodemailer';
import {
  ALLOW_PREVIEW_AUTH,
  type AuthSession,
  AuthenticatedRequest,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  USING_EPHEMERAL_SESSION_SECRET,
  authCredentialsByUserId,
  clearSessionCookie,
  extractAuthCredentials,
  extractBearerToken,
  extractSessionCookie,
  findCredentialByIdentifier,
  hashPassword,
  issueSessionTokenAsync,
  listUserSessionsMemory,
  loadActiveSessions,
  loadAuthCredentials,
  refreshSessionIfNeeded,
  requireAuth,
  resolveAuthorizedUserId,
  revokeAllUserSessionsMemory,
  revokeOtherUserSessionsMemory,
  revokeSessionAsync,
  serializeActiveSessions,
  serializeAuthCredentials,
  setSessionCookie,
  validatePasswordLength,
  verifyPassword,
  verifySessionTokenAsync,
} from './server/auth.js';
import {
  buildObjectStorageKey,
  getMediaStorageConfig,
  signPrivateMediaAccess,
  validateInlineMediaPayload,
  validateUploadMetadata,
} from './server/storage.js';
import {
  CHAPTER_PANEL_MAX_BYTES,
  verifyImageKitCredentials,
} from './server/imagekit.js';
import { getConfiguredAdminUserId, isLiveOwnerAdmin, requireOwnerAdmin } from './server/adminAuth.js';
import {
  startImageKitDeletionWorker,
  stopImageKitDeletionWorker,
} from './server/imagekitDeletionWorker.js';
import { registerWebtoonCatalogRoutes } from './server/webtoonCatalogRoutes.js';
import { getProductionInfraStatus, logEvent } from './server/infra.js';
import {
  checkDatabaseHealth,
  closeDatabasePool,
  connectWithRetry,
  isDatabaseConfigured,
  withTransaction,
} from './server/db.js';
import { getMigrationStatus } from './server/pgMigrate.js';
import {
  EmailVerificationProofError,
  RegistrationConflictError,
  TelegramUsernameConflictError,
  addStoryQuestionResponseDb,
  createConversationTx,
  createEmailVerificationChallengeDb,
  createHighlightDb,
  createStoryDb,
  deleteConversationDb,
  deleteHighlightDb,
  deleteMessageDb,
  deletePendingEmailVerificationChallengeDb,
  deleteRequestsScopeDb,
  deleteStoryDb,
  findAuthCredentialByIdentifier,
  findAuthCredentialByUserId,
  findDirectConversationBetweenDb,
  findRecentDuplicateStoryDb,
  findUserById,
  findUserByTelegramId,
  findUserByUsernameLower,
  getAllStoriesHydratedDb,
  getArchivedStoriesForAuthorDb,
  getConversationMemberIdsDb,
  getConversationMetaDb,
  getDailyRewardDb,
  getHighlightByIdDb,
  getHighlightsDb,
  getMessageInConversationDb,
  getProfileViewsForOwnerDb,
  getRawConversationsForViewerDb,
  getReadingStreakDb,
  getReportedStoryIdsByUserDb,
  getStoreHeartsClaimDb,
  getStoryHydratedByIdDb,
  getUserPrivacyMap,
  getUserPrivacyState,
  hasTelegramVerificationDb,
  hasVerifiedEmailForUserDb,
  insertReportDb,
  interactStoryStickerDb,
  isBlockedBetween,
  isStoryInHighlightDb,
  markConversationReadDb,
  persistConversationSendTx,
  pinMessageDb,
  provisionTelegramUserTx,
  pruneExpiredDbSessions,
  pruneExpiredEmailVerificationsDb,
  reactToStoryDb,
  recordProfileViewDb,
  recordStoryViewDb,
  registerUserAtomicTx,
  saveUserPrivacyTx,
  setUserRelationship,
  toggleMessageReaction,
  toggleStoryLikeDb,
  updateConversationRequestStatusDb,
  updateExistingTelegramUserTx,
  updateHighlightDb,
  updateStoryMetadataDb,
  upsertAuthCredential,
  upsertChatPet,
  upsertChatStreak,
  upsertConversationCompanion,
  upsertDailyReward,
  upsertReadingStreakDb,
  upsertStoreHeartsClaim,
  upsertTelegramVerification,
  upsertUser,
  upsertUserPrivacy,
  verifyEmailVerificationCodeDb,
  voteStoryPollDb,
  checkUserOwnsProtectedCatalogDb,
  createEpisodeCommentDb,
  createNotificationDb,
  createPostCommentDb,
  createPostDb,
  deletePostDb,
  deleteUserAccountAtomicTx,
  getNotificationsForUserDb,
  getUserAchievementMetricsDb,
  getUserAchievementsDb,
  getWebtoonStateForUserDb,
  isSchemaUpgradeRequiredError,
  listActiveDbSessionsForUser,
  listEpisodeCommentsDb,
  listPostsDb,
  markNotificationsReadDb,
  reactPostDb,
  resetPasswordWithProofAtomicTx,
  revokeOtherUserSessionsDb,
  setAchievementShowcaseDb,
  setWebtoonLikeDb,
  setWebtoonSubscriptionDb,
  toggleEpisodeCommentLikeDb,
  togglePostBookmarkDb,
  togglePostCommentLikeDb,
  togglePostRepostDb,
  updateAuthCredentialPasswordDb,
  upsertReadingProgressDb,
  upsertSeriesRatingDb,
  upsertUserAchievementsDb,
  votePostPollDb,
  searchUsersDb,
  type RelationType,
} from './server/pgRepositories.js';
import {
  USING_EPHEMERAL_EMAIL_VERIFICATION_SECRET,
  createEmailVerificationChallenge,
  deleteEmailVerificationChallenge,
  generateEmailVerificationChallengeMaterial,
  loadEmailVerificationState,
  markEmailProofConsumed,
  normalizeAndValidateEmail,
  normalizeEmailVerificationPurpose,
  sanitizeRegistrationBio,
  sanitizeRegistrationName,
  serializeEmailVerificationState,
  validateAndSanitizeAvatar,
  validateRegistrationUsername,
  verifiedEmailOwners,
  verifyEmailProofToken,
  verifyEmailVerificationCode,
} from './server/emailVerification.js';
import {
  generateUniqueUsernameCandidates,
  parseAdultBirthDate,
  sanitizeUsernameBase,
  verifyTelegramInitData,
} from './server/telegramAuth.js';
import {
  assertSafeAvatarForWrite,
  resolveTrustedUserProfile,
  validateEmailRegistrationInput,
  validateOptionalAvatarField,
  validateTelegramAvatarInput,
  validateTelegramUsernameInput,
} from './server/profileSecurity.js';

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;

function asyncHandler(
  fn: (req: express.Request, res: express.Response, next: express.NextFunction) => unknown
): express.RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function getAllowedOrigins(): Set<string> {
  const allowed = new Set<string>();
  const flyOrigin =
    process.env.FLY_APP_NAME && process.env.FLY_APP_NAME.trim()
      ? `https://${process.env.FLY_APP_NAME.trim().toLowerCase()}.fly.dev`
      : '';
  const rawList = [process.env.CORS_ALLOWED_ORIGINS || '', process.env.APP_URL || '', flyOrigin]
    .join(',')
    .split(',');
  for (const candidate of rawList) {
    const trimmed = candidate.trim();
    if (!trimmed || trimmed === 'MY_APP_URL') continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        allowed.add(parsed.origin.toLowerCase());
      }
    } catch {
      // Ignore malformed origin entries
    }
  }
  return allowed;
}

function isLoopbackAddress(remoteAddress: string | undefined): boolean {
  if (!remoteAddress) return false;
  return (
    remoteAddress === '127.0.0.1' ||
    remoteAddress === '::1' ||
    remoteAddress === '::ffff:127.0.0.1'
  );
}

function isOriginAllowed(
  originHeader: string | undefined,
  hostHeader: string | undefined,
  remoteAddress?: string
): boolean {
  if (!originHeader) return true;
  let parsed: URL;
  try {
    parsed = new URL(originHeader);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }
  const normalizedOrigin = parsed.origin.toLowerCase();
  if (getAllowedOrigins().has(normalizedOrigin)) {
    return true;
  }

  const isLoopbackOrigin = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (isLoopbackOrigin && isLoopbackAddress(remoteAddress)) {
    return true;
  }

  if (process.env.NODE_ENV !== 'production' && !process.env.CORS_ALLOWED_ORIGINS?.trim()) {
    if (isLoopbackOrigin) {
      return true;
    }
    const isPreviewHost =
      parsed.hostname.endsWith('.run.app') ||
      parsed.hostname.endsWith('.aistudio.google.com') ||
      parsed.hostname.endsWith('.googleusercontent.com');
    if (isPreviewHost && hostHeader && parsed.host.toLowerCase() === hostHeader.toLowerCase()) {
      return true;
    }
  }
  return false;
}

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
  next();
});

const CSRF_PROTECTED_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

app.use('/api', (req, res, next) => {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  const host = typeof req.headers.host === 'string' ? req.headers.host : undefined;
  const remoteAddress = req.socket?.remoteAddress;
  if (origin) {
    if (!isOriginAllowed(origin, host, remoteAddress)) {
      logEvent('warn', 'cors_origin_denied', { origin, path: req.originalUrl });
      return res.status(403).json({ error: 'Origin not allowed by CORS policy.' });
    }
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Claim-Secret, X-Requested-With'
    );
    res.setHeader('Access-Control-Expose-Headers', 'Retry-After');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (CSRF_PROTECTED_METHODS.has(req.method.toUpperCase()) && !extractBearerToken(req)) {
    const hasSessionCookie = Boolean(extractSessionCookie(req));
    const xRequestedWith =
      typeof req.headers['x-requested-with'] === 'string'
        ? req.headers['x-requested-with'].trim()
        : '';
    if (hasSessionCookie && !xRequestedWith) {
      logEvent('warn', 'csrf_missing_header', { path: req.originalUrl, method: req.method });
      return res.status(403).json({ error: 'CSRF validation failed.' });
    }
    if (!origin && typeof req.headers.referer === 'string' && req.headers.referer.trim()) {
      try {
        const refOrigin = new URL(req.headers.referer).origin;
        if (!isOriginAllowed(refOrigin, host, remoteAddress)) {
          logEvent('warn', 'csrf_referer_denied', { referer: refOrigin, path: req.originalUrl });
          return res.status(403).json({ error: 'Origin not allowed by CSRF policy.' });
        }
      } catch {
        return res.status(403).json({ error: 'Invalid Referer header.' });
      }
    }
  }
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
      const oldestHit = prev.reduce((min, ts) => (ts < min ? ts : min), prev[0] ?? now);
      const remainingMs = Math.max(0, oldestHit + options.windowMs - now);
      const retryAfterSeconds = Math.max(1, Math.ceil(remainingMs / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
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
const userSearchLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  keyFn: (req) => `${(req as AuthenticatedRequest).auth?.userId || getClientIp(req)}`,
  message: 'Too many search requests. Please slow down.',
});
const chapterPanelUploadLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  keyFn: (req) => `${(req as AuthenticatedRequest).auth?.userId || getClientIp(req)}`,
  message: 'Too many chapter panel uploads. Please wait a moment and try again.',
});
const imagekitVerifyLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 15,
  keyFn: (req) => `${(req as AuthenticatedRequest).auth?.userId || getClientIp(req)}`,
  message: 'Too many ImageKit verification requests. Please wait a moment.',
});

const adminCatalogWriteLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  keyFn: (req) => `${(req as AuthenticatedRequest).auth?.userId || getClientIp(req)}`,
  message: 'Too many catalog administration requests. Please wait a moment.',
});

const adminStudioStatusLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  keyFn: (req) => `${(req as AuthenticatedRequest).auth?.userId || getClientIp(req)}`,
  message: 'Too many studio status checks. Please wait a moment.',
});

const requireAdmin: express.RequestHandler = requireOwnerAdmin;

const chapterPanelMulter = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: CHAPTER_PANEL_MAX_BYTES,
    files: 1,
    fields: 8,
    fieldSize: 2048,
  },
}).single('file');

const parseSingleChapterPanelUpload: express.RequestHandler = (req, res, next) => {
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (!contentType.startsWith('multipart/form-data')) {
    return res.status(400).json({
      error: 'Upload must use multipart/form-data with a single image file in the "file" field.',
    });
  }
  const declaredLen = Number(req.headers['content-length'] || 0);
  if (Number.isFinite(declaredLen) && declaredLen > CHAPTER_PANEL_MAX_BYTES + 65_536) {
    return res.status(413).json({
      error: 'Chapter panel upload exceeds the 5 MB file size limit.',
    });
  }
  chapterPanelMulter(req, res, (err: unknown) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: 'Chapter panel exceeds the 5 MB file size limit.' });
      }
      if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
        return res.status(400).json({
          error: 'Exactly one image file must be uploaded in the "file" field.',
        });
      }
      return res.status(400).json({ error: 'Invalid multipart upload payload.' });
    }
    return res.status(400).json({ error: 'Malformed multipart upload request.' });
  });
};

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

const SERVER_PET_FEED_COOLDOWN_MS = 15_000;
const SERVER_PET_LEVEL_XP_THRESHOLDS = [0, 100, 200, 300, 450, 600, 900, 1250];
const SERVER_PET_ACCESSORY_DEFS: Array<{ id: string; unlockLevel: number; unlockXp: number; unlockStreak?: number }> = [
  { id: 'none', unlockLevel: 1, unlockXp: 0 },
  { id: 'bandana', unlockLevel: 2, unlockXp: 100, unlockStreak: 3 },
  { id: 'scarf', unlockLevel: 3, unlockXp: 200, unlockStreak: 5 },
  { id: 'shades', unlockLevel: 4, unlockXp: 300, unlockStreak: 7 },
  { id: 'hoodie', unlockLevel: 5, unlockXp: 450, unlockStreak: 14 },
  { id: 'crown', unlockLevel: 6, unlockXp: 600, unlockStreak: 30 },
];
const SERVER_ALLOWED_PET_ACCESSORIES = new Set(SERVER_PET_ACCESSORY_DEFS.map((d) => d.id));

function normalizeServerClothingId(rawId: unknown): string {
  const clean = typeof rawId === 'string' ? rawId.trim() : '';
  switch (clean) {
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

function getServerPetLevelAndStage(xp: number, longestStreak: number = 0): { level: number; stage: string } {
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
    level = SERVER_PET_LEVEL_XP_THRESHOLDS.length + Math.floor((safeXp - topThreshold) / 350);
  }
  const stage =
    safeXp >= 600
      ? 'vip_pup'
      : safeXp >= 300
      ? 'bandana_pup'
      : safeXp >= 100 || longestStreak >= 3
      ? 'pup'
      : 'egg';
  return { level, stage };
}

function getServerUnlockedAccessories(level: number, longestStreak: number = 0, xp: number = 0): string[] {
  const out: string[] = [];
  for (const def of SERVER_PET_ACCESSORY_DEFS) {
    if (
      level >= def.unlockLevel ||
      xp >= def.unlockXp ||
      (def.unlockStreak && longestStreak >= def.unlockStreak)
    ) {
      out.push(def.id);
    }
  }
  return out.length > 0 ? out : ['none'];
}

function normalizeServerPetState(raw: any, longestStreak: number = 0) {
  const xp = Math.max(0, Math.floor(Number(raw?.xp || 0)));
  const { level, stage } = getServerPetLevelAndStage(xp, longestStreak);
  const dailyMeta = raw?.dailyXpByDate?._meta && typeof raw.dailyXpByDate._meta === 'object'
    ? raw.dailyXpByDate._meta
    : {};
  const species =
    raw?.species === 'ember_fox' || dailyMeta.species === 'ember_fox'
      ? 'ember_fox'
      : 'maltese_pup';
  const lastFedAt =
    typeof raw?.lastFedAt === 'number'
      ? raw.lastFedAt
      : typeof dailyMeta.lastFedAt === 'number'
      ? dailyMeta.lastFedAt
      : undefined;
  const lastRestoreAt =
    typeof raw?.lastRestoreAt === 'number'
      ? raw.lastRestoreAt
      : typeof dailyMeta.lastRestoreAt === 'number'
      ? dailyMeta.lastRestoreAt
      : undefined;

  const unlockedSet = new Set<string>([
    'none',
    ...getServerUnlockedAccessories(level, longestStreak, xp),
    ...(Array.isArray(raw?.unlockedAccessories)
      ? raw.unlockedAccessories
          .map((id: unknown) => normalizeServerClothingId(id))
          .filter((id: string) => SERVER_ALLOWED_PET_ACCESSORIES.has(id))
      : []),
  ]);
  const unlockedAccessories = SERVER_PET_ACCESSORY_DEFS.map((d) => d.id).filter((id) =>
    unlockedSet.has(id)
  );
  const normalizedEquipped = normalizeServerClothingId(raw?.equippedAccessory);
  const equippedAccessory = unlockedSet.has(normalizedEquipped) ? normalizedEquipped : 'none';

  const cleanDaily: Record<string, any> = {};
  if (raw?.dailyXpByDate && typeof raw.dailyXpByDate === 'object') {
    for (const k of Object.keys(raw.dailyXpByDate)) {
      if (k !== '_meta') cleanDaily[k] = raw.dailyXpByDate[k];
    }
  }
  cleanDaily._meta = {
    species,
    ...(lastFedAt ? { lastFedAt } : {}),
    ...(lastRestoreAt ? { lastRestoreAt } : {}),
  };

  return {
    name: typeof raw?.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 24) : 'Mochi',
    species,
    xp,
    level,
    stage,
    equippedAccessory,
    unlockedAccessories,
    totalMessagesCount: Math.max(0, Number(raw?.totalMessagesCount || 0)),
    totalMediaSharedCount: Math.max(0, Number(raw?.totalMediaSharedCount || 0)),
    totalMutualDays: Math.max(0, Number(raw?.totalMutualDays || 0)),
    dailyXpByDate: cleanDaily,
    lastInteractionAt: typeof raw?.lastInteractionAt === 'number' ? raw.lastInteractionAt : undefined,
    lastFedAt,
    lastRestoreAt,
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

    const prevCount = Number(prevStreak.currentStreak || 0);
    const prevLastCompleted = prevStreak.lastCompletedDate;
    const wasExpiredBeforeToday = Boolean(
      prevLastCompleted && !isStreakStillActive(prevLastCompleted, dateKey) && prevCount > 0
    );

    let nextCount = prevCount;
    let nextLastCompleted = prevLastCompleted;
    if (wasExpiredBeforeToday) {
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

    const isStillFrozen = wasExpiredBeforeToday && !streakExtendedToday;

    const longestStreak = Math.max(Number(prevStreak.longestStreak || 0), nextCount);
    conv.chatStreak = {
      currentStreak: isStillFrozen ? prevCount : nextCount,
      longestStreak,
      lastCompletedDate: nextLastCompleted,
      lastSentDateByUser,
      updatedAt: now,
    };

    // Real conversation activity drives Streak Pet growth (paused when streak is expired/frozen)
    const prevPet = normalizeServerPetState(conv.petState, longestStreak);
    const prevLevel = prevPet.level;
    const prevDaily = { ...(prevPet.dailyXpByDate || {}) };

    // Keep last 14 days cleanly while preserving _meta
    const trimmedDaily: Record<string, any> = {};
    for (const key of Object.keys(prevDaily).filter((k) => k !== '_meta').sort().slice(-14)) {
      trimmedDaily[key] = prevDaily[key];
    }
    if (prevDaily._meta) {
      trimmedDaily._meta = prevDaily._meta;
    }

    const dayEntry = trimmedDaily[dateKey] || {
      xp: 0,
      senders: {},
      mutualBonusAwarded: false,
      streakBonusAwarded: false,
      hatchBonusAwarded: false,
    };
    const nextSenders = { ...(dayEntry.senders || {}) };
    const senderMsgToday = Number(nextSenders[senderId] || 0) + 1;
    nextSenders[senderId] = senderMsgToday;

    const DAILY_PET_XP_CAP = 75;
    let dayXpRemaining = Math.max(0, DAILY_PET_XP_CAP - Number(dayEntry.xp || 0));

    const addBoundedXp = (amount: number) => {
      if (amount <= 0 || dayXpRemaining <= 0) return;
      const grant = Math.min(amount, dayXpRemaining);
      xpGained += grant;
      dayXpRemaining -= grant;
    };

    const isMediaOrContent = Boolean(
      (msg?.mediaType && msg.mediaType !== 'text') ||
        msg?.mediaUrl ||
        msg?.storyReply ||
        msg?.isForwarded
    );

    let mutualBonusAwarded = Boolean(dayEntry.mutualBonusAwarded);
    let streakBonusAwarded = Boolean(dayEntry.streakBonusAwarded);
    let hatchBonusAwarded = Boolean(dayEntry.hatchBonusAwarded);
    let totalMutualDays = prevPet.totalMutualDays;

    if (!isStillFrozen) {
      // Bounded per-message XP
      if (senderMsgToday <= 3) {
        addBoundedXp(3);
      } else if (senderMsgToday <= 6) {
        addBoundedXp(1);
      }

      if (isMediaOrContent && senderMsgToday <= 2) {
        addBoundedXp(4);
      }

      // Mutual reply + daily streak (+25 XP) once per calendar day when >= 2 members message today
      if (activeMembersToday >= requiredMembers && !mutualBonusAwarded) {
        addBoundedXp(25);
        mutualBonusAwarded = true;
        streakBonusAwarded = true;
        totalMutualDays += 1;
      }

      // 3-day Hatch Milestone bonus
      if (streakExtendedToday && nextCount === 3 && !hatchBonusAwarded) {
        const minToHatch = Math.max(25, 100 - (prevPet.xp + xpGained));
        xpGained += minToHatch;
        hatchBonusAwarded = true;
      }
    }

    trimmedDaily[dateKey] = {
      xp: Number(dayEntry.xp || 0) + xpGained,
      senders: nextSenders,
      mutualBonusAwarded,
      streakBonusAwarded,
      hatchBonusAwarded,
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
app.get('/api/health', asyncHandler(async (_req, res) => {
  if (isDatabaseConfigured()) {
    const dbHealth = await checkDatabaseHealth();
    if (!dbHealth.ok) {
      return res.status(503).json({
        status: 'degraded',
        app: 'enmmoe',
        database: {
          configured: true,
          ok: false,
          latencyMs: dbHealth.latencyMs,
        },
      });
    }
    return res.json({
      status: 'ok',
      app: 'enmmoe',
      database: {
        configured: true,
        ok: true,
        latencyMs: dbHealth.latencyMs,
      },
    });
  }
  res.json({
    status: 'ok',
    app: 'enmmoe',
    database: {
      configured: false,
      mode: 'local_json_fallback',
    },
  });
}));

app.get('/api/infra/status', asyncHandler(async (req, res) => {
  const token = extractBearerToken(req);
  const session = await verifySessionTokenAsync(token);
  if (!session || session.role !== 'admin') {
    return res.json({ success: true, status: 'ok' });
  }
  res.json({
    success: true,
    ...getProductionInfraStatus(),
    auth: {
      ephemeralSessionSecret: USING_EPHEMERAL_SESSION_SECRET,
      ephemeralEmailVerificationSecret: USING_EPHEMERAL_EMAIL_VERIFICATION_SECRET,
      previewAutoSessionEnabled: ALLOW_PREVIEW_AUTH,
    },
  });
}));

// ================= AUTHENTICATION & SESSIONS =================
const authLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 25,
  message: 'Too many authentication attempts. Please wait a few minutes.',
});

const inFlightRegistrationProofs = new Set<string>();
let memRegistrationLock: Promise<void> = Promise.resolve();

async function withMemRegistrationLock<T>(fn: () => Promise<T>): Promise<T> {
  let release!: () => void;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  const prev = memRegistrationLock;
  memRegistrationLock = prev.then(() => next, () => next);
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

const usernameCheckLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 45,
  message: 'Too many username checks. Please wait a moment.',
});

app.get('/api/auth/username-available', usernameCheckLimiter, asyncHandler(async (req, res) => {
  const raw = typeof req.query.username === 'string' ? req.query.username.trim().toLowerCase() : '';
  const cleanUsername = validateRegistrationUsername(raw);
  if (!cleanUsername) {
    return res.json({ valid: false, available: false });
  }

  if (isDatabaseConfigured()) {
    const existing = await findUserByUsernameLower(cleanUsername);
    return res.json({ valid: true, available: !existing });
  }

  const takenInDir = Array.from(serverUserDirectory.values()).some(
    (entry) => entry.username && entry.username.trim().toLowerCase() === cleanUsername
  );
  const taken = Boolean(findCredentialByIdentifier(cleanUsername) || takenInDir);
  return res.json({ valid: true, available: !taken });
}));

app.post('/api/auth/register', authLimiter, asyncHandler(async (req, res) => {
  const { emailVerificationToken } = req.body || {};
  // Validates name, username, email, password (8-128), avatar, and mandatory 18+ birthDate
  // BEFORE email proof checks, password hashing, credential creation, or user creation.
  // Birth date is validated only and is never stored in the DB or session.
  const inputCheck = validateEmailRegistrationInput(req.body);
  if (inputCheck.ok === false) {
    if (inputCheck.reason === 'age') {
      logEvent('warn', 'auth.register_age_rejected', {
        status: inputCheck.status,
        ip: getClientIp(req),
      });
    }
    return res.status(inputCheck.status).json({ error: inputCheck.error });
  }
  const { cleanName, cleanUsername, cleanEmail, cleanPassword, cleanAvatar, cleanBio } = inputCheck;

  const useDb = isDatabaseConfigured();

  // Enforce genuine server-issued single-use email verification proof bound to this normalized email.
  // In PostgreSQL mode, skip in-memory replay map because email_verifications is authoritative across instances.
  const proofCheck = verifyEmailProofToken(emailVerificationToken, cleanEmail, Date.now(), {
    skipMemoryReplayCheck: useDb,
  });
  if (proofCheck.ok === false) {
    return res.status(proofCheck.status).json({ error: proofCheck.error });
  }

  const userId = `user-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const { hash, salt } = hashPassword(cleanPassword);
  const deviceLabel = String(req.headers['user-agent'] || '').slice(0, 120) || null;

  if (useDb) {
    try {
      await registerUserAtomicTx({
        userId,
        name: cleanName,
        username: cleanUsername,
        email: cleanEmail,
        proofJti: proofCheck.jti,
        passwordHash: hash,
        passwordSalt: salt,
        avatarUrl: cleanAvatar,
        bio: cleanBio,
      });
    } catch (err: any) {
      if (err instanceof EmailVerificationProofError) {
        return res.status(403).json({ error: err.message });
      }
      if (err instanceof RegistrationConflictError) {
        return res.status(409).json({ error: err.message });
      }
      if (err?.code === '23505') {
        const constraint = String(err.constraint || '').toLowerCase();
        return res.status(409).json({
          error: constraint.includes('email')
            ? 'An account with that email address already exists.'
            : constraint.includes('username')
            ? 'That username is already taken. Please choose another.'
            : 'An account with that username or email already exists.',
        });
      }
      if (err?.code === '42P01') {
        logEvent('error', 'email_verifications_table_missing', { route: '/api/auth/register' });
        return res.status(503).json({
          error: 'Email verification service is temporarily unavailable. Please try again later.',
        });
      }
      throw err;
    }

    const { token, session } = await issueSessionTokenAsync({
      userId,
      username: cleanUsername,
      role: 'user',
      deviceLabel,
    });
    await revokeReplacedCookieSession(req, session.jti);
    setSessionCookie(req, res, token, session.expiresAt);
    logEvent('info', 'auth.register', { userId, username: cleanUsername });
    return res.status(201).json({
      success: true,
      user: {
        id: userId,
        name: cleanName,
        username: cleanUsername,
        email: cleanEmail,
        avatar: cleanAvatar,
        bio: cleanBio,
        isVerified: false,
        isPremium: false,
        isEmailVerified: true,
        role: session.role,
      },
      expiresAt: session.expiresAt,
    });
  }

  if (inFlightRegistrationProofs.has(proofCheck.jti)) {
    return res.status(409).json({
      error: 'Registration is already in progress for this email verification. Please wait a moment.',
    });
  }
  inFlightRegistrationProofs.add(proofCheck.jti);

  try {
    const memResult = await withMemRegistrationLock(async () => {
      // Re-verify proof wasn't consumed while waiting for the lock.
      const recheck = verifyEmailProofToken(emailVerificationToken, cleanEmail);
      if (recheck.ok === false) {
        return { ok: false as const, status: recheck.status, error: recheck.error };
      }

      if (findCredentialByIdentifier(cleanEmail)) {
        return {
          ok: false as const,
          status: 409,
          error: 'An account with that email address already exists.',
        };
      }
      const usernameTakenInDirectory = Array.from(serverUserDirectory.values()).some(
        (entry) => entry.username && entry.username.trim().toLowerCase() === cleanUsername
      );
      if (findCredentialByIdentifier(cleanUsername) || usernameTakenInDirectory) {
        return {
          ok: false as const,
          status: 409,
          error: 'That username is already taken. Please choose another.',
        };
      }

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
        avatar: cleanAvatar,
        bio: cleanBio,
        isVerified: false,
        isPremium: false,
      });
      // Initialize default privacy settings atomically with account creation.
      getOrCreateUserPrivacy(userId);
      markEmailProofConsumed(recheck.jti, cleanEmail, recheck.expiresAt);
      verifiedEmailOwners.set(cleanEmail, userId);

      const { token, session } = await issueSessionTokenAsync({
        userId,
        username: cleanUsername,
        role: 'user',
        deviceLabel,
      });
      await revokeReplacedCookieSession(req, session.jti);
      setSessionCookie(req, res, token, session.expiresAt);
      saveSocialDb();
      return { ok: true as const, session };
    });

    if (memResult.ok === false) {
      return res.status(memResult.status).json({ error: memResult.error });
    }

    logEvent('info', 'auth.register', { userId, username: cleanUsername });

    return res.status(201).json({
      success: true,
      user: {
        id: userId,
        name: cleanName,
        username: cleanUsername,
        email: cleanEmail,
        avatar: cleanAvatar,
        bio: cleanBio,
        isVerified: false,
        isPremium: false,
        isEmailVerified: true,
        role: memResult.session.role,
      },
      expiresAt: memResult.session.expiresAt,
    });
  } finally {
    inFlightRegistrationProofs.delete(proofCheck.jti);
  }
}));

app.post('/api/auth/login', authLimiter, asyncHandler(async (req, res) => {
  const { identifier, password } = req.body || {};
  const cleanId = typeof identifier === 'string' ? identifier.trim() : '';
  const passwordCheck = validatePasswordLength(password, {
    minLength: 1,
    maxLength: MAX_PASSWORD_LENGTH,
  });
  if (!cleanId) {
    return res.status(400).json({ error: 'Username/email and password are required.' });
  }
  if (passwordCheck.ok === false) {
    return res.status(400).json({
      error:
        typeof password === 'string' && password.length > MAX_PASSWORD_LENGTH
          ? passwordCheck.error
          : 'Username/email and password are required.',
    });
  }
  const cleanPassword = passwordCheck.password;

  const deviceLabel = String(req.headers['user-agent'] || '').slice(0, 120) || null;

  if (isDatabaseConfigured()) {
    const cred = await findAuthCredentialByIdentifier(cleanId);
    if (!cred || !verifyPassword(cleanPassword, cred.password_salt, cred.password_hash)) {
      logEvent('warn', 'auth.login_failed', { identifier: cleanId.slice(0, 64) });
      return res.status(401).json({ error: 'Invalid credentials.' });
    }
    const dir = await findUserById(cred.user_id);
    const username = dir?.username || cred.username || cred.user_id;
    const { token, session } = await issueSessionTokenAsync({
      userId: cred.user_id,
      username,
      role: cred.role,
      deviceLabel,
    });
    await revokeReplacedCookieSession(req, session.jti);
    setSessionCookie(req, res, token, session.expiresAt);
    logEvent('info', 'auth.login', { userId: cred.user_id });
    return res.json({
      success: true,
      user: {
        id: cred.user_id,
        name: dir?.name || username,
        username,
        email: cred.email || undefined,
        avatar: dir?.avatar_url || '',
        bio: dir?.bio || '',
        isVerified: Boolean(dir?.is_verified),
        isPremium: Boolean(dir?.is_premium),
        isEmailVerified: Boolean(cred.email),
        role: cred.role,
      },
      expiresAt: session.expiresAt,
    });
  }

  const cred = findCredentialByIdentifier(cleanId);
  if (!cred || !verifyPassword(cleanPassword, cred.salt, cred.passwordHash)) {
    logEvent('warn', 'auth.login_failed', { identifier: cleanId.slice(0, 64) });
    return res.status(401).json({ error: 'Invalid credentials.' });
  }

  const dir = serverUserDirectory.get(cred.userId);
  const resolvedUsername = dir?.username || cred.username;
  const { token, session } = await issueSessionTokenAsync({
    userId: cred.userId,
    username: resolvedUsername,
    role: cred.role,
    deviceLabel,
  });
  await revokeReplacedCookieSession(req, session.jti);
  setSessionCookie(req, res, token, session.expiresAt);
  saveSocialDb();
  logEvent('info', 'auth.login', { userId: cred.userId });

  res.json({
    success: true,
    user: {
      id: cred.userId,
      name: dir?.name || resolvedUsername,
      username: resolvedUsername,
      email: cred.email,
      avatar: dir?.avatar || '',
      bio: dir?.bio || '',
      isVerified: Boolean(dir?.isVerified),
      isPremium: Boolean(dir?.isPremium),
      isEmailVerified: Boolean(cred.email),
      role: cred.role,
    },
    expiresAt: session.expiresAt,
  });
}));

// Safe one-time account claiming for existing demo accounts without credentials yet.
// In production, claiming pre-existing accounts is disabled unless an owner-issued CLAIM_SECRET is provided.
app.post('/api/auth/claim', authLimiter, asyncHandler(async (req, res) => {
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
  const passwordCheck = validatePasswordLength(password, {
    minLength: MIN_PASSWORD_LENGTH,
    maxLength: MAX_PASSWORD_LENGTH,
  });
  if (!uid || passwordCheck.ok === false) {
    return res.status(400).json({
      error:
        passwordCheck.ok === false && typeof password === 'string' && password.length > MAX_PASSWORD_LENGTH
          ? passwordCheck.error
          : `Valid userId and password (${MIN_PASSWORD_LENGTH}-${MAX_PASSWORD_LENGTH} chars) are required.`,
    });
  }
  const cleanPassword = passwordCheck.password;
  const cleanEmail =
    typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && email.trim().length <= 254
      ? email.trim().toLowerCase()
      : undefined;

  const deviceLabel = String(req.headers['user-agent'] || '').slice(0, 120) || null;

  if (isDatabaseConfigured()) {
    const [userRow, existingCred, emailOwner] = await Promise.all([
      findUserById(uid),
      findAuthCredentialByUserId(uid),
      cleanEmail ? findAuthCredentialByIdentifier(cleanEmail) : Promise.resolve(null),
    ]);
    if (!userRow) {
      return res.status(404).json({ error: 'Account not found.' });
    }
    if (existingCred) {
      return res.status(409).json({ error: 'This account has already been claimed. Please sign in.' });
    }
    if (emailOwner) {
      return res.status(409).json({ error: 'That email address is already linked to another account.' });
    }
    const { hash, salt } = hashPassword(cleanPassword);
    await upsertAuthCredential({
      userId: uid,
      email: cleanEmail ?? null,
      passwordHash: hash,
      passwordSalt: salt,
      role: 'user',
      claimedAt: Date.now(),
    });
    const username = userRow.username || uid;
    const { token, session } = await issueSessionTokenAsync({
      userId: uid,
      username,
      role: 'user',
      deviceLabel,
    });
    setSessionCookie(req, res, token, session.expiresAt);
    logEvent('info', 'auth.account_claimed', { userId: uid });
    return res.json({
      success: true,
      user: {
        id: uid,
        name: userRow.name,
        username,
        email: cleanEmail,
        avatar: userRow.avatar_url || '',
        isVerified: Boolean(userRow.is_verified),
        role: 'user',
      },
      expiresAt: session.expiresAt,
    });
  }

  if (!serverUserDirectory.has(uid)) {
    return res.status(404).json({ error: 'Account not found.' });
  }
  if (authCredentialsByUserId.has(uid)) {
    return res.status(409).json({ error: 'This account has already been claimed. Please sign in.' });
  }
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
  const { token, session } = await issueSessionTokenAsync({
    userId: uid,
    username: dir.username || uid,
    role: 'user',
    deviceLabel,
  });
  setSessionCookie(req, res, token, session.expiresAt);
  saveSocialDb();
  logEvent('info', 'auth.account_claimed', { userId: uid });

  res.json({
    success: true,
    user: { id: uid, name: dir.name, username: dir.username, email: cleanEmail, avatar: dir.avatar, isVerified: dir.isVerified, role: 'user' },
    expiresAt: session.expiresAt,
  });
}));

// Dev/preview-only session issuer so preview stays immediately usable; disabled in production!
app.post('/api/auth/dev-session', authLimiter, asyncHandler(async (req, res) => {
  if (!ALLOW_PREVIEW_AUTH) {
    return res.status(403).json({ error: 'Preview sessions are disabled in production.' });
  }
  const rawUid = typeof req.body?.userId === 'string' && req.body.userId.trim() ? req.body.userId.trim() : 'user-me';
  const safeUid = rawUid.slice(0, 64).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeUid) {
    return res.status(400).json({ error: 'Invalid userId.' });
  }

  const deviceLabel = String(req.headers['user-agent'] || '').slice(0, 120) || null;

  if (isDatabaseConfigured()) {
    const existingCred = await findAuthCredentialByUserId(safeUid);
    if (existingCred) {
      return res.status(409).json({ error: 'Account requires password sign-in.' });
    }
    let userRow = await findUserById(safeUid);
    if (userRow?.telegram_id) {
      return res.status(409).json({ error: 'Account requires Telegram sign-in.' });
    }
    if (!userRow) {
      const fallbackName = safeUid === 'user-me' ? 'Alex' : 'Creator';
      const fallbackUsername = safeUid === 'user-me' ? 'alex_creator' : safeUid;
      userRow = await upsertUser({ id: safeUid, name: fallbackName, username: fallbackUsername });
    }
    const { token, session } = await issueSessionTokenAsync({
      userId: safeUid,
      username: userRow.username || safeUid,
      role: 'user',
      deviceLabel,
    });
    setSessionCookie(req, res, token, session.expiresAt);
    return res.json({
      success: true,
      user: {
        id: safeUid,
        username: userRow.username || safeUid,
        name: userRow.name || 'Alex',
        role: 'user',
      },
      expiresAt: session.expiresAt,
      previewOnly: true,
    });
  }

  // Never allow dev-session to bypass an already password-claimed or Telegram-linked account
  if (authCredentialsByUserId.has(safeUid)) {
    return res.status(409).json({ error: 'Account requires password sign-in.' });
  }
  const dir = serverUserDirectory.get(safeUid);
  if (dir?.telegramId) {
    return res.status(409).json({ error: 'Account requires Telegram sign-in.' });
  }
  const username = dir?.username || (safeUid === 'user-me' ? 'alex_creator' : safeUid);
  const { token, session } = await issueSessionTokenAsync({
    userId: safeUid,
    username,
    role: 'user',
    deviceLabel,
  });
  setSessionCookie(req, res, token, session.expiresAt);
  saveSocialDb();
  res.json({
    success: true,
    user: {
      id: safeUid,
      username,
      name: dir?.name || 'Alex',
      role: 'user',
    },
    expiresAt: session.expiresAt,
    previewOnly: true,
  });
}));

app.get('/api/auth/me', requireAuth, asyncHandler(async (req, res) => {
  const authReq = req as AuthenticatedRequest;
  const auth = authReq.auth!;
  const { refreshed, expiresAt } = await refreshSessionIfNeeded(authReq, res);
  if (isDatabaseConfigured()) {
    const [dir, cred] = await Promise.all([
      findUserById(auth.userId),
      findAuthCredentialByUserId(auth.userId),
    ]);
    return res.json({
      success: true,
      user: {
        id: auth.userId,
        username: dir?.username || auth.username,
        name: dir?.name || auth.username,
        email: cred?.email || undefined,
        avatar: dir?.avatar_url || '',
        bio: dir?.bio || '',
        isVerified: Boolean(dir?.is_verified),
        isPremium: Boolean(dir?.is_premium),
        isEmailVerified: Boolean(cred?.email),
        role: auth.role,
      },
      expiresAt,
    });
  }
  if (refreshed) {
    saveSocialDb();
  }
  const dir = serverUserDirectory.get(auth.userId);
  const cred = authCredentialsByUserId.get(auth.userId);
  res.json({
    success: true,
    user: {
      id: auth.userId,
      username: dir?.username || auth.username,
      name: dir?.name || auth.username,
      email: cred?.email,
      avatar: dir?.avatar || '',
      bio: dir?.bio || '',
      isVerified: Boolean(dir?.isVerified),
      isPremium: Boolean(dir?.isPremium),
      isEmailVerified: Boolean(cred?.email),
      role: auth.role,
    },
    expiresAt,
  });
}));

app.post('/api/auth/logout', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  await revokeSessionAsync(auth.sessionId);
  await disconnectSocketsForSession(auth.sessionId, 4401, 'Session signed out', 'Your session was signed out.');
  clearSessionCookie(req, res);
  if (!isDatabaseConfigured()) {
    saveSocialDb();
  }
  logEvent('info', 'auth.logout', { userId: auth.userId });
  res.json({ success: true });
}));

// Stage 4: Active Sessions Management
app.get('/api/auth/sessions', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  if (isDatabaseConfigured()) {
    const rows = await listActiveDbSessionsForUser(auth.userId);
    const sessions = rows.map((r) => ({
      id: r.jti,
      deviceLabel: r.device_label || 'Web Browser',
      issuedAt: new Date(r.issued_at).getTime(),
      lastSeenAt: r.last_seen_at ? new Date(r.last_seen_at).getTime() : new Date(r.issued_at).getTime(),
      expiresAt: new Date(r.expires_at).getTime(),
      isCurrent: r.jti === auth.sessionId,
    }));
    return res.json({ success: true, sessions });
  }
  const sessions = listUserSessionsMemory(auth.userId).map((s) => ({
    id: s.jti,
    deviceLabel: s.deviceLabel || 'Web Browser',
    issuedAt: s.issuedAt,
    lastSeenAt: s.lastSeenAt || s.issuedAt,
    expiresAt: s.expiresAt,
    isCurrent: s.jti === auth.sessionId,
  }));
  res.json({ success: true, sessions });
}));

app.delete('/api/auth/sessions/:sessionId', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const targetSessionId = String(req.params.sessionId || '').trim();
  if (!targetSessionId || targetSessionId.length > 128) {
    return res.status(400).json({ error: 'Invalid session ID.' });
  }
  if (isDatabaseConfigured()) {
    const rows = await listActiveDbSessionsForUser(auth.userId);
    const owned = rows.find((r) => r.jti === targetSessionId);
    if (!owned) {
      return res.status(404).json({ error: 'Session not found.' });
    }
    await revokeSessionAsync(targetSessionId);
  } else {
    const owned = listUserSessionsMemory(auth.userId).find((s) => s.jti === targetSessionId);
    if (!owned) {
      return res.status(404).json({ error: 'Session not found.' });
    }
    await revokeSessionAsync(targetSessionId);
    saveSocialDb();
  }
  await disconnectSocketsForSession(targetSessionId, 4401, 'Session revoked', 'This session was signed out.');
  if (targetSessionId === auth.sessionId) {
    clearSessionCookie(req, res);
  }
  res.json({ success: true, revokedCurrent: targetSessionId === auth.sessionId });
}));

app.post('/api/auth/sessions/revoke-others', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const revokedJtis = isDatabaseConfigured()
    ? await revokeOtherUserSessionsDb(auth.userId, auth.sessionId)
    : revokeOtherUserSessionsMemory(auth.userId, auth.sessionId);
  if (!isDatabaseConfigured()) {
    saveSocialDb();
  }
  for (const jti of revokedJtis) {
    await disconnectSocketsForSession(jti, 4401, 'Session revoked', 'Your session was signed out from another device.');
  }
  res.json({ success: true, revokedCount: revokedJtis.length });
}));

// Stage 4: Authenticated Password Change (revokes other sessions, preserves current)
app.post('/api/auth/password/change', requireAuth, authLimiter, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const { currentPassword, newPassword } = req.body || {};
  const newCheck = validatePasswordLength(newPassword);
  if (newCheck.ok === false) {
    return res.status(400).json({ error: newCheck.error });
  }
  const curCheck = validatePasswordLength(currentPassword, { minLength: 1 });
  if (curCheck.ok === false) {
    return res.status(400).json({ error: 'Current password is required.' });
  }

  if (isDatabaseConfigured()) {
    const cred = await findAuthCredentialByUserId(auth.userId);
    if (!cred) {
      return res.status(400).json({ error: 'This account does not use password sign-in.' });
    }
    if (!verifyPassword(curCheck.password, cred.password_salt, cred.password_hash)) {
      return res.status(403).json({ error: 'Current password is incorrect.' });
    }
    if (verifyPassword(newCheck.password, cred.password_salt, cred.password_hash)) {
      return res.status(400).json({ error: 'New password must be different from your current password.' });
    }
    const { hash, salt } = hashPassword(newCheck.password);
    await updateAuthCredentialPasswordDb({ userId: auth.userId, passwordHash: hash, passwordSalt: salt });
    const revokedJtis = await revokeOtherUserSessionsDb(auth.userId, auth.sessionId);
    for (const jti of revokedJtis) {
      await disconnectSocketsForSession(jti, 4401, 'Password changed', 'Your password was changed. Please sign in again.');
    }
    logEvent('info', 'auth.password_changed', { userId: auth.userId, revokedOthers: revokedJtis.length });
    return res.json({ success: true, revokedOtherSessions: revokedJtis.length });
  }

  const cred = authCredentialsByUserId.get(auth.userId);
  if (!cred) {
    return res.status(400).json({ error: 'This account does not use password sign-in.' });
  }
  if (!verifyPassword(curCheck.password, cred.salt, cred.passwordHash)) {
    return res.status(403).json({ error: 'Current password is incorrect.' });
  }
  if (verifyPassword(newCheck.password, cred.salt, cred.passwordHash)) {
    return res.status(400).json({ error: 'New password must be different from your current password.' });
  }
  const { hash, salt } = hashPassword(newCheck.password);
  cred.passwordHash = hash;
  cred.salt = salt;
  const revokedJtis = revokeOtherUserSessionsMemory(auth.userId, auth.sessionId);
  saveSocialDb();
  for (const jti of revokedJtis) {
    await disconnectSocketsForSession(jti, 4401, 'Password changed', 'Your password was changed. Please sign in again.');
  }
  logEvent('info', 'auth.password_changed', { userId: auth.userId, revokedOthers: revokedJtis.length });
  res.json({ success: true, revokedOtherSessions: revokedJtis.length });
}));

// Stage 4: Purpose-Isolated Password Reset via Email OTP Proof Token
app.post('/api/auth/password/reset', authLimiter, asyncHandler(async (req, res) => {
  const { email, resetToken, newPassword } = req.body || {};
  const cleanEmail = normalizeAndValidateEmail(email);
  if (!cleanEmail) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }
  const pwCheck = validatePasswordLength(newPassword);
  if (pwCheck.ok === false) {
    return res.status(400).json({ error: pwCheck.error });
  }
  const proofCheck = verifyEmailProofToken(resetToken, cleanEmail, Date.now(), {
    skipMemoryReplayCheck: isDatabaseConfigured(),
    expectedPurpose: 'password_reset',
  });
  if (proofCheck.ok === false) {
    return res.status(proofCheck.status).json({ error: proofCheck.error });
  }

  const { hash, salt } = hashPassword(pwCheck.password);
  if (isDatabaseConfigured()) {
    try {
      const result = await resetPasswordWithProofAtomicTx({
        email: cleanEmail,
        proofJti: proofCheck.jti,
        passwordHash: hash,
        passwordSalt: salt,
      });
      for (const jti of result.revokedJtis) {
        await disconnectSocketsForSession(jti, 4401, 'Password reset', 'Your password was reset. Please sign in again.');
      }
      logEvent('info', 'auth.password_reset', { userId: result.userId, revokedSessions: result.revokedJtis.length });
      return res.json({ success: true, message: 'Password updated. Please sign in with your new password.' });
    } catch (err: any) {
      if (err instanceof EmailVerificationProofError) {
        return res.status(403).json({ error: err.message });
      }
      if (isSchemaUpgradeRequiredError(err)) {
        return res.status(503).json({
          error: 'Password reset requires database migration 006.',
          code: 'schema_upgrade_required',
        });
      }
      throw err;
    }
  }

  const cred = findCredentialByIdentifier(cleanEmail);
  if (!cred) {
    return res.status(403).json({ error: 'Invalid password reset verification.' });
  }
  cred.passwordHash = hash;
  cred.salt = salt;
  markEmailProofConsumed(proofCheck.jti, cleanEmail, proofCheck.expiresAt);
  const revokedJtis = revokeAllUserSessionsMemory(cred.userId);
  saveSocialDb();
  for (const jti of revokedJtis) {
    await disconnectSocketsForSession(jti, 4401, 'Password reset', 'Your password was reset. Please sign in again.');
  }
  logEvent('info', 'auth.password_reset', { userId: cred.userId, revokedSessions: revokedJtis.length });
  res.json({ success: true, message: 'Password updated. Please sign in with your new password.' });
}));

// Stage 4: Permanent Account Deletion (password reauth + owner/catalog media 409 guard)
app.post('/api/auth/delete-account', requireAuth, authLimiter, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const uid = auth.userId;
  const { password } = req.body || {};

  // Block deletion of configured platform owner account
  const configuredAdminId = getConfiguredAdminUserId();
  if (configuredAdminId && configuredAdminId === uid) {
    return res.status(409).json({
      error: 'The platform owner account cannot be deleted from inside the app.',
    });
  }

  if (isDatabaseConfigured()) {
    const cred = await findAuthCredentialByUserId(uid);
    if (cred) {
      const pwCheck = validatePasswordLength(password, { minLength: 1 });
      if (pwCheck.ok === false) {
        return res.status(400).json({ error: 'Please enter your current password to delete your account.' });
      }
      if (!verifyPassword(pwCheck.password, cred.password_salt, cred.password_hash)) {
        return res.status(403).json({ error: 'Current password is incorrect.' });
      }
    }
    const ownership = await checkUserOwnsProtectedCatalogDb(uid);
    if (ownership.ownsSeries || ownership.ownsCatalogMedia) {
      return res.status(409).json({
        error: 'This account owns published catalog series or media and cannot be deleted yet. Transfer or remove catalog items first.',
      });
    }
    const result = await deleteUserAccountAtomicTx(uid);
    for (const jti of result.revokedJtis) {
      await disconnectSocketsForSession(jti, 4401, 'Account deleted', 'This account has been deleted.');
    }
    clearSessionCookie(req, res);
    logEvent('info', 'auth.account_deleted', { userId: uid, deleted: result.deleted });
    return res.json({ success: true, deleted: result.deleted });
  }

  const cred = authCredentialsByUserId.get(uid);
  if (cred) {
    const pwCheck = validatePasswordLength(password, { minLength: 1 });
    if (pwCheck.ok === false) {
      return res.status(400).json({ error: 'Please enter your current password to delete your account.' });
    }
    if (!verifyPassword(pwCheck.password, cred.salt, cred.passwordHash)) {
      return res.status(403).json({ error: 'Current password is incorrect.' });
    }
  }

  const revokedJtis = revokeAllUserSessionsMemory(uid);
  authCredentialsByUserId.delete(uid);
  serverUserDirectory.delete(uid);
  serverUsersPrivacy.delete(uid);
  serverUserReadingStreaks.delete(uid);
  serverNotificationsByUser.delete(uid);
  serverUserAchievements.delete(uid);
  serverWebtoonSubs.delete(uid);
  serverWebtoonLikes.delete(uid);
  serverWebtoonRatings.delete(uid);
  serverReadingProgress.delete(uid);
  serverPostBookmarks.delete(uid);
  serverPostReposts.delete(uid);
  serverProfileViews.delete(uid);
  dailyRewardByUser.delete(uid);
  storeHeartsByUser.delete(uid);
  telegramVerifiedAtByUser.delete(uid);
  for (const [postId, post] of serverPosts.entries()) {
    if (post.authorId === uid) {
      serverPosts.delete(postId);
      serverPostReactions.delete(postId);
      serverPostPollVotes.delete(postId);
    }
  }
  saveSocialDb();
  for (const jti of revokedJtis) {
    await disconnectSocketsForSession(jti, 4401, 'Account deleted', 'This account has been deleted.');
  }
  clearSessionCookie(req, res);
  logEvent('info', 'auth.account_deleted', { userId: uid, mode: 'json_fallback' });
  res.json({ success: true, deleted: true });
}));

const SUPPORTED_TELEGRAM_LANGS = new Set([
  'en',
  'es',
  'fr',
  'de',
  'ja',
  'ko',
  'zh',
  'ar',
  'ru',
  'pt',
  'it',
  'am',
]);

function normalizeSupportedLanguage(rawCode?: string): string | undefined {
  if (!rawCode) return undefined;
  const base = rawCode.trim().toLowerCase().split(/[-_]/)[0];
  return SUPPORTED_TELEGRAM_LANGS.has(base) ? base : undefined;
}

const telegramAuthLocks = new Map<string, Promise<unknown>>();
async function withTelegramAuthLock<T>(telegramId: string, fn: () => Promise<T>): Promise<T> {
  const prior = telegramAuthLocks.get(telegramId) ?? Promise.resolve();
  const run = prior.catch(() => undefined).then(fn);
  telegramAuthLocks.set(telegramId, run);
  try {
    return await run;
  } finally {
    if (telegramAuthLocks.get(telegramId) === run) {
      telegramAuthLocks.delete(telegramId);
    }
  }
}

function findUserByTelegramIdMem(telegramId: string) {
  for (const entry of serverUserDirectory.values()) {
    if (entry.telegramId && entry.telegramId === telegramId) {
      return entry;
    }
  }
  return null;
}

function isUsernameTakenMem(candidate: string): boolean {
  const clean = candidate.trim().toLowerCase();
  for (const entry of serverUserDirectory.values()) {
    if (entry.username && entry.username.trim().toLowerCase() === clean) {
      return true;
    }
  }
  return Boolean(findCredentialByIdentifier(clean));
}

app.post('/api/auth/telegram', authLimiter, asyncHandler(async (req, res) => {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
  if (!botToken || botToken === 'MY_TELEGRAM_BOT_TOKEN') {
    return res.status(503).json({
      error: 'Telegram authentication is not configured on this server.',
    });
  }

  const { initData, birthDate, name, username } = req.body || {};
  const verified = verifyTelegramInitData(initData, botToken);
  if (verified.ok === false) {
    logEvent('warn', 'auth.telegram_failed', {
      reason: verified.code,
      ip: getClientIp(req),
    });
    return res.status(verified.status).json({ error: verified.error });
  }

  const tgData = verified.data;
  const customName = sanitizeRegistrationName(name);
  const usernameCheck = validateTelegramUsernameInput(username);
  if (usernameCheck.ok === false) {
    return res.status(usernameCheck.status).json({ error: usernameCheck.error });
  }
  const requestedUsername = usernameCheck.username;

  const photoCheck = validateTelegramAvatarInput(tgData.photoUrl);
  if (photoCheck.ok === false) {
    return res.status(photoCheck.status).json({ error: photoCheck.error });
  }
  const safeTelegramPhotoUrl = photoCheck.avatar || undefined;

  const deviceLabel = String(req.headers['user-agent'] || '').slice(0, 120) || null;

  await withTelegramAuthLock(tgData.telegramId, async () => {
    if (isDatabaseConfigured()) {
      const existingUser = await updateExistingTelegramUserTx({
        telegramId: tgData.telegramId,
        telegramUsername: tgData.telegramUsername,
        photoUrl: safeTelegramPhotoUrl,
        isPremium: tgData.isPremium,
      });

      if (existingUser) {
        const cred = await findAuthCredentialByUserId(existingUser.id);
        const role = cred?.role === 'admin' ? 'admin' : 'user';
        const { token, session } = await issueSessionTokenAsync({
          userId: existingUser.id,
          username: existingUser.username,
          role,
          deviceLabel,
        });
        await revokeReplacedCookieSession(req, session.jti);
        setSessionCookie(req, res, token, session.expiresAt);
        logEvent('info', 'auth.telegram_login', {
          userId: existingUser.id,
          hashPrefix: tgData.hashPrefix,
        });
        return res.json({
          success: true,
          user: {
            id: existingUser.id,
            name: existingUser.name,
            username: existingUser.username,
            email: cred?.email || undefined,
            avatar: existingUser.avatar_url || '',
            bio: existingUser.bio || '',
            isVerified: Boolean(existingUser.is_verified),
            isPremium: Boolean(existingUser.is_premium),
            role,
          },
          expiresAt: session.expiresAt,
          isNewAccount: false,
        });
      }

      if (
        birthDate === undefined ||
        birthDate === null ||
        (typeof birthDate === 'string' && !birthDate.trim())
      ) {
        return res.json({
          success: false,
          requiresRegistration: true,
          requiresAgeVerification: true,
          telegramProfile: {
            firstName: tgData.firstName,
            lastName: tgData.lastName,
            suggestedName: tgData.displayName,
            suggestedUsername: sanitizeUsernameBase(
              tgData.telegramUsername,
              tgData.firstName,
              tgData.telegramId
            ),
            avatar: tgData.photoUrl,
            languageCode: tgData.languageCode,
          },
        });
      }

      const ageCheck = parseAdultBirthDate(birthDate);
      if (ageCheck.ok === false) {
        logEvent('warn', 'auth.telegram_age_rejected', {
          status: ageCheck.status,
          ip: getClientIp(req),
        });
        return res.status(ageCheck.status).json({ error: ageCheck.error });
      }

      const userId = `user-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const finalName = customName || tgData.displayName;
      const usernameCandidates = generateUniqueUsernameCandidates(
        tgData.telegramUsername,
        tgData.firstName,
        tgData.telegramId
      );
      const preferredLanguage = normalizeSupportedLanguage(tgData.languageCode);

      try {
        const provisioned = await provisionTelegramUserTx({
          userId,
          telegramId: tgData.telegramId,
          telegramUsername: tgData.telegramUsername,
          name: finalName,
          requestedUsername,
          usernameCandidates,
          avatarUrl: safeTelegramPhotoUrl || '',
          bio: 'Creator & story reader.',
          isPremium: tgData.isPremium,
          preferredLanguage,
        });

        const provisionedUser = provisioned.user;
        const cred = provisioned.isNewAccount
          ? null
          : await findAuthCredentialByUserId(provisionedUser.id);
        const role = cred?.role === 'admin' ? 'admin' : 'user';
        const { token, session } = await issueSessionTokenAsync({
          userId: provisionedUser.id,
          username: provisionedUser.username,
          role,
          deviceLabel,
        });
        await revokeReplacedCookieSession(req, session.jti);
        setSessionCookie(req, res, token, session.expiresAt);
        logEvent(
          'info',
          provisioned.isNewAccount ? 'auth.telegram_register' : 'auth.telegram_login',
          {
            userId: provisionedUser.id,
            username: provisionedUser.username,
            hashPrefix: tgData.hashPrefix,
          }
        );
        return res.status(provisioned.isNewAccount ? 201 : 200).json({
          success: true,
          user: {
            id: provisionedUser.id,
            name: provisionedUser.name,
            username: provisionedUser.username,
            email: cred?.email || undefined,
            avatar: provisionedUser.avatar_url || '',
            bio: provisionedUser.bio || '',
            isVerified: Boolean(provisionedUser.is_verified),
            isPremium: Boolean(provisionedUser.is_premium),
            isEmailVerified: Boolean(cred?.email),
            role,
          },
          expiresAt: session.expiresAt,
          isNewAccount: provisioned.isNewAccount,
        });
      } catch (err: any) {
        if (err instanceof TelegramUsernameConflictError || err?.code === '23505') {
          return res.status(409).json({
            error: 'That username is already taken. Please choose another.',
          });
        }
        throw err;
      }
    }

    // JSON fallback mode
    const existingDir = findUserByTelegramIdMem(tgData.telegramId);
    if (existingDir) {
      if (tgData.telegramUsername) {
        existingDir.telegramUsername = tgData.telegramUsername;
      }
      const checkedMemAvatar = assertSafeAvatarForWrite(safeTelegramPhotoUrl);
      if (!existingDir.avatar && checkedMemAvatar) {
        existingDir.avatar = checkedMemAvatar;
      }
      if (tgData.isPremium) {
        existingDir.isPremium = true;
      }
      getOrCreateUserPrivacy(existingDir.id);
      const cred = authCredentialsByUserId.get(existingDir.id);
      const role = cred?.role || 'user';
      const { token, session } = await issueSessionTokenAsync({
        userId: existingDir.id,
        username: existingDir.username,
        role,
        deviceLabel,
      });
      await revokeReplacedCookieSession(req, session.jti);
      setSessionCookie(req, res, token, session.expiresAt);
      saveSocialDb();
      logEvent('info', 'auth.telegram_login', {
        userId: existingDir.id,
        hashPrefix: tgData.hashPrefix,
      });
      return res.json({
        success: true,
        user: {
          id: existingDir.id,
          name: existingDir.name,
          username: existingDir.username,
          email: cred?.email,
          avatar: existingDir.avatar || '',
          bio: existingDir.bio || '',
          isVerified: Boolean(existingDir.isVerified),
          isPremium: Boolean(existingDir.isPremium),
          isEmailVerified: Boolean(cred?.email),
          role,
        },
        expiresAt: session.expiresAt,
        isNewAccount: false,
      });
    }

    if (
      birthDate === undefined ||
      birthDate === null ||
      (typeof birthDate === 'string' && !birthDate.trim())
    ) {
      return res.json({
        success: false,
        requiresRegistration: true,
        requiresAgeVerification: true,
        telegramProfile: {
          firstName: tgData.firstName,
          lastName: tgData.lastName,
          suggestedName: tgData.displayName,
          suggestedUsername: sanitizeUsernameBase(
            tgData.telegramUsername,
            tgData.firstName,
            tgData.telegramId
          ),
          avatar: tgData.photoUrl,
          languageCode: tgData.languageCode,
        },
      });
    }

    const ageCheck = parseAdultBirthDate(birthDate);
    if (ageCheck.ok === false) {
      logEvent('warn', 'auth.telegram_age_rejected', {
        status: ageCheck.status,
        ip: getClientIp(req),
      });
      return res.status(ageCheck.status).json({ error: ageCheck.error });
    }

    let chosenUsername = '';
    if (requestedUsername) {
      if (isUsernameTakenMem(requestedUsername)) {
        return res.status(409).json({
          error: 'That username is already taken. Please choose another.',
        });
      }
      chosenUsername = requestedUsername;
    } else {
      const candidates = generateUniqueUsernameCandidates(
        tgData.telegramUsername,
        tgData.firstName,
        tgData.telegramId
      );
      for (const candidate of candidates) {
        if (!isUsernameTakenMem(candidate)) {
          chosenUsername = candidate;
          break;
        }
      }
      if (!chosenUsername) {
        chosenUsername = `tg_${tgData.telegramId.slice(-8)}_${crypto.randomBytes(3).toString('hex')}`;
      }
    }

    const userId = `user-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const finalName = customName || tgData.displayName;
    const safeNewTelegramAvatar = assertSafeAvatarForWrite(safeTelegramPhotoUrl);
    serverUserDirectory.set(userId, {
      id: userId,
      name: finalName,
      username: chosenUsername,
      avatar: safeNewTelegramAvatar,
      bio: 'Creator & story reader.',
      isVerified: false,
      isPremium: tgData.isPremium,
      telegramId: tgData.telegramId,
      telegramUsername: tgData.telegramUsername,
    });
    const priv = getOrCreateUserPrivacy(userId);
    const preferredLanguage = normalizeSupportedLanguage(tgData.languageCode);
    if (preferredLanguage) {
      priv.preferredLanguage = preferredLanguage;
    }
    const { token, session } = await issueSessionTokenAsync({
      userId,
      username: chosenUsername,
      role: 'user',
      deviceLabel,
    });
    await revokeReplacedCookieSession(req, session.jti);
    setSessionCookie(req, res, token, session.expiresAt);
    saveSocialDb();
    logEvent('info', 'auth.telegram_register', {
      userId,
      username: chosenUsername,
      hashPrefix: tgData.hashPrefix,
    });

    return res.status(201).json({
      success: true,
      user: {
        id: userId,
        name: finalName,
        username: chosenUsername,
        avatar: safeNewTelegramAvatar,
        bio: 'Creator & story reader.',
        isVerified: false,
        isPremium: tgData.isPremium,
        isEmailVerified: false,
        role: session.role,
      },
      expiresAt: session.expiresAt,
      isNewAccount: true,
    });
  });
}));

// ================= MEDIA STORAGE POLICY ENDPOINTS =================
app.get('/api/media/config', (_req, res) => {
  res.json({ success: true, storage: getMediaStorageConfig() });
});

app.post(
  '/api/media/upload-policy',
  requireAuth,
  asyncHandler(async (req, res) => {
    const auth = (req as AuthenticatedRequest).auth!;
    const purpose =
      typeof req.body?.purpose === 'string' ? req.body.purpose.trim().toLowerCase() : 'upload';
    const adminOnlyPurposes = new Set([
      'chapter_panel',
      'chapter_image',
      'webtoon_cover',
      'webtoon_banner',
      'chapter_thumbnail',
    ]);
    if (adminOnlyPurposes.has(purpose)) {
      const allowed = await isLiveOwnerAdmin(auth);
      if (!allowed) {
        return res.status(403).json({
          error: 'Forbidden: only the authorized administrator may upload webtoon catalog media.',
        });
      }
    }
    const check = validateUploadMetadata(req.body || {});
    if (check.ok === false) {
      return res.status(400).json({ error: (check as { ok: false; error: string }).error });
    }
    const cfg = getMediaStorageConfig();
    const objectKey = buildObjectStorageKey({
      visibility: check.visibility,
      ownerId: auth.userId,
      mimeType: check.mimeType,
      purpose,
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
        ? 'Ready for configured media storage provider.'
        : 'Object storage bucket not configured yet. Configure ImageKit or STORAGE_PROVIDER/STORAGE_BUCKET to enable uploads.',
    });
  })
);

app.get(
  '/api/media/imagekit/verify',
  requireAuth,
  requireAdmin,
  imagekitVerifyLimiter,
  asyncHandler(async (_req, res) => {
    const verification = await verifyImageKitCredentials();
    return res.status(verification.verified ? 200 : verification.configured ? 502 : 503).json({
      success: verification.verified,
      ...verification,
    });
  })
);

// Legacy unscoped upload endpoint disabled in Stage 3B to prevent untracked ImageKit uploads.
app.post('/api/media/imagekit/chapter-panel', requireAuth, requireAdmin, (_req, res) => {
  return res.status(410).json({
    error:
      'Legacy unscoped upload endpoint has been disabled. Use POST /api/admin/webtoons/:seriesId/chapters/:chapterId/panels instead.',
  });
});

registerWebtoonCatalogRoutes({
  app,
  requireAuth,
  requireOwnerAdmin,
  parseSingleImageUpload: parseSingleChapterPanelUpload,
  adminWriteLimiter: adminCatalogWriteLimiter,
  adminUploadLimiter: chapterPanelUploadLimiter,
  adminStatusLimiter: adminStudioStatusLimiter,
  asyncHandler,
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
  textSize?: 'small' | 'default' | 'large' | 'xlarge';
  notificationPrefs?: Record<string, boolean>;
  mediaPrefs?: {
    imageQuality?: 'auto' | 'high' | 'data_saver';
    storyAudioDefault?: 'muted' | 'unmuted' | 'remember';
    videoAutoplay?: 'always' | 'wifi' | 'never';
  };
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
  {
    id: string;
    name: string;
    username: string;
    avatar: string;
    bio?: string;
    isVerified?: boolean;
    isPremium?: boolean;
    telegramId?: string;
    telegramUsername?: string;
  }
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

// Track live WebSocket connections per userId and per session jti for strict auth lifecycle & presence
const onlineUserSockets = new Map<string, Set<WebSocket>>();
const socketUserIds = new Map<WebSocket, string>();
const socketSessions = new Map<WebSocket, { jti: string; userId: string; token: string; expiresAt: number }>();
const socketsBySessionJti = new Map<string, Set<WebSocket>>();
const wsAuthSessions = new WeakMap<http.IncomingMessage, { session: AuthSession; token: string }>();

function registerAuthenticatedSocket(ws: WebSocket, session: AuthSession, token: string): void {
  socketUserIds.set(ws, session.userId);
  socketSessions.set(ws, {
    jti: session.jti,
    userId: session.userId,
    token,
    expiresAt: session.expiresAt,
  });
  if (!onlineUserSockets.has(session.userId)) {
    onlineUserSockets.set(session.userId, new Set());
  }
  onlineUserSockets.get(session.userId)!.add(ws);
  if (!socketsBySessionJti.has(session.jti)) {
    socketsBySessionJti.set(session.jti, new Set());
  }
  socketsBySessionJti.get(session.jti)!.add(ws);
}

function unregisterAuthenticatedSocket(ws: WebSocket): { uid: string | null; becameOffline: boolean } {
  const uid = socketUserIds.get(ws) || socketSessions.get(ws)?.userId || null;
  const meta = socketSessions.get(ws);
  socketUserIds.delete(ws);
  socketSessions.delete(ws);
  if (meta) {
    const jtiSet = socketsBySessionJti.get(meta.jti);
    if (jtiSet) {
      jtiSet.delete(ws);
      if (jtiSet.size === 0) {
        socketsBySessionJti.delete(meta.jti);
      }
    }
  }
  let becameOffline = false;
  if (uid) {
    const set = onlineUserSockets.get(uid);
    if (set) {
      set.delete(ws);
      if (set.size === 0) {
        onlineUserSockets.delete(uid);
        becameOffline = true;
      }
    }
  }
  return { uid, becameOffline };
}

async function broadcastCurrentPresence(): Promise<void> {
  const onlineUserIds = isDatabaseConfigured()
    ? await getVisibleOnlineUserIdsAsync()
    : getVisibleOnlineUserIds();
  broadcastSocialEvent({
    type: 'dm:presence',
    onlineUserIds,
  });
}

async function disconnectSocketsForSession(
  jti: string,
  code = 4401,
  reason = 'Session revoked',
  message = 'Your session was signed out or expired.'
): Promise<number> {
  const set = socketsBySessionJti.get(jti);
  if (!set || set.size === 0) return 0;
  const targets = Array.from(set);
  let disconnected = 0;
  let anyOffline = false;
  for (const ws of targets) {
    const { becameOffline } = unregisterAuthenticatedSocket(ws);
    if (becameOffline) anyOffline = true;
    disconnected++;
    try {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'auth:revoked', code: 'session_revoked', error: message }));
      }
    } catch {
      // Ignore send errors on closing socket
    }
    try {
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close(code, reason);
      }
    } catch {
      // Ignore close errors
    }
  }
  if (anyOffline) {
    await broadcastCurrentPresence().catch(() => {});
  }
  return disconnected;
}

async function revokeReplacedCookieSession(
  req: express.Request,
  newSessionJti: string
): Promise<void> {
  try {
    const existingCookie = extractSessionCookie(req);
    if (!existingCookie) return;
    const existingSession = await verifySessionTokenAsync(existingCookie);
    if (!existingSession || existingSession.jti === newSessionJti) return;
    await revokeSessionAsync(existingSession.jti);
    await disconnectSocketsForSession(
      existingSession.jti,
      4401,
      'Account switched',
      'Your session was replaced by another sign-in.'
    );
    logEvent('info', 'auth.session_replaced', {
      previousUserId: existingSession.userId,
      previousSessionId: existingSession.jti,
    });
  } catch {
    // Non-fatal: new session issuance proceeds safely
  }
}

function isUserVisiblyOnline(userId: string): boolean {
  const priv = getOrCreateUserPrivacy(userId);
  if (!priv.showActivityStatus) return false;
  const sockets = onlineUserSockets.get(userId);
  return Boolean(sockets && sockets.size > 0);
}

async function getVisibleOnlineUserIdsAsync(): Promise<string[]> {
  const candidateIds: string[] = [];
  for (const [uid, sockets] of onlineUserSockets.entries()) {
    if (sockets.size > 0) candidateIds.push(uid);
  }
  if (candidateIds.length === 0) return [];
  if (!isDatabaseConfigured()) {
    return candidateIds.filter((uid) => getOrCreateUserPrivacy(uid).showActivityStatus);
  }
  const privMap = await getUserPrivacyMap(candidateIds);
  return candidateIds.filter((uid) => privMap.get(uid)?.showActivityStatus !== false);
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
  const now = Date.now();
  wss.clients.forEach((client) => {
    if (client.readyState !== WebSocket.OPEN) return;
    const uid = socketUserIds.get(client);
    const meta = socketSessions.get(client);
    if (!uid || !meta || now > meta.expiresAt) return;
    if (targetUserIds && targetUserIds.length > 0 && !targetUserIds.includes(uid)) return;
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
const serverReports: any[] = [];
const storyReportedByUser = new Map<string, Set<string>>();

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
  if (isDatabaseConfigured()) return;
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
      emailVerificationState: serializeEmailVerificationState(),
      dailyRewardByUser: Array.from(dailyRewardByUser.entries()),
      storeHeartsByUser: Array.from(storeHeartsByUser.entries()),
      telegramVerifiedAtByUser: Array.from(telegramVerifiedAtByUser.entries()),
      notificationsByUser: Array.from(serverNotificationsByUser.entries()),
      posts: Array.from(serverPosts.entries()),
      postReactions: Array.from(serverPostReactions.entries()).map(([k, m]) => [k, Array.from(m.entries())]),
      postComments: Array.from(serverPostComments.entries()),
      postCommentLikes: Array.from(serverPostCommentLikes.entries()).map(([k, s]) => [k, Array.from(s)]),
      postBookmarks: Array.from(serverPostBookmarks.entries()).map(([k, s]) => [k, Array.from(s)]),
      postReposts: Array.from(serverPostReposts.entries()).map(([k, s]) => [k, Array.from(s)]),
      postPollVotes: Array.from(serverPostPollVotes.entries()).map(([k, m]) => [k, Array.from(m.entries())]),
      webtoonSubs: Array.from(serverWebtoonSubs.entries()).map(([k, s]) => [k, Array.from(s)]),
      webtoonLikes: Array.from(serverWebtoonLikes.entries()).map(([k, s]) => [k, Array.from(s)]),
      webtoonRatings: Array.from(serverWebtoonRatings.entries()).map(([k, m]) => [k, Array.from(m.entries())]),
      readingProgress: Array.from(serverReadingProgress.entries()).map(([k, m]) => [k, Array.from(m.entries())]),
      episodeComments: Array.from(serverEpisodeComments.entries()),
      episodeCommentLikes: Array.from(serverEpisodeCommentLikes.entries()).map(([k, s]) => [k, Array.from(s)]),
      userAchievements: Array.from(serverUserAchievements.entries()),
    };
    const tmpFile = `${SOCIAL_DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmpFile, SOCIAL_DB_FILE);
  } catch (err) {
    console.error('[SocialDB] Failed saving social DB:', err);
  }
}

function loadSocialDb() {
  if (isDatabaseConfigured()) return;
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
    loadEmailVerificationState(parsed.emailVerificationState);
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
    if (Array.isArray(parsed.notificationsByUser)) {
      for (const [uid, list] of parsed.notificationsByUser) {
        if (uid && Array.isArray(list)) serverNotificationsByUser.set(String(uid), list);
      }
    }
    if (Array.isArray(parsed.posts)) {
      for (const [id, p] of parsed.posts) {
        if (id && p) serverPosts.set(String(id), p);
      }
    }
    if (Array.isArray(parsed.postReactions)) {
      for (const [id, entries] of parsed.postReactions) {
        if (id && Array.isArray(entries)) serverPostReactions.set(String(id), new Map(entries));
      }
    }
    if (Array.isArray(parsed.postComments)) {
      for (const [id, list] of parsed.postComments) {
        if (id && Array.isArray(list)) serverPostComments.set(String(id), list);
      }
    }
    if (Array.isArray(parsed.postCommentLikes)) {
      for (const [id, list] of parsed.postCommentLikes) {
        if (id && Array.isArray(list)) serverPostCommentLikes.set(String(id), new Set(list));
      }
    }
    if (Array.isArray(parsed.postBookmarks)) {
      for (const [id, list] of parsed.postBookmarks) {
        if (id && Array.isArray(list)) serverPostBookmarks.set(String(id), new Set(list));
      }
    }
    if (Array.isArray(parsed.postReposts)) {
      for (const [id, list] of parsed.postReposts) {
        if (id && Array.isArray(list)) serverPostReposts.set(String(id), new Set(list));
      }
    }
    if (Array.isArray(parsed.postPollVotes)) {
      for (const [id, entries] of parsed.postPollVotes) {
        if (id && Array.isArray(entries)) serverPostPollVotes.set(String(id), new Map(entries));
      }
    }
    if (Array.isArray(parsed.webtoonSubs)) {
      for (const [id, list] of parsed.webtoonSubs) {
        if (id && Array.isArray(list)) serverWebtoonSubs.set(String(id), new Set(list));
      }
    }
    if (Array.isArray(parsed.webtoonLikes)) {
      for (const [id, list] of parsed.webtoonLikes) {
        if (id && Array.isArray(list)) serverWebtoonLikes.set(String(id), new Set(list));
      }
    }
    if (Array.isArray(parsed.webtoonRatings)) {
      for (const [id, entries] of parsed.webtoonRatings) {
        if (id && Array.isArray(entries)) serverWebtoonRatings.set(String(id), new Map(entries));
      }
    }
    if (Array.isArray(parsed.readingProgress)) {
      for (const [id, entries] of parsed.readingProgress) {
        if (id && Array.isArray(entries)) serverReadingProgress.set(String(id), new Map(entries));
      }
    }
    if (Array.isArray(parsed.episodeComments)) {
      for (const [id, list] of parsed.episodeComments) {
        if (id && Array.isArray(list)) serverEpisodeComments.set(String(id), list);
      }
    }
    if (Array.isArray(parsed.episodeCommentLikes)) {
      for (const [id, list] of parsed.episodeCommentLikes) {
        if (id && Array.isArray(list)) serverEpisodeCommentLikes.set(String(id), new Set(list));
      }
    }
    if (Array.isArray(parsed.userAchievements)) {
      for (const [id, entry] of parsed.userAchievements) {
        if (id && entry) serverUserAchievements.set(String(id), entry);
      }
    }
  } catch (err) {
    console.error('[SocialDB] Failed loading social DB, continuing with defaults:', err);
  }
}

// Stage 5 JSON Fallback Stores (initialized before loadSocialDb() runs)
const serverNotificationsByUser = new Map<string, any[]>();
const serverPosts = new Map<string, any>();
const serverPostReactions = new Map<string, Map<string, string>>();
const serverPostComments = new Map<string, any[]>();
const serverPostCommentLikes = new Map<string, Set<string>>();
const serverPostBookmarks = new Map<string, Set<string>>();
const serverPostReposts = new Map<string, Set<string>>();
const serverPostPollVotes = new Map<string, Map<string, string>>();
const serverWebtoonSubs = new Map<string, Set<string>>();
const serverWebtoonLikes = new Map<string, Set<string>>();
const serverWebtoonRatings = new Map<string, Map<string, number>>();
const serverReadingProgress = new Map<string, Map<string, any>>();
const serverEpisodeComments = new Map<string, any[]>();
const serverEpisodeCommentLikes = new Map<string, Set<string>>();
const serverUserAchievements = new Map<string, { unlocked: Record<string, number>; pinned: string[] }>();

if (!isDatabaseConfigured()) {
  loadSocialDb();
} else {
  // Never rely on or leak hardcoded demo seed data when connected to PostgreSQL
  serverUserDirectory.clear();
  serverUsersPrivacy.clear();
  serverConversations.length = 0;
}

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

if (isDatabaseConfigured()) {
  serverStories.length = 0;
  serverHighlights.length = 0;
}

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

async function formatConversationsForViewerPg(
  rawConvs: any[],
  viewerId: string,
  viewerPriv: ServerUserPrivacy
): Promise<any[]> {
  if (rawConvs.length === 0) return [];
  const relatedIds = new Set<string>();
  for (const conv of rawConvs) {
    for (const p of conv.participants || []) {
      if (p?.id) relatedIds.add(String(p.id));
    }
  }
  const privMap = await getUserPrivacyMap(Array.from(relatedIds));

  return rawConvs.map((conv) => {
    const memberIds: string[] = Array.isArray(conv.memberIds) ? conv.memberIds : [];
    const rawParticipants = Array.isArray(conv.participants) ? conv.participants : [];
    const partner = rawParticipants[0];
    const partnerId = partner?.id ? String(partner.id) : undefined;
    const isBlockedByMe = partnerId ? viewerPriv.blockedUserIds.includes(partnerId) : false;
    const partnerPriv = partnerId ? privMap.get(partnerId) : undefined;
    const isBlockedByThem = partnerPriv ? partnerPriv.blockedUserIds.includes(viewerId) : false;

    const updatedParticipants = rawParticipants.map((p: any) => {
      const pid = String(p.id);
      const pPriv = privMap.get(pid);
      const sockets = onlineUserSockets.get(pid);
      const visiblyOnline = Boolean(sockets && sockets.size > 0) && pPriv?.showActivityStatus !== false;
      return {
        ...p,
        isOnline: !isBlockedByMe && !isBlockedByThem ? visiblyOnline : false,
      };
    });

    const viewerSeesReceipts = viewerPriv.readReceiptsEnabled;
    const formattedMessages = (conv.messages || []).map((m: any) => {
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
      isMuted: (partnerId ? viewerPriv.mutedUserIds.includes(partnerId) : false) || Boolean(conv.isMuted),
      unreadCount: computedUnreadCount,
      messages: formattedMessages,
      lastMessage: formattedLastMsg,
      petState: normalizedPetState,
      companionPet: normalizedCompanionPet,
    };
  });
}

function isStoryVisiblePg(
  story: any,
  viewerId: string,
  viewerPriv: ServerUserPrivacy,
  privMap: Map<string, ServerUserPrivacy>,
  reportedStoryIds: Set<string>,
  now = Date.now()
): boolean {
  if (story.expiresAt <= now) return false;
  if (viewerId !== story.authorId) {
    if (viewerPriv.blockedUserIds.includes(story.authorId)) return false;
    const authorPriv = privMap.get(story.authorId) || defaultUserPrivacyFallback(story.authorId);
    if (authorPriv.blockedUserIds.includes(viewerId)) return false;
    if ((story.hiddenFromIds || []).includes(viewerId)) return false;
    if (reportedStoryIds.has(story.id)) return false;
    if (story.audience === 'subscribers' && !viewerPriv.followingIds.includes(story.authorId)) {
      return false;
    }
    if (story.audience === 'close_friends' && !authorPriv.closeFriendIds.includes(viewerId)) {
      return false;
    }
  }
  return true;
}

function defaultUserPrivacyFallback(userId: string): ServerUserPrivacy {
  return {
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
}

async function isStoryAccessibleForInteractionPg(story: any, viewerId: string): Promise<boolean> {
  if (viewerId === story.authorId) return true;
  const [privMap, reportedStoryIds] = await Promise.all([
    getUserPrivacyMap([viewerId, story.authorId]),
    getReportedStoryIdsByUserDb(viewerId),
  ]);
  const viewerPriv = privMap.get(viewerId) || defaultUserPrivacyFallback(viewerId);
  const authorPriv = privMap.get(story.authorId) || defaultUserPrivacyFallback(story.authorId);

  if (isStoryVisiblePg(story, viewerId, viewerPriv, privMap, reportedStoryIds, Date.now())) {
    return true;
  }
  if (story.expiresAt > Date.now()) return false;
  const inHighlight = await isStoryInHighlightDb(story.id);
  if (!inHighlight) return false;
  if (viewerPriv.blockedUserIds.includes(story.authorId)) return false;
  if (authorPriv.blockedUserIds.includes(viewerId)) return false;
  if ((story.hiddenFromIds || []).includes(viewerId)) return false;
  if (reportedStoryIds.has(story.id)) return false;
  if (story.audience === 'subscribers' && !viewerPriv.followingIds.includes(story.authorId)) return false;
  if (story.audience === 'close_friends' && !authorPriv.closeFriendIds.includes(viewerId)) return false;
  return true;
}

// 1. Bootstrap messaging, stories, archive & highlights for the authenticated viewer
app.get('/api/social/bootstrap', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, req.query.userId);
  if (!userId) return;
  const now = Date.now();

  if (isDatabaseConfigured()) {
    const [
      userRow,
      cred,
      priv,
      readingStreak,
      rawConvs,
      allStories,
      archivedStories,
      highlights,
      reportedStoryIds,
      onlineUserIds,
    ] = await Promise.all([
      findUserById(userId),
      findAuthCredentialByUserId(userId),
      getUserPrivacyState(userId),
      getReadingStreakDb(userId),
      getRawConversationsForViewerDb(userId),
      getAllStoriesHydratedDb(),
      getArchivedStoriesForAuthorDb(userId),
      getHighlightsDb(),
      getReportedStoryIdsByUserDb(userId),
      getVisibleOnlineUserIdsAsync(),
    ]);

    const authorIds = Array.from(
      new Set(
        [
          ...allStories.map((s) => String(s.authorId)),
          ...highlights.map((h) => String(h.ownerId)),
        ].filter(Boolean)
      )
    );
    const privMap = await getUserPrivacyMap([userId, ...authorIds]);

    const visibleConversations = await formatConversationsForViewerPg(rawConvs, userId, priv);
    const visibleStories = allStories
      .filter((s) => isStoryVisiblePg(s, userId, priv, privMap, reportedStoryIds, now))
      .map((s) => formatStoryForViewer(s, userId));
    const archiveStories = archivedStories
      .filter((s) => s.authorId === userId && s.isArchived !== false)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((s) => formatStoryForViewer(s, userId));
    const visibleHighlights = highlights.filter((h) => {
      if (h.ownerId === userId) return true;
      if (priv.blockedUserIds.includes(h.ownerId)) return false;
      const ownerPriv = privMap.get(h.ownerId);
      if (ownerPriv?.blockedUserIds.includes(userId)) return false;
      return true;
    });

    return res.json({
      success: true,
      user: {
        id: userId,
        name: userRow?.name || auth.username || 'Creator',
        username: userRow?.username || cred?.username || auth.username || userId,
        email: cred?.email || undefined,
        avatar: userRow?.avatar_url || '',
        bio: userRow?.bio || '',
        isVerified: Boolean(userRow?.is_verified),
        isPremium: Boolean(userRow?.is_premium),
        role: cred?.role || auth.role,
      },
      privacy: priv,
      readingStreak,
      onlineUserIds,
      conversations: visibleConversations,
      stories: visibleStories,
      archiveStories,
      highlights: visibleHighlights,
    });
  }

  const priv = getOrCreateUserPrivacy(userId);
  const readingStreak = getOrCreateReadingStreak(userId);
  const dir = serverUserDirectory.get(userId);
  const cred = authCredentialsByUserId.get(userId);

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
  const visibleHighlights = serverHighlights.filter((h) => {
    if (h.ownerId === userId) return true;
    if (priv.blockedUserIds.includes(h.ownerId)) return false;
    const ownerPriv = getOrCreateUserPrivacy(h.ownerId);
    if (ownerPriv.blockedUserIds.includes(userId)) return false;
    return true;
  });

  res.json({
    success: true,
    user: {
      id: userId,
      name: dir?.name || auth.username || 'Creator',
      username: dir?.username || cred?.username || auth.username || userId,
      email: cred?.email,
      avatar: dir?.avatar || '',
      bio: dir?.bio || '',
      isVerified: Boolean(dir?.isVerified),
      isPremium: Boolean(dir?.isPremium),
      role: cred?.role || auth.role,
    },
    privacy: priv,
    readingStreak,
    onlineUserIds: getVisibleOnlineUserIds(),
    conversations: visibleConversations,
    stories: visibleStories,
    archiveStories,
    highlights: visibleHighlights,
  });
}));

// 2. Persist user privacy & story/message/quiet-hours controls
app.post('/api/users/privacy', requireAuth, asyncHandler(async (req, res) => {
  // Explicitly drop isVerified from client input; verification badges are server-controlled only.
  const { userId: claimedUserId, name, username, avatar, bio, isVerified: _ignoredIsVerified, ...updates } = req.body || {};
  void _ignoredIsVerified;
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;
  const userId = uid;

  let cleanUsernameInput: string | undefined;
  if (username !== undefined && username !== null && (typeof username !== 'string' || username.trim() !== '')) {
    const validatedUsername = validateRegistrationUsername(username);
    if (!validatedUsername) {
      return res.status(400).json({
        error: 'Username must be 2-32 characters using lowercase letters, numbers, underscores, or periods.',
      });
    }
    cleanUsernameInput = validatedUsername;
  }
  const cleanBioInput = typeof bio === 'string' ? sanitizeRegistrationBio(bio) : undefined;
  let cleanAvatarInput: string | undefined;
  if (avatar !== undefined) {
    const avatarCheck = validateAndSanitizeAvatar(avatar);
    if (avatarCheck.ok === false) {
      return res.status(400).json({ error: avatarCheck.error });
    }
    cleanAvatarInput = avatarCheck.avatar;
  }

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

  const applyPrivacyUpdates = (priv: ServerUserPrivacy) => {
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
    if (
      updates.textSize === 'small' ||
      updates.textSize === 'default' ||
      updates.textSize === 'large' ||
      updates.textSize === 'xlarge'
    ) {
      priv.textSize = updates.textSize;
    }
    if (updates.notificationPrefs && typeof updates.notificationPrefs === 'object' && !Array.isArray(updates.notificationPrefs)) {
      const allowedKeys = ['likes', 'comments', 'follows', 'messages', 'streaks', 'achievements', 'newEpisodes'];
      const cleanNotifs: Record<string, boolean> = { ...(priv.notificationPrefs || {}) };
      for (const k of allowedKeys) {
        if (typeof updates.notificationPrefs[k] === 'boolean') {
          cleanNotifs[k] = updates.notificationPrefs[k];
        }
      }
      priv.notificationPrefs = cleanNotifs;
    }
    if (updates.mediaPrefs && typeof updates.mediaPrefs === 'object' && !Array.isArray(updates.mediaPrefs)) {
      const cleanMedia = { ...(priv.mediaPrefs || {}) };
      const q = updates.mediaPrefs.imageQuality;
      if (q === 'auto' || q === 'high' || q === 'data_saver') cleanMedia.imageQuality = q;
      const a = updates.mediaPrefs.storyAudioDefault;
      if (a === 'muted' || a === 'unmuted' || a === 'remember') cleanMedia.storyAudioDefault = a;
      const v = updates.mediaPrefs.videoAutoplay;
      if (v === 'always' || v === 'wifi' || v === 'never') cleanMedia.videoAutoplay = v;
      priv.mediaPrefs = cleanMedia;
    }
  };

  if (isDatabaseConfigured()) {
    const priv = await getUserPrivacyState(uid);
    const prevActivity = priv.showActivityStatus;
    applyPrivacyUpdates(priv);

    const relationSetsToSync: Partial<Record<RelationType, string[]>> = {};
    if (Array.isArray(updates.followingIds)) relationSetsToSync.follow = priv.followingIds;
    if (Array.isArray(updates.blockedUserIds)) relationSetsToSync.block = priv.blockedUserIds;
    if (Array.isArray(updates.mutedUserIds)) relationSetsToSync.mute = priv.mutedUserIds;
    if (Array.isArray(updates.closeFriendIds)) relationSetsToSync.close_friend = priv.closeFriendIds;
    if (Array.isArray(updates.hiddenStoryUserIds)) relationSetsToSync.hide_story = priv.hiddenStoryUserIds;
    if (Array.isArray(updates.mutedStoryAuthorIds)) relationSetsToSync.mute_story = priv.mutedStoryAuthorIds;

    const sanitizedName = typeof name === 'string' ? sanitizeRegistrationName(name) : '';
    const cleanNameInput = sanitizedName || undefined;
    const hasProfileMeta = Boolean(
      cleanNameInput || cleanUsernameInput || cleanAvatarInput !== undefined || cleanBioInput !== undefined
    );
    try {
      await saveUserPrivacyTx(
        {
          ...priv,
          quietHoursEnabled: Boolean(priv.quietHoursEnabled),
          quietHoursStart: priv.quietHoursStart || '22:00',
          quietHoursEnd: priv.quietHoursEnd || '07:00',
          readingStreakNotifs: priv.readingStreakNotifs !== false,
          chatStreakNotifs: priv.chatStreakNotifs !== false,
          soundEffectsEnabled: Boolean(priv.soundEffectsEnabled),
          hapticsEnabled: priv.hapticsEnabled !== false,
          reduceMotion: Boolean(priv.reduceMotion),
          reduceTransparency: Boolean(priv.reduceTransparency),
          showStreakBadges: priv.showStreakBadges !== false,
          profileViewsEnabled: priv.profileViewsEnabled !== false,
        },
        relationSetsToSync,
        hasProfileMeta
          ? {
              name: cleanNameInput,
              username: cleanUsernameInput,
              avatar: cleanAvatarInput,
              bio: cleanBioInput,
            }
          : undefined
      );
    } catch (err: any) {
      if (err instanceof RegistrationConflictError) {
        return res.status(409).json({ error: err.message });
      }
      if (err?.code === '23505') {
        return res.status(409).json({ error: 'That username is already taken.' });
      }
      throw err;
    }

    if (prevActivity !== priv.showActivityStatus) {
      const sockets = onlineUserSockets.get(uid);
      const isVisiblyOnline = Boolean(sockets && sockets.size > 0) && priv.showActivityStatus;
      broadcastSocialEvent({
        type: 'dm:presence',
        onlineUserIds: await getVisibleOnlineUserIdsAsync(),
        updatedUserId: userId,
        isOnline: isVisiblyOnline,
      });
    }

    return res.json({ success: true, privacy: priv });
  }

  if (cleanUsernameInput) {
    const conflictEntry = Array.from(serverUserDirectory.values()).find(
      (entry) => entry.id !== uid && entry.username && entry.username.trim().toLowerCase() === cleanUsernameInput
    );
    if (conflictEntry) {
      return res.status(409).json({ error: 'That username is already taken.' });
    }
  }

  const priv = getOrCreateUserPrivacy(uid);
  const prevActivity = priv.showActivityStatus;

  const sanitizedMemName = typeof name === 'string' ? sanitizeRegistrationName(name) : '';
  const cleanMemNameInput = sanitizedMemName || undefined;
  if (
    cleanMemNameInput ||
    cleanUsernameInput ||
    cleanAvatarInput !== undefined ||
    cleanBioInput !== undefined
  ) {
    const existingDir = serverUserDirectory.get(uid);
    serverUserDirectory.set(uid, {
      id: uid,
      name: cleanMemNameInput || existingDir?.name || 'Creator',
      username: cleanUsernameInput || existingDir?.username || uid,
      avatar: cleanAvatarInput !== undefined ? cleanAvatarInput : existingDir?.avatar || '',
      bio: cleanBioInput !== undefined ? cleanBioInput : existingDir?.bio,
      isVerified: existingDir?.isVerified,
      isPremium: existingDir?.isPremium,
    });
  }

  applyPrivacyUpdates(priv);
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
}));

// 2b. Profile Views — Record authenticated profile visit (strictly private & reciprocal)
app.post('/api/profiles/:profileId/view', requireAuth, profileViewLimiter, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const viewerId = auth.userId;
  const profileOwnerId = isValidAccountId(req.params.profileId);

  if (!profileOwnerId) {
    return res.status(400).json({ error: 'Invalid profile ID.' });
  }
  if (viewerId === profileOwnerId) {
    return res.json({ success: true, recorded: false, reason: 'self_view' });
  }

  if (isDatabaseConfigured()) {
    const [targetUser, blocked, privMap] = await Promise.all([
      findUserById(profileOwnerId),
      isBlockedBetween(viewerId, profileOwnerId),
      getUserPrivacyMap([viewerId, profileOwnerId]),
    ]);
    if (!targetUser) {
      return res.status(404).json({ error: 'Profile not found.' });
    }
    if (blocked) {
      return res.json({ success: true, recorded: false, reason: 'restricted' });
    }
    const viewerPriv = privMap.get(viewerId);
    const ownerPriv = privMap.get(profileOwnerId);
    if (viewerPriv?.profileViewsEnabled === false || ownerPriv?.profileViewsEnabled === false) {
      return res.json({ success: true, recorded: false, reason: 'privacy_disabled' });
    }
    const now = Date.now();
    await recordProfileViewDb(profileOwnerId, viewerId, now);
    return res.json({
      success: true,
      recorded: true,
      lastViewedAt: now,
    });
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
}));

async function buildProfileViewsPayloadPg(ownerId: string) {
  const ownerPriv = await getUserPrivacyState(ownerId);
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
  const visitors = await getProfileViewsForOwnerDb(ownerId, PROFILE_VIEW_RETENTION_DAYS);
  return {
    success: true,
    enabled: true,
    retentionDays: PROFILE_VIEW_RETENTION_DAYS,
    totalVisitors: visitors.length,
    visitors,
  };
}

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

// 2d. User Directory Search (authenticated + rate-limited + block filtered)
app.get('/api/users/search', requireAuth, userSearchLimiter, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const limitParam = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : 20;
  const limit = Number.isFinite(limitParam) ? Math.max(1, Math.min(50, limitParam)) : 20;

  if (isDatabaseConfigured()) {
    try {
      const results = await searchUsersDb(q, auth.userId, limit);
      return res.json({ success: true, users: results });
    } catch (err: any) {
      if (err?.code === '42P01') {
        logEvent('error', 'users_tables_missing', { route: '/api/users/search' });
        return res.status(503).json({ error: 'User search service is temporarily unavailable.' });
      }
      throw err;
    }
  }

  // JSON fallback mode search (self-excluded + bidirectional block filtered)
  const cleanQ = q.replace(/^@/, '').toLowerCase();
  const viewerBlocked = new Set(serverUsersPrivacy.get(auth.userId)?.blockedUserIds || []);
  const matched: Array<{
    id: string;
    name: string;
    username: string;
    avatar: string;
    bio?: string;
    isVerified: boolean;
    isPremium: boolean;
    followersCount: number;
  }> = [];

  for (const [uid, dir] of serverUserDirectory.entries()) {
    if (uid === auth.userId) continue;
    if (viewerBlocked.has(uid)) continue;
    if (serverUsersPrivacy.get(uid)?.blockedUserIds?.includes(auth.userId)) continue;
    if (!dir.username) continue;
    const uLower = dir.username.toLowerCase();
    const nLower = (dir.name || '').toLowerCase();
    if (cleanQ && !uLower.includes(cleanQ) && !nLower.includes(cleanQ)) {
      continue;
    }
    matched.push({
      id: uid,
      name: dir.name || dir.username,
      username: dir.username,
      avatar: dir.avatar || '',
      bio: dir.bio || undefined,
      isVerified: Boolean(dir.isVerified),
      isPremium: Boolean(dir.isPremium),
      followersCount: 0,
    });
    if (matched.length >= limit) break;
  }

  res.json({ success: true, users: matched });
}));

// 2c. Profile Views — Retrieve own visitor history (authenticated owner only)
app.get('/api/profiles/views', requireAuth, asyncHandler(async (req, res) => {
  const ownerId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, req.query.userId);
  if (!ownerId) return;
  if (isDatabaseConfigured()) {
    return res.json(await buildProfileViewsPayloadPg(ownerId));
  }
  return res.json(buildProfileViewsPayload(ownerId));
}));

// Explicit owner-checked variant prevents cross-account access attempts
app.get('/api/profiles/:profileId/views', requireAuth, asyncHandler(async (req, res) => {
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
  if (isDatabaseConfigured()) {
    return res.json(await buildProfileViewsPayloadPg(auth.userId));
  }
  return res.json(buildProfileViewsPayload(auth.userId));
}));

// 3. Start or retrieve DM / group conversation (privacy-enforced)
app.post('/api/messages/conversation', requireAuth, asyncHandler(async (req, res) => {
  const { userId: claimedUserId, targetUserId, targetUserData, title, participantIds } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;

  // Reject unsafe avatar URLs if provided, and never trust targetUserData to create/overwrite profiles.
  const targetAvatarCheck = validateOptionalAvatarField(targetUserData?.avatar);
  if (targetAvatarCheck.ok === false) {
    return res.status(targetAvatarCheck.status).json({ error: targetAvatarCheck.error });
  }

  const isInvalidTargetId = (id: string) =>
    !id || id === '__proto__' || id === 'constructor' || id === 'prototype';

  if (isDatabaseConfigured()) {
    const senderPriv = await getUserPrivacyState(uid);

    if (Array.isArray(participantIds) && participantIds.length > 0) {
      const candidateIds = Array.from(
        new Set(
          participantIds
            .map(String)
            .map((id) => id.trim())
            .filter((id: string) => !isInvalidTargetId(id) && id !== uid && !senderPriv.blockedUserIds.includes(id))
        )
      );
      const verifiedIds: string[] = [];
      for (const pid of candidateIds) {
        const existingPeer = await findUserById(pid);
        if (existingPeer) verifiedIds.push(existingPeer.id);
      }
      if (verifiedIds.length === 0) {
        return res.status(400).json({ error: 'Select at least one eligible participant.' });
      }
      const convId = `conv-grp-${Date.now()}`;
      const memberIds = Array.from(new Set([uid, ...verifiedIds]));
      await createConversationTx({
        id: convId,
        convType: 'group',
        title: String(title || 'Creators Group').slice(0, 60),
        isRequest: false,
        requestStatus: null,
        memberIds,
      });
      const rawConvs = await getRawConversationsForViewerDb(uid, convId);
      const [formatted] = await formatConversationsForViewerPg(rawConvs, uid, senderPriv);
      broadcastSocialEvent({ type: 'dm:conversation', conversationId: convId }, memberIds);
      return res.json({ success: true, conversation: formatted });
    }

    const targetId = String(targetUserId || '').trim();
    if (isInvalidTargetId(targetId)) {
      return res.status(400).json({ error: 'targetUserId is required.' });
    }

    const targetUser = await findUserById(targetId);
    if (!targetUser) {
      return res.status(404).json({ error: 'Recipient user not found.' });
    }

    const targetPriv = await getUserPrivacyState(targetId);
    if (senderPriv.blockedUserIds.includes(targetId) || targetPriv.blockedUserIds.includes(uid)) {
      return res.status(403).json({ error: 'Messaging is unavailable because this account is blocked.' });
    }

    const existingConvId = await findDirectConversationBetweenDb(uid, targetId);
    if (existingConvId) {
      const rawConvs = await getRawConversationsForViewerDb(uid, existingConvId);
      const [formatted] = await formatConversationsForViewerPg(rawConvs, uid, senderPriv);
      return res.json({ success: true, conversation: formatted });
    }

    if (targetPriv.allowMessagesFrom === 'nobody') {
      return res.status(403).json({ error: 'This user does not accept new messages.' });
    }

    const isSubscriber = targetPriv.followingIds.includes(uid) || senderPriv.followingIds.includes(targetId);
    const shouldRouteToRequests = targetPriv.allowMessagesFrom === 'following' && !isSubscriber;
    const convId = `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const memberIds = Array.from(new Set([uid, targetId]));

    await createConversationTx({
      id: convId,
      convType: 'direct',
      isRequest: shouldRouteToRequests,
      requestStatus: shouldRouteToRequests ? 'pending' : null,
      memberIds,
    });

    const rawConvs = await getRawConversationsForViewerDb(uid, convId);
    const [formatted] = await formatConversationsForViewerPg(rawConvs, uid, senderPriv);
    broadcastSocialEvent({ type: 'dm:conversation', conversationId: convId }, memberIds);
    return res.json({ success: true, conversation: formatted });
  }

  const senderPriv = getOrCreateUserPrivacy(uid);

  if (Array.isArray(participantIds) && participantIds.length > 0) {
    const cleanIds = Array.from(
      new Set(
        participantIds
          .map(String)
          .map((id) => id.trim())
          .filter(
            (id: string) =>
              !isInvalidTargetId(id) &&
              id !== uid &&
              !senderPriv.blockedUserIds.includes(id) &&
              serverUserDirectory.has(id)
          )
      )
    );
    if (cleanIds.length === 0) {
      return res.status(400).json({ error: 'Select at least one eligible participant.' });
    }
    const convId = `conv-grp-${Date.now()}`;
    const memberIds = Array.from(new Set([uid, ...cleanIds]));
    const participants = memberIds
      .filter((id) => id !== uid)
      .map((pid: string) => {
        const dir = serverUserDirectory.get(pid);
        const trusted = resolveTrustedUserProfile(dir, 'creator', 'Creator');
        return {
          id: pid,
          name: trusted.name,
          username: trusted.username,
          avatar: trusted.avatar,
          isVerified: trusted.isVerified,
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

  const targetId = String(targetUserId || '').trim();
  if (isInvalidTargetId(targetId)) {
    return res.status(400).json({ error: 'targetUserId is required.' });
  }

  const dir = serverUserDirectory.get(targetId);
  if (!dir) {
    return res.status(404).json({ error: 'Recipient user not found.' });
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

  const trustedTarget = resolveTrustedUserProfile(dir, 'creator', 'Creator');
  const newConv = {
    id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'direct',
    memberIds: Array.from(new Set([uid, targetId])),
    participants: [
      {
        id: targetId,
        name: trustedTarget.name,
        username: trustedTarget.username,
        avatar: trustedTarget.avatar,
        isVerified: trustedTarget.isVerified,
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
}));

// 4. Send Direct Message
app.post('/api/messages/send', requireAuth, messagesSendLimiter, asyncHandler(async (req, res) => {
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
    clientTempId,
  } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedSenderId);
  if (!uid) return;
  const cleanText = typeof text === 'string' ? text.trim() : '';
  const cleanMediaUrl = typeof mediaUrl === 'string' ? mediaUrl.trim() : '';
  const cleanClientTempId =
    typeof clientTempId === 'string' && clientTempId.trim() ? clientTempId.trim().slice(0, 120) : undefined;
  if (!conversationId || (!cleanText && !cleanMediaUrl && !storyReply)) {
    return res.status(400).json({ error: 'conversationId and non-empty message content are required.' });
  }
  if (cleanMediaUrl) {
    const mediaCheck = validateInlineMediaPayload(cleanMediaUrl, 'dm');
    if (mediaCheck.ok === false) {
      return res.status(413).json({ error: (mediaCheck as { ok: false; error: string }).error });
    }
  }

  const allowedMediaTypes = new Set(['text', 'image', 'video', 'voice', 'file', 'gif', 'sticker']);
  const safeMediaType =
    typeof mediaType === 'string' && allowedMediaTypes.has(mediaType) ? mediaType : undefined;
  const isForwardedMsg = Boolean(isForwarded || (forwardedFrom && forwardedFrom.messageId));

  const senderAvatarCheck = validateOptionalAvatarField(senderAvatar);
  if (senderAvatarCheck.ok === false) {
    return res.status(senderAvatarCheck.status).json({ error: senderAvatarCheck.error });
  }

  const auth = (req as AuthenticatedRequest).auth!;
  if (isDatabaseConfigured()) {
    const convMeta = await getConversationMetaDb(String(conversationId));
    if (!convMeta) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    if (!convMeta.memberIds.includes(uid)) {
      return res.status(403).json({ error: 'You are not a participant in this conversation.' });
    }

    const privMap = await getUserPrivacyMap(convMeta.memberIds);
    const senderPriv = privMap.get(uid) || defaultUserPrivacyFallback(uid);
    const peerIds = convMeta.memberIds.filter((id) => id !== uid);
    for (const pid of peerIds) {
      const pPriv = privMap.get(pid) || defaultUserPrivacyFallback(pid);
      if (senderPriv.blockedUserIds.includes(pid) || pPriv.blockedUserIds.includes(uid)) {
        return res.status(403).json({ error: 'Cannot send messages to a blocked account.' });
      }
      if (convMeta.convType === 'direct' && pPriv.allowMessagesFrom === 'nobody') {
        return res.status(403).json({ error: 'This user has disabled incoming messages.' });
      }
    }

    const [senderRow, rawConvs] = await Promise.all([
      findUserById(uid),
      getRawConversationsForViewerDb(uid, String(conversationId)),
    ]);
    const trustedSender = resolveTrustedUserProfile(senderRow, auth.username, auth.username);
    const convForProg = rawConvs[0] || {
      id: convMeta.id,
      type: convMeta.convType,
      isRequest: convMeta.isRequest,
      requestStatus: convMeta.requestStatus,
      memberIds: convMeta.memberIds,
    };

    const msg: Record<string, any> = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      conversationId: String(conversationId),
      senderId: uid,
      senderName: trustedSender.name,
      senderUsername: trustedSender.username,
      senderAvatar: trustedSender.avatar,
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

    const progression = applyConversationActivityProgression(
      convForProg,
      uid,
      convMeta.memberIds,
      msg,
      clientDateKey
    );

    const txRes = await persistConversationSendTx({
      msg: {
        id: msg.id,
        conversationId: String(conversationId),
        senderId: uid,
        clientTempId: cleanClientTempId,
        text: msg.text,
        mediaType: msg.mediaType ?? null,
        externalMediaUrl: msg.mediaUrl ?? null,
        voiceDuration: msg.voiceDuration ?? null,
        status: 'sent',
        replyTo: msg.replyTo ?? null,
        storyReply: msg.storyReply ?? null,
        isForwarded: Boolean(msg.isForwarded),
        forwardedFrom: msg.forwardedFrom ?? null,
        bubbleStyle: msg.bubbleStyle || 'default',
        timestampMs: msg.timestamp,
      },
      chatStreak: progression.chatStreak,
      petState: progression.petState,
    });

    if (txRes.deduplicated) {
      const existingRow = txRes.row;
      return res.json({
        success: true,
        deduplicated: true,
        message: {
          id: existingRow.id,
          conversationId: existingRow.conversation_id,
          senderId: existingRow.sender_id,
          senderName: senderRow?.name || msg.senderName,
          senderUsername: senderRow?.username || msg.senderUsername,
          senderAvatar: senderRow?.avatar_url || msg.senderAvatar,
          text: existingRow.text || '',
          mediaType: existingRow.media_type || undefined,
          mediaUrl: existingRow.external_media_url || undefined,
          voiceDuration:
            existingRow.voice_duration !== null && existingRow.voice_duration !== undefined
              ? Number(existingRow.voice_duration)
              : undefined,
          timestamp:
            existingRow.created_at instanceof Date
              ? existingRow.created_at.getTime()
              : msg.timestamp,
          status: existingRow.status,
          replyTo: existingRow.reply_to_json || undefined,
          storyReply: existingRow.story_reply_json || undefined,
          isForwarded: existingRow.is_forwarded || undefined,
          forwardedFrom: existingRow.forwarded_from_json || undefined,
          bubbleStyle: existingRow.bubble_style || 'default',
        },
        chatStreak: convForProg.chatStreak,
        petState: convForProg.petState,
      });
    }

    broadcastSocialEvent(
      {
        type: 'dm:message',
        conversationId,
        message: msg,
        chatStreak: progression.chatStreak,
        petState: progression.petState,
      },
      convMeta.memberIds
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
        convMeta.memberIds
      );
    }

    return res.json({
      success: true,
      message: msg,
      chatStreak: progression.chatStreak,
      petState: progression.petState,
      streakExtendedToday: progression.streakExtendedToday,
      xpGained: progression.xpGained,
      leveledUp: progression.leveledUp,
    });
  }

  const conv = serverConversations.find((c) => c.id === conversationId);
  if (!conv) {
    return res.status(404).json({ error: 'Conversation not found.' });
  }

  const memberIds = getConversationMemberIds(conv);
  if (!memberIds.includes(uid)) {
    return res.status(403).json({ error: 'You are not a participant in this conversation.' });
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

  const dir = serverUserDirectory.get(uid);
  const trustedSenderMem = resolveTrustedUserProfile(dir, auth.username, auth.username);
  const msg: Record<string, any> = {
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    conversationId,
    senderId: uid,
    senderName: trustedSenderMem.name,
    senderUsername: trustedSenderMem.username,
    senderAvatar: trustedSenderMem.avatar,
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
}));

// 4b. Unified Streak Pet interaction (pet, feed, equip clothing, rename, species, restore — synced via WebSocket)
app.post('/api/messages/pet/interact', requireAuth, messagesSendLimiter, asyncHandler(async (req, res) => {
  const { conversationId, userId: claimedUserId, action, accessoryId, name, species, clientDateKey } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;
  if (!conversationId || typeof conversationId !== 'string') {
    return res.status(400).json({ error: 'conversationId is required.' });
  }

  const runPetAction = (conv: any) => {
    const longestStreak = Math.max(
      Number(conv?.chatStreak?.longestStreak || 0),
      Number(conv?.chatStreak?.currentStreak || 0)
    );
    const pet = normalizeServerPetState(conv?.petState, longestStreak);
    const now = Date.now();
    const dateKey = normalizeDateKey(clientDateKey);
    const streak = conv?.chatStreak || { currentStreak: 0, longestStreak: 0, lastSentDateByUser: {} };
    const isFrozen = Boolean(
      streak.lastCompletedDate && !isStreakStillActive(streak.lastCompletedDate, dateKey) && Number(streak.currentStreak || 0) > 0
    );

    let xpGained = 0;
    let leveledUp = false;
    let nextStreak = streak;
    let streakUpdated = false;

    if (action === 'pet') {
      pet.lastPettedBy = uid;
      pet.lastPettedAt = now;
      pet.lastInteractionAt = now;
      pet.moodOverrideUntil = now + 2 * 60 * 1000;
      pet.updatedAt = now;
    } else if (action === 'feed') {
      if (isFrozen) {
        return {
          errorStatus: 400,
          error: 'Pet progression is frozen while the streak is expired. Restore the streak or send messages together to thaw.',
        };
      }
      if (pet.lastFedAt && now - pet.lastFedAt < SERVER_PET_FEED_COOLDOWN_MS) {
        const cooldownRemainingMs = Math.max(1000, SERVER_PET_FEED_COOLDOWN_MS - (now - pet.lastFedAt));
        return {
          errorStatus: 429,
          error: `Please wait ${Math.ceil(cooldownRemainingMs / 1000)}s before feeding again.`,
          cooldownRemainingMs,
        };
      }

      const prevLevel = pet.level;
      const dayEntry = pet.dailyXpByDate?.[dateKey] || { xp: 0, senders: {} };
      const DAILY_CAP = 75;
      const remaining = Math.max(0, DAILY_CAP - Number(dayEntry.xp || 0));
      xpGained = Math.min(10, remaining);
      pet.dailyXpByDate = {
        ...pet.dailyXpByDate,
        [dateKey]: {
          ...dayEntry,
          xp: Number(dayEntry.xp || 0) + xpGained,
        },
      };
      pet.xp += xpGained;
      pet.lastFedAt = now;
      pet.lastPettedBy = uid;
      pet.lastInteractionAt = now;
      pet.moodOverrideUntil = now + 2 * 60 * 1000;
      pet.updatedAt = now;

      const updatedPet = normalizeServerPetState(pet, longestStreak);
      leveledUp = updatedPet.level > prevLevel;
      return { pet: updatedPet, chatStreak: nextStreak, streakUpdated, xpGained, leveledUp };
    } else if (action === 'equip') {
      const cleanAcc = normalizeServerClothingId(accessoryId);
      if (!SERVER_ALLOWED_PET_ACCESSORIES.has(cleanAcc)) {
        return { errorStatus: 400, error: 'Invalid pet clothing item.' };
      }
      if (!pet.unlockedAccessories.includes(cleanAcc)) {
        return { errorStatus: 403, error: 'This item is not unlocked yet.' };
      }
      pet.equippedAccessory = cleanAcc;
      pet.updatedAt = now;
    } else if (action === 'rename') {
      const cleanName = typeof name === 'string' ? name.replace(/[\r\n]+/g, ' ').trim().slice(0, 24) : '';
      if (!cleanName) {
        return { errorStatus: 400, error: 'Pet name cannot be empty.' };
      }
      pet.name = cleanName;
      pet.updatedAt = now;
    } else if (action === 'species') {
      if (species !== 'maltese_pup' && species !== 'ember_fox') {
        return { errorStatus: 400, error: 'Unsupported companion species.' };
      }
      pet.species = species;
      pet.updatedAt = now;
    } else if (action === 'restore') {
      if (!isFrozen || Number(streak.currentStreak || 0) <= 0) {
        return { errorStatus: 400, error: 'No expired streak to restore.' };
      }
      const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
      if (pet.lastRestoreAt && now - pet.lastRestoreAt < thirtyDaysMs) {
        return { errorStatus: 429, error: 'Streak restore can only be used once every 30 days per chat.' };
      }
      nextStreak = {
        ...streak,
        lastCompletedDate: getPreviousDateKeyServer(dateKey),
        updatedAt: now,
      };
      streakUpdated = true;
      pet.lastRestoreAt = now;
      pet.lastInteractionAt = now;
      pet.moodOverrideUntil = now + 2 * 60 * 1000;
      pet.updatedAt = now;
    } else {
      return { errorStatus: 400, error: 'Unsupported pet action.' };
    }

    const updatedPet = normalizeServerPetState(pet, longestStreak);
    return { pet: updatedPet, chatStreak: nextStreak, streakUpdated, xpGained, leveledUp };
  };

  if (isDatabaseConfigured()) {
    const convMeta = await getConversationMetaDb(conversationId);
    if (!convMeta) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    if (!convMeta.memberIds.includes(uid)) {
      return res.status(403).json({ error: 'You are not a participant in this conversation.' });
    }
    if (convMeta.isRequest && convMeta.requestStatus !== 'accepted') {
      return res.status(400).json({ error: 'Accept the message request before interacting with the pet.' });
    }
    for (const pid of convMeta.memberIds) {
      if (pid !== uid && (await isBlockedBetween(uid, pid))) {
        return res.status(403).json({ error: 'Pet interaction is unavailable because this account is blocked.' });
      }
    }

    const rawConvs = await getRawConversationsForViewerDb(uid, conversationId);
    const result = runPetAction(rawConvs[0]);
    if ('error' in result) {
      return res.status(result.errorStatus).json({
        error: result.error,
        cooldownRemainingMs: result.cooldownRemainingMs,
      });
    }

    await upsertChatPet(conversationId, result.pet);
    if (result.streakUpdated) {
      await upsertChatStreak(conversationId, result.chatStreak);
    }

    broadcastSocialEvent(
      {
        type: 'dm:pet',
        conversationId,
        petState: result.pet,
        chatStreak: result.streakUpdated ? result.chatStreak : undefined,
        actorId: uid,
        action,
        xpGained: result.xpGained,
        leveledUp: result.leveledUp,
      },
      convMeta.memberIds
    );

    return res.json({
      success: true,
      petState: result.pet,
      chatStreak: result.streakUpdated ? result.chatStreak : undefined,
      xpGained: result.xpGained,
      leveledUp: result.leveledUp,
    });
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

  const result = runPetAction(conv);
  if ('error' in result) {
    return res.status(result.errorStatus).json({
      error: result.error,
      cooldownRemainingMs: result.cooldownRemainingMs,
    });
  }

  conv.petState = result.pet;
  if (result.streakUpdated) {
    conv.chatStreak = result.chatStreak;
  }
  saveSocialDb();

  broadcastSocialEvent(
    {
      type: 'dm:pet',
      conversationId,
      petState: result.pet,
      chatStreak: result.streakUpdated ? result.chatStreak : undefined,
      actorId: uid,
      action,
      xpGained: result.xpGained,
      leveledUp: result.leveledUp,
    },
    memberIds
  );

  return res.json({
    success: true,
    petState: result.pet,
    chatStreak: result.streakUpdated ? result.chatStreak : undefined,
    xpGained: result.xpGained,
    leveledUp: result.leveledUp,
  });
}));

// 4c. NEW Shared Conversation Pet interaction (independent from Streak Cat & chatStreak)
app.post('/api/messages/companion/interact', requireAuth, messagesSendLimiter, asyncHandler(async (req, res) => {
  const { conversationId, userId: claimedUserId, action, accessoryId, name, species, clientDateKey } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;
  if (!conversationId || typeof conversationId !== 'string') {
    return res.status(400).json({ error: 'conversationId is required.' });
  }

  const runCompanionInteraction = (conv: any, actorName: string) => {
    const companion = normalizeServerCompanionPetState(conv?.companionPet);
    const prevLevel = companion.level;
    const now = Date.now();
    const dateKey = normalizeDateKey(clientDateKey);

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
        return { errorStatus: 400, error: 'Invalid companion accessory.' };
      }
      if (!companion.unlockedAccessories.includes(cleanAcc)) {
        return { errorStatus: 403, error: 'This accessory is not unlocked yet.' };
      }
      companion.equippedAccessory = cleanAcc;
    } else if (action === 'rename') {
      const cleanName = typeof name === 'string' ? name.replace(/[\r\n]+/g, ' ').trim().slice(0, 24) : '';
      if (!cleanName) {
        return { errorStatus: 400, error: 'Companion name cannot be empty.' };
      }
      companion.name = cleanName;
    } else if (action === 'species') {
      const cleanSpecies = typeof species === 'string' ? species.trim() : '';
      if (!SERVER_ALLOWED_COMPANION_SPECIES.has(cleanSpecies)) {
        return { errorStatus: 400, error: 'Unsupported companion species.' };
      }
      companion.species = cleanSpecies;
      companion.moodOverride = 'curious';
      companion.moodOverrideUntil = now + 60 * 1000;
    } else {
      return { errorStatus: 400, error: 'Unsupported companion action.' };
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
    return { nextCompanion, xpGained, leveledUp };
  };

  if (isDatabaseConfigured()) {
    const convMeta = await getConversationMetaDb(conversationId);
    if (!convMeta) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    if (!convMeta.memberIds.includes(uid)) {
      return res.status(403).json({ error: 'You are not a participant in this conversation.' });
    }
    if (convMeta.isRequest && convMeta.requestStatus !== 'accepted') {
      return res.status(400).json({ error: 'Accept the message request before interacting with the companion.' });
    }
    for (const pid of convMeta.memberIds) {
      if (pid !== uid && (await isBlockedBetween(uid, pid))) {
        return res.status(403).json({ error: 'Companion interaction is unavailable because this account is blocked.' });
      }
    }

    const [actorRow, rawConvs] = await Promise.all([
      findUserById(uid),
      getRawConversationsForViewerDb(uid, conversationId),
    ]);
    const actorName = actorRow?.name || (req as AuthenticatedRequest).auth?.username || 'Creator';
    const result = runCompanionInteraction(rawConvs[0], actorName);
    if ('error' in result) {
      return res.status(result.errorStatus).json({ error: result.error });
    }

    await upsertConversationCompanion(conversationId, result.nextCompanion);

    broadcastSocialEvent(
      {
        type: 'dm:companion',
        conversationId,
        companionPet: result.nextCompanion,
        actorId: uid,
        action,
        xpGained: result.xpGained,
        leveledUp: result.leveledUp,
      },
      convMeta.memberIds
    );

    return res.json({
      success: true,
      companionPet: result.nextCompanion,
      xpGained: result.xpGained,
      leveledUp: result.leveledUp,
    });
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

  const actorDir = serverUserDirectory.get(uid);
  const actorName = actorDir?.name || (req as AuthenticatedRequest).auth?.username || 'Creator';
  const result = runCompanionInteraction(conv, actorName);
  if ('error' in result) {
    return res.status(result.errorStatus).json({ error: result.error });
  }

  conv.companionPet = result.nextCompanion;
  saveSocialDb();

  broadcastSocialEvent(
    {
      type: 'dm:companion',
      conversationId,
      companionPet: result.nextCompanion,
      actorId: uid,
      action,
      xpGained: result.xpGained,
      leveledUp: result.leveledUp,
    },
    memberIds
  );

  return res.json({
    success: true,
    companionPet: result.nextCompanion,
    xpGained: result.xpGained,
    leveledUp: result.leveledUp,
  });
}));

// 5. Mark conversation read (enforces readReceiptsEnabled)
app.post('/api/messages/read', requireAuth, asyncHandler(async (req, res) => {
  const { conversationId, readerId: claimedReaderId } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedReaderId);
  if (!uid) return;

  if (isDatabaseConfigured()) {
    const convMeta = await getConversationMetaDb(String(conversationId || ''));
    if (!convMeta) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    if (!convMeta.memberIds.includes(uid)) {
      return res.status(403).json({ error: 'You are not a participant in this conversation.' });
    }
    if (convMeta.isRequest && convMeta.requestStatus !== 'accepted') {
      return res.json({
        success: true,
        receiptVisible: false,
        blockedByRequest: true,
      });
    }

    const partnerId = convMeta.memberIds.find((id) => id !== uid);
    const privMap = await getUserPrivacyMap(partnerId ? [uid, partnerId] : [uid]);
    const readerPriv = privMap.get(uid) || defaultUserPrivacyFallback(uid);
    const partnerPriv = partnerId ? privMap.get(partnerId) : null;
    const allowSeenReceipt = readerPriv.readReceiptsEnabled && (partnerPriv ? partnerPriv.readReceiptsEnabled : true);
    const seenAt = Date.now();

    await markConversationReadDb(convMeta.id, uid, allowSeenReceipt, seenAt);

    broadcastSocialEvent(
      {
        type: 'dm:read',
        conversationId: convMeta.id,
        readerId: uid,
        seenAt: allowSeenReceipt ? seenAt : undefined,
        receiptVisible: allowSeenReceipt,
      },
      convMeta.memberIds
    );

    return res.json({ success: true, receiptVisible: allowSeenReceipt, seenAt });
  }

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
}));

// 6. React to message
app.post('/api/messages/react', requireAuth, asyncHandler(async (req, res) => {
  const { conversationId, messageId, userId: claimedUserId, emoji } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;
  const userId = uid;

  if (isDatabaseConfigured()) {
    const convMeta = await getConversationMetaDb(String(conversationId || ''));
    if (!convMeta) return res.status(404).json({ error: 'Conversation not found.' });
    if (!convMeta.memberIds.includes(uid)) {
      return res.status(403).json({ error: 'You are not a participant in this conversation.' });
    }
    const msg = await getMessageInConversationDb(convMeta.id, String(messageId || ''));
    if (!msg) return res.status(404).json({ error: 'Message not found.' });

    const reactions = await toggleMessageReaction(
      msg.id,
      userId,
      typeof emoji === 'string' ? emoji.slice(0, 8) : ''
    );
    broadcastSocialEvent(
      {
        type: 'dm:reaction',
        conversationId: convMeta.id,
        messageId: msg.id,
        userId,
        reactions,
      },
      convMeta.memberIds
    );
    return res.json({ success: true, reactions });
  }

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
}));

// 6b. Pin / Unpin message inside a conversation
app.post('/api/messages/pin', requireAuth, asyncHandler(async (req, res) => {
  const { conversationId, messageId, userId: claimedUserId, pinned } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;

  if (isDatabaseConfigured()) {
    const convMeta = await getConversationMetaDb(String(conversationId || ''));
    if (!convMeta) return res.status(404).json({ error: 'Conversation not found.' });
    if (!convMeta.memberIds.includes(uid)) {
      return res.status(403).json({ error: 'You are not a participant in this conversation.' });
    }
    const msg = await getMessageInConversationDb(convMeta.id, String(messageId || ''));
    if (!msg) return res.status(404).json({ error: 'Message not found.' });

    const nextPinned = typeof pinned === 'boolean' ? pinned : !Boolean(msg.is_pinned);
    const pinnedBy = nextPinned ? uid : undefined;
    const pinnedAt = nextPinned ? Date.now() : undefined;
    await pinMessageDb(convMeta.id, msg.id, uid, nextPinned, pinnedAt ?? Date.now());

    broadcastSocialEvent(
      {
        type: 'dm:pin',
        conversationId: convMeta.id,
        messageId: msg.id,
        isPinned: nextPinned,
        pinnedBy,
        pinnedAt,
      },
      convMeta.memberIds
    );

    return res.json({
      success: true,
      messageId: msg.id,
      isPinned: nextPinned,
      pinnedBy,
      pinnedAt,
    });
  }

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
}));

// 6c. Record Reading Streak (1+ completed episode/chapter daily) and reading duration
app.post('/api/streaks/reading', requireAuth, asyncHandler(async (req, res) => {
  const { userId: claimedUserId, webtoonId, episodeId, dateKey, deltaSeconds } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;
  const useDb = isDatabaseConfigured();
  const streak = useDb ? await getReadingStreakDb(uid) : getOrCreateReadingStreak(uid);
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
  if (useDb) {
    await upsertReadingStreakDb(uid, streak);
  } else {
    saveSocialDb();
  }

  res.json({
    success: true,
    readingStreak: streak,
    streakExtendedToday,
  });
}));

// 6d. Forgiving 1-day Reading Streak Grace Restore (once per 30 days)
app.post('/api/streaks/restore', requireAuth, streakRestoreLimiter, asyncHandler(async (req, res) => {
  const { userId: claimedUserId, dateKey } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;
  const useDb = isDatabaseConfigured();
  const streak = useDb ? await getReadingStreakDb(uid) : getOrCreateReadingStreak(uid);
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
  if (useDb) {
    await upsertReadingStreakDb(uid, streak);
  } else {
    saveSocialDb();
  }

  res.json({ success: true, readingStreak: streak });
}));

// 7. Delete message (enforces membership + sender ownership for delete_for_everyone; per-user isolation for delete_for_me)
app.delete('/api/messages/:convId/:msgId', requireAuth, asyncHandler(async (req, res) => {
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

  if (isDatabaseConfigured()) {
    const convMeta = await getConversationMetaDb(convId);
    if (!convMeta) return res.status(404).json({ error: 'Conversation not found.' });
    if (!convMeta.memberIds.includes(userId)) {
      return res.status(403).json({ error: 'You are not a participant in this conversation.' });
    }
    const msg = await getMessageInConversationDb(convId, msgId);
    if (!msg) return res.status(404).json({ error: 'Message not found.' });
    if (normalizedMode === 'delete_for_everyone' && msg.sender_id !== userId) {
      return res.status(403).json({
        error: 'Only the sender can delete this message for everyone.',
      });
    }

    const { lastMessage } = await deleteMessageDb(convId, msgId, userId, normalizedMode);
    if (normalizedMode === 'delete_for_everyone') {
      broadcastSocialEvent(
        {
          type: 'dm:delete',
          conversationId: convId,
          messageId: msgId,
          mode: 'delete_for_everyone',
          deletedByUserId: userId,
          lastMessage: lastMessage || null,
        },
        convMeta.memberIds
      );
      return res.json({
        success: true,
        messageId: msgId,
        mode: 'delete_for_everyone',
        deletedForEveryone: true,
      });
    }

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
  }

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
}));

// 8. Message Request actions (Accept / Decline / Block / Spam / Restore)
app.post('/api/messages/request-action', requireAuth, asyncHandler(async (req, res) => {
  const { conversationId, userId: claimedUserId, action } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;

  if (isDatabaseConfigured()) {
    const convMeta = await getConversationMetaDb(String(conversationId || ''));
    if (!convMeta) return res.status(404).json({ error: 'Request not found.' });
    if (!convMeta.memberIds.includes(uid)) {
      return res.status(403).json({ error: 'You are not a participant in this conversation.' });
    }
    const partnerId = convMeta.memberIds.find((id) => id !== uid);

    if (action === 'accept' || action === 'spam' || action === 'restore') {
      const isReq = action !== 'accept';
      const reqStatus = action === 'accept' ? 'accepted' : action === 'spam' ? 'spam' : 'pending';
      await updateConversationRequestStatusDb(convMeta.id, isReq, reqStatus);
      const [viewerPriv, rawConvs] = await Promise.all([
        getUserPrivacyState(uid),
        getRawConversationsForViewerDb(uid, convMeta.id),
      ]);
      const [formatted] = await formatConversationsForViewerPg(rawConvs, uid, viewerPriv);
      broadcastSocialEvent({ type: 'dm:conversation', conversationId: convMeta.id }, convMeta.memberIds);
      return res.json({ success: true, conversation: formatted });
    }

    if (action === 'block' && partnerId) {
      await setUserRelationship(uid, partnerId, 'block', true);
      await deleteConversationDb(convMeta.id);
      broadcastSocialEvent({ type: 'dm:conversation', conversationId: convMeta.id }, convMeta.memberIds);
      return res.json({ success: true, blockedUserId: partnerId });
    }

    await deleteConversationDb(convMeta.id);
    broadcastSocialEvent({ type: 'dm:conversation', conversationId: convMeta.id }, convMeta.memberIds);
    return res.json({ success: true, removed: true });
  }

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
}));

// 8b. Bulk Delete Message Requests / Spam
app.post('/api/messages/requests/delete-all', requireAuth, asyncHandler(async (req, res) => {
  const { userId: claimedUserId, scope = 'requests', conversationIds } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!uid) return;

  if (isDatabaseConfigured()) {
    const normalizedScope: 'requests' | 'spam' = scope === 'spam' ? 'spam' : 'requests';
    const filterIds = Array.isArray(conversationIds)
      ? conversationIds.map((id: unknown) => String(id))
      : undefined;
    const { deletedIds, affectedMembers } = await deleteRequestsScopeDb(uid, normalizedScope, filterIds);
    if (deletedIds.length > 0) {
      broadcastSocialEvent(
        { type: 'dm:conversation', conversationId: deletedIds[0], deletedIds },
        affectedMembers
      );
    }
    return res.json({ success: true, deletedIds });
  }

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
}));

// 9. Block / Unblock / Mute user sync
app.post('/api/messages/block', requireAuth, asyncHandler(async (req, res) => {
  const { userId: claimedUserId, targetUserId, block } = req.body || {};
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!userId) return;
  if (!targetUserId) return res.status(400).json({ error: 'targetUserId is required.' });

  if (isDatabaseConfigured()) {
    await setUserRelationship(userId, String(targetUserId), 'block', Boolean(block));
    const priv = await getUserPrivacyState(userId);
    broadcastSocialEvent({
      type: 'dm:presence',
      onlineUserIds: await getVisibleOnlineUserIdsAsync(),
    });
    return res.json({ success: true, blockedUserIds: priv.blockedUserIds });
  }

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
}));

// 10. Create Story (validation, deduplication, audience & archive)
app.post('/api/stories', requireAuth, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const authorId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, body.authorId);
  if (!authorId) return;
  const mediaType: 'photo' | 'video' | 'text' =
    body.mediaType === 'video' ? 'video' : body.mediaType === 'text' ? 'text' : 'photo';

  const validatedMediaUrl = validateMediaSource(body.mediaUrl, mediaType);
  if (validatedMediaUrl === null) {
    return res.status(400).json({ error: 'Unsupported or oversized story media payload.' });
  }
  const inlineCheck = validateInlineMediaPayload(validatedMediaUrl, 'story');
  if (inlineCheck.ok === false) {
    return res.status(413).json({ error: (inlineCheck as { ok: false; error: string }).error });
  }

  const authorAvatarCheck = validateOptionalAvatarField(body.authorAvatar);
  if (authorAvatarCheck.ok === false) {
    return res.status(authorAvatarCheck.status).json({ error: authorAvatarCheck.error });
  }

  if (isDatabaseConfigured()) {
    if (body.mediaHash) {
      const dup = await findRecentDuplicateStoryDb(authorId, String(body.mediaHash), 30_000);
      if (dup) {
        return res.json({ success: true, story: formatStoryForViewer(dup, authorId), deduplicated: true });
      }
    }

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
    const storyId = `story-${now}-${Math.random().toString(36).slice(2, 6)}`;
    const pollPayload = body.poll
      ? {
          question: String(body.poll.question || '').slice(0, 120),
          optionA: String(body.poll.optionA || 'Yes').slice(0, 60),
          optionB: String(body.poll.optionB || 'No').slice(0, 60),
          votesA: 0,
          votesB: 0,
          voterVotes: {},
        }
      : undefined;

    const createdStory = await createStoryDb({
      id: storyId,
      authorId,
      mediaType,
      mediaUrl: validatedMediaUrl,
      thumbnailUrl: typeof body.thumbnailUrl === 'string' ? body.thumbnailUrl : validatedMediaUrl,
      caption: typeof body.caption === 'string' ? body.caption.trim().slice(0, 300) : undefined,
      musicTitle: typeof body.musicTitle === 'string' ? body.musicTitle.trim().slice(0, 120) : undefined,
      musicArtist: typeof body.musicArtist === 'string' ? body.musicArtist.trim().slice(0, 120) : undefined,
      location: typeof body.location === 'string' ? body.location.trim().slice(0, 80) : undefined,
      audience: body.audience || 'everyone',
      hiddenFromIds: Array.isArray(body.hiddenFromIds) ? body.hiddenFromIds.map(String) : [],
      replyPermission: body.replyPermission || 'everyone',
      isArchived: body.saveToArchive !== false,
      poll: pollPayload,
      stickers: sanitizedStickers,
      backgroundGradient: body.backgroundGradient || undefined,
      cropTransform: body.cropTransform || undefined,
      drawingDataUrl:
        typeof body.drawingDataUrl === 'string' && body.drawingDataUrl.startsWith('data:image/png;base64,')
          ? body.drawingDataUrl
          : undefined,
      textOverlays: Array.isArray(body.textOverlays) ? body.textOverlays : [],
      mediaHash: body.mediaHash || undefined,
      canEditUntil: now + 15 * 60 * 1000,
      createdAt: now,
      expiresAt: now + 24 * 3600 * 1000,
    });

    broadcastSocialEvent({ type: 'story:created', storyId, authorId });
    return res.json({ success: true, story: formatStoryForViewer(createdStory, authorId) });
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
  const auth = (req as AuthenticatedRequest).auth!;
  const trustedAuthor = resolveTrustedUserProfile(dir, auth.username, auth.username);
  const newStory = {
    id: `story-${now}-${Math.random().toString(36).slice(2, 6)}`,
    authorId,
    authorName: trustedAuthor.name,
    authorUsername: trustedAuthor.username,
    authorAvatar: trustedAuthor.avatar,
    authorVerified: trustedAuthor.isVerified,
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
}));

// 11. Edit eligible Story metadata shortly after posting (preserves views/reactions/votes)
app.patch('/api/stories/:id', requireAuth, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { userId: claimedUserId, caption, location, audience, hiddenFromIds, replyPermission } = req.body || {};
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!userId) return;

  if (isDatabaseConfigured()) {
    const story = await getStoryHydratedByIdDb(id);
    if (!story) return res.status(404).json({ error: 'Story not found.' });
    if (story.authorId !== userId) return res.status(403).json({ error: 'Not authorized to edit this story.' });
    if (story.canEditUntil && Date.now() > story.canEditUntil) {
      return res.status(400).json({ error: 'The 15-minute post-publish edit window has ended.' });
    }
    const updates: Parameters<typeof updateStoryMetadataDb>[1] = {};
    if (typeof caption === 'string') updates.caption = caption.trim().slice(0, 300);
    if (typeof location === 'string') updates.location = location.trim().slice(0, 80) || null;
    if (audience === 'everyone' || audience === 'subscribers' || audience === 'close_friends') {
      updates.audience = audience;
    }
    if (Array.isArray(hiddenFromIds)) updates.hiddenFromIds = hiddenFromIds.map(String);
    if (replyPermission === 'everyone' || replyPermission === 'subscribers' || replyPermission === 'off') {
      updates.replyPermission = replyPermission;
    }
    const updated = await updateStoryMetadataDb(id, updates);
    broadcastSocialEvent({ type: 'story:updated', storyId: id });
    return res.json({ success: true, story: formatStoryForViewer(updated || story, String(userId)) });
  }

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
}));

// 12. Delete Story
app.delete('/api/stories/:id', requireAuth, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = resolveAuthorizedUserId(
    req as AuthenticatedRequest,
    res,
    req.query.userId || req.body?.userId
  );
  if (!userId) return;

  if (isDatabaseConfigured()) {
    const story = await getStoryHydratedByIdDb(id);
    if (!story) return res.status(404).json({ error: 'Story not found.' });
    if (story.authorId !== userId) {
      return res.status(403).json({ error: 'Only the story author can delete this story.' });
    }
    await deleteStoryDb(id);
    broadcastSocialEvent({ type: 'story:deleted', storyId: id });
    return res.json({ success: true, deletedId: id });
  }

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
}));

// 13. Record Story View + Viewer Entry
app.post('/api/stories/:id/view', requireAuth, storyInteractionLimiter, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { userId: claimedUserId, name, username, avatar } = req.body || {};
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!userId) return;

  const viewerAvatarCheck = validateOptionalAvatarField(avatar);
  if (viewerAvatarCheck.ok === false) {
    return res.status(viewerAvatarCheck.status).json({ error: viewerAvatarCheck.error });
  }

  if (isDatabaseConfigured()) {
    const story = await getStoryHydratedByIdDb(id);
    if (!story) return res.status(404).json({ error: 'Story not found.' });
    if (!(await isStoryAccessibleForInteractionPg(story, userId))) {
      return res.status(403).json({ error: 'You do not have permission to view this story.' });
    }
    const updated = await recordStoryViewDb(id, userId);
    const out = updated || story;
    if (userId === out.authorId) out.isSeen = true;
    return res.json({ success: true, story: formatStoryForViewer(out, userId) });
  }

  const story = serverStories.find((s) => s.id === id);
  if (!story) return res.status(404).json({ error: 'Story not found.' });
  if (!isStoryAccessibleForInteraction(story, userId)) {
    return res.status(403).json({ error: 'You do not have permission to view this story.' });
  }
  const dir = serverUserDirectory.get(userId);
  const auth = (req as AuthenticatedRequest).auth!;
  const trustedViewer = resolveTrustedUserProfile(dir, auth.username, auth.username);

  story.viewers = story.viewers || [];
  const existing = story.viewers.find((v: any) => v.userId === userId);
  if (!existing && userId !== story.authorId) {
    story.viewers.unshift({
      userId,
      name: trustedViewer.name,
      username: trustedViewer.username,
      avatar: trustedViewer.avatar,
      viewedAt: Date.now(),
    });
    story.viewsCount = (story.viewsCount || 0) + 1;
  }
  if (userId === story.authorId) {
    story.isSeen = true;
  }
  res.json({ success: true, story: formatStoryForViewer(story, userId) });
}));

// 14. Like Story
app.post('/api/stories/:id/like', requireAuth, storyInteractionLimiter, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { userId: claimedUserId, name, username, avatar } = req.body || {};
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!userId) return;

  const likeAvatarCheck = validateOptionalAvatarField(avatar);
  if (likeAvatarCheck.ok === false) {
    return res.status(likeAvatarCheck.status).json({ error: likeAvatarCheck.error });
  }

  if (isDatabaseConfigured()) {
    const story = await getStoryHydratedByIdDb(id);
    if (!story) return res.status(404).json({ error: 'Story not found.' });
    if (!(await isStoryAccessibleForInteractionPg(story, userId))) {
      return res.status(403).json({ error: 'You do not have permission to interact with this story.' });
    }
    const result = await toggleStoryLikeDb(id, userId);
    const isOwner = story.authorId === userId;
    return res.json({
      success: true,
      likesCount: result.likesCount,
      liked: result.liked,
      likedByIds: isOwner ? result.likedByIds : result.liked ? [userId] : [],
    });
  }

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
    const trustedLiker = resolveTrustedUserProfile(dir, auth.username, auth.username);
    story.viewers.unshift({
      userId,
      name: trustedLiker.name,
      username: trustedLiker.username,
      avatar: trustedLiker.avatar,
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
}));

// 15. React to Story
app.post('/api/stories/:id/react', requireAuth, storyInteractionLimiter, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { userId: claimedUserId, emoji, name, username, avatar } = req.body || {};
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!userId) return;
  const cleanEmoji = typeof emoji === 'string' ? emoji.trim().slice(0, 16) : '';
  if (!cleanEmoji) return res.status(400).json({ error: 'Valid reaction emoji is required.' });

  const reactAvatarCheck = validateOptionalAvatarField(avatar);
  if (reactAvatarCheck.ok === false) {
    return res.status(reactAvatarCheck.status).json({ error: reactAvatarCheck.error });
  }

  if (isDatabaseConfigured()) {
    const story = await getStoryHydratedByIdDb(id);
    if (!story) return res.status(404).json({ error: 'Story not found.' });
    if (!(await isStoryAccessibleForInteractionPg(story, userId))) {
      return res.status(403).json({ error: 'You do not have permission to react to this story.' });
    }
    const reactions = await reactToStoryDb(id, userId, cleanEmoji);
    const isOwner = story.authorId === userId;
    return res.json({
      success: true,
      reactions: isOwner ? reactions : reactions.filter((r) => r.userId === userId),
    });
  }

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
    const trustedReactor = resolveTrustedUserProfile(dir, auth.username, auth.username);
    story.viewers.unshift({
      userId,
      name: trustedReactor.name,
      username: trustedReactor.username,
      avatar: trustedReactor.avatar,
      viewedAt: Date.now(),
      reactedEmoji: cleanEmoji,
    });
  }
  const isOwner = story.authorId === userId;
  res.json({
    success: true,
    reactions: isOwner ? story.reactions : story.reactions.filter((r: any) => r.userId === userId),
  });
}));

// 16. Vote on Story Poll (persisted vote breakdown)
app.post('/api/stories/:id/poll', requireAuth, storyInteractionLimiter, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { userId: claimedUserId, option } = req.body || {};
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!userId) return;

  if (isDatabaseConfigured()) {
    const story = await getStoryHydratedByIdDb(id);
    if (!story || !story.poll) return res.status(404).json({ error: 'Story poll not found.' });
    if (!(await isStoryAccessibleForInteractionPg(story, userId))) {
      return res.status(403).json({ error: 'You do not have permission to vote on this story.' });
    }
    if (option !== 'A' && option !== 'B') return res.status(400).json({ error: 'Invalid option.' });
    const updatedPoll = await voteStoryPollDb(id, userId, option);
    if (!updatedPoll) return res.status(404).json({ error: 'Story poll not found.' });
    const { voterVotes, ...pollRest } = updatedPoll;
    const isOwner = story.authorId === userId;
    return res.json({
      success: true,
      poll: { ...pollRest, userVote: option, ...(isOwner ? { voterVotes } : {}) },
    });
  }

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
}));

// 17. Answer Story Question Box
app.post('/api/stories/:id/question', requireAuth, storyInteractionLimiter, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { stickerId, userId: claimedUserId, name, username, avatar, answer } = req.body || {};
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!userId) return;
  const cleanAnswer = typeof answer === 'string' ? answer.trim().slice(0, 240) : '';
  if (!cleanAnswer) return res.status(400).json({ error: 'Answer cannot be empty.' });

  const questionAvatarCheck = validateOptionalAvatarField(avatar);
  if (questionAvatarCheck.ok === false) {
    return res.status(questionAvatarCheck.status).json({ error: questionAvatarCheck.error });
  }

  if (isDatabaseConfigured()) {
    const story = await getStoryHydratedByIdDb(id);
    if (!story) return res.status(404).json({ error: 'Story not found.' });
    if (!(await isStoryAccessibleForInteractionPg(story, userId))) {
      return res.status(403).json({ error: 'You do not have permission to answer this story.' });
    }
    const dir = await findUserById(userId);
    const auth = (req as AuthenticatedRequest).auth!;
    const trustedResponder = resolveTrustedUserProfile(dir, auth.username, auth.username);
    const responseEntry = {
      id: `qres-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId,
      name: trustedResponder.name,
      username: trustedResponder.username,
      avatar: trustedResponder.avatar,
      answer: cleanAnswer,
      createdAt: Date.now(),
    };
    const result = await addStoryQuestionResponseDb(id, String(stickerId || ''), responseEntry);
    if (!result.found) return res.status(404).json({ error: 'Question sticker not found.' });
    const isOwner = story.authorId === userId;
    return res.json({
      success: true,
      responses: isOwner ? result.responses : result.responses.filter((r: any) => r.userId === userId),
    });
  }

  const story = serverStories.find((s) => s.id === id);
  if (!story) return res.status(404).json({ error: 'Story not found.' });
  if (!isStoryAccessibleForInteraction(story, userId)) {
    return res.status(403).json({ error: 'You do not have permission to answer this story.' });
  }

  const sticker = (story.stickers || []).find((st: any) => st.id === stickerId && st.type === 'question');
  if (!sticker) return res.status(404).json({ error: 'Question sticker not found.' });

  const dir = serverUserDirectory.get(userId);
  const auth = (req as AuthenticatedRequest).auth!;
  const trustedResponderMem = resolveTrustedUserProfile(dir, auth.username, auth.username);
  sticker.responses = sticker.responses || [];
  sticker.responses.unshift({
    id: `qres-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userId,
    name: trustedResponderMem.name,
    username: trustedResponderMem.username,
    avatar: trustedResponderMem.avatar,
    answer: cleanAnswer,
    createdAt: Date.now(),
  });

  const isOwner = story.authorId === userId;
  res.json({
    success: true,
    responses: isOwner ? sticker.responses : sticker.responses.filter((r: any) => r.userId === userId),
  });
}));

// 18. Emoji Slider & Countdown Reminder
app.post('/api/stories/:id/sticker-interact', requireAuth, storyInteractionLimiter, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { stickerId, userId: claimedUserId, sliderValue, toggleReminder } = req.body || {};
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedUserId);
  if (!userId) return;

  if (isDatabaseConfigured()) {
    const story = await getStoryHydratedByIdDb(id);
    if (!story) return res.status(404).json({ error: 'Story not found.' });
    if (!(await isStoryAccessibleForInteractionPg(story, userId))) {
      return res.status(403).json({ error: 'You do not have permission to interact with this story.' });
    }
    const sticker = (story.stickers || []).find((st: any) => st.id === stickerId);
    if (!sticker) return res.status(404).json({ error: 'Sticker not found.' });

    const isOwner = story.authorId === userId;
    if (sticker.type === 'slider' && typeof sliderValue === 'number' && Number.isFinite(sliderValue)) {
      const result = await interactStoryStickerDb(id, String(stickerId), userId, { sliderValue });
      const vals = result.sliderValues || {};
      return res.json({
        success: true,
        sliderValues: isOwner ? vals : { [userId]: vals[userId] },
      });
    }
    if (sticker.type === 'countdown' && toggleReminder) {
      const result = await interactStoryStickerDb(id, String(stickerId), userId, { toggleReminder: true });
      const reminderIds = result.reminderUserIds || [];
      return res.json({
        success: true,
        reminderUserIds: isOwner
          ? reminderIds
          : reminderIds.includes(userId)
          ? [userId]
          : [],
      });
    }
    return res.status(400).json({ error: 'Invalid sticker interaction.' });
  }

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
}));

// 19. Reply to Story -> Enforces replyPermission & routes into DM conversation
app.post('/api/stories/:id/reply', requireAuth, messagesSendLimiter, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { senderId: claimedSenderId, senderName, senderUsername, senderAvatar, replyText } = req.body || {};
  const uid = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedSenderId);
  if (!uid) return;
  const cleanText = typeof replyText === 'string' ? replyText.trim().slice(0, 1000) : '';
  if (!cleanText) return res.status(400).json({ error: 'Reply cannot be empty.' });

  const replyAvatarCheck = validateOptionalAvatarField(senderAvatar);
  if (replyAvatarCheck.ok === false) {
    return res.status(replyAvatarCheck.status).json({ error: replyAvatarCheck.error });
  }

  if (isDatabaseConfigured()) {
    const story = await getStoryHydratedByIdDb(id);
    if (!story) return res.status(404).json({ error: 'Story not found.' });
    if (!(await isStoryAccessibleForInteractionPg(story, uid))) {
      return res.status(403).json({ error: 'You cannot reply to this story.' });
    }

    const privMap = await getUserPrivacyMap([uid, story.authorId]);
    const senderPriv = privMap.get(uid) || defaultUserPrivacyFallback(uid);
    const authorPriv = privMap.get(story.authorId) || defaultUserPrivacyFallback(story.authorId);

    if (senderPriv.blockedUserIds.includes(story.authorId) || authorPriv.blockedUserIds.includes(uid)) {
      return res.status(403).json({ error: 'You cannot reply to this story.' });
    }
    if (story.replyPermission === 'off') {
      return res.status(403).json({ error: 'Replies are turned off for this story.' });
    }
    if (story.replyPermission === 'subscribers' && story.authorId !== uid && !senderPriv.followingIds.includes(story.authorId)) {
      return res.status(403).json({ error: 'Only subscribers can reply to this story.' });
    }

    let convId = await findDirectConversationBetweenDb(uid, story.authorId);
    const replyMemberIds = Array.from(new Set([uid, story.authorId]));
    if (!convId) {
      convId = `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      await createConversationTx({
        id: convId,
        convType: 'direct',
        isRequest: false,
        requestStatus: null,
        memberIds: replyMemberIds,
      });
    }

    const [senderRow, rawConvs] = await Promise.all([
      findUserById(uid),
      getRawConversationsForViewerDb(uid, convId),
    ]);
    const auth = (req as AuthenticatedRequest).auth!;
    const convForProg = rawConvs[0] || {
      id: convId,
      type: 'direct',
      isRequest: false,
      memberIds: replyMemberIds,
    };

    const trustedReplySender = resolveTrustedUserProfile(senderRow, auth.username, auth.username);
    const msg = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      conversationId: convId,
      senderId: uid,
      senderName: trustedReplySender.name,
      senderUsername: trustedReplySender.username,
      senderAvatar: trustedReplySender.avatar,
      text: cleanText,
      timestamp: Date.now(),
      status: 'sent' as const,
      storyReply: {
        storyId: story.id,
        thumbnailUrl: story.thumbnailUrl || story.mediaUrl,
        authorName: story.authorName,
        mediaType: story.mediaType,
      },
    };

    const progression = applyConversationActivityProgression(
      convForProg,
      uid,
      replyMemberIds,
      msg,
      req.body?.clientDateKey
    );

    await persistConversationSendTx({
      msg: {
        id: msg.id,
        conversationId: convId,
        senderId: uid,
        text: msg.text,
        status: 'sent',
        storyReply: msg.storyReply,
        timestampMs: msg.timestamp,
      },
      chatStreak: progression.chatStreak,
      petState: progression.petState,
    });

    broadcastSocialEvent(
      {
        type: 'dm:message',
        conversationId: convId,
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
          conversationId: convId,
          chatStreak: progression.chatStreak,
          petState: progression.petState,
          streakExtendedToday: progression.streakExtendedToday,
          xpGained: progression.xpGained,
          leveledUp: progression.leveledUp,
        },
        replyMemberIds
      );
    }
    return res.json({
      success: true,
      conversationId: convId,
      message: msg,
      chatStreak: progression.chatStreak,
      petState: progression.petState,
      streakExtendedToday: progression.streakExtendedToday,
      xpGained: progression.xpGained,
      leveledUp: progression.leveledUp,
    });
  }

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
    const trustedStoryAuthor = resolveTrustedUserProfile(dir, 'creator', story.authorName || 'Creator');
    conv = {
      id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'direct',
      memberIds: Array.from(new Set([uid, story.authorId])),
      participants: [
        {
          id: story.authorId,
          name: trustedStoryAuthor.name,
          username: trustedStoryAuthor.username,
          avatar: trustedStoryAuthor.avatar,
          isVerified: trustedStoryAuthor.isVerified,
          isOnline: isUserVisiblyOnline(story.authorId),
        },
      ],
      unreadCount: 0,
      isRequest: false,
      messages: [],
    };
    serverConversations.unshift(conv);
  }

  const trustedReplySenderMem = resolveTrustedUserProfile(senderDir, auth.username, auth.username);
  const msg = {
    id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    conversationId: conv.id,
    senderId: uid,
    senderName: trustedReplySenderMem.name,
    senderUsername: trustedReplySenderMem.username,
    senderAvatar: trustedReplySenderMem.avatar,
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
}));

// 20. Story Archive & Highlights CRUD
app.get('/api/stories/archive', requireAuth, asyncHandler(async (req, res) => {
  const userId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, req.query.userId);
  if (!userId) return;

  if (isDatabaseConfigured()) {
    const stories = await getArchivedStoriesForAuthorDb(userId);
    const archived = stories
      .filter((s) => s.authorId === userId && s.isArchived !== false)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((s) => formatStoryForViewer(s, userId));
    return res.json({ success: true, archiveStories: archived });
  }

  const archived = serverStories
    .filter((s) => s.authorId === userId && s.isArchived !== false)
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((s) => formatStoryForViewer(s, userId));
  res.json({ success: true, archiveStories: archived });
}));

app.post('/api/highlights', requireAuth, storyInteractionLimiter, asyncHandler(async (req, res) => {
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
  const safeCover = coverImage ? validateMediaSource(coverImage, 'photo') : null;
  if (coverImage && !safeCover) {
    return res.status(400).json({ error: 'Invalid highlight cover image URL.' });
  }

  if (isDatabaseConfigured()) {
    const loadedStories: any[] = [];
    for (const sid of cleanStoryIds) {
      const st = await getStoryHydratedByIdDb(sid);
      if (!st) return res.status(404).json({ error: 'Referenced story not found.' });
      if (st.authorId !== ownerId) {
        return res.status(403).json({ error: 'You can only add your own stories to a highlight.' });
      }
      loadedStories.push(st);
    }
    const firstStory = loadedStories[0];
    const highlight = await createHighlightDb({
      id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ownerId,
      title: cleanTitle,
      coverImage: safeCover || firstStory?.thumbnailUrl || firstStory?.mediaUrl || '',
      storyIds: cleanStoryIds,
      createdAt: Date.now(),
    });
    return res.json({ success: true, highlight });
  }

  for (const sid of cleanStoryIds) {
    const st = serverStories.find((s) => s.id === sid);
    if (!st) return res.status(404).json({ error: 'Referenced story not found.' });
    if (st.authorId !== ownerId) {
      return res.status(403).json({ error: 'You can only add your own stories to a highlight.' });
    }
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
}));

app.patch('/api/highlights/:id', requireAuth, storyInteractionLimiter, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { ownerId: claimedOwnerId, title, coverImage, storyIds } = req.body || {};
  const ownerId = resolveAuthorizedUserId(req as AuthenticatedRequest, res, claimedOwnerId);
  if (!ownerId) return;

  if (isDatabaseConfigured()) {
    const hl = await getHighlightByIdDb(id);
    if (!hl) return res.status(404).json({ error: 'Highlight not found.' });
    if (hl.ownerId !== ownerId) return res.status(403).json({ error: 'Forbidden: you do not own this highlight.' });

    const updates: { title?: string; coverImage?: string; storyIds?: string[] } = {};
    if (Array.isArray(storyIds) && storyIds.length > 0) {
      const cleanStoryIds = Array.from(new Set(storyIds.map(String).filter(Boolean))).slice(0, 100);
      for (const sid of cleanStoryIds) {
        const st = await getStoryHydratedByIdDb(sid);
        if (!st) return res.status(404).json({ error: 'Referenced story not found.' });
        if (st.authorId !== ownerId && !(hl.storyIds || []).includes(sid)) {
          return res.status(403).json({ error: 'You can only add your own stories to a highlight.' });
        }
      }
      updates.storyIds = cleanStoryIds;
    }
    if (typeof title === 'string' && title.trim()) updates.title = title.trim().slice(0, 40);
    if (typeof coverImage === 'string' && coverImage.trim()) {
      const safeCover = validateMediaSource(coverImage, 'photo');
      if (!safeCover) return res.status(400).json({ error: 'Invalid highlight cover image URL.' });
      updates.coverImage = safeCover;
    }

    const updated = await updateHighlightDb(id, updates);
    return res.json({ success: true, highlight: updated || hl });
  }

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
}));

app.delete('/api/highlights/:id', requireAuth, storyInteractionLimiter, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const ownerId = resolveAuthorizedUserId(
    req as AuthenticatedRequest,
    res,
    req.query.userId ?? req.body?.userId
  );
  if (!ownerId) return;

  if (isDatabaseConfigured()) {
    const hl = await getHighlightByIdDb(id);
    if (!hl) return res.status(404).json({ error: 'Highlight not found.' });
    if (hl.ownerId !== ownerId) {
      return res.status(403).json({ error: 'Forbidden: you do not own this highlight.' });
    }
    await deleteHighlightDb(id);
    return res.json({ success: true, deletedId: id });
  }

  const idx = serverHighlights.findIndex((h) => h.id === id);
  if (idx === -1) return res.status(404).json({ error: 'Highlight not found.' });
  if (serverHighlights[idx].ownerId !== ownerId) {
    return res.status(403).json({ error: 'Forbidden: you do not own this highlight.' });
  }
  serverHighlights.splice(idx, 1);
  res.json({ success: true, deletedId: id });
}));

// 21. Moderation Report endpoint (Messages & Stories)
app.post('/api/reports', requireAuth, reportsLimiter, asyncHandler(async (req, res) => {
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

  if (isDatabaseConfigured()) {
    await insertReportDb(report);
    return res.json({ success: true, report });
  }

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
}));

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
app.post('/api/user/daily-reward', requireAuth, rewardLimiter, asyncHandler(async (req, res) => {
  const userId = (req as AuthenticatedRequest).auth!.userId;
  const now = Date.now();
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;
  const record = isDatabaseConfigured()
    ? await getDailyRewardDb(userId)
    : dailyRewardByUser.get(userId);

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
  if (isDatabaseConfigured()) {
    await upsertDailyReward(userId, now, newStreak);
  } else {
    dailyRewardByUser.set(userId, { lastClaimTimestamp: now, streakDays: newStreak });
    saveSocialDb();
  }

  res.json({
    success: true,
    newStreak,
    awardedMoneyPoints,
    claimTimestamp: now,
    resetOccurred,
  });
}));

// Daily Store Free Hearts endpoint (Server-authoritative cooldown per authenticated user)
app.post('/api/store/daily-hearts', requireAuth, rewardLimiter, asyncHandler(async (req, res) => {
  const userId = (req as AuthenticatedRequest).auth!.userId;
  const now = Date.now();
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;
  const record = isDatabaseConfigured()
    ? await getStoreHeartsClaimDb(userId)
    : storeHeartsByUser.get(userId);

  if (record?.lastClaimTimestamp && now - record.lastClaimTimestamp < ONE_DAY_MS) {
    return res.status(400).json({ error: 'Free Store Hearts already claimed today!' });
  }

  if (isDatabaseConfigured()) {
    await upsertStoreHeartsClaim(userId, now);
  } else {
    storeHeartsByUser.set(userId, { lastClaimTimestamp: now });
    saveSocialDb();
  }

  res.json({
    success: true,
    awardedHearts: 10,
    claimTimestamp: now,
  });
}));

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
app.post('/api/telegram/verify-channel', requireAuth, telegramLimiter, asyncHandler(async (req, res) => {
  const userId = (req as AuthenticatedRequest).auth!.userId;
  const { telegramUserId, hasOpenedChannel } = req.body || {};
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const botConfigured = Boolean(botToken && botToken !== 'MY_TELEGRAM_BOT_TOKEN');
  let cleanTgId: string | null = null;

  if (telegramUserId !== undefined && telegramUserId !== null && String(telegramUserId).trim() !== '') {
    cleanTgId = String(telegramUserId).trim();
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
            const alreadyAwarded = isDatabaseConfigured()
              ? await hasTelegramVerificationDb(userId)
              : telegramVerifiedAtByUser.has(userId);
            if (!alreadyAwarded) {
              if (isDatabaseConfigured()) {
                await upsertTelegramVerification(userId, Date.now(), cleanTgId);
              } else {
                telegramVerifiedAtByUser.set(userId, Date.now());
                saveSocialDb();
              }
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

  const alreadyAwarded = isDatabaseConfigured()
    ? await hasTelegramVerificationDb(userId)
    : telegramVerifiedAtByUser.has(userId);
  if (!alreadyAwarded) {
    if (isDatabaseConfigured()) {
      await upsertTelegramVerification(userId, Date.now(), cleanTgId);
    } else {
      telegramVerifiedAtByUser.set(userId, Date.now());
      saveSocialDb();
    }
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
}));

// HTTP server for Express + WebSockets
const server = http.createServer(app);
const wss = new WebSocketServer({
  server,
  verifyClient: ({ req }, done) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const host = typeof req.headers.host === 'string' ? req.headers.host : undefined;
    if (!isOriginAllowed(origin, host, req.socket?.remoteAddress)) {
      logEvent('warn', 'ws_origin_denied', { origin: origin || null, host: host || null });
      return done(false, 403, 'Origin not allowed');
    }
    const upgradeToken = extractBearerToken(req) || extractSessionCookie(req);
    if (!upgradeToken) {
      logEvent('warn', 'ws_auth_denied', { reason: 'missing_credentials' });
      return done(false, 401, 'Authentication required');
    }
    void verifySessionTokenAsync(upgradeToken)
      .then((session) => {
        if (!session) {
          logEvent('warn', 'ws_auth_denied', { reason: 'invalid_or_expired_session' });
          return done(false, 401, 'Invalid or expired session');
        }
        wsAuthSessions.set(req, { session, token: upgradeToken });
        return done(true);
      })
      .catch(() => {
        logEvent('warn', 'ws_auth_denied', { reason: 'verification_error' });
        return done(false, 401, 'Authentication failed');
      });
  },
});

const wsSessionSweepTimer = setInterval(() => {
  void (async () => {
    const snapshot = Array.from(socketSessions.entries());
    const now = Date.now();
    for (const [ws, meta] of snapshot) {
      try {
        const expired = now > meta.expiresAt;
        const active = expired ? null : await verifySessionTokenAsync(meta.token);
        if (!active || active.jti !== meta.jti || active.userId !== meta.userId) {
          await disconnectSocketsForSession(
            meta.jti,
            4401,
            expired ? 'Session expired' : 'Session revoked',
            'Your session has expired or been revoked.'
          );
        }
      } catch {
        // Ignore transient lookup errors; next sweep or message will re-check
      }
    }
  })();
}, 30000);
wsSessionSweepTimer.unref();

wss.on('connection', (ws, req) => {
  const verifiedAuth = wsAuthSessions.get(req);
  if (!verifiedAuth) {
    try {
      ws.close(4401, 'Authentication required');
    } catch {}
    return;
  }
  wsAuthSessions.delete(req);

  const { session, token } = verifiedAuth;
  registerAuthenticatedSocket(ws, session, token);
  void broadcastCurrentPresence().catch(() => {});

  ws.on('message', async (messageData) => {
    try {
      const meta = socketSessions.get(ws);
      if (!meta || Date.now() > meta.expiresAt) {
        if (meta) {
          await disconnectSocketsForSession(
            meta.jti,
            4401,
            'Session expired',
            'Your session has expired.'
          );
        } else {
          ws.close(4401, 'Authentication required');
        }
        return;
      }

      const activeSession = await verifySessionTokenAsync(meta.token);
      if (!activeSession || activeSession.jti !== meta.jti || activeSession.userId !== meta.userId) {
        await disconnectSocketsForSession(
          meta.jti,
          4401,
          'Session revoked',
          'Your session has expired or been signed out.'
        );
        return;
      }

      const data = JSON.parse(messageData.toString());
      const verifiedUid = activeSession.userId;

      if (data.type === 'social:auth' || data.type === 'social:identify') {
        const frameToken =
          typeof data.token === 'string' && data.token.trim() ? data.token.trim() : null;
        if (frameToken && frameToken !== meta.token) {
          const frameSession = await verifySessionTokenAsync(frameToken);
          if (
            !frameSession ||
            frameSession.jti !== meta.jti ||
            frameSession.userId !== meta.userId
          ) {
            ws.send(
              JSON.stringify({
                type: 'auth:error',
                code: 'session_mismatch',
                error: 'Open a new authenticated WebSocket connection to switch accounts.',
              })
            );
            return;
          }
        }

        // Sync expiry if session was refreshed over HTTP
        if (activeSession.expiresAt > meta.expiresAt) {
          meta.expiresAt = activeSession.expiresAt;
        }

        const hasPrivacyFlag =
          typeof data.showActivityStatus === 'boolean' ||
          typeof data.readReceiptsEnabled === 'boolean' ||
          typeof data.typingIndicatorsEnabled === 'boolean';

        if (isDatabaseConfigured()) {
          if (hasPrivacyFlag) {
            const priv = await getUserPrivacyState(verifiedUid);
            if (typeof data.showActivityStatus === 'boolean') priv.showActivityStatus = data.showActivityStatus;
            if (typeof data.readReceiptsEnabled === 'boolean') priv.readReceiptsEnabled = data.readReceiptsEnabled;
            if (typeof data.typingIndicatorsEnabled === 'boolean') priv.typingIndicatorsEnabled = data.typingIndicatorsEnabled;
            await upsertUserPrivacy(priv);
          }
        } else {
          const priv = getOrCreateUserPrivacy(verifiedUid);
          if (typeof data.showActivityStatus === 'boolean') priv.showActivityStatus = data.showActivityStatus;
          if (typeof data.readReceiptsEnabled === 'boolean') priv.readReceiptsEnabled = data.readReceiptsEnabled;
          if (typeof data.typingIndicatorsEnabled === 'boolean') priv.typingIndicatorsEnabled = data.typingIndicatorsEnabled;
        }
        await broadcastCurrentPresence();
      } else if (data.type === 'dm:typing') {
        const convId = typeof data.conversationId === 'string' ? data.conversationId : '';
        if (!convId) return;
        const isTyping = Boolean(data.isTyping);
        const safeUserName = String(data.userName || 'Someone').slice(0, 60);

        if (isDatabaseConfigured()) {
          const priv = await getUserPrivacyState(verifiedUid);
          if (!priv.typingIndicatorsEnabled) return;
          const memberIds = await getConversationMemberIdsDb(convId);
          if (memberIds.length === 0 || !memberIds.includes(verifiedUid)) return;
          broadcastSocialEvent(
            {
              type: 'dm:typing',
              conversationId: convId,
              userId: verifiedUid,
              userName: safeUserName,
              isTyping,
            },
            memberIds
          );
        } else {
          const priv = getOrCreateUserPrivacy(verifiedUid);
          if (!priv.typingIndicatorsEnabled) return;
          const conv = serverConversations.find((c) => c.id === convId);
          if (!conv) return;
          const memberIds = getConversationMemberIds(conv);
          if (!memberIds.includes(verifiedUid)) return;
          conv.isTyping = isTyping;
          conv.typingUserId = isTyping ? verifiedUid : undefined;
          conv.typingUserName = isTyping ? safeUserName : undefined;

          broadcastSocialEvent(
            {
              type: 'dm:typing',
              conversationId: conv.id,
              userId: verifiedUid,
              userName: safeUserName,
              isTyping,
            },
            memberIds
          );
        }
      }
    } catch {
      // Ignore invalid socket payloads
    }
  });

  ws.on('close', async () => {
    const { uid } = unregisterAuthenticatedSocket(ws);
    if (uid) {
      await broadcastCurrentPresence().catch(() => {});
    }
  });
});

// ================= EMAIL SERVICE & ENDPOINTS =================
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

const APPS_SCRIPT_EXEC_PATH_REGEX = /^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;
const APPS_SCRIPT_TIMEOUT_MS = 10_000;
const APPS_SCRIPT_JSON_CONTENT_TYPE_REGEX = /^application\/json(?:\s*;|$)/i;

type EmailDispatchResult = {
  sent: boolean;
  provider: 'apps_script' | 'smtp' | 'none';
};

function getAppsScriptMailConfig():
  | { configured: false }
  | { configured: true; ok: false; reason: string }
  | { configured: true; ok: true; url: string; secret: string; senderName: string } {
  const rawUrl = (process.env.GOOGLE_APPS_SCRIPT_MAIL_URL || '').trim();
  const secret = (process.env.GOOGLE_APPS_SCRIPT_MAIL_SECRET || '').trim();
  if (!rawUrl && !secret) {
    return { configured: false };
  }
  if (!rawUrl || secret.length < 32) {
    return { configured: true, ok: false, reason: 'missing_or_short_config' };
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { configured: true, ok: false, reason: 'invalid_url' };
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname !== 'script.google.com' ||
    parsed.port !== '' ||
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.search !== '' ||
    parsed.hash !== '' ||
    !APPS_SCRIPT_EXEC_PATH_REGEX.test(parsed.pathname)
  ) {
    return { configured: true, ok: false, reason: 'invalid_relay_endpoint' };
  }
  const senderName =
    (process.env.EMAIL_FROM_NAME || 'enmmoe')
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, 60) || 'enmmoe';
  return {
    configured: true,
    ok: true,
    url: parsed.toString(),
    secret,
    senderName,
  };
}

async function sendViaAppsScriptRelay(
  params: { to: string; subject: string; text: string; html: string },
  config: { url: string; secret: string; senderName: string }
): Promise<boolean> {
  const signal = AbortSignal.timeout(APPS_SCRIPT_TIMEOUT_MS);
  try {
    const hop1 = await fetch(config.url, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret: config.secret,
        to: params.to,
        subject: params.subject,
        text: params.text,
        html: params.html,
        senderName: config.senderName,
      }),
      signal,
    });
    await hop1.body?.cancel().catch(() => {});

    if (hop1.status !== 301 && hop1.status !== 302 && hop1.status !== 303) {
      logEvent('error', 'email.apps_script_failed', {
        reason: 'unexpected_initial_status',
        status: hop1.status,
      });
      return false;
    }

    const location = hop1.headers.get('location');
    if (!location) {
      logEvent('error', 'email.apps_script_failed', {
        reason: 'missing_redirect_location',
        status: hop1.status,
      });
      return false;
    }

    let redirectUrl: URL;
    try {
      redirectUrl = new URL(location);
    } catch {
      logEvent('error', 'email.apps_script_failed', {
        reason: 'invalid_redirect_location',
      });
      return false;
    }

    if (
      redirectUrl.protocol !== 'https:' ||
      redirectUrl.hostname !== 'script.googleusercontent.com' ||
      redirectUrl.port !== '' ||
      redirectUrl.username !== '' ||
      redirectUrl.password !== ''
    ) {
      logEvent('error', 'email.apps_script_failed', {
        reason: 'disallowed_redirect_target',
      });
      return false;
    }

    const hop2 = await fetch(redirectUrl.toString(), {
      method: 'GET',
      redirect: 'error',
      signal,
    });

    if (hop2.status !== 200) {
      await hop2.body?.cancel().catch(() => {});
      logEvent('error', 'email.apps_script_failed', {
        reason: 'unexpected_final_status',
        status: hop2.status,
      });
      return false;
    }

    const contentType = (hop2.headers.get('content-type') || '').trim();
    if (!APPS_SCRIPT_JSON_CONTENT_TYPE_REGEX.test(contentType)) {
      await hop2.body?.cancel().catch(() => {});
      logEvent('error', 'email.apps_script_failed', {
        reason: 'unexpected_content_type',
      });
      return false;
    }

    const rawBody = await hop2.text();
    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      logEvent('error', 'email.apps_script_failed', {
        reason: 'invalid_json_response',
      });
      return false;
    }

    if (
      !payload ||
      typeof payload !== 'object' ||
      Array.isArray(payload) ||
      (payload as { ok?: unknown }).ok !== true
    ) {
      const remainingQuota =
        payload && typeof payload === 'object' && typeof (payload as { remainingQuota?: unknown }).remainingQuota === 'number'
          ? (payload as { remainingQuota: number }).remainingQuota
          : undefined;
      logEvent('error', 'email.apps_script_failed', {
        reason: 'relay_rejected',
        ...(remainingQuota !== undefined ? { remainingQuota } : {}),
      });
      return false;
    }

    return true;
  } catch (err) {
    const errName = err instanceof Error ? err.name : 'Error';
    logEvent('error', 'email.apps_script_failed', {
      reason: errName === 'TimeoutError' || errName === 'AbortError' ? 'timeout' : 'network_error',
    });
    return false;
  }
}

async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<EmailDispatchResult> {
  const appsScriptConfig = getAppsScriptMailConfig();
  if (appsScriptConfig.configured) {
    if ('reason' in appsScriptConfig) {
      logEvent('error', 'email.apps_script_misconfigured', {
        reason: appsScriptConfig.reason,
      });
      return { sent: false, provider: 'apps_script' };
    }
    const sent = await sendViaAppsScriptRelay(params, appsScriptConfig);
    return { sent, provider: 'apps_script' };
  }

  const transporter = createMailTransporter();
  if (!transporter) {
    return { sent: false, provider: 'none' };
  }
  try {
    await transporter.sendMail({
      from: process.env.SMTP_FROM || `"enmmoe" <no-reply@${process.env.SMTP_HOST}>`,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });
    return { sent: true, provider: 'smtp' };
  } catch (err) {
    logEvent('error', 'email.smtp_dispatch_failed', {
      message: err instanceof Error ? err.message : 'SMTP error',
    });
    return { sent: false, provider: 'smtp' };
  }
}

// 1. Send Email Verification Code (public for signup verification; rate-limited + CSPRNG + hashed at rest)
app.post('/api/email/send-verification', emailSendVerifyLimiter, asyncHandler(async (req, res) => {
  const { email, userName, purpose: rawPurpose } = req.body || {};
  const purpose = normalizeEmailVerificationPurpose(rawPurpose);
  const { token: sessionToken } = extractAuthCredentials(req);
  const verifiedSession = await verifySessionTokenAsync(sessionToken);
  const boundUserId = verifiedSession?.userId;

  const cleanEmail = normalizeAndValidateEmail(email);
  if (!cleanEmail) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }

  const useDb = isDatabaseConfigured();
  const existingCred = useDb
    ? await findAuthCredentialByIdentifier(cleanEmail)
    : findCredentialByIdentifier(cleanEmail);
  const existingOwnerId = useDb
    ? (existingCred as any)?.user_id
    : (existingCred as any)?.userId;

  if (purpose === 'signup') {
    // Reject already-registered email addresses early for signup verification.
    if (existingCred && (!boundUserId || existingOwnerId !== boundUserId)) {
      return res.status(409).json({
        error: 'An account with that email address already exists. Please sign in instead.',
      });
    }
  } else if (purpose === 'password_reset') {
    // Prevent email enumeration: return generic success without sending if no account exists.
    if (!existingCred) {
      return res.json({
        success: true,
        message: 'If an account matches that email, a reset code has been sent.',
        email: cleanEmail,
        purpose,
        smtpSent: true,
      });
    }
  }

  let code = '';
  let expiresAt = 0;
  let dbChallengeId: string | null = null;

  if (useDb) {
    const material = generateEmailVerificationChallengeMaterial(cleanEmail);
    code = material.code;
    expiresAt = material.expiresAt;
    try {
      const created = await createEmailVerificationChallengeDb({
        email: cleanEmail,
        purpose,
        userId: purpose === 'password_reset' ? existingOwnerId ?? null : boundUserId ?? null,
        codeHash: material.codeHash,
        codeSalt: material.salt,
        expiresAt: material.expiresAt,
        maxAttempts: material.maxAttempts,
      });
      dbChallengeId = created.id;
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) {
        logEvent('error', 'email_verifications_schema_missing', { route: '/api/email/send-verification', purpose });
        return res.status(503).json({
          error: purpose === 'password_reset'
            ? 'Password reset requires database migration 006.'
            : 'Email verification service is temporarily unavailable. Please try again later.',
          code: err?.code === '42703' ? 'schema_upgrade_required' : undefined,
        });
      }
      throw err;
    }
  } else {
    const created = createEmailVerificationChallenge(
      cleanEmail,
      purpose === 'password_reset' ? existingOwnerId : boundUserId,
      Date.now(),
      purpose
    );
    code = created.code;
    expiresAt = created.expiresAt;
  }

  const plainUserName =
    typeof userName === 'string' && userName.trim()
      ? userName.replace(/[\r\n]+/g, ' ').trim().slice(0, 60)
      : 'there';
  const safeUserName = escapeHtml(plainUserName);

  const verificationText = [
    `Hi ${plainUserName},`,
    '',
    `Your enmmoe verification code is: ${code}`,
    '',
    'This code will expire in 10 minutes. If you did not request this code, please disregard this email.',
  ].join('\n');

  const verificationHtml = `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #e4e4e7; border-radius: 16px; background: #ffffff;">
            <div style="text-align: center; margin-bottom: 20px;">
              <h2 style="color: #0A84FF; margin: 0; font-size: 22px;">enmmoe</h2>
              <p style="color: #71717a; font-size: 13px; margin: 4px 0 0 0;">Email Verification</p>
            </div>
            <p style="color: #27272a; font-size: 14px;">Hi ${safeUserName},</p>
            <p style="color: #52525b; font-size: 14px; line-height: 1.5;">
              Use the 6-digit verification code below to verify your email address:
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
        `;

  const dispatchResult = await sendTransactionalEmail({
    to: cleanEmail,
    subject: 'Your enmmoe Verification Code',
    text: verificationText,
    html: verificationHtml,
  });
  const emailDispatchedViaSmtp = dispatchResult.sent;

  // Never pretend a code was sent or leak preview codes in production.
  if (!emailDispatchedViaSmtp && process.env.NODE_ENV === 'production') {
    if (useDb && dbChallengeId) {
      await deletePendingEmailVerificationChallengeDb(dbChallengeId).catch(() => {});
    } else {
      deleteEmailVerificationChallenge(cleanEmail, purpose);
    }
    return res.status(503).json({
      error: 'Email verification service is temporarily unavailable. Please try again later.',
    });
  }

  if (!useDb) {
    saveSocialDb();
  }

  const exposePreviewCode = !emailDispatchedViaSmtp && process.env.NODE_ENV !== 'production';
  if (exposePreviewCode) {
    logEvent('info', 'email.verification_preview_generated', { emailDomain: cleanEmail.split('@')[1] || '' });
  }

  res.json({
    success: true,
    message: `Verification code sent to ${cleanEmail}`,
    email: cleanEmail,
    expiresAt,
    smtpSent: emailDispatchedViaSmtp,
    ...(exposePreviewCode ? { previewCode: code } : {}),
  });
}));

// 2. Verify Email Code (single-use, expiring, 5-attempt lockout, timing-safe HMAC check)
app.post('/api/email/verify-code', emailVerifyCodeLimiter, asyncHandler(async (req, res) => {
  const { email, code, purpose: rawPurpose } = req.body || {};
  const purpose = normalizeEmailVerificationPurpose(rawPurpose);
  const cleanEmail = normalizeAndValidateEmail(email);
  if (!cleanEmail || code === undefined || code === null || !String(code).trim()) {
    return res.status(400).json({ error: 'Email and verification code are required.' });
  }

  const useDb = isDatabaseConfigured();
  let result;
  if (useDb) {
    try {
      result = await verifyEmailVerificationCodeDb(cleanEmail, String(code), Date.now(), undefined, purpose);
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) {
        logEvent('error', 'email_verifications_schema_missing', { route: '/api/email/verify-code', purpose });
        return res.status(503).json({
          error: purpose === 'password_reset'
            ? 'Password reset requires database migration 006.'
            : 'Email verification service is temporarily unavailable. Please try again later.',
          code: err?.code === '42703' ? 'schema_upgrade_required' : undefined,
        });
      }
      throw err;
    }
  } else {
    result = verifyEmailVerificationCode(cleanEmail, String(code), Date.now(), purpose);
  }

  if (result.ok === false) {
    if (!useDb) {
      saveSocialDb();
    }
    return res.status(result.status).json({ error: result.error });
  }

  if (!useDb) {
    saveSocialDb();
  }

  const confirmationLog = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ownerUserId: result.userId,
    email: result.email,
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
    email: result.email,
    isVerified: true,
    emailVerificationToken: result.emailVerificationToken,
    verificationExpiresAt: result.verificationExpiresAt,
  });
}));

// 3. Send Message to User's Email (authenticated + rate-limited; prevents open relay)
app.post('/api/email/send-message', requireAuth, emailSendMessageLimiter, asyncHandler(async (req, res) => {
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
  const useDb = isDatabaseConfigured();
  const cred = useDb
    ? await findAuthCredentialByUserId(auth.userId)
    : authCredentialsByUserId.get(auth.userId);
  if (auth.role !== 'admin') {
    const isLinkedEmail = cred?.email && cred.email.toLowerCase() === cleanEmail;
    let isVerifiedByCaller = false;
    if (!isLinkedEmail) {
      if (useDb) {
        try {
          isVerifiedByCaller = await hasVerifiedEmailForUserDb(cleanEmail, auth.userId);
        } catch (err: any) {
          if (err?.code === '42P01') {
            isVerifiedByCaller = false;
          } else {
            throw err;
          }
        }
      } else {
        isVerifiedByCaller = verifiedEmailOwners.get(cleanEmail) === auth.userId;
      }
    }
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

  const messageHtml = `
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
        `;

  const dispatchResult = await sendTransactionalEmail({
    to: cleanEmail,
    subject: cleanSubject,
    text: cleanMessage,
    html: messageHtml,
  });
  const smtpSent = dispatchResult.sent;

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
}));

// 4. Get Email Sent Logs (restricted to verified owner or admin)
app.get('/api/email/logs', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const rawEmail = typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : '';
  const cred = isDatabaseConfigured()
    ? await findAuthCredentialByUserId(auth.userId)
    : authCredentialsByUserId.get(auth.userId);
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
    let matchesOtherAccount = false;
    if (isDatabaseConfigured()) {
      const matchedCred = await findAuthCredentialByIdentifier(rawEmail);
      matchesOtherAccount = Boolean(
        matchedCred &&
          matchedCred.user_id !== auth.userId &&
          matchedCred.email?.toLowerCase() === rawEmail
      );
    } else {
      matchesOtherAccount = Array.from(authCredentialsByUserId.values()).some(
        (c) => c.userId !== auth.userId && c.email?.toLowerCase() === rawEmail
      );
    }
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
}));

// ================= STAGE 5: NOTIFICATIONS, POSTS, WEBTOON STATE & ACHIEVEMENTS =================

function sendSchemaUpgrade503(res: express.Response) {
  return res.status(503).json({
    error: 'This feature requires database migration 006.',
    code: 'schema_upgrade_required',
  });
}

function isInQuietHoursNow(priv: Partial<ServerUserPrivacy>): boolean {
  if (!priv.quietHoursEnabled) return false;
  const parseMins = (t?: string) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || ''));
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]);
  };
  const start = parseMins(priv.quietHoursStart);
  const end = parseMins(priv.quietHoursEnd);
  if (start === null || end === null) return false;
  const now = new Date();
  const cur = now.getHours() * 60 + now.getMinutes();
  return start <= end ? cur >= start && cur < end : cur >= start || cur < end;
}

const NOTIF_PREF_MAP: Record<string, string> = {
  like: 'likes',
  comment: 'comments',
  follow: 'follows',
  message: 'messages',
  streak: 'streaks',
  achievement: 'achievements',
  new_episode: 'newEpisodes',
  repost: 'likes',
};

async function emitNotification(params: {
  recipientId: string;
  actorId?: string | null;
  type: 'like' | 'comment' | 'follow' | 'message' | 'streak' | 'achievement' | 'new_episode' | 'repost' | 'system';
  title: string;
  body: string;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, any>;
}): Promise<void> {
  if (!params.recipientId || (params.actorId && params.actorId === params.recipientId)) return;
  try {
    const priv = isDatabaseConfigured()
      ? await getUserPrivacyState(params.recipientId).catch(() => null)
      : getOrCreateUserPrivacy(params.recipientId);
    if (priv && params.actorId && Array.isArray(priv.blockedUserIds) && priv.blockedUserIds.includes(params.actorId)) {
      return;
    }
    const prefKey = NOTIF_PREF_MAP[params.type];
    if (priv && prefKey && priv.notificationPrefs && priv.notificationPrefs[prefKey] === false) {
      return;
    }
    if (priv && params.type === 'streak' && priv.readingStreakNotifs === false) {
      return;
    }
    if (priv && isInQuietHoursNow(priv) && params.type !== 'system') {
      return;
    }
    const id = `notif-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const createdAt = Date.now();
    if (isDatabaseConfigured()) {
      await createNotificationDb({
        id,
        recipientId: params.recipientId,
        actorId: params.actorId ?? null,
        notifType: params.type,
        title: params.title.slice(0, 120),
        body: params.body.slice(0, 300),
        targetType: params.targetType ?? null,
        targetId: params.targetId ?? null,
        metadata: params.metadata,
      }).catch(() => {});
    } else {
      const actorDir = params.actorId ? serverUserDirectory.get(params.actorId) : undefined;
      const list = serverNotificationsByUser.get(params.recipientId) || [];
      list.unshift({
        id,
        recipientId: params.recipientId,
        actorId: params.actorId || undefined,
        actorName: actorDir?.name,
        actorUsername: actorDir?.username,
        actorAvatar: actorDir?.avatar,
        type: params.type,
        title: params.title.slice(0, 120),
        body: params.body.slice(0, 300),
        targetType: params.targetType,
        targetId: params.targetId,
        metadata: params.metadata || {},
        isRead: false,
        createdAt,
      });
      if (list.length > 100) list.length = 100;
      serverNotificationsByUser.set(params.recipientId, list);
      saveSocialDb();
    }
    broadcastSocialEvent(
      {
        type: 'notif:new',
        notification: {
          id,
          recipientId: params.recipientId,
          actorId: params.actorId || undefined,
          type: params.type,
          title: params.title.slice(0, 120),
          body: params.body.slice(0, 300),
          targetType: params.targetType,
          targetId: params.targetId,
          metadata: params.metadata || {},
          isRead: false,
          createdAt,
        },
      },
      [params.recipientId]
    );
  } catch {
    // Non-fatal notification delivery failure
  }
}

app.get('/api/notifications', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  if (isDatabaseConfigured()) {
    try {
      const notifications = await getNotificationsForUserDb(auth.userId, 60);
      const unreadCount = notifications.filter((n) => !n.isRead).length;
      return res.json({ success: true, notifications, unreadCount });
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) return sendSchemaUpgrade503(res);
      throw err;
    }
  }
  const notifications = (serverNotificationsByUser.get(auth.userId) || []).slice(0, 60);
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  res.json({ success: true, notifications, unreadCount });
}));

app.post('/api/notifications/read', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String).filter(Boolean).slice(0, 200) : undefined;
  if (isDatabaseConfigured()) {
    try {
      const updated = await markNotificationsReadDb(auth.userId, ids);
      return res.json({ success: true, updated });
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) return sendSchemaUpgrade503(res);
      throw err;
    }
  }
  const list = serverNotificationsByUser.get(auth.userId) || [];
  let updated = 0;
  const idSet = ids && ids.length > 0 ? new Set(ids) : null;
  for (const n of list) {
    if (!n.isRead && (!idSet || idSet.has(n.id))) {
      n.isRead = true;
      n.readAt = Date.now();
      updated++;
    }
  }
  if (updated > 0) saveSocialDb();
  res.json({ success: true, updated });
}));

// Posts CRUD & Engagement
function hydrateJsonPost(post: any, viewerId: string) {
  const rxMap = serverPostReactions.get(post.id) || new Map<string, string>();
  const reactionCounts: Record<string, number> = {};
  for (const emoji of rxMap.values()) {
    reactionCounts[emoji] = (reactionCounts[emoji] || 0) + 1;
  }
  const comments = (serverPostComments.get(post.id) || []).map((c: any) => {
    const likesSet = serverPostCommentLikes.get(c.id) || new Set<string>();
    return { ...c, likes: likesSet.size, isLiked: likesSet.has(viewerId) };
  });
  const bmSet = serverPostBookmarks.get(viewerId) || new Set<string>();
  const rpSet = serverPostReposts.get(post.id) || new Set<string>();
  const pvMap = serverPostPollVotes.get(post.id) || new Map<string, string>();
  const pollVoteCounts: Record<string, number> = {};
  for (const optId of pvMap.values()) {
    pollVoteCounts[optId] = (pollVoteCounts[optId] || 0) + 1;
  }
  const authorDir = serverUserDirectory.get(post.authorId);
  return {
    ...post,
    author: {
      id: post.authorId,
      name: authorDir?.name || post.authorName || 'Creator',
      username: authorDir?.username || post.authorUsername || post.authorId,
      avatar: authorDir?.avatar || '',
      isVerified: Boolean(authorDir?.isVerified),
    },
    reactionCounts,
    myReaction: rxMap.get(viewerId),
    likes: rxMap.size,
    comments,
    isBookmarked: bmSet.has(post.id),
    repostCount: rpSet.size,
    isReposted: rpSet.has(viewerId),
    pollVoteCounts,
    myPollVoteOptionId: pvMap.get(viewerId),
  };
}

app.get('/api/posts', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const limit = Math.max(1, Math.min(100, Number(req.query.limit) || 40));
  if (isDatabaseConfigured()) {
    try {
      const posts = await listPostsDb(auth.userId, limit);
      return res.json({ success: true, posts });
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) return sendSchemaUpgrade503(res);
      throw err;
    }
  }
  const posts = Array.from(serverPosts.values())
    .filter((p) => p.visibility === 'public' || p.authorId === auth.userId)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, limit)
    .map((p) => hydrateJsonPost(p, auth.userId));
  res.json({ success: true, posts });
}));

app.post('/api/posts', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 2000) : '';
  const rawMedia = Array.isArray(req.body?.mediaUrls) ? req.body.mediaUrls.slice(0, 6) : [];
  const mediaUrls: string[] = [];
  for (const m of rawMedia) {
    const check = validateAndSanitizeAvatar(m);
    if (check.ok === true && check.avatar) mediaUrls.push(check.avatar);
  }
  const tags = Array.isArray(req.body?.tags)
    ? req.body.tags.map((t: any) => String(t).trim().slice(0, 32)).filter(Boolean).slice(0, 8)
    : [];
  const visibility = req.body?.visibility === 'subscribers' || req.body?.visibility === 'private'
    ? req.body.visibility
    : 'public';
  const poll = req.body?.poll && typeof req.body.poll === 'object' ? req.body.poll : null;
  if (!text && mediaUrls.length === 0 && !poll) {
    return res.status(400).json({ error: 'Post content cannot be empty.' });
  }
  const id = `post-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  if (isDatabaseConfigured()) {
    try {
      const row = await createPostDb({ id, authorId: auth.userId, text, mediaUrls, poll, tags, visibility });
      return res.status(201).json({ success: true, post: { ...row, authorId: auth.userId, createdAt: new Date(row.created_at).getTime() } });
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) return sendSchemaUpgrade503(res);
      throw err;
    }
  }
  const post = { id, authorId: auth.userId, text, mediaUrls, poll, tags, visibility, createdAt: Date.now() };
  serverPosts.set(id, post);
  saveSocialDb();
  res.status(201).json({ success: true, post: hydrateJsonPost(post, auth.userId) });
}));

app.delete('/api/posts/:postId', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const postId = String(req.params.postId || '').trim();
  const isAdmin = await isLiveOwnerAdmin(auth);
  if (isDatabaseConfigured()) {
    try {
      const deleted = await deletePostDb(postId, auth.userId, isAdmin);
      if (!deleted) return res.status(404).json({ error: 'Post not found or forbidden.' });
      return res.json({ success: true });
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) return sendSchemaUpgrade503(res);
      throw err;
    }
  }
  const existing = serverPosts.get(postId);
  if (!existing) return res.status(404).json({ error: 'Post not found.' });
  if (existing.authorId !== auth.userId && !isAdmin) {
    return res.status(403).json({ error: 'Forbidden.' });
  }
  serverPosts.delete(postId);
  serverPostReactions.delete(postId);
  serverPostComments.delete(postId);
  serverPostPollVotes.delete(postId);
  saveSocialDb();
  res.json({ success: true });
}));

app.post('/api/posts/:postId/react', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const postId = String(req.params.postId || '').trim();
  const emoji = String(req.body?.emoji || '❤️').trim().slice(0, 16);
  if (!emoji) return res.status(400).json({ error: 'Emoji is required.' });
  if (isDatabaseConfigured()) {
    try {
      const result = await reactPostDb(postId, auth.userId, emoji);
      if (!result.authorId) return res.status(404).json({ error: 'Post not found.' });
      if (result.myReaction) {
        void emitNotification({
          recipientId: result.authorId,
          actorId: auth.userId,
          type: 'like',
          title: 'New reaction',
          body: `reacted ${emoji} to your post`,
          targetType: 'post',
          targetId: postId,
        });
      }
      return res.json({ success: true, myReaction: result.myReaction, reactionCounts: result.reactionCounts });
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) return sendSchemaUpgrade503(res);
      throw err;
    }
  }
  const post = serverPosts.get(postId);
  if (!post) return res.status(404).json({ error: 'Post not found.' });
  const map = serverPostReactions.get(postId) || new Map<string, string>();
  const myReaction = map.get(auth.userId) === emoji ? null : emoji;
  if (myReaction) map.set(auth.userId, myReaction);
  else map.delete(auth.userId);
  serverPostReactions.set(postId, map);
  saveSocialDb();
  const reactionCounts: Record<string, number> = {};
  for (const e of map.values()) reactionCounts[e] = (reactionCounts[e] || 0) + 1;
  if (myReaction) {
    void emitNotification({
      recipientId: post.authorId,
      actorId: auth.userId,
      type: 'like',
      title: 'New reaction',
      body: `reacted ${emoji} to your post`,
      targetType: 'post',
      targetId: postId,
    });
  }
  res.json({ success: true, myReaction, reactionCounts });
}));

app.post('/api/posts/:postId/comment', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const postId = String(req.params.postId || '').trim();
  const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 1000) : '';
  const parentId = typeof req.body?.parentId === 'string' && req.body.parentId.trim() ? req.body.parentId.trim() : null;
  if (!text) return res.status(400).json({ error: 'Comment text is required.' });
  const id = `pcm-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  if (isDatabaseConfigured()) {
    try {
      const result = await createPostCommentDb({ id, postId, authorId: auth.userId, text, parentId });
      if (!result) return res.status(404).json({ error: 'Post not found.' });
      void emitNotification({
        recipientId: result.postAuthorId,
        actorId: auth.userId,
        type: 'comment',
        title: 'New comment',
        body: text.slice(0, 120),
        targetType: 'post',
        targetId: postId,
      });
      return res.status(201).json({ success: true, comment: { id, postId, authorId: auth.userId, parentId: parentId || undefined, text, likes: 0, isLiked: false, createdAt: Date.now() } });
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) return sendSchemaUpgrade503(res);
      throw err;
    }
  }
  const post = serverPosts.get(postId);
  if (!post) return res.status(404).json({ error: 'Post not found.' });
  const authorDir = serverUserDirectory.get(auth.userId);
  const comment = {
    id,
    postId,
    authorId: auth.userId,
    authorName: authorDir?.name || auth.username,
    authorUsername: authorDir?.username || auth.username,
    authorAvatar: authorDir?.avatar || '',
    parentId: parentId || undefined,
    text,
    likes: 0,
    isLiked: false,
    createdAt: Date.now(),
  };
  const list = serverPostComments.get(postId) || [];
  list.push(comment);
  serverPostComments.set(postId, list);
  saveSocialDb();
  void emitNotification({
    recipientId: post.authorId,
    actorId: auth.userId,
    type: 'comment',
    title: 'New comment',
    body: text.slice(0, 120),
    targetType: 'post',
    targetId: postId,
  });
  res.status(201).json({ success: true, comment });
}));

app.post('/api/posts/comments/:commentId/like', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const commentId = String(req.params.commentId || '').trim();
  if (isDatabaseConfigured()) {
    try {
      const result = await togglePostCommentLikeDb(commentId, auth.userId);
      return res.json({ success: true, ...result });
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) return sendSchemaUpgrade503(res);
      throw err;
    }
  }
  const set = serverPostCommentLikes.get(commentId) || new Set<string>();
  const isLiked = !set.has(auth.userId);
  if (isLiked) set.add(auth.userId);
  else set.delete(auth.userId);
  serverPostCommentLikes.set(commentId, set);
  saveSocialDb();
  res.json({ success: true, isLiked, likes: set.size });
}));

app.post('/api/posts/:postId/bookmark', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const postId = String(req.params.postId || '').trim();
  if (isDatabaseConfigured()) {
    try {
      const isBookmarked = await togglePostBookmarkDb(postId, auth.userId);
      return res.json({ success: true, isBookmarked });
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) return sendSchemaUpgrade503(res);
      throw err;
    }
  }
  const set = serverPostBookmarks.get(auth.userId) || new Set<string>();
  const isBookmarked = !set.has(postId);
  if (isBookmarked) set.add(postId);
  else set.delete(postId);
  serverPostBookmarks.set(auth.userId, set);
  saveSocialDb();
  res.json({ success: true, isBookmarked });
}));

app.post('/api/posts/:postId/repost', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const postId = String(req.params.postId || '').trim();
  if (isDatabaseConfigured()) {
    try {
      const result = await togglePostRepostDb(postId, auth.userId);
      if (!result.postAuthorId) return res.status(404).json({ error: 'Post not found.' });
      if (result.isReposted) {
        void emitNotification({
          recipientId: result.postAuthorId,
          actorId: auth.userId,
          type: 'repost',
          title: 'Reposted',
          body: 'reposted your post',
          targetType: 'post',
          targetId: postId,
        });
      }
      return res.json({ success: true, isReposted: result.isReposted, repostCount: result.repostCount });
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) return sendSchemaUpgrade503(res);
      throw err;
    }
  }
  const post = serverPosts.get(postId);
  if (!post) return res.status(404).json({ error: 'Post not found.' });
  const set = serverPostReposts.get(postId) || new Set<string>();
  const isReposted = !set.has(auth.userId);
  if (isReposted) set.add(auth.userId);
  else set.delete(auth.userId);
  serverPostReposts.set(postId, set);
  saveSocialDb();
  res.json({ success: true, isReposted, repostCount: set.size });
}));

app.post('/api/posts/:postId/poll-vote', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const postId = String(req.params.postId || '').trim();
  const optionId = String(req.body?.optionId || '').trim().slice(0, 80);
  if (!optionId) return res.status(400).json({ error: 'optionId is required.' });
  if (isDatabaseConfigured()) {
    try {
      const result = await votePostPollDb(postId, auth.userId, optionId);
      return res.json({ success: true, ...result });
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) return sendSchemaUpgrade503(res);
      throw err;
    }
  }
  const map = serverPostPollVotes.get(postId) || new Map<string, string>();
  map.set(auth.userId, optionId);
  serverPostPollVotes.set(postId, map);
  saveSocialDb();
  const pollVoteCounts: Record<string, number> = {};
  for (const o of map.values()) pollVoteCounts[o] = (pollVoteCounts[o] || 0) + 1;
  res.json({ success: true, myPollVoteOptionId: optionId, pollVoteCounts });
}));

// Webtoon Subscriptions, Likes, Ratings, Progress & Episode Comments
app.get('/api/webtoons/my-state', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  if (isDatabaseConfigured()) {
    const state = await getWebtoonStateForUserDb(auth.userId);
    return res.json({ success: true, ...state });
  }
  const ratingsObj: Record<string, number> = {};
  for (const [k, v] of (serverWebtoonRatings.get(auth.userId) || new Map()).entries()) ratingsObj[k] = v;
  const progressObj: Record<string, any> = {};
  for (const [k, v] of (serverReadingProgress.get(auth.userId) || new Map()).entries()) progressObj[k] = v;
  res.json({
    success: true,
    subscribedSeriesIds: Array.from(serverWebtoonSubs.get(auth.userId) || []),
    likedSeriesIds: Array.from(serverWebtoonLikes.get(auth.userId) || []),
    ratings: ratingsObj,
    progress: progressObj,
  });
}));

app.post('/api/webtoons/:seriesId/subscribe', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const seriesId = String(req.params.seriesId || '').trim().slice(0, 120);
  const desired = typeof req.body?.subscribed === 'boolean' ? req.body.subscribed : undefined;
  if (!seriesId) return res.status(400).json({ error: 'Invalid seriesId.' });
  if (isDatabaseConfigured()) {
    const subscribed = await setWebtoonSubscriptionDb(auth.userId, seriesId, desired);
    return res.json({ success: true, seriesId, subscribed });
  }
  const set = serverWebtoonSubs.get(auth.userId) || new Set<string>();
  const subscribed = typeof desired === 'boolean' ? desired : !set.has(seriesId);
  if (subscribed) set.add(seriesId);
  else set.delete(seriesId);
  serverWebtoonSubs.set(auth.userId, set);
  saveSocialDb();
  res.json({ success: true, seriesId, subscribed });
}));

app.post('/api/webtoons/:seriesId/like', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const seriesId = String(req.params.seriesId || '').trim().slice(0, 120);
  const desired = typeof req.body?.liked === 'boolean' ? req.body.liked : undefined;
  if (!seriesId) return res.status(400).json({ error: 'Invalid seriesId.' });
  if (isDatabaseConfigured()) {
    const liked = await setWebtoonLikeDb(auth.userId, seriesId, desired);
    return res.json({ success: true, seriesId, liked });
  }
  const set = serverWebtoonLikes.get(auth.userId) || new Set<string>();
  const liked = typeof desired === 'boolean' ? desired : !set.has(seriesId);
  if (liked) set.add(seriesId);
  else set.delete(seriesId);
  serverWebtoonLikes.set(auth.userId, set);
  saveSocialDb();
  res.json({ success: true, seriesId, liked });
}));

app.post('/api/webtoons/:seriesId/rating', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const seriesId = String(req.params.seriesId || '').trim().slice(0, 120);
  const score = Math.round(Number(req.body?.score));
  if (!seriesId || !Number.isFinite(score) || score < 1 || score > 5) {
    return res.status(400).json({ error: 'Rating must be an integer between 1 and 5.' });
  }
  if (isDatabaseConfigured()) {
    try {
      const result = await upsertSeriesRatingDb(auth.userId, seriesId, score);
      return res.json({ success: true, seriesId, ...result });
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) return sendSchemaUpgrade503(res);
      throw err;
    }
  }
  const map = serverWebtoonRatings.get(auth.userId) || new Map<string, number>();
  map.set(seriesId, score);
  serverWebtoonRatings.set(auth.userId, map);
  saveSocialDb();
  res.json({ success: true, seriesId, score, averageScore: score, ratingCount: 1 });
}));

app.post('/api/webtoons/:seriesId/progress', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const seriesId = String(req.params.seriesId || '').trim().slice(0, 120);
  const chapterId = String(req.body?.chapterId || '').trim().slice(0, 120);
  const chapterNumber = Math.max(1, Math.floor(Number(req.body?.chapterNumber) || 1));
  const progressPct = Math.max(0, Math.min(100, Number(req.body?.progressPct) || 0));
  const scrollY = Math.max(0, Math.floor(Number(req.body?.scrollY) || 0));
  const completed = Boolean(req.body?.completed);
  if (!seriesId || !chapterId) {
    return res.status(400).json({ error: 'seriesId and chapterId are required.' });
  }
  if (isDatabaseConfigured()) {
    try {
      await upsertReadingProgressDb({ userId: auth.userId, seriesId, chapterId, chapterNumber, progressPct, scrollY, completed });
      return res.json({ success: true, seriesId, chapterId, chapterNumber, progressPct, scrollY, completed });
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) return sendSchemaUpgrade503(res);
      throw err;
    }
  }
  const map = serverReadingProgress.get(auth.userId) || new Map<string, any>();
  const entry = { chapterId, chapterNumber, progressPct, scrollY, completed, updatedAt: Date.now() };
  map.set(seriesId, entry);
  serverReadingProgress.set(auth.userId, map);
  saveSocialDb();
  res.json({ success: true, seriesId, ...entry });
}));

app.get('/api/webtoons/:seriesId/chapters/:chapterId/comments', asyncHandler(async (req, res) => {
  const seriesId = String(req.params.seriesId || '').trim().slice(0, 120);
  const chapterId = String(req.params.chapterId || '').trim().slice(0, 120);
  const { token } = extractAuthCredentials(req);
  const session = await verifySessionTokenAsync(token);
  if (isDatabaseConfigured()) {
    try {
      const comments = await listEpisodeCommentsDb(seriesId, chapterId, session?.userId);
      return res.json({ success: true, comments });
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) return sendSchemaUpgrade503(res);
      throw err;
    }
  }
  const key = `${seriesId}:${chapterId}`;
  const comments = (serverEpisodeComments.get(key) || []).map((c: any) => {
    const likesSet = serverEpisodeCommentLikes.get(c.id) || new Set<string>();
    return { ...c, likes: likesSet.size, isLiked: Boolean(session && likesSet.has(session.userId)) };
  });
  res.json({ success: true, comments });
}));

app.post('/api/webtoons/:seriesId/chapters/:chapterId/comments', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const seriesId = String(req.params.seriesId || '').trim().slice(0, 120);
  const chapterId = String(req.params.chapterId || '').trim().slice(0, 120);
  const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 1000) : '';
  if (!seriesId || !chapterId || !text) {
    return res.status(400).json({ error: 'Comment text is required.' });
  }
  const id = `epc-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  if (isDatabaseConfigured()) {
    try {
      await createEpisodeCommentDb({ id, seriesId, chapterId, authorId: auth.userId, text });
      const dir = await findUserById(auth.userId);
      return res.status(201).json({
        success: true,
        comment: {
          id,
          seriesId,
          chapterId,
          authorId: auth.userId,
          authorName: dir?.name || auth.username,
          authorUsername: dir?.username || auth.username,
          authorAvatar: dir?.avatar_url || '',
          text,
          likes: 0,
          isLiked: false,
          createdAt: Date.now(),
        },
      });
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) return sendSchemaUpgrade503(res);
      throw err;
    }
  }
  const dir = serverUserDirectory.get(auth.userId);
  const comment = {
    id,
    seriesId,
    chapterId,
    authorId: auth.userId,
    authorName: dir?.name || auth.username,
    authorUsername: dir?.username || auth.username,
    authorAvatar: dir?.avatar || '',
    text,
    likes: 0,
    isLiked: false,
    createdAt: Date.now(),
  };
  const key = `${seriesId}:${chapterId}`;
  const list = serverEpisodeComments.get(key) || [];
  list.unshift(comment);
  serverEpisodeComments.set(key, list);
  saveSocialDb();
  res.status(201).json({ success: true, comment });
}));

app.post('/api/webtoons/comments/:commentId/like', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const commentId = String(req.params.commentId || '').trim();
  if (isDatabaseConfigured()) {
    try {
      const result = await toggleEpisodeCommentLikeDb(commentId, auth.userId);
      return res.json({ success: true, ...result });
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) return sendSchemaUpgrade503(res);
      throw err;
    }
  }
  const set = serverEpisodeCommentLikes.get(commentId) || new Set<string>();
  const isLiked = !set.has(auth.userId);
  if (isLiked) set.add(auth.userId);
  else set.delete(auth.userId);
  serverEpisodeCommentLikes.set(commentId, set);
  saveSocialDb();
  res.json({ success: true, isLiked, likes: set.size });
}));

// Server-Evaluated Achievements (exact 21 definitions)
const ACHIEVEMENT_DEFINITIONS: Array<{ id: string; max: number; evaluate: (m: any) => number }> = [
  { id: 'wrecker', max: 1, evaluate: () => 0 },
  { id: 'three_stars', max: 3, evaluate: () => 0 },
  { id: 'early_access', max: 1, evaluate: (m) => (m.postsCount > 0 ? 1 : 0) },
  { id: 'first_fan', max: 1, evaluate: (m) => (m.followersCount > 0 ? 1 : 0) },
  { id: 'devoted', max: 7, evaluate: (m) => Math.max(m.currentStreak, m.longestStreak) },
  { id: 'veteran', max: 30, evaluate: (m) => Math.max(m.currentStreak, m.longestStreak) },
  { id: 'author', max: 10, evaluate: (m) => m.postsCount },
  { id: 'prolific', max: 100, evaluate: (m) => m.postsCount },
  { id: 'reading_champion', max: 50, evaluate: (m) => m.episodesCompleted },
  { id: 'first_chapter', max: 1, evaluate: (m) => m.episodesCompleted },
  { id: 'dedicated_reader', max: 7, evaluate: (m) => Math.max(m.currentStreak, m.longestStreak) },
  { id: 'midnight_reader', max: 1, evaluate: (m) => (m.hasNightRead ? 1 : 0) },
  { id: 'bookworm', max: 50, evaluate: (m) => m.episodesCompleted },
  { id: 'story_master', max: 10, evaluate: (m) => Math.floor(m.episodesCompleted / 5) },
  { id: 'early_reader', max: 1, evaluate: (m) => (m.episodesCompleted > 0 || m.seriesSubscribedCount > 0 ? 1 : 0) },
  { id: 'speed_demon', max: 15, evaluate: (m) => m.episodesCompleted },
  { id: 'community_voice', max: 25, evaluate: (m) => m.postCommentsCount + m.episodeCommentsCount },
  { id: 'creator_patron', max: 15, evaluate: (m) => m.seriesSubscribedCount + m.followingCount },
  { id: 'genre_explorer', max: 6, evaluate: (m) => Math.min(6, m.seriesSubscribedCount + m.ratingsCount) },
  { id: 'marathon_hundred', max: 100, evaluate: (m) => Math.floor((m.totalReadingSeconds || 0) / 3600) },
  { id: 'night_owl_ultra', max: 5, evaluate: (m) => (m.hasNightRead ? 1 : 0) },
];

app.get('/api/achievements', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const uid = auth.userId;
  if (isDatabaseConfigured()) {
    try {
      const [metrics, existing] = await Promise.all([
        getUserAchievementMetricsDb(uid),
        getUserAchievementsDb(uid),
      ]);
      const earnedIds = ACHIEVEMENT_DEFINITIONS.filter((d) => d.evaluate(metrics) >= d.max).map((d) => d.id);
      const newlyUnlocked = await upsertUserAchievementsDb(uid, earnedIds);
      for (const achId of newlyUnlocked) {
        void emitNotification({
          recipientId: uid,
          type: 'achievement',
          title: 'Achievement Unlocked',
          body: `You unlocked ${achId.replace(/_/g, ' ')}!`,
          targetType: 'achievement',
          targetId: achId,
        });
      }
      const updatedRows = newlyUnlocked.length > 0 ? await getUserAchievementsDb(uid) : existing;
      const byId = new Map(updatedRows.map((r) => [r.achievementId, r]));
      const achievements = ACHIEVEMENT_DEFINITIONS.map((d) => {
        const current = Math.min(d.max, Math.max(0, d.evaluate(metrics)));
        const row = byId.get(d.id);
        return {
          id: d.id,
          isUnlocked: Boolean(row) || current >= d.max,
          unlockedAt: row?.unlockedAt,
          isPinned: Boolean(row?.isPinned),
          pinOrder: row?.pinOrder ?? null,
          progress: { current, max: d.max },
        };
      });
      return res.json({
        success: true,
        totalDefinitions: ACHIEVEMENT_DEFINITIONS.length,
        unlockedCount: achievements.filter((a) => a.isUnlocked).length,
        pinnedIds: updatedRows.filter((r) => r.isPinned).map((r) => r.achievementId),
        achievements,
      });
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) return sendSchemaUpgrade503(res);
      throw err;
    }
  }

  // JSON fallback evaluation
  let postsCount = 0;
  for (const p of serverPosts.values()) if (p.authorId === uid) postsCount++;
  let postCommentsCount = 0;
  for (const list of serverPostComments.values()) {
    for (const c of list) if (c.authorId === uid) postCommentsCount++;
  }
  let episodeCommentsCount = 0;
  for (const list of serverEpisodeComments.values()) {
    for (const c of list) if (c.authorId === uid) episodeCommentsCount++;
  }
  const streak = serverUserReadingStreaks.get(uid);
  const priv = getOrCreateUserPrivacy(uid);
  const metrics = {
    followersCount: 0,
    followingCount: priv.followingIds.length,
    postsCount,
    postCommentsCount,
    episodeCommentsCount,
    storiesCount: serverStories.filter((s) => s.authorId === uid).length,
    seriesSubscribedCount: (serverWebtoonSubs.get(uid) || new Set()).size,
    seriesLikedCount: (serverWebtoonLikes.get(uid) || new Set()).size,
    ratingsCount: (serverWebtoonRatings.get(uid) || new Map()).size,
    episodesCompleted: streak?.totalEpisodesCompleted || 0,
    currentStreak: streak?.currentStreak || 0,
    longestStreak: streak?.longestStreak || 0,
    totalReadingSeconds: streak?.totalReadingSeconds || 0,
    hasNightRead: false,
  };
  const state = serverUserAchievements.get(uid) || { unlocked: {}, pinned: [] };
  let changed = false;
  for (const d of ACHIEVEMENT_DEFINITIONS) {
    if (d.evaluate(metrics) >= d.max && !state.unlocked[d.id]) {
      state.unlocked[d.id] = Date.now();
      changed = true;
    }
  }
  if (changed) {
    serverUserAchievements.set(uid, state);
    saveSocialDb();
  }
  const achievements = ACHIEVEMENT_DEFINITIONS.map((d) => {
    const current = Math.min(d.max, Math.max(0, d.evaluate(metrics)));
    const unlockedAt = state.unlocked[d.id];
    const pinIdx = state.pinned.indexOf(d.id);
    return {
      id: d.id,
      isUnlocked: Boolean(unlockedAt) || current >= d.max,
      unlockedAt,
      isPinned: pinIdx >= 0,
      pinOrder: pinIdx >= 0 ? pinIdx + 1 : null,
      progress: { current, max: d.max },
    };
  });
  res.json({
    success: true,
    totalDefinitions: ACHIEVEMENT_DEFINITIONS.length,
    unlockedCount: achievements.filter((a) => a.isUnlocked).length,
    pinnedIds: state.pinned,
    achievements,
  });
}));

app.post('/api/achievements/showcase', requireAuth, asyncHandler(async (req, res) => {
  const auth = (req as AuthenticatedRequest).auth!;
  const rawIds: string[] = Array.isArray(req.body?.achievementIds)
    ? req.body.achievementIds.map((v: unknown) => String(v || '')).filter(Boolean).slice(0, 6)
    : [];
  const validDefIds = new Set(ACHIEVEMENT_DEFINITIONS.map((d) => d.id));
  const cleanIds: string[] = Array.from(new Set(rawIds.filter((id) => validDefIds.has(id)))).slice(0, 6);
  if (isDatabaseConfigured()) {
    try {
      const pinnedIds = await setAchievementShowcaseDb(auth.userId, cleanIds);
      return res.json({ success: true, pinnedIds });
    } catch (err: any) {
      if (isSchemaUpgradeRequiredError(err)) return sendSchemaUpgrade503(res);
      throw err;
    }
  }
  const state = serverUserAchievements.get(auth.userId) || { unlocked: {}, pinned: [] };
  state.pinned = cleanIds.filter((id) => Boolean(state.unlocked[id]));
  serverUserAchievements.set(auth.userId, state);
  saveSocialDb();
  res.json({ success: true, pinnedIds: state.pinned });
}));

async function start() {
  if (isDatabaseConfigured()) {
    if (process.env.NODE_ENV === 'production' && USING_EPHEMERAL_SESSION_SECRET) {
      throw new Error(
        'SESSION_SECRET environment variable must be set when running in production with PostgreSQL.'
      );
    }
    await connectWithRetry({ maxAttempts: 5, baseDelayMs: 500 });
    const migrationRows = await getMigrationStatus();
    const appliedMigrations = migrationRows.filter((m) => m.applied).map((m) => m.version);
    const pendingMigrations = migrationRows.filter((m) => !m.applied).map((m) => m.version);
    const checksumMismatches = migrationRows
      .filter((m) => m.applied && m.checksumMatch === false)
      .map((m) => m.version);
    logEvent('info', 'pg_startup_verified', {
      appliedMigrations: appliedMigrations.length,
      pendingMigrations: pendingMigrations.length,
      checksumMismatches: checksumMismatches.length,
    });
    if (pendingMigrations.length > 0 || checksumMismatches.length > 0) {
      logEvent('warn', 'pg_migration_attention_needed', {
        pending: pendingMigrations,
        mismatches: checksumMismatches,
      });
    }
    const prunedSessions = await pruneExpiredDbSessions();
    if (prunedSessions > 0) {
      logEvent('info', 'pg_expired_sessions_pruned', { count: prunedSessions });
    }
    try {
      const prunedEmailVerifications = await pruneExpiredEmailVerificationsDb();
      if (prunedEmailVerifications > 0) {
        logEvent('info', 'pg_expired_email_verifications_pruned', { count: prunedEmailVerifications });
      }
    } catch (err: any) {
      if (err?.code === '42P01') {
        logEvent('warn', 'pg_email_verifications_migration_pending', {
          migration: '003_email_verifications',
        });
      } else {
        throw err;
      }
    }
    startImageKitDeletionWorker();
  } else {
    logEvent('info', 'json_fallback_startup', {
      dbConfigured: false,
    });
  }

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

  app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status =
      typeof err?.status === 'number' && err.status >= 400 && err.status < 600
        ? err.status
        : 500;
    logEvent('error', 'unhandled_route_error', {
      method: req.method,
      path: req.originalUrl,
      status,
      message: err?.message || 'Unexpected error',
    });
    if (res.headersSent) return;
    res.status(status).json({
      error: status >= 500 ? 'Internal server error.' : String(err?.message || 'Request failed.'),
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`[enmmoe Server] Running on http://0.0.0.0:${PORT}`);
      resolve();
    });
  });
}

let isShuttingDown = false;
async function gracefulShutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logEvent('info', 'server_shutdown_started', { signal });

  const forceTimer = setTimeout(() => {
    logEvent('error', 'server_shutdown_timeout', { signal });
    process.exit(1);
  }, 10000);
  forceTimer.unref();

  try {
    clearInterval(wsSessionSweepTimer);
    await stopImageKitDeletionWorker();
    for (const client of wss.clients) {
      try {
        client.close(1001, 'Server shutting down');
      } catch {
        // Ignore individual socket close failures
      }
    }
    await new Promise<void>((resolve) => {
      wss.close(() => resolve());
    });
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    await closeDatabasePool();
    clearTimeout(forceTimer);
    logEvent('info', 'server_shutdown_completed', { signal });
    process.exit(0);
  } catch (err) {
    clearTimeout(forceTimer);
    logEvent('error', 'server_shutdown_failed', {
      signal,
      message: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  }
}

process.on('SIGTERM', () => {
  void gracefulShutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void gracefulShutdown('SIGINT');
});

start().catch((err) => {
  logEvent('error', 'server_boot_failed', {
    message: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
