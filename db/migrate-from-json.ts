/**
 * Safe, repeatable JSON -> PostgreSQL migration & reconciliation tool for enmmoe.
 *
 * Usage:
 *   Dry run & reconciliation report (default, read-only):
 *     npx tsx db/migrate-from-json.ts
 *
 *   Generate idempotent SQL upsert bundle for inspection or psql import:
 *     npx tsx db/migrate-from-json.ts --emit-sql .data/backups/migration-import.sql
 *
 *   Apply versioned migrations + parameterized transactional import directly to DATABASE_URL:
 *     npx tsx db/migrate-from-json.ts --apply
 *
 * Guarantees:
 *   - NEVER deletes or overwrites .data/social-db.json.
 *   - ALWAYS creates a timestamped backup inside .data/backups/ before emitting or applying.
 *   - Safe to run multiple times (all inserts are idempotent ON CONFLICT upserts).
 *   - Does NOT migrate ephemeral preview/dev sessions into production user_sessions.
 */
import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { closeDatabasePool, connectWithRetry, isDatabaseConfigured, withTransaction } from '../server/db.js';
import { runMigrations } from '../server/pgMigrate.js';
import {
  insertMessageIdempotent,
  recordProfileViewDb,
  setUserRelationship,
  upsertAuthCredential,
  upsertChatPet,
  upsertChatStreak,
  upsertConversationCompanion,
  upsertDailyReward,
  upsertStoreHeartsClaim,
  upsertTelegramVerification,
  upsertUser,
  upsertUserPrivacy,
  type RelationType,
} from '../server/pgRepositories.js';

const SOURCE_FILE = path.resolve(process.cwd(), '.data/social-db.json');
const BACKUP_DIR = path.resolve(process.cwd(), '.data/backups');

const RELATIONSHIP_FIELD_MAP: Array<{ field: string; relation: RelationType }> = [
  { field: 'followingIds', relation: 'follow' },
  { field: 'blockedUserIds', relation: 'block' },
  { field: 'mutedUserIds', relation: 'mute' },
  { field: 'closeFriendIds', relation: 'close_friend' },
  { field: 'hiddenStoryUserIds', relation: 'hide_story' },
  { field: 'mutedStoryAuthorIds', relation: 'mute_story' },
];

function sqlLit(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  if (typeof val === 'object') {
    return `'${JSON.stringify(val).replace(/'/g, "''")}'::jsonb`;
  }
  return `'${String(val).replace(/'/g, "''")}'`;
}

function sqlDate(val: unknown): string {
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
    return `'${val.trim()}'::date`;
  }
  return 'NULL';
}

function sqlTs(val: unknown): string {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    return `TO_TIMESTAMP(${(val / 1000).toFixed(3)})`;
  }
  return 'NOW()';
}

function normalizeMessageStatus(raw: unknown): 'sending' | 'sent' | 'delivered' | 'read' | 'failed' {
  if (raw === 'sending' || raw === 'sent' || raw === 'delivered' || raw === 'read' || raw === 'failed') {
    return raw;
  }
  return 'sent';
}

interface ParsedSourceData {
  userDir: Array<[string, any]>;
  privacyRows: Array<[string, any]>;
  streakRows: Array<[string, any]>;
  conversations: any[];
  reports: any[];
  authCredentials: Array<[string, any]>;
  profileViewRows: Array<[string, any[]]>;
  dailyRewardRows: Array<[string, any]>;
  storeHeartsRows: Array<[string, any]>;
  telegramVerifiedRows: Array<[string, number]>;
  ephemeralSessionsSkipped: number;
}

function parseSourceData(data: any): ParsedSourceData {
  return {
    userDir: Array.isArray(data.userDirectory) ? data.userDirectory : [],
    privacyRows: Array.isArray(data.privacyByUser) ? data.privacyByUser : [],
    streakRows: Array.isArray(data.readingStreaksByUser) ? data.readingStreaksByUser : [],
    conversations: Array.isArray(data.conversations) ? data.conversations : [],
    reports: Array.isArray(data.reports) ? data.reports : [],
    authCredentials: Array.isArray(data.authCredentials) ? data.authCredentials : [],
    profileViewRows: Array.isArray(data.profileViewsByOwner) ? data.profileViewsByOwner : [],
    dailyRewardRows: Array.isArray(data.dailyRewardByUser) ? data.dailyRewardByUser : [],
    storeHeartsRows: Array.isArray(data.storeHeartsByUser) ? data.storeHeartsByUser : [],
    telegramVerifiedRows: Array.isArray(data.telegramVerifiedAtByUser) ? data.telegramVerifiedAtByUser : [],
    ephemeralSessionsSkipped: Array.isArray(data.activeSessions) ? data.activeSessions.length : 0,
  };
}

