import type { Queryable } from './db.js';
import { dbQuery, withTransaction } from './db.js';

export interface PgUserRow {
  id: string;
  name: string;
  username: string;
  avatar_url: string;
  bio: string;
  is_verified: boolean;
  is_premium: boolean;
  telegram_id: string | null;
  telegram_username: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface PgAuthCredentialRow {
  user_id: string;
  email: string | null;
  password_hash: string;
  password_salt: string;
  role: 'user' | 'admin';
  claimed_at: Date | null;
  created_at: Date;
  updated_at: Date;
  username?: string;
}

export interface PgSessionRow {
  jti: string;
  user_id: string;
  role: 'user' | 'admin';
  device_label: string | null;
  last_seen_at: Date | null;
  issued_at: Date;
  expires_at: Date;
  revoked_at: Date | null;
  username?: string;
}

export interface PgMessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  client_temp_id: string | null;
  text: string;
  media_type: string | null;
  external_media_url: string | null;
  voice_duration: string | number | null;
  status: 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
  seen_at: Date | null;
  reply_to_json: Record<string, unknown> | null;
  story_reply_json: Record<string, unknown> | null;
  is_forwarded: boolean;
  forwarded_from_json: Record<string, unknown> | null;
  bubble_style: string;
  is_pinned: boolean;
  pinned_by: string | null;
  pinned_at: Date | null;
  deleted_for_users: string[];
  created_at: Date;
}

export type RelationType = 'follow' | 'block' | 'mute' | 'close_friend' | 'hide_story' | 'mute_story';

// ── Users & Telegram Identity ─────────────────────────────────────────────────

export async function findUserById(id: string, client?: Queryable): Promise<PgUserRow | null> {
  const res = await dbQuery<PgUserRow>('SELECT * FROM users WHERE id = $1 LIMIT 1', [id], client);
  return res.rows[0] || null;
}

export async function findUserByTelegramId(
  telegramId: string,
  client?: Queryable
): Promise<PgUserRow | null> {
  const res = await dbQuery<PgUserRow>(
    'SELECT * FROM users WHERE telegram_id = $1 LIMIT 1',
    [telegramId],
    client
  );
  return res.rows[0] || null;
}

export async function upsertUser(
  user: {
    id: string;
    name: string;
    username: string;
    avatarUrl?: string;
    bio?: string;
    isVerified?: boolean;
    isPremium?: boolean;
    telegramId?: string | null;
    telegramUsername?: string | null;
  },
  client?: Queryable
): Promise<PgUserRow> {
  const res = await dbQuery<PgUserRow>(
    `INSERT INTO users (id, name, username, avatar_url, bio, is_verified, is_premium, telegram_id, telegram_username)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (id) DO UPDATE SET
       name = COALESCE(NULLIF(EXCLUDED.name, ''), users.name),
       username = COALESCE(NULLIF(EXCLUDED.username, ''), users.username),
       avatar_url = CASE WHEN EXCLUDED.avatar_url <> '' THEN EXCLUDED.avatar_url ELSE users.avatar_url END,
       is_verified = users.is_verified OR EXCLUDED.is_verified,
       telegram_id = COALESCE(EXCLUDED.telegram_id, users.telegram_id),
       telegram_username = COALESCE(EXCLUDED.telegram_username, users.telegram_username),
       updated_at = NOW()
     RETURNING *`,
    [
      user.id,
      user.name,
      user.username,
      user.avatarUrl || '',
      user.bio || '',
      Boolean(user.isVerified),
      Boolean(user.isPremium),
      user.telegramId ?? null,
      user.telegramUsername ?? null,
    ],
    client
  );
  return res.rows[0];
}

// ── Credentials & Persistent Sessions ─────────────────────────────────────────

export async function upsertAuthCredential(
  cred: {
    userId: string;
    email?: string | null;
    passwordHash: string;
    passwordSalt: string;
    role?: 'user' | 'admin';
    claimedAt?: number | null;
  },
  client?: Queryable
): Promise<void> {
  await dbQuery(
    `INSERT INTO user_auth_credentials (user_id, email, password_hash, password_salt, role, claimed_at)
     VALUES ($1, $2, $3, $4, $5, CASE WHEN $6::bigint IS NULL THEN NULL ELSE TO_TIMESTAMP($6::double precision / 1000.0) END)
     ON CONFLICT (user_id) DO UPDATE SET
       email = COALESCE(EXCLUDED.email, user_auth_credentials.email),
       password_hash = EXCLUDED.password_hash,
       password_salt = EXCLUDED.password_salt,
       role = EXCLUDED.role,
       claimed_at = COALESCE(EXCLUDED.claimed_at, user_auth_credentials.claimed_at),
       updated_at = NOW()`,
    [
      cred.userId,
      cred.email ?? null,
      cred.passwordHash,
      cred.passwordSalt,
      cred.role || 'user',
      cred.claimedAt ?? null,
    ],
    client
  );
}

