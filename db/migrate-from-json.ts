/**
 * Safe, idempotent JSON -> PostgreSQL migration & reconciliation tool for enmmoe.
 *
 * Usage:
 *   Dry run & reconciliation report (default, read-only):
 *     npx tsx db/migrate-from-json.ts
 *
 *   Generate SQL upsert bundle for inspection/apply via psql:
 *     npx tsx db/migrate-from-json.ts --emit-sql .data/backups/migration-import.sql
 *
 * Never deletes or overwrites .data/social-db.json.
 * Never switches live production writes to an unconfigured database.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const SOURCE_FILE = path.resolve(process.cwd(), '.data/social-db.json');
const BACKUP_DIR = path.resolve(process.cwd(), '.data/backups');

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

function main() {
  const args = process.argv.slice(2);
  const emitIdx = args.indexOf('--emit-sql');
  const emitPath = emitIdx >= 0 && args[emitIdx + 1] ? path.resolve(process.cwd(), args[emitIdx + 1]) : null;

  if (!fs.existsSync(SOURCE_FILE)) {
    console.error(`[migrate] Source file not found: ${SOURCE_FILE}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(SOURCE_FILE, 'utf8');
  const checksum = crypto.createHash('sha256').update(raw).digest('hex');
  const data = JSON.parse(raw);

  // Always create a timestamped backup before generating migration SQL
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const backupFile = path.join(BACKUP_DIR, `social-db-pre-migrate-${Date.now()}.json`);
  fs.copyFileSync(SOURCE_FILE, backupFile);

  const userDir: Array<[string, any]> = Array.isArray(data.userDirectory) ? data.userDirectory : [];
  const privacyRows: Array<[string, any]> = Array.isArray(data.privacyByUser) ? data.privacyByUser : [];
  const streakRows: Array<[string, any]> = Array.isArray(data.readingStreaksByUser) ? data.readingStreaksByUser : [];
  const conversations: any[] = Array.isArray(data.conversations) ? data.conversations : [];
  const reports: any[] = Array.isArray(data.reports) ? data.reports : [];
  const authCredentials: Array<[string, any]> = Array.isArray(data.authCredentials) ? data.authCredentials : [];
  const profileViewRows: Array<[string, any[]]> = Array.isArray(data.profileViewsByOwner) ? data.profileViewsByOwner : [];

  const knownUserIds = new Set<string>();
  const sqlLines: string[] = [
    '-- Idempotent enmmoe migration bundle generated from .data/social-db.json',
    `-- Source SHA-256: ${checksum}`,
    'BEGIN;',
    '',
  ];

  // Ensure every referenced user exists cleanly
  const upsertUser = (id: string, u: any = {}) => {
    const cleanId = String(id).trim();
    if (!cleanId || knownUserIds.has(cleanId)) return;
    knownUserIds.add(cleanId);
    sqlLines.push(
      `INSERT INTO users (id, name, username, avatar_url, is_verified) VALUES (${sqlLit(cleanId)}, ${sqlLit(u.name || 'Creator')}, ${sqlLit(u.username || cleanId)}, ${sqlLit(u.avatar || '')}, ${sqlLit(Boolean(u.isVerified))}) ON CONFLICT (id) DO NOTHING;`
    );
  };

  for (const [id, entry] of userDir) upsertUser(id, entry);
  for (const [id] of privacyRows) upsertUser(id);
  for (const [id] of streakRows) upsertUser(id);

  let totalMessages = 0;
  let totalReactions = 0;
  let totalChatPets = 0;
  let totalCompanions = 0;
  let inlineMediaWarnings = 0;
  const orphanMessages: string[] = [];

  for (const c of conversations) {
    if (!c?.id) continue;
    const memberIds: string[] = Array.isArray(c.memberIds) ? c.memberIds.map(String) : [];
    for (const p of c.participants || []) {
      if (p?.id) upsertUser(p.id, p);
    }
    for (const mid of memberIds) upsertUser(mid);
    for (const m of c.messages || []) {
      if (m?.senderId) upsertUser(m.senderId, { name: m.senderName, username: m.senderUsername, avatar: m.senderAvatar });
    }
  }

  for (const [, p] of privacyRows) {
    if (!p?.userId) continue;
    sqlLines.push(
      `INSERT INTO user_privacy (user_id, show_activity_status, read_receipts_enabled, typing_indicators_enabled, allow_messages_from, story_default_audience, story_reply_permission, save_stories_to_archive, quiet_hours_enabled, quiet_hours_start, quiet_hours_end, reading_streak_notifs, chat_streak_notifs, sound_effects_enabled, haptics_enabled, reduce_motion, reduce_transparency, show_streak_badges, profile_views_enabled) VALUES (${sqlLit(p.userId)}, ${sqlLit(p.showActivityStatus !== false)}, ${sqlLit(p.readReceiptsEnabled !== false)}, ${sqlLit(p.typingIndicatorsEnabled !== false)}, ${sqlLit(p.allowMessagesFrom || 'everyone')}, ${sqlLit(p.storyDefaultAudience || 'everyone')}, ${sqlLit(p.storyReplyPermission || 'everyone')}, ${sqlLit(p.saveStoriesToArchive !== false)}, ${sqlLit(Boolean(p.quietHoursEnabled))}, ${sqlLit(p.quietHoursStart || '22:00')}, ${sqlLit(p.quietHoursEnd || '07:00')}, ${sqlLit(p.readingStreakNotifs !== false)}, ${sqlLit(p.chatStreakNotifs !== false)}, ${sqlLit(Boolean(p.soundEffectsEnabled))}, ${sqlLit(p.hapticsEnabled !== false)}, ${sqlLit(Boolean(p.reduceMotion))}, ${sqlLit(Boolean(p.reduceTransparency))}, ${sqlLit(p.showStreakBadges !== false)}, ${sqlLit(p.profileViewsEnabled !== false)}) ON CONFLICT (user_id) DO UPDATE SET updated_at = NOW();`
    );
  }

  for (const [uid, s] of streakRows) {
    if (!uid || !s) continue;
    sqlLines.push(
      `INSERT INTO reading_streaks (user_id, current_streak, longest_streak, last_completed_date, daily_completed_keys, total_episodes_completed, total_reading_seconds, grace_restore_used_at, last_grace_restore_date, updated_at) VALUES (${sqlLit(uid)}, ${sqlLit(s.currentStreak || 0)}, ${sqlLit(s.longestStreak || 0)}, ${sqlDate(s.lastCompletedDate)}, ${sqlLit(s.dailyCompletedKeys || {})}, ${sqlLit(s.totalEpisodesCompleted || 0)}, ${sqlLit(s.totalReadingSeconds || 0)}, ${s.graceRestoreUsedAt ? sqlTs(s.graceRestoreUsedAt) : 'NULL'}, ${sqlDate(s.lastGraceRestoreDate)}, ${sqlTs(s.updatedAt)}) ON CONFLICT (user_id) DO UPDATE SET longest_streak = GREATEST(reading_streaks.longest_streak, EXCLUDED.longest_streak), updated_at = NOW();`
    );
  }

  for (const [uid, cred] of authCredentials) {
    if (!uid || !cred?.passwordHash || !cred?.salt) continue;
    upsertUser(uid, { username: cred.username || uid });
    sqlLines.push(
      `INSERT INTO user_auth_credentials (user_id, email, password_hash, password_salt, role, claimed_at, created_at) VALUES (${sqlLit(uid)}, ${sqlLit(cred.email || null)}, ${sqlLit(cred.passwordHash)}, ${sqlLit(cred.salt)}, ${sqlLit(cred.role || 'user')}, ${cred.claimedAt ? sqlTs(cred.claimedAt) : 'NULL'}, ${sqlTs(cred.createdAt)}) ON CONFLICT (user_id) DO NOTHING;`
    );
  }

  for (const c of conversations) {
    if (!c?.id) continue;
    sqlLines.push(
      `INSERT INTO conversations (id, conv_type, title, is_request, request_status) VALUES (${sqlLit(c.id)}, ${sqlLit(c.type === 'group' ? 'group' : 'direct')}, ${sqlLit(c.title || null)}, ${sqlLit(Boolean(c.isRequest))}, ${sqlLit(c.requestStatus || null)}) ON CONFLICT (id) DO NOTHING;`
    );
    const memberIds: string[] = Array.isArray(c.memberIds) ? c.memberIds.map(String) : [];
    for (const mid of memberIds) {
      sqlLines.push(
        `INSERT INTO conversation_members (conversation_id, user_id, unread_count) VALUES (${sqlLit(c.id)}, ${sqlLit(mid)}, ${sqlLit(c.unreadCount || 0)}) ON CONFLICT (conversation_id, user_id) DO NOTHING;`
      );
    }
    if (c.chatStreak) {
      sqlLines.push(
        `INSERT INTO chat_streaks (conversation_id, current_streak, longest_streak, last_completed_date, last_sent_by_user, updated_at) VALUES (${sqlLit(c.id)}, ${sqlLit(c.chatStreak.currentStreak || 0)}, ${sqlLit(c.chatStreak.longestStreak || 0)}, ${sqlDate(c.chatStreak.lastCompletedDate)}, ${sqlLit(c.chatStreak.lastSentDateByUser || {})}, ${sqlTs(c.chatStreak.updatedAt)}) ON CONFLICT (conversation_id) DO NOTHING;`
      );
    }
    if (c.petState) {
      totalChatPets++;
      const unlockedArr = Array.isArray(c.petState.unlockedAccessories) && c.petState.unlockedAccessories.length > 0
        ? c.petState.unlockedAccessories
        : ['none'];
      const unlockedSql = `ARRAY[${unlockedArr.map((a: unknown) => sqlLit(String(a))).join(', ')}]::TEXT[]`;
      sqlLines.push(
        `INSERT INTO chat_pets (conversation_id, name, xp, level, stage, equipped_accessory, unlocked_accessories, total_messages_count, total_media_shared_count, total_mutual_days, daily_xp_by_date, last_petted_by, last_petted_at, mood_override_until, last_interaction_at, updated_at) VALUES (${sqlLit(c.id)}, ${sqlLit(c.petState.name || 'Mochi')}, ${sqlLit(c.petState.xp || 0)}, ${sqlLit(c.petState.level || 1)}, ${sqlLit(c.petState.stage || 'kitten')}, ${sqlLit(c.petState.equippedAccessory || 'none')}, ${unlockedSql}, ${sqlLit(c.petState.totalMessagesCount || 0)}, ${sqlLit(c.petState.totalMediaSharedCount || 0)}, ${sqlLit(c.petState.totalMutualDays || 0)}, ${sqlLit(c.petState.dailyXpByDate || {})}, ${sqlLit(c.petState.lastPettedBy || null)}, ${c.petState.lastPettedAt ? sqlTs(c.petState.lastPettedAt) : 'NULL'}, ${c.petState.moodOverrideUntil ? sqlTs(c.petState.moodOverrideUntil) : 'NULL'}, ${c.petState.lastInteractionAt ? sqlTs(c.petState.lastInteractionAt) : 'NULL'}, ${sqlTs(c.petState.updatedAt)}) ON CONFLICT (conversation_id) DO UPDATE SET xp = GREATEST(chat_pets.xp, EXCLUDED.xp), level = GREATEST(chat_pets.level, EXCLUDED.level), updated_at = NOW();`
      );
    }
    if (c.companionPet) {
      totalCompanions++;
      const cUnlocked = Array.isArray(c.companionPet.unlockedAccessories) && c.companionPet.unlockedAccessories.length > 0
        ? c.companionPet.unlockedAccessories
        : ['none'];
      const cUnlockedSql = `ARRAY[${cUnlocked.map((a: unknown) => sqlLit(String(a))).join(', ')}]::TEXT[]`;
      sqlLines.push(
        `INSERT INTO conversation_companions (conversation_id, name, species, xp, level, stage, happiness, energy, equipped_accessory, unlocked_accessories, thought_topic, total_interactions_count, total_pats_count, total_feeds_count, total_plays_count, daily_care_by_date, recent_activities, last_care_by_user_id, last_interaction_at, last_fed_at, last_played_at, mood_override, mood_override_until, updated_at) VALUES (${sqlLit(c.id)}, ${sqlLit(c.companionPet.name || 'Pip')}, ${sqlLit(c.companionPet.species || 'lumi_sprite')}, ${sqlLit(c.companionPet.xp || 0)}, ${sqlLit(c.companionPet.level || 1)}, ${sqlLit(c.companionPet.stage || 'hatchling')}, ${sqlLit(c.companionPet.happiness ?? 78)}, ${sqlLit(c.companionPet.energy ?? 85)}, ${sqlLit(c.companionPet.equippedAccessory || 'none')}, ${cUnlockedSql}, ${sqlLit(c.companionPet.thoughtTopic || 'chat')}, ${sqlLit(c.companionPet.totalInteractionsCount || 0)}, ${sqlLit(c.companionPet.totalPatsCount || 0)}, ${sqlLit(c.companionPet.totalFeedsCount || 0)}, ${sqlLit(c.companionPet.totalPlaysCount || 0)}, ${sqlLit(c.companionPet.dailyCareByDate || {})}, ${sqlLit(c.companionPet.recentActivities || [])}, ${sqlLit(c.companionPet.lastCareByUserId || null)}, ${c.companionPet.lastInteractionAt ? sqlTs(c.companionPet.lastInteractionAt) : 'NULL'}, ${c.companionPet.lastFedAt ? sqlTs(c.companionPet.lastFedAt) : 'NULL'}, ${c.companionPet.lastPlayedAt ? sqlTs(c.companionPet.lastPlayedAt) : 'NULL'}, ${sqlLit(c.companionPet.moodOverride || null)}, ${c.companionPet.moodOverrideUntil ? sqlTs(c.companionPet.moodOverrideUntil) : 'NULL'}, ${sqlTs(c.companionPet.updatedAt)}) ON CONFLICT (conversation_id) DO UPDATE SET xp = GREATEST(conversation_companions.xp, EXCLUDED.xp), level = GREATEST(conversation_companions.level, EXCLUDED.level), updated_at = NOW();`
      );
    }
    for (const m of c.messages || []) {
      if (!m?.id || !m?.senderId) {
        orphanMessages.push(`${c.id}:unknown`);
        continue;
      }
      totalMessages++;
      if (typeof m.mediaUrl === 'string' && m.mediaUrl.startsWith('data:')) {
        inlineMediaWarnings++;
      }
      sqlLines.push(
        `INSERT INTO messages (id, conversation_id, sender_id, text, media_type, external_media_url, voice_duration, status, seen_at, reply_to_json, story_reply_json, is_forwarded, forwarded_from_json, bubble_style, is_pinned, pinned_by, pinned_at, created_at) VALUES (${sqlLit(m.id)}, ${sqlLit(c.id)}, ${sqlLit(m.senderId)}, ${sqlLit(m.text || '')}, ${sqlLit(m.mediaType || null)}, ${sqlLit(m.mediaUrl || null)}, ${sqlLit(typeof m.voiceDuration === 'number' ? m.voiceDuration : null)}, ${sqlLit(m.status || 'sent')}, ${m.seenAt ? sqlTs(m.seenAt) : 'NULL'}, ${m.replyTo ? sqlLit(m.replyTo) : 'NULL'}, ${m.storyReply ? sqlLit(m.storyReply) : 'NULL'}, ${sqlLit(Boolean(m.isForwarded))}, ${m.forwardedFrom ? sqlLit(m.forwardedFrom) : 'NULL'}, ${sqlLit(m.bubbleStyle || 'default')}, ${sqlLit(Boolean(m.isPinned))}, ${sqlLit(m.pinnedBy || null)}, ${m.pinnedAt ? sqlTs(m.pinnedAt) : 'NULL'}, ${sqlTs(m.timestamp)}) ON CONFLICT (id) DO NOTHING;`
      );
      if (m.reactions && typeof m.reactions === 'object') {
        for (const [rUid, emoji] of Object.entries(m.reactions)) {
          totalReactions++;
          upsertUser(rUid);
          sqlLines.push(
            `INSERT INTO message_reactions (message_id, user_id, emoji) VALUES (${sqlLit(m.id)}, ${sqlLit(rUid)}, ${sqlLit(String(emoji))}) ON CONFLICT (message_id, user_id) DO NOTHING;`
          );
        }
      }
    }
  }

  for (const r of reports) {
    if (!r?.id) continue;
    upsertUser(r.reporterId || 'user-me');
    sqlLines.push(
      `INSERT INTO reports (id, reporter_id, target_type, target_id, reason, notes, created_at) VALUES (${sqlLit(r.id)}, ${sqlLit(r.reporterId || 'user-me')}, ${sqlLit(r.targetType || 'app')}, ${sqlLit(r.targetId || 'unknown')}, ${sqlLit(r.reason || '')}, ${sqlLit(r.notes || null)}, ${sqlTs(r.createdAt)}) ON CONFLICT (id) DO NOTHING;`
    );
  }

  let totalProfileViews = 0;
  for (const [ownerId, views] of profileViewRows) {
    if (!ownerId || !Array.isArray(views)) continue;
    upsertUser(ownerId);
    for (const v of views) {
      if (!v?.viewerId || String(v.viewerId) === String(ownerId)) continue;
      upsertUser(String(v.viewerId));
      totalProfileViews++;
      sqlLines.push(
        `INSERT INTO profile_views (profile_owner_id, viewer_id, last_viewed_at) VALUES (${sqlLit(ownerId)}, ${sqlLit(v.viewerId)}, ${sqlTs(v.lastViewedAt)}) ON CONFLICT (profile_owner_id, viewer_id) DO UPDATE SET last_viewed_at = GREATEST(profile_views.last_viewed_at, EXCLUDED.last_viewed_at);`
      );
    }
  }

  sqlLines.push('COMMIT;', '');

  if (emitPath) {
    fs.mkdirSync(path.dirname(emitPath), { recursive: true });
    fs.writeFileSync(emitPath, sqlLines.join('\n'), 'utf8');
  }

  const report = {
    mode: emitPath ? 'sql_emitted' : 'dry_run',
    sourceFile: SOURCE_FILE,
    sourceSha256: checksum,
    backupCreated: backupFile,
    sqlFile: emitPath,
    reconciliation: {
      users: knownUserIds.size,
      privacyRecords: privacyRows.length,
      readingStreaks: streakRows.length,
      authCredentials: authCredentials.length,
      conversations: conversations.length,
      chatPets: totalChatPets,
      conversationCompanions: totalCompanions,
      messages: totalMessages,
      messageReactions: totalReactions,
      reports: reports.length,
      profileViews: totalProfileViews,
      orphanMessages: orphanMessages.length,
      inlineDataUriMediaToMoveToObjectStorage: inlineMediaWarnings,
    },
    databaseWritePerformed: false,
    note: 'Source .data/social-db.json was NOT modified or deleted. Run psql "$DATABASE_URL" -f db/schema.sql and then apply the emitted SQL inside staging first.',
  };

  console.log(JSON.stringify(report, null, 2));
}

main();