function collectUsers(parsed: ParsedSourceData): Map<string, { id: string; name: string; username: string; avatar: string; isVerified: boolean }> {
  const users = new Map<string, { id: string; name: string; username: string; avatar: string; isVerified: boolean }>();

  const register = (rawId: unknown, u: any = {}) => {
    const id = String(rawId || '').trim();
    if (!id) return;
    const prev = users.get(id);
    users.set(id, {
      id,
      name: String(u?.name || prev?.name || 'Creator'),
      username: String(u?.username || prev?.username || id),
      avatar: String(u?.avatar || prev?.avatar || ''),
      isVerified: Boolean(prev?.isVerified || u?.isVerified),
    });
  };

  for (const [id, entry] of parsed.userDir) register(id, entry);
  for (const [id, p] of parsed.privacyRows) {
    register(id);
    for (const { field } of RELATIONSHIP_FIELD_MAP) {
      const list = Array.isArray(p?.[field]) ? p[field] : [];
      for (const targetId of list) register(targetId);
    }
  }
  for (const [id] of parsed.streakRows) register(id);
  for (const [id, cred] of parsed.authCredentials) register(id, { username: cred?.username || id });
  for (const [id] of parsed.dailyRewardRows) register(id);
  for (const [id] of parsed.storeHeartsRows) register(id);
  for (const [id] of parsed.telegramVerifiedRows) register(id);
  for (const [ownerId, views] of parsed.profileViewRows) {
    register(ownerId);
    if (Array.isArray(views)) {
      for (const v of views) register(v?.viewerId);
    }
  }
  for (const r of parsed.reports) {
    if (r?.reporterId) register(r.reporterId);
  }
  for (const c of parsed.conversations) {
    if (!c?.id) continue;
    for (const p of c.participants || []) {
      if (p?.id) register(p.id, p);
    }
    for (const mid of Array.isArray(c.memberIds) ? c.memberIds : []) {
      register(mid);
    }
    for (const m of c.messages || []) {
      if (m?.senderId) {
        register(m.senderId, {
          name: m.senderName,
          username: m.senderUsername,
          avatar: m.senderAvatar,
        });
      }
      if (m?.reactions && typeof m.reactions === 'object') {
        for (const rUid of Object.keys(m.reactions)) register(rUid);
      }
    }
  }
  return users;
}

function buildMigrationStats(parsed: ParsedSourceData, usersCount: number) {
  let relationshipEdges = 0;
  for (const [actorId, p] of parsed.privacyRows) {
    for (const { field } of RELATIONSHIP_FIELD_MAP) {
      const list = Array.isArray(p?.[field]) ? p[field] : [];
      for (const targetId of list) {
        if (targetId && String(targetId) !== String(actorId)) relationshipEdges++;
      }
    }
  }

  let totalMessages = 0;
  let totalReactions = 0;
  let totalChatPets = 0;
  let totalCompanions = 0;
  let totalChatStreaks = 0;
  let inlineMediaWarnings = 0;
  let orphanMessages = 0;

  for (const c of parsed.conversations) {
    if (!c?.id) continue;
    if (c.chatStreak) totalChatStreaks++;
    if (c.petState) totalChatPets++;
    if (c.companionPet) totalCompanions++;
    for (const m of c.messages || []) {
      if (!m?.id || !m?.senderId) {
        orphanMessages++;
        continue;
      }
      totalMessages++;
      if (typeof m.mediaUrl === 'string' && m.mediaUrl.startsWith('data:')) {
        inlineMediaWarnings++;
      }
      if (m.reactions && typeof m.reactions === 'object') {
        totalReactions += Object.keys(m.reactions).length;
      }
    }
  }

  let totalProfileViews = 0;
  for (const [ownerId, views] of parsed.profileViewRows) {
    if (!ownerId || !Array.isArray(views)) continue;
    for (const v of views) {
      if (v?.viewerId && String(v.viewerId) !== String(ownerId)) totalProfileViews++;
    }
  }

  return {
    users: usersCount,
    privacyRecords: parsed.privacyRows.length,
    relationshipEdges,
    readingStreaks: parsed.streakRows.length,
    authCredentials: parsed.authCredentials.length,
    conversations: parsed.conversations.filter((c) => Boolean(c?.id)).length,
    chatStreaks: totalChatStreaks,
    chatPets: totalChatPets,
    conversationCompanions: totalCompanions,
    messages: totalMessages,
    messageReactions: totalReactions,
    reports: parsed.reports.filter((r) => Boolean(r?.id)).length,
    profileViews: totalProfileViews,
    dailyRewards: parsed.dailyRewardRows.length,
    storeHearts: parsed.storeHeartsRows.length,
    telegramVerifications: parsed.telegramVerifiedRows.length,
    ephemeralSessionsSkipped: parsed.ephemeralSessionsSkipped,
    orphanMessages,
    inlineDataUriMediaToMoveToObjectStorage: inlineMediaWarnings,
  };
}