export async function findAuthCredentialByIdentifier(
  identifier: string,
  client?: Queryable
): Promise<PgAuthCredentialRow | null> {
  const clean = identifier.trim().toLowerCase().replace(/^@/, '');
  const res = await dbQuery<PgAuthCredentialRow>(
    `SELECT c.*, u.username
     FROM user_auth_credentials c
     INNER JOIN users u ON u.id = c.user_id
     WHERE LOWER(c.user_id) = $1 OR LOWER(u.username) = $1 OR (c.email IS NOT NULL AND LOWER(c.email) = $1)
     LIMIT 1`,
    [clean],
    client
  );
  return res.rows[0] || null;
}

export async function createDbSession(
  session: {
    jti: string;
    userId: string;
    role: 'user' | 'admin';
    issuedAt: number;
    expiresAt: number;
    deviceLabel?: string | null;
  },
  client?: Queryable
): Promise<void> {
  await dbQuery(
    `INSERT INTO user_sessions (jti, user_id, role, device_label, issued_at, expires_at, last_seen_at)
     VALUES ($1, $2, $3, $4, TO_TIMESTAMP($5::double precision / 1000.0), TO_TIMESTAMP($6::double precision / 1000.0), NOW())
     ON CONFLICT (jti) DO NOTHING`,
    [
      session.jti,
      session.userId,
      session.role,
      session.deviceLabel ?? null,
      session.issuedAt,
      session.expiresAt,
    ],
    client
  );
}

export async function getActiveDbSession(
  jti: string,
  client?: Queryable
): Promise<PgSessionRow | null> {
  const res = await dbQuery<PgSessionRow>(
    `SELECT s.*, u.username
     FROM user_sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.jti = $1 AND s.revoked_at IS NULL AND s.expires_at > NOW()
     LIMIT 1`,
    [jti],
    client
  );
  return res.rows[0] || null;
}

export async function revokeDbSession(jti: string, client?: Queryable): Promise<void> {
  await dbQuery(
    'UPDATE user_sessions SET revoked_at = NOW() WHERE jti = $1 AND revoked_at IS NULL',
    [jti],
    client
  );
}

export async function revokeAllUserSessions(userId: string, client?: Queryable): Promise<void> {
  await dbQuery(
    'UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL',
    [userId],
    client
  );
}

export async function pruneExpiredDbSessions(client?: Queryable): Promise<number> {
  const res = await dbQuery(
    'DELETE FROM user_sessions WHERE expires_at <= NOW() OR (revoked_at IS NOT NULL AND revoked_at < NOW() - INTERVAL \'30 days\')',
    [],
    client
  );
  return res.rowCount || 0;
}

// ── Privacy & Relationships ───────────────────────────────────────────────────

export async function upsertUserPrivacy(
  p: {
    userId: string;
    showActivityStatus?: boolean;
    readReceiptsEnabled?: boolean;
    typingIndicatorsEnabled?: boolean;
    allowMessagesFrom?: 'everyone' | 'following' | 'nobody';
    storyDefaultAudience?: 'everyone' | 'subscribers' | 'close_friends';
    storyReplyPermission?: 'everyone' | 'subscribers' | 'off';
    saveStoriesToArchive?: boolean;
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
    preferredLanguage?: string | null;
  },
  client?: Queryable
): Promise<void> {
  await dbQuery(
    `INSERT INTO user_privacy (
       user_id, show_activity_status, read_receipts_enabled, typing_indicators_enabled,
       allow_messages_from, story_default_audience, story_reply_permission, save_stories_to_archive,
       quiet_hours_enabled, quiet_hours_start, quiet_hours_end,
       reading_streak_notifs, chat_streak_notifs, sound_effects_enabled, haptics_enabled,
       reduce_motion, reduce_transparency, show_streak_badges, profile_views_enabled, preferred_language
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
     ON CONFLICT (user_id) DO UPDATE SET
       show_activity_status = EXCLUDED.show_activity_status,
       read_receipts_enabled = EXCLUDED.read_receipts_enabled,
       typing_indicators_enabled = EXCLUDED.typing_indicators_enabled,
       allow_messages_from = EXCLUDED.allow_messages_from,
       story_default_audience = EXCLUDED.story_default_audience,
       story_reply_permission = EXCLUDED.story_reply_permission,
       save_stories_to_archive = EXCLUDED.save_stories_to_archive,
       quiet_hours_enabled = EXCLUDED.quiet_hours_enabled,
       quiet_hours_start = EXCLUDED.quiet_hours_start,
       quiet_hours_end = EXCLUDED.quiet_hours_end,
       reading_streak_notifs = EXCLUDED.reading_streak_notifs,
       chat_streak_notifs = EXCLUDED.chat_streak_notifs,
       sound_effects_enabled = EXCLUDED.sound_effects_enabled,
       haptics_enabled = EXCLUDED.haptics_enabled,
       reduce_motion = EXCLUDED.reduce_motion,
       reduce_transparency = EXCLUDED.reduce_transparency,
       show_streak_badges = EXCLUDED.show_streak_badges,
       profile_views_enabled = EXCLUDED.profile_views_enabled,
       preferred_language = COALESCE(EXCLUDED.preferred_language, user_privacy.preferred_language),
       updated_at = NOW()`,
    [
      p.userId,
      p.showActivityStatus !== false,
      p.readReceiptsEnabled !== false,
      p.typingIndicatorsEnabled !== false,
      p.allowMessagesFrom || 'everyone',
      p.storyDefaultAudience || 'everyone',
      p.storyReplyPermission || 'everyone',
      p.saveStoriesToArchive !== false,
      Boolean(p.quietHoursEnabled),
      p.quietHoursStart || '22:00',
      p.quietHoursEnd || '07:00',
      p.readingStreakNotifs !== false,
      p.chatStreakNotifs !== false,
      Boolean(p.soundEffectsEnabled),
      p.hapticsEnabled !== false,
      Boolean(p.reduceMotion),
      Boolean(p.reduceTransparency),
      p.showStreakBadges !== false,
      p.profileViewsEnabled !== false,
      p.preferredLanguage ?? null,
    ],
    client
  );
}

export async function setUserRelationship(
  actorId: string,
  targetId: string,
  relationType: RelationType,
  active: boolean,
  client?: Queryable
): Promise<void> {
  if (actorId === targetId) return;
  if (active) {
    await dbQuery(
      `INSERT INTO user_relationships (actor_id, target_id, relation_type)
       VALUES ($1, $2, $3)
       ON CONFLICT (actor_id, target_id, relation_type) DO NOTHING`,
      [actorId, targetId, relationType],
      client
    );
  } else {
    await dbQuery(
      'DELETE FROM user_relationships WHERE actor_id = $1 AND target_id = $2 AND relation_type = $3',
      [actorId, targetId, relationType],
      client
    );
  }
}

export async function isBlockedBetween(
  userA: string,
  userB: string,
  client?: Queryable
): Promise<boolean> {
  const res = await dbQuery(
    `SELECT 1 FROM user_relationships
     WHERE relation_type = 'block'
       AND ((actor_id = $1 AND target_id = $2) OR (actor_id = $2 AND target_id = $1))
     LIMIT 1`,
    [userA, userB],
    client
  );
  return (res.rowCount || 0) > 0;
}

// ── Conversations, Membership & Messages ──────────────────────────────────────

export async function isConversationMember(
  conversationId: string,
  userId: string,
  client?: Queryable
): Promise<boolean> {
  const res = await dbQuery(
    'SELECT 1 FROM conversation_members WHERE conversation_id = $1 AND user_id = $2 LIMIT 1',
    [conversationId, userId],
    client
  );
  return (res.rowCount || 0) > 0;
}