function emitIdempotentSqlBundle(
  parsed: ParsedSourceData,
  users: Map<string, { id: string; name: string; username: string; avatar: string; isVerified: boolean }>,
  checksum: string,
  emitPath: string
) {
  const sqlLines: string[] = [
    '-- Idempotent enmmoe migration bundle generated from .data/social-db.json',
    `-- Source SHA-256: ${checksum}`,
    'BEGIN;',
    '',
  ];

  for (const u of users.values()) {
    sqlLines.push(
      `INSERT INTO users (id, name, username, avatar_url, is_verified) VALUES (${sqlLit(u.id)}, ${sqlLit(u.name)}, ${sqlLit(u.username)}, ${sqlLit(u.avatar)}, ${sqlLit(u.isVerified)}) ON CONFLICT (id) DO NOTHING;`
    );
  }

  for (const [uid, p] of parsed.privacyRows) {
    if (!uid || !p) continue;
    const userId = String(p.userId || uid);
    sqlLines.push(
      `INSERT INTO user_privacy (user_id, show_activity_status, read_receipts_enabled, typing_indicators_enabled, allow_messages_from, story_default_audience, story_reply_permission, save_stories_to_archive, quiet_hours_enabled, quiet_hours_start, quiet_hours_end, reading_streak_notifs, chat_streak_notifs, sound_effects_enabled, haptics_enabled, reduce_motion, reduce_transparency, show_streak_badges, profile_views_enabled, preferred_language) VALUES (${sqlLit(userId)}, ${sqlLit(p.showActivityStatus !== false)}, ${sqlLit(p.readReceiptsEnabled !== false)}, ${sqlLit(p.typingIndicatorsEnabled !== false)}, ${sqlLit(p.allowMessagesFrom || 'everyone')}, ${sqlLit(p.storyDefaultAudience || 'everyone')}, ${sqlLit(p.storyReplyPermission || 'everyone')}, ${sqlLit(p.saveStoriesToArchive !== false)}, ${sqlLit(Boolean(p.quietHoursEnabled))}, ${sqlLit(p.quietHoursStart || '22:00')}, ${sqlLit(p.quietHoursEnd || '07:00')}, ${sqlLit(p.readingStreakNotifs !== false)}, ${sqlLit(p.chatStreakNotifs !== false)}, ${sqlLit(Boolean(p.soundEffectsEnabled))}, ${sqlLit(p.hapticsEnabled !== false)}, ${sqlLit(Boolean(p.reduceMotion))}, ${sqlLit(Boolean(p.reduceTransparency))}, ${sqlLit(p.showStreakBadges !== false)}, ${sqlLit(p.profileViewsEnabled !== false)}, ${sqlLit(p.preferredLanguage || null)}) ON CONFLICT (user_id) DO UPDATE SET preferred_language = COALESCE(EXCLUDED.preferred_language, user_privacy.preferred_language), updated_at = NOW();`
    );
    for (const { field, relation } of RELATIONSHIP_FIELD_MAP) {
      const list = Array.isArray(p[field]) ? p[field] : [];
      for (const targetId of list) {
        if (!targetId || String(targetId) === userId) continue;
        sqlLines.push(
          `INSERT INTO user_relationships (actor_id, target_id, relation_type) VALUES (${sqlLit(userId)}, ${sqlLit(String(targetId))}, ${sqlLit(relation)}) ON CONFLICT (actor_id, target_id, relation_type) DO NOTHING;`
        );
      }
    }
  }

  for (const [uid, s] of parsed.streakRows) {
    if (!uid || !s) continue;
    sqlLines.push(
      `INSERT INTO reading_streaks (user_id, current_streak, longest_streak, last_completed_date, daily_completed_keys, total_episodes_completed, total_reading_seconds, grace_restore_used_at, last_grace_restore_date, updated_at) VALUES (${sqlLit(uid)}, ${sqlLit(s.currentStreak || 0)}, ${sqlLit(s.longestStreak || 0)}, ${sqlDate(s.lastCompletedDate)}, ${sqlLit(s.dailyCompletedKeys || {})}, ${sqlLit(s.totalEpisodesCompleted || 0)}, ${sqlLit(s.totalReadingSeconds || 0)}, ${s.graceRestoreUsedAt ? sqlTs(s.graceRestoreUsedAt) : 'NULL'}, ${sqlDate(s.lastGraceRestoreDate)}, ${sqlTs(s.updatedAt)}) ON CONFLICT (user_id) DO UPDATE SET longest_streak = GREATEST(reading_streaks.longest_streak, EXCLUDED.longest_streak), updated_at = NOW();`
    );
  }

  for (const [uid, cred] of parsed.authCredentials) {
    if (!uid || !cred?.passwordHash || !cred?.salt) continue;
    sqlLines.push(
      `INSERT INTO user_auth_credentials (user_id, email, password_hash, password_salt, role, claimed_at, created_at) VALUES (${sqlLit(uid)}, ${sqlLit(cred.email || null)}, ${sqlLit(cred.passwordHash)}, ${sqlLit(cred.salt)}, ${sqlLit(cred.role || 'user')}, ${cred.claimedAt ? sqlTs(cred.claimedAt) : 'NULL'}, ${sqlTs(cred.createdAt)}) ON CONFLICT (user_id) DO NOTHING;`
    );
  }

  for (const c of parsed.conversations) {
    if (!c?.id) continue;
    sqlLines.push(
      `INSERT INTO conversations (id, conv_type, title, is_request, request_status) VALUES (${sqlLit(c.id)}, ${sqlLit(c.type === 'group' ? 'group' : 'direct')}, ${sqlLit(c.title || null)}, ${sqlLit(Boolean(c.isRequest))}, ${sqlLit(c.requestStatus || null)}) ON CONFLICT (id) DO NOTHING;`
    );
    const memberIds: string[] = Array.isArray(c.memberIds) ? c.memberIds.map(String) : [];
    for (const mid of memberIds) {
      sqlLines.push(
        `INSERT INTO conversation_members (conversation_id, user_id, unread_count, is_pinned) VALUES (${sqlLit(c.id)}, ${sqlLit(mid)}, ${sqlLit(c.unreadCount || 0)}, ${sqlLit(Boolean(c.isPinned))}) ON CONFLICT (conversation_id, user_id) DO NOTHING;`
      );
    }
    if (c.chatStreak) {
      sqlLines.push(
        `INSERT INTO chat_streaks (conversation_id, current_streak, longest_streak, last_completed_date, last_sent_by_user, updated_at) VALUES (${sqlLit(c.id)}, ${sqlLit(c.chatStreak.currentStreak || 0)}, ${sqlLit(c.chatStreak.longestStreak || 0)}, ${sqlDate(c.chatStreak.lastCompletedDate)}, ${sqlLit(c.chatStreak.lastSentDateByUser || {})}, ${sqlTs(c.chatStreak.updatedAt)}) ON CONFLICT (conversation_id) DO NOTHING;`
      );
    }
    if (c.petState) {
      const unlockedArr =
        Array.isArray(c.petState.unlockedAccessories) && c.petState.unlockedAccessories.length > 0
          ? c.petState.unlockedAccessories
          : ['none'];
      const unlockedSql = `ARRAY[${unlockedArr.map((a: unknown) => sqlLit(String(a))).join(', ')}]::TEXT[]`;
      sqlLines.push(
        `INSERT INTO chat_pets (conversation_id, name, xp, level, stage, equipped_accessory, unlocked_accessories, total_messages_count, total_media_shared_count, total_mutual_days, daily_xp_by_date, last_petted_by, last_petted_at, mood_override_until, last_interaction_at, updated_at) VALUES (${sqlLit(c.id)}, ${sqlLit(c.petState.name || 'Mochi')}, ${sqlLit(c.petState.xp || 0)}, ${sqlLit(c.petState.level || 1)}, ${sqlLit(c.petState.stage || 'kitten')}, ${sqlLit(c.petState.equippedAccessory || 'none')}, ${unlockedSql}, ${sqlLit(c.petState.totalMessagesCount || 0)}, ${sqlLit(c.petState.totalMediaSharedCount || 0)}, ${sqlLit(c.petState.totalMutualDays || 0)}, ${sqlLit(c.petState.dailyXpByDate || {})}, ${sqlLit(c.petState.lastPettedBy || null)}, ${c.petState.lastPettedAt ? sqlTs(c.petState.lastPettedAt) : 'NULL'}, ${c.petState.moodOverrideUntil ? sqlTs(c.petState.moodOverrideUntil) : 'NULL'}, ${c.petState.lastInteractionAt ? sqlTs(c.petState.lastInteractionAt) : 'NULL'}, ${sqlTs(c.petState.updatedAt)}) ON CONFLICT (conversation_id) DO UPDATE SET xp = GREATEST(chat_pets.xp, EXCLUDED.xp), level = GREATEST(chat_pets.level, EXCLUDED.level), updated_at = NOW();`
      );
    }
    if (c.companionPet) {
      const cUnlocked =
        Array.isArray(c.companionPet.unlockedAccessories) && c.companionPet.unlockedAccessories.length > 0
          ? c.companionPet.unlockedAccessories
          : ['none'];
      const cUnlockedSql = `ARRAY[${cUnlocked.map((a: unknown) => sqlLit(String(a))).join(', ')}]::TEXT[]`;
      sqlLines.push(
        `INSERT INTO conversation_companions (conversation_id, name, species, xp, level, stage, happiness, energy, equipped_accessory, unlocked_accessories, thought_topic, total_interactions_count, total_pats_count, total_feeds_count, total_plays_count, daily_care_by_date, recent_activities, last_care_by_user_id, last_interaction_at, last_fed_at, last_played_at, mood_override, mood_override_until, updated_at) VALUES (${sqlLit(c.id)}, ${sqlLit(c.companionPet.name || 'Pip')}, ${sqlLit(c.companionPet.species || 'lumi_sprite')}, ${sqlLit(c.companionPet.xp || 0)}, ${sqlLit(c.companionPet.level || 1)}, ${sqlLit(c.companionPet.stage || 'hatchling')}, ${sqlLit(c.companionPet.happiness ?? 78)}, ${sqlLit(c.companionPet.energy ?? 85)}, ${sqlLit(c.companionPet.equippedAccessory || 'none')}, ${cUnlockedSql}, ${sqlLit(c.companionPet.thoughtTopic || 'chat')}, ${sqlLit(c.companionPet.totalInteractionsCount || 0)}, ${sqlLit(c.companionPet.totalPatsCount || 0)}, ${sqlLit(c.companionPet.totalFeedsCount || 0)}, ${sqlLit(c.companionPet.totalPlaysCount || 0)}, ${sqlLit(c.companionPet.dailyCareByDate || {})}, ${sqlLit(c.companionPet.recentActivities || [])}, ${sqlLit(c.companionPet.lastCareByUserId || null)}, ${c.companionPet.lastInteractionAt ? sqlTs(c.companionPet.lastInteractionAt) : 'NULL'}, ${c.companionPet.lastFedAt ? sqlTs(c.companionPet.lastFedAt) : 'NULL'}, ${c.companionPet.lastPlayedAt ? sqlTs(c.companionPet.lastPlayedAt) : 'NULL'}, ${sqlLit(c.companionPet.moodOverride || null)}, ${c.companionPet.moodOverrideUntil ? sqlTs(c.companionPet.moodOverrideUntil) : 'NULL'}, ${sqlTs(c.companionPet.updatedAt)}) ON CONFLICT (conversation_id) DO UPDATE SET xp = GREATEST(conversation_companions.xp, EXCLUDED.xp), level = GREATEST(conversation_companions.level, EXCLUDED.level), updated_at = NOW();`
      );
    }
    for (const m of c.messages || []) {
      if (!m?.id || !m?.senderId) continue;
      sqlLines.push(
        `INSERT INTO messages (id, conversation_id, sender_id, text, media_type, external_media_url, voice_duration, status, seen_at, reply_to_json, story_reply_json, is_forwarded, forwarded_from_json, bubble_style, is_pinned, pinned_by, pinned_at, created_at) VALUES (${sqlLit(m.id)}, ${sqlLit(c.id)}, ${sqlLit(m.senderId)}, ${sqlLit(m.text || '')}, ${sqlLit(m.mediaType || null)}, ${sqlLit(m.mediaUrl || null)}, ${sqlLit(typeof m.voiceDuration === 'number' ? m.voiceDuration : null)}, ${sqlLit(normalizeMessageStatus(m.status))}, ${m.seenAt ? sqlTs(m.seenAt) : 'NULL'}, ${m.replyTo ? sqlLit(m.replyTo) : 'NULL'}, ${m.storyReply ? sqlLit(m.storyReply) : 'NULL'}, ${sqlLit(Boolean(m.isForwarded))}, ${m.forwardedFrom ? sqlLit(m.forwardedFrom) : 'NULL'}, ${sqlLit(m.bubbleStyle || 'default')}, ${sqlLit(Boolean(m.isPinned))}, ${sqlLit(m.pinnedBy || null)}, ${m.pinnedAt ? sqlTs(m.pinnedAt) : 'NULL'}, ${sqlTs(m.timestamp)}) ON CONFLICT (id) DO NOTHING;`
      );
      if (m.reactions && typeof m.reactions === 'object') {
        for (const [rUid, emoji] of Object.entries(m.reactions)) {
          sqlLines.push(
            `INSERT INTO message_reactions (message_id, user_id, emoji) VALUES (${sqlLit(m.id)}, ${sqlLit(rUid)}, ${sqlLit(String(emoji))}) ON CONFLICT (message_id, user_id) DO NOTHING;`
          );
        }
      }
    }
  }

  for (const r of parsed.reports) {
    if (!r?.id) continue;
    sqlLines.push(
      `INSERT INTO reports (id, reporter_id, target_type, target_id, reason, notes, created_at) VALUES (${sqlLit(r.id)}, ${sqlLit(r.reporterId || null)}, ${sqlLit(r.targetType || 'app')}, ${sqlLit(r.targetId || 'unknown')}, ${sqlLit(r.reason || '')}, ${sqlLit(r.notes || null)}, ${sqlTs(r.createdAt)}) ON CONFLICT (id) DO NOTHING;`
    );
  }

  for (const [ownerId, views] of parsed.profileViewRows) {
    if (!ownerId || !Array.isArray(views)) continue;
    for (const v of views) {
      if (!v?.viewerId || String(v.viewerId) === String(ownerId)) continue;
      sqlLines.push(
        `INSERT INTO profile_views (profile_owner_id, viewer_id, last_viewed_at) VALUES (${sqlLit(ownerId)}, ${sqlLit(v.viewerId)}, ${sqlTs(v.lastViewedAt)}) ON CONFLICT (profile_owner_id, viewer_id) DO UPDATE SET last_viewed_at = GREATEST(profile_views.last_viewed_at, EXCLUDED.last_viewed_at);`
      );
    }
  }

  for (const [uid, entry] of parsed.dailyRewardRows) {
    if (!uid || !entry || typeof entry.lastClaimTimestamp !== 'number') continue;
    sqlLines.push(
      `INSERT INTO daily_rewards (user_id, last_claim_timestamp, streak_days) VALUES (${sqlLit(uid)}, ${sqlLit(Math.floor(entry.lastClaimTimestamp))}, ${sqlLit(Math.max(1, Math.floor(entry.streakDays || 1)))}) ON CONFLICT (user_id) DO UPDATE SET last_claim_timestamp = GREATEST(daily_rewards.last_claim_timestamp, EXCLUDED.last_claim_timestamp), streak_days = GREATEST(daily_rewards.streak_days, EXCLUDED.streak_days);`
    );
  }

  for (const [uid, entry] of parsed.storeHeartsRows) {
    if (!uid || !entry || typeof entry.lastClaimTimestamp !== 'number') continue;
    sqlLines.push(
      `INSERT INTO store_hearts (user_id, last_claim_timestamp) VALUES (${sqlLit(uid)}, ${sqlLit(Math.floor(entry.lastClaimTimestamp))}) ON CONFLICT (user_id) DO UPDATE SET last_claim_timestamp = GREATEST(store_hearts.last_claim_timestamp, EXCLUDED.last_claim_timestamp);`
    );
  }

  for (const [uid, ts] of parsed.telegramVerifiedRows) {
    if (!uid || typeof ts !== 'number') continue;
    sqlLines.push(
      `INSERT INTO telegram_verifications (user_id, verified_at) VALUES (${sqlLit(uid)}, ${sqlTs(ts)}) ON CONFLICT (user_id) DO NOTHING;`
    );
  }

  sqlLines.push('COMMIT;', '');
  fs.mkdirSync(path.dirname(emitPath), { recursive: true });
  fs.writeFileSync(emitPath, sqlLines.join('\n'), 'utf8');
}