export async function createConversationTx(params: {
  id: string;
  convType: 'direct' | 'group';
  title?: string | null;
  isRequest?: boolean;
  requestStatus?: 'pending' | 'accepted' | 'spam' | null;
  memberIds: string[];
}): Promise<void> {
  const uniqueMembers = Array.from(new Set(params.memberIds.filter(Boolean)));
  await withTransaction(async (client) => {
    await dbQuery(
      `INSERT INTO conversations (id, conv_type, title, is_request, request_status)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO NOTHING`,
      [
        params.id,
        params.convType,
        params.title ?? null,
        Boolean(params.isRequest),
        params.requestStatus ?? null,
      ],
      client
    );
    for (const memberId of uniqueMembers) {
      await dbQuery(
        `INSERT INTO conversation_members (conversation_id, user_id)
         VALUES ($1, $2)
         ON CONFLICT (conversation_id, user_id) DO NOTHING`,
        [params.id, memberId],
        client
      );
    }
  });
}

export async function insertMessageIdempotent(
  msg: {
    id: string;
    conversationId: string;
    senderId: string;
    clientTempId?: string | null;
    text: string;
    mediaType?: string | null;
    externalMediaUrl?: string | null;
    voiceDuration?: number | null;
    status?: 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
    replyTo?: Record<string, unknown> | null;
    storyReply?: Record<string, unknown> | null;
    isForwarded?: boolean;
    forwardedFrom?: Record<string, unknown> | null;
    bubbleStyle?: string;
    timestampMs?: number;
  },
  client?: Queryable
): Promise<{ row: PgMessageRow; deduplicated: boolean }> {
  const cleanTempId = msg.clientTempId?.trim() || null;

  if (cleanTempId) {
    const existing = await dbQuery<PgMessageRow>(
      `SELECT * FROM messages
       WHERE conversation_id = $1 AND sender_id = $2 AND client_temp_id = $3
       LIMIT 1`,
      [msg.conversationId, msg.senderId, cleanTempId],
      client
    );
    if (existing.rows[0]) {
      return { row: existing.rows[0], deduplicated: true };
    }
  }

  const inserted = await dbQuery<PgMessageRow>(
    `INSERT INTO messages (
       id, conversation_id, sender_id, client_temp_id, text, media_type, external_media_url,
       voice_duration, status, reply_to_json, story_reply_json, is_forwarded, forwarded_from_json,
       bubble_style, created_at
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11::jsonb,$12,$13::jsonb,$14,
       TO_TIMESTAMP($15::double precision / 1000.0)
     )
     ON CONFLICT (id) DO NOTHING
     RETURNING *`,
    [
      msg.id,
      msg.conversationId,
      msg.senderId,
      cleanTempId,
      msg.text,
      msg.mediaType ?? null,
      msg.externalMediaUrl ?? null,
      msg.voiceDuration ?? null,
      msg.status || 'sent',
      msg.replyTo ? JSON.stringify(msg.replyTo) : null,
      msg.storyReply ? JSON.stringify(msg.storyReply) : null,
      Boolean(msg.isForwarded),
      msg.forwardedFrom ? JSON.stringify(msg.forwardedFrom) : null,
      msg.bubbleStyle || 'default',
      msg.timestampMs ?? Date.now(),
    ],
    client
  );

  if (inserted.rows[0]) {
    return { row: inserted.rows[0], deduplicated: false };
  }

  const fallback = await dbQuery<PgMessageRow>(
    'SELECT * FROM messages WHERE id = $1 LIMIT 1',
    [msg.id],
    client
  );
  return { row: fallback.rows[0], deduplicated: true };
}

export async function getConversationMessages(
  conversationId: string,
  viewerId: string,
  options: { limit?: number; before?: Date | null } = {},
  client?: Queryable
): Promise<PgMessageRow[]> {
  const limit = Math.max(1, Math.min(200, options.limit ?? 100));
  if (options.before) {
    const res = await dbQuery<PgMessageRow>(
      `SELECT * FROM messages
       WHERE conversation_id = $1
         AND NOT ($2 = ANY(deleted_for_users))
         AND created_at < $3
       ORDER BY created_at DESC, id DESC
       LIMIT $4`,
      [conversationId, viewerId, options.before, limit],
      client
    );
    return res.rows.reverse();
  }
  const res = await dbQuery<PgMessageRow>(
    `SELECT * FROM messages
     WHERE conversation_id = $1
       AND NOT ($2 = ANY(deleted_for_users))
     ORDER BY created_at DESC, id DESC
     LIMIT $3`,
    [conversationId, viewerId, limit],
    client
  );
  return res.rows.reverse();
}

export async function toggleMessageReaction(
  messageId: string,
  userId: string,
  emoji: string,
  client?: Queryable
): Promise<Record<string, string>> {
  const cleanEmoji = emoji.trim();
  if (!cleanEmoji) {
    await dbQuery('DELETE FROM message_reactions WHERE message_id = $1 AND user_id = $2', [
      messageId,
      userId,
    ], client);
  } else {
    await dbQuery(
      `INSERT INTO message_reactions (message_id, user_id, emoji)
       VALUES ($1, $2, $3)
       ON CONFLICT (message_id, user_id) DO UPDATE SET emoji = EXCLUDED.emoji, created_at = NOW()`,
      [messageId, userId, cleanEmoji],
      client
    );
  }
  const res = await dbQuery<{ user_id: string; emoji: string }>(
    'SELECT user_id, emoji FROM message_reactions WHERE message_id = $1',
    [messageId],
    client
  );
  const out: Record<string, string> = {};
  for (const row of res.rows) out[row.user_id] = row.emoji;
  return out;
}

// ── Friendship Streak Cat (Separate System) ───────────────────────────────────

export async function upsertChatStreak(
  conversationId: string,
  streak: {
    currentStreak: number;
    longestStreak: number;
    lastCompletedDate?: string | null;
    lastSentDateByUser?: Record<string, string>;
    updatedAt?: number;
  },
  client?: Queryable
): Promise<void> {
  await dbQuery(
    `INSERT INTO chat_streaks (conversation_id, current_streak, longest_streak, last_completed_date, last_sent_by_user, updated_at)
     VALUES ($1, $2, $3, $4::date, $5::jsonb, TO_TIMESTAMP($6::double precision / 1000.0))
     ON CONFLICT (conversation_id) DO UPDATE SET
       current_streak = EXCLUDED.current_streak,
       longest_streak = GREATEST(chat_streaks.longest_streak, EXCLUDED.longest_streak),
       last_completed_date = COALESCE(EXCLUDED.last_completed_date, chat_streaks.last_completed_date),
       last_sent_by_user = EXCLUDED.last_sent_by_user,
       updated_at = EXCLUDED.updated_at`,
    [
      conversationId,
      streak.currentStreak,
      streak.longestStreak,
      streak.lastCompletedDate || null,
      JSON.stringify(streak.lastSentDateByUser || {}),
      streak.updatedAt ?? Date.now(),
    ],
    client
  );
}

export async function upsertChatPet(
  conversationId: string,
  pet: {
    name: string;
    xp: number;
    level: number;
    stage: string;
    equippedAccessory: string;
    unlockedAccessories: string[];
    totalMessagesCount: number;
    totalMediaSharedCount: number;
    totalMutualDays: number;
    dailyXpByDate: Record<string, unknown>;
    lastPettedBy?: string | null;
    lastPettedAt?: number | null;
    moodOverrideUntil?: number | null;
    lastInteractionAt?: number | null;
    updatedAt?: number;
  },
  client?: Queryable
): Promise<void> {
  await dbQuery(
    `INSERT INTO chat_pets (
       conversation_id, name, xp, level, stage, equipped_accessory, unlocked_accessories,
       total_messages_count, total_media_shared_count, total_mutual_days, daily_xp_by_date,
       last_petted_by, last_petted_at, mood_override_until, last_interaction_at, updated_at
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7::text[],$8,$9,$10,$11::jsonb,$12,
       CASE WHEN $13::bigint IS NULL THEN NULL ELSE TO_TIMESTAMP($13::double precision / 1000.0) END,
       CASE WHEN $14::bigint IS NULL THEN NULL ELSE TO_TIMESTAMP($14::double precision / 1000.0) END,
       CASE WHEN $15::bigint IS NULL THEN NULL ELSE TO_TIMESTAMP($15::double precision / 1000.0) END,
       TO_TIMESTAMP($16::double precision / 1000.0)
     )
     ON CONFLICT (conversation_id) DO UPDATE SET
       name = EXCLUDED.name,
       xp = GREATEST(chat_pets.xp, EXCLUDED.xp),
       level = GREATEST(chat_pets.level, EXCLUDED.level),
       stage = EXCLUDED.stage,
       equipped_accessory = EXCLUDED.equipped_accessory,
       unlocked_accessories = EXCLUDED.unlocked_accessories,
       total_messages_count = EXCLUDED.total_messages_count,
       total_media_shared_count = EXCLUDED.total_media_shared_count,
       total_mutual_days = EXCLUDED.total_mutual_days,
       daily_xp_by_date = EXCLUDED.daily_xp_by_date,
       last_petted_by = EXCLUDED.last_petted_by,
       last_petted_at = EXCLUDED.last_petted_at,
       mood_override_until = EXCLUDED.mood_override_until,
       last_interaction_at = EXCLUDED.last_interaction_at,
       updated_at = EXCLUDED.updated_at`,
    [
      conversationId,
      pet.name,
      pet.xp,
      pet.level,
      pet.stage,
      pet.equippedAccessory,
      pet.unlockedAccessories.length > 0 ? pet.unlockedAccessories : ['none'],
      pet.totalMessagesCount,
      pet.totalMediaSharedCount,
      pet.totalMutualDays,
      JSON.stringify(pet.dailyXpByDate || {}),
      pet.lastPettedBy ?? null,
      pet.lastPettedAt ?? null,
      pet.moodOverrideUntil ?? null,
      pet.lastInteractionAt ?? null,
      pet.updatedAt ?? Date.now(),
    ],
    client
  );
}