async function applyToPostgres(
  parsed: ParsedSourceData,
  users: Map<string, { id: string; name: string; username: string; avatar: string; isVerified: boolean }>
) {
  await connectWithRetry({ maxAttempts: 4 });
  const migrationResult = await runMigrations();

  const errors: string[] = [];
  let messagesInserted = 0;
  let messagesDeduplicated = 0;

  await withTransaction(async (client) => {
    for (const u of users.values()) {
      await upsertUser(
        {
          id: u.id,
          name: u.name,
          username: u.username,
          avatarUrl: u.avatar,
          isVerified: u.isVerified,
        },
        client
      );
    }

    for (const [uid, p] of parsed.privacyRows) {
      if (!uid || !p) continue;
      const userId = String(p.userId || uid);
      await upsertUserPrivacy({ ...p, userId }, client);
      for (const { field, relation } of RELATIONSHIP_FIELD_MAP) {
        const list = Array.isArray(p[field]) ? p[field] : [];
        for (const targetId of list) {
          if (!targetId || String(targetId) === userId) continue;
          await setUserRelationship(userId, String(targetId), relation, true, client);
        }
      }
    }

    for (const [uid, s] of parsed.streakRows) {
      if (!uid || !s) continue;
      await client.query(
        `INSERT INTO reading_streaks (
           user_id, current_streak, longest_streak, last_completed_date, daily_completed_keys,
           total_episodes_completed, total_reading_seconds, grace_restore_used_at, last_grace_restore_date, updated_at
         ) VALUES (
           $1,$2,$3,$4::date,$5::jsonb,$6,$7,
           CASE WHEN $8::bigint IS NULL THEN NULL ELSE TO_TIMESTAMP($8::double precision / 1000.0) END,
           $9::date,
           TO_TIMESTAMP($10::double precision / 1000.0)
         )
         ON CONFLICT (user_id) DO UPDATE SET
           longest_streak = GREATEST(reading_streaks.longest_streak, EXCLUDED.longest_streak),
           updated_at = NOW()`,
        [
          uid,
          s.currentStreak || 0,
          s.longestStreak || 0,
          typeof s.lastCompletedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.lastCompletedDate)
            ? s.lastCompletedDate
            : null,
          JSON.stringify(s.dailyCompletedKeys || {}),
          s.totalEpisodesCompleted || 0,
          s.totalReadingSeconds || 0,
          typeof s.graceRestoreUsedAt === 'number' ? s.graceRestoreUsedAt : null,
          typeof s.lastGraceRestoreDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.lastGraceRestoreDate)
            ? s.lastGraceRestoreDate
            : null,
          typeof s.updatedAt === 'number' ? s.updatedAt : Date.now(),
        ]
      );
    }

    for (const [uid, cred] of parsed.authCredentials) {
      if (!uid || !cred?.passwordHash || !cred?.salt) continue;
      await upsertAuthCredential(
        {
          userId: uid,
          email: cred.email || null,
          passwordHash: cred.passwordHash,
          passwordSalt: cred.salt,
          role: cred.role === 'admin' ? 'admin' : 'user',
          claimedAt: typeof cred.claimedAt === 'number' ? cred.claimedAt : null,
        },
        client
      );
    }

    for (const c of parsed.conversations) {
      if (!c?.id) continue;
      const memberIds: string[] = Array.isArray(c.memberIds) ? c.memberIds.map(String) : [];
      await client.query(
        `INSERT INTO conversations (id, conv_type, title, is_request, request_status)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO NOTHING`,
        [c.id, c.type === 'group' ? 'group' : 'direct', c.title || null, Boolean(c.isRequest), c.requestStatus || null]
      );
      for (const mid of memberIds) {
        await client.query(
          `INSERT INTO conversation_members (conversation_id, user_id, unread_count, is_pinned)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (conversation_id, user_id) DO NOTHING`,
          [c.id, mid, c.unreadCount || 0, Boolean(c.isPinned)]
        );
      }
      if (c.chatStreak) {
        await upsertChatStreak(
          c.id,
          {
            currentStreak: c.chatStreak.currentStreak || 0,
            longestStreak: c.chatStreak.longestStreak || 0,
            lastCompletedDate: c.chatStreak.lastCompletedDate || null,
            lastSentDateByUser: c.chatStreak.lastSentDateByUser || {},
            updatedAt: c.chatStreak.updatedAt,
          },
          client
        );
      }
      if (c.petState) {
        await upsertChatPet(
          c.id,
          {
            name: c.petState.name || 'Mochi',
            xp: c.petState.xp || 0,
            level: c.petState.level || 1,
            stage: c.petState.stage || 'kitten',
            equippedAccessory: c.petState.equippedAccessory || 'none',
            unlockedAccessories: Array.isArray(c.petState.unlockedAccessories)
              ? c.petState.unlockedAccessories
              : ['none'],
            totalMessagesCount: c.petState.totalMessagesCount || 0,
            totalMediaSharedCount: c.petState.totalMediaSharedCount || 0,
            totalMutualDays: c.petState.totalMutualDays || 0,
            dailyXpByDate: c.petState.dailyXpByDate || {},
            lastPettedBy: c.petState.lastPettedBy || null,
            lastPettedAt: c.petState.lastPettedAt || null,
            moodOverrideUntil: c.petState.moodOverrideUntil || null,
            lastInteractionAt: c.petState.lastInteractionAt || null,
            updatedAt: c.petState.updatedAt,
          },
          client
        );
      }
      if (c.companionPet) {
        await upsertConversationCompanion(
          c.id,
          {
            name: c.companionPet.name || 'Pip',
            species: c.companionPet.species || 'lumi_sprite',
            xp: c.companionPet.xp || 0,
            level: c.companionPet.level || 1,
            stage: c.companionPet.stage || 'hatchling',
            happiness: c.companionPet.happiness ?? 78,
            energy: c.companionPet.energy ?? 85,
            equippedAccessory: c.companionPet.equippedAccessory || 'none',
            unlockedAccessories: Array.isArray(c.companionPet.unlockedAccessories)
              ? c.companionPet.unlockedAccessories
              : ['none'],
            thoughtTopic: c.companionPet.thoughtTopic || 'chat',
            totalInteractionsCount: c.companionPet.totalInteractionsCount || 0,
            totalPatsCount: c.companionPet.totalPatsCount || 0,
            totalFeedsCount: c.companionPet.totalFeedsCount || 0,
            totalPlaysCount: c.companionPet.totalPlaysCount || 0,
            dailyCareByDate: c.companionPet.dailyCareByDate || {},
            recentActivities: Array.isArray(c.companionPet.recentActivities)
              ? c.companionPet.recentActivities
              : [],
            lastCareByUserId: c.companionPet.lastCareByUserId || null,
            lastInteractionAt: c.companionPet.lastInteractionAt || null,
            lastFedAt: c.companionPet.lastFedAt || null,
            lastPlayedAt: c.companionPet.lastPlayedAt || null,
            moodOverride: c.companionPet.moodOverride || null,
            moodOverrideUntil: c.companionPet.moodOverrideUntil || null,
            updatedAt: c.companionPet.updatedAt,
          },
          client
        );
      }
      for (const m of c.messages || []) {
        if (!m?.id || !m?.senderId) {
          errors.push(`Skipped orphan message in conversation ${c.id}`);
          continue;
        }
        const inserted = await insertMessageIdempotent(
          {
            id: String(m.id),
            conversationId: String(c.id),
            senderId: String(m.senderId),
            text: String(m.text || ''),
            mediaType: m.mediaType || null,
            externalMediaUrl: m.mediaUrl || null,
            voiceDuration: typeof m.voiceDuration === 'number' ? m.voiceDuration : null,
            status: normalizeMessageStatus(m.status),
            replyTo: m.replyTo || null,
            storyReply: m.storyReply || null,
            isForwarded: Boolean(m.isForwarded),
            forwardedFrom: m.forwardedFrom || null,
            bubbleStyle: m.bubbleStyle || 'default',
            timestampMs: typeof m.timestamp === 'number' ? m.timestamp : Date.now(),
          },
          client
        );
        if (inserted.deduplicated) messagesDeduplicated++;
        else messagesInserted++;

        if (m.reactions && typeof m.reactions === 'object') {
          for (const [rUid, emoji] of Object.entries(m.reactions)) {
            await client.query(
              `INSERT INTO message_reactions (message_id, user_id, emoji)
               VALUES ($1, $2, $3)
               ON CONFLICT (message_id, user_id) DO NOTHING`,
              [String(m.id), String(rUid), String(emoji)]
            );
          }
        }
      }
    }

    for (const r of parsed.reports) {
      if (!r?.id) continue;
      await client.query(
        `INSERT INTO reports (id, reporter_id, target_type, target_id, reason, notes, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,TO_TIMESTAMP($7::double precision / 1000.0))
         ON CONFLICT (id) DO NOTHING`,
        [
          String(r.id),
          r.reporterId || null,
          String(r.targetType || 'app'),
          String(r.targetId || 'unknown'),
          String(r.reason || ''),
          r.notes || null,
          typeof r.createdAt === 'number' ? r.createdAt : Date.now(),
        ]
      );
    }

    for (const [ownerId, views] of parsed.profileViewRows) {
      if (!ownerId || !Array.isArray(views)) continue;
      for (const v of views) {
        if (!v?.viewerId || String(v.viewerId) === String(ownerId)) continue;
        await recordProfileViewDb(
          String(ownerId),
          String(v.viewerId),
          typeof v.lastViewedAt === 'number' ? v.lastViewedAt : Date.now(),
          client
        );
      }
    }

    for (const [uid, entry] of parsed.dailyRewardRows) {
      if (!uid || !entry || typeof entry.lastClaimTimestamp !== 'number') continue;
      await upsertDailyReward(String(uid), entry.lastClaimTimestamp, Number(entry.streakDays || 1), client);
    }

    for (const [uid, entry] of parsed.storeHeartsRows) {
      if (!uid || !entry || typeof entry.lastClaimTimestamp !== 'number') continue;
      await upsertStoreHeartsClaim(String(uid), entry.lastClaimTimestamp, client);
    }

    for (const [uid, ts] of parsed.telegramVerifiedRows) {
      if (!uid || typeof ts !== 'number') continue;
      await upsertTelegramVerification(String(uid), ts, null, client);
    }
  });

  return { migrationResult, messagesInserted, messagesDeduplicated, errors };
}