// ── Shared Conversation Companion Pet (Separate System) ───────────────────────

export async function upsertConversationCompanion(
  conversationId: string,
  pet: {
    name: string;
    species: string;
    xp: number;
    level: number;
    stage: string;
    happiness: number;
    energy: number;
    equippedAccessory: string;
    unlockedAccessories: string[];
    thoughtTopic: string;
    totalInteractionsCount: number;
    totalPatsCount: number;
    totalFeedsCount: number;
    totalPlaysCount: number;
    dailyCareByDate: Record<string, unknown>;
    recentActivities: unknown[];
    lastCareByUserId?: string | null;
    lastInteractionAt?: number | null;
    lastFedAt?: number | null;
    lastPlayedAt?: number | null;
    moodOverride?: string | null;
    moodOverrideUntil?: number | null;
    updatedAt?: number;
  },
  client?: Queryable
): Promise<void> {
  await dbQuery(
    `INSERT INTO conversation_companions (
       conversation_id, name, species, xp, level, stage, happiness, energy,
       equipped_accessory, unlocked_accessories, thought_topic,
       total_interactions_count, total_pats_count, total_feeds_count, total_plays_count,
       daily_care_by_date, recent_activities, last_care_by_user_id,
       last_interaction_at, last_fed_at, last_played_at, mood_override, mood_override_until, updated_at
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10::text[],$11,$12,$13,$14,$15,$16::jsonb,$17::jsonb,$18,
       CASE WHEN $19::bigint IS NULL THEN NULL ELSE TO_TIMESTAMP($19::double precision / 1000.0) END,
       CASE WHEN $20::bigint IS NULL THEN NULL ELSE TO_TIMESTAMP($20::double precision / 1000.0) END,
       CASE WHEN $21::bigint IS NULL THEN NULL ELSE TO_TIMESTAMP($21::double precision / 1000.0) END,
       $22,
       CASE WHEN $23::bigint IS NULL THEN NULL ELSE TO_TIMESTAMP($23::double precision / 1000.0) END,
       TO_TIMESTAMP($24::double precision / 1000.0)
     )
     ON CONFLICT (conversation_id) DO UPDATE SET
       name = EXCLUDED.name,
       species = EXCLUDED.species,
       xp = GREATEST(conversation_companions.xp, EXCLUDED.xp),
       level = GREATEST(conversation_companions.level, EXCLUDED.level),
       stage = EXCLUDED.stage,
       happiness = EXCLUDED.happiness,
       energy = EXCLUDED.energy,
       equipped_accessory = EXCLUDED.equipped_accessory,
       unlocked_accessories = EXCLUDED.unlocked_accessories,
       thought_topic = EXCLUDED.thought_topic,
       total_interactions_count = EXCLUDED.total_interactions_count,
       total_pats_count = EXCLUDED.total_pats_count,
       total_feeds_count = EXCLUDED.total_feeds_count,
       total_plays_count = EXCLUDED.total_plays_count,
       daily_care_by_date = EXCLUDED.daily_care_by_date,
       recent_activities = EXCLUDED.recent_activities,
       last_care_by_user_id = EXCLUDED.last_care_by_user_id,
       last_interaction_at = EXCLUDED.last_interaction_at,
       last_fed_at = EXCLUDED.last_fed_at,
       last_played_at = EXCLUDED.last_played_at,
       mood_override = EXCLUDED.mood_override,
       mood_override_until = EXCLUDED.mood_override_until,
       updated_at = EXCLUDED.updated_at`,
    [
      conversationId,
      pet.name,
      pet.species,
      pet.xp,
      pet.level,
      pet.stage,
      pet.happiness,
      pet.energy,
      pet.equippedAccessory,
      pet.unlockedAccessories.length > 0 ? pet.unlockedAccessories : ['none'],
      pet.thoughtTopic,
      pet.totalInteractionsCount,
      pet.totalPatsCount,
      pet.totalFeedsCount,
      pet.totalPlaysCount,
      JSON.stringify(pet.dailyCareByDate || {}),
      JSON.stringify(pet.recentActivities || []),
      pet.lastCareByUserId ?? null,
      pet.lastInteractionAt ?? null,
      pet.lastFedAt ?? null,
      pet.lastPlayedAt ?? null,
      pet.moodOverride ?? null,
      pet.moodOverrideUntil ?? null,
      pet.updatedAt ?? Date.now(),
    ],
    client
  );
}

// ── Profile Views, Rewards, Hearts, Telegram Verification, Audit ──────────────

export async function recordProfileViewDb(
  ownerId: string,
  viewerId: string,
  viewedAtMs = Date.now(),
  client?: Queryable
): Promise<void> {
  if (ownerId === viewerId) return;
  await dbQuery(
    `INSERT INTO profile_views (profile_owner_id, viewer_id, last_viewed_at)
     VALUES ($1, $2, TO_TIMESTAMP($3::double precision / 1000.0))
     ON CONFLICT (profile_owner_id, viewer_id)
     DO UPDATE SET last_viewed_at = GREATEST(profile_views.last_viewed_at, EXCLUDED.last_viewed_at)`,
    [ownerId, viewerId, viewedAtMs],
    client
  );
}

export async function upsertDailyReward(
  userId: string,
  lastClaimTimestamp: number,
  streakDays: number,
  client?: Queryable
): Promise<void> {
  await dbQuery(
    `INSERT INTO daily_rewards (user_id, last_claim_timestamp, streak_days)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id) DO UPDATE SET
       last_claim_timestamp = GREATEST(daily_rewards.last_claim_timestamp, EXCLUDED.last_claim_timestamp),
       streak_days = GREATEST(daily_rewards.streak_days, EXCLUDED.streak_days),
       updated_at = NOW()`,
    [userId, Math.floor(lastClaimTimestamp), Math.max(1, Math.floor(streakDays))],
    client
  );
}

export async function upsertStoreHeartsClaim(
  userId: string,
  lastClaimTimestamp: number,
  client?: Queryable
): Promise<void> {
  await dbQuery(
    `INSERT INTO store_hearts (user_id, last_claim_timestamp)
     VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET
       last_claim_timestamp = GREATEST(store_hearts.last_claim_timestamp, EXCLUDED.last_claim_timestamp),
       updated_at = NOW()`,
    [userId, Math.floor(lastClaimTimestamp)],
    client
  );
}

export async function upsertTelegramVerification(
  userId: string,
  verifiedAtMs: number,
  telegramUserId?: string | null,
  client?: Queryable
): Promise<void> {
  await dbQuery(
    `INSERT INTO telegram_verifications (user_id, telegram_user_id, verified_at)
     VALUES ($1, $2, TO_TIMESTAMP($3::double precision / 1000.0))
     ON CONFLICT (user_id) DO NOTHING`,
    [userId, telegramUserId ?? null, verifiedAtMs],
    client
  );
}

export async function writeAuditLog(
  entry: {
    actorId?: string | null;
    action: string;
    targetType?: string | null;
    targetId?: string | null;
    metadata?: Record<string, unknown>;
  },
  client?: Queryable
): Promise<void> {
  await dbQuery(
    `INSERT INTO audit_logs (actor_id, action, target_type, target_id, metadata)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [
      entry.actorId ?? null,
      entry.action,
      entry.targetType ?? null,
      entry.targetId ?? null,
      JSON.stringify(entry.metadata || {}),
    ],
    client
  );
}