async function main() {
  const args = process.argv.slice(2);
  const emitIdx = args.indexOf('--emit-sql');
  const emitPath = emitIdx >= 0 && args[emitIdx + 1] ? path.resolve(process.cwd(), args[emitIdx + 1]) : null;
  const applyMode = args.includes('--apply');

  if (!fs.existsSync(SOURCE_FILE)) {
    console.error(`[migrate] Source file not found: ${SOURCE_FILE}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(SOURCE_FILE, 'utf8');
  const checksum = crypto.createHash('sha256').update(raw).digest('hex');
  const parsed = parseSourceData(JSON.parse(raw));
  const users = collectUsers(parsed);
  const stats = buildMigrationStats(parsed, users.size);

  // Always create a timestamped backup before emitting or applying migration data
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const backupFile = path.join(BACKUP_DIR, `social-db-pre-migrate-${Date.now()}.json`);
  fs.copyFileSync(SOURCE_FILE, backupFile);

  if (emitPath) {
    emitIdempotentSqlBundle(parsed, users, checksum, emitPath);
  }

  if (applyMode) {
    if (!isDatabaseConfigured()) {
      console.error('[migrate] --apply requires DATABASE_URL to be configured in your environment.');
      process.exit(1);
    }
    try {
      const applied = await applyToPostgres(parsed, users);
      console.log(
        JSON.stringify(
          {
            mode: 'applied_to_postgres',
            sourceFile: SOURCE_FILE,
            sourceSha256: checksum,
            backupCreated: backupFile,
            sqlFile: emitPath,
            reconciliation: stats,
            applyDetails: applied,
            databaseWritePerformed: true,
            note: 'Source .data/social-db.json was NOT modified or deleted. Ephemeral dev sessions were intentionally skipped.',
          },
          null,
          2
        )
      );
    } finally {
      await closeDatabasePool();
    }
    return;
  }

  console.log(
    JSON.stringify(
      {
        mode: emitPath ? 'sql_emitted' : 'dry_run',
        sourceFile: SOURCE_FILE,
        sourceSha256: checksum,
        backupCreated: backupFile,
        sqlFile: emitPath,
        reconciliation: stats,
        errors: [],
        databaseWritePerformed: false,
        note: 'Source .data/social-db.json was NOT modified or deleted. Set DATABASE_URL and run `npx tsx db/migrate-from-json.ts --apply` or apply the emitted SQL inside staging first.',
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('[migrate] Failed:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
