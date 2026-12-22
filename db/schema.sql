-- enmmoe Production PostgreSQL Schema (Normalized, Idempotent, Indexed)
-- Compatible with PostgreSQL 15+ / Neon / Cloud SQL / Supabase
-- Keep synchronized with db/migrations/001_initial_schema.sql and 002_production_backend.sql.

BEGIN;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version           TEXT PRIMARY KEY,
  checksum          TEXT NOT NULL,
  applied_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  username          TEXT NOT NULL,
  avatar_url        TEXT NOT NULL DEFAULT '',
  bio               TEXT NOT NULL DEFAULT '',
  is_verified       BOOLEAN NOT NULL DEFAULT FALSE,
  is_premium        BOOLEAN NOT NULL DEFAULT FALSE,
  telegram_id       TEXT,
  telegram_username TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_uidx ON users (LOWER(username));
CREATE UNIQUE INDEX IF NOT EXISTS users_telegram_id_uidx
  ON users (telegram_id) WHERE telegram_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS user_auth_credentials (
  user_id           TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email             TEXT,
  password_hash     TEXT NOT NULL,
  password_salt     TEXT NOT NULL,
  role              TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  claimed_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS user_auth_email_lower_uidx
  ON user_auth_credentials (LOWER(email)) WHERE email IS NOT NULL;

CREATE TABLE IF NOT EXISTS user_sessions (
  jti               TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role              TEXT NOT NULL DEFAULT 'user',
  device_label      TEXT,
  last_seen_at      TIMESTAMPTZ,
  issued_at         TIMESTAMPTZ NOT NULL,
  expires_at        TIMESTAMPTZ NOT NULL,
  revoked_at        TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS user_sessions_user_idx ON user_sessions (user_id);
CREATE INDEX IF NOT EXISTS user_sessions_expires_idx ON user_sessions (expires_at);

CREATE TABLE IF NOT EXISTS user_privacy (
  user_id                     TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  show_activity_status        BOOLEAN NOT NULL DEFAULT TRUE,
  read_receipts_enabled       BOOLEAN NOT NULL DEFAULT TRUE,
  typing_indicators_enabled   BOOLEAN NOT NULL DEFAULT TRUE,
  allow_messages_from         TEXT NOT NULL DEFAULT 'everyone' CHECK (allow_messages_from IN ('everyone', 'following', 'nobody')),
  story_default_audience      TEXT NOT NULL DEFAULT 'everyone' CHECK (story_default_audience IN ('everyone', 'subscribers', 'close_friends')),
  story_reply_permission      TEXT NOT NULL DEFAULT 'everyone' CHECK (story_reply_permission IN ('everyone', 'subscribers', 'off')),
  save_stories_to_archive     BOOLEAN NOT NULL DEFAULT TRUE,
  quiet_hours_enabled         BOOLEAN NOT NULL DEFAULT FALSE,
  quiet_hours_start           TEXT NOT NULL DEFAULT '22:00',
  quiet_hours_end             TEXT NOT NULL DEFAULT '07:00',
  reading_streak_notifs       BOOLEAN NOT NULL DEFAULT TRUE,
  chat_streak_notifs          BOOLEAN NOT NULL DEFAULT TRUE,
  sound_effects_enabled       BOOLEAN NOT NULL DEFAULT FALSE,
  haptics_enabled             BOOLEAN NOT NULL DEFAULT TRUE,
  reduce_motion               BOOLEAN NOT NULL DEFAULT FALSE,
  reduce_transparency         BOOLEAN NOT NULL DEFAULT FALSE,
  show_streak_badges          BOOLEAN NOT NULL DEFAULT TRUE,
  profile_views_enabled       BOOLEAN NOT NULL DEFAULT TRUE,
  preferred_language          TEXT,
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Relational social edges (prevents duplicates & enables exact counts)
CREATE TABLE IF NOT EXISTS user_relationships (
  actor_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  relation_type     TEXT NOT NULL CHECK (relation_type IN ('follow', 'block', 'mute', 'close_friend', 'hide_story', 'mute_story')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (actor_id, target_id, relation_type)
);
CREATE INDEX IF NOT EXISTS user_relationships_target_idx ON user_relationships (target_id, relation_type);

CREATE TABLE IF NOT EXISTS subscriptions (
  subscriber_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  series_id         TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (subscriber_id, series_id)
);

CREATE TABLE IF NOT EXISTS content_likes (
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type       TEXT NOT NULL CHECK (target_type IN ('series', 'episode', 'post', 'story')),
  target_id         TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, target_type, target_id)
);

CREATE TABLE IF NOT EXISTS media_assets (
  id                TEXT PRIMARY KEY,
  owner_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  object_key        TEXT NOT NULL UNIQUE,
  visibility        TEXT NOT NULL CHECK (visibility IN ('public', 'private')),
  purpose           TEXT NOT NULL,
  mime_type         TEXT NOT NULL,
  size_bytes        INTEGER NOT NULL CHECK (size_bytes > 0),
  width             INTEGER,
  height            INTEGER,
  conversation_id   TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS media_assets_owner_idx ON media_assets (owner_id, created_at DESC);

CREATE TABLE IF NOT EXISTS conversations (
  id                TEXT PRIMARY KEY,
  conv_type         TEXT NOT NULL CHECK (conv_type IN ('direct', 'group')),
  title             TEXT,
  is_request        BOOLEAN NOT NULL DEFAULT FALSE,
  request_status    TEXT CHECK (request_status IN ('pending', 'accepted', 'spam')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS conversation_members (
  conversation_id   TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  unread_count      INTEGER NOT NULL DEFAULT 0,
  last_read_at      TIMESTAMPTZ,
  is_pinned         BOOLEAN NOT NULL DEFAULT FALSE,
  is_muted          BOOLEAN NOT NULL DEFAULT FALSE,
  folder            TEXT CHECK (folder IN ('primary', 'general')),
  nickname          TEXT,
  joined_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (conversation_id, user_id)
);
CREATE INDEX IF NOT EXISTS conversation_members_user_idx ON conversation_members (user_id);

CREATE TABLE IF NOT EXISTS chat_streaks (
  conversation_id       TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
  current_streak        INTEGER NOT NULL DEFAULT 0,
  longest_streak        INTEGER NOT NULL DEFAULT 0,
  last_completed_date   DATE,
  last_sent_by_user     JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chat_pets (
  conversation_id          TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
  name                     TEXT NOT NULL DEFAULT 'Mochi',
  xp                       INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  level                    INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1),
  stage                    TEXT NOT NULL DEFAULT 'kitten' CHECK (stage IN ('kitten', 'curious', 'playful', 'companion', 'guardian')),
  equipped_accessory       TEXT NOT NULL DEFAULT 'none',
  unlocked_accessories     TEXT[] NOT NULL DEFAULT ARRAY['none']::TEXT[],
  total_messages_count     INTEGER NOT NULL DEFAULT 0,
  total_media_shared_count INTEGER NOT NULL DEFAULT 0,
  total_mutual_days        INTEGER NOT NULL DEFAULT 0,
  daily_xp_by_date         JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_petted_by           TEXT REFERENCES users(id) ON DELETE SET NULL,
  last_petted_at           TIMESTAMPTZ,
  mood_override_until      TIMESTAMPTZ,
  last_interaction_at      TIMESTAMPTZ,
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS chat_pets_xp_idx ON chat_pets (xp DESC);

CREATE TABLE IF NOT EXISTS conversation_companions (
  conversation_id          TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
  name                     TEXT NOT NULL DEFAULT 'Pip',
  species                  TEXT NOT NULL DEFAULT 'lumi_sprite' CHECK (species IN ('lumi_sprite', 'mochi_fox', 'boba_bear', 'astro_bunny')),
  xp                       INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  level                    INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1),
  stage                    TEXT NOT NULL DEFAULT 'hatchling' CHECK (stage IN ('hatchling', 'sprout', 'buddy', 'guardian', 'legend')),
  happiness                INTEGER NOT NULL DEFAULT 78 CHECK (happiness BETWEEN 0 AND 100),
  energy                   INTEGER NOT NULL DEFAULT 85 CHECK (energy BETWEEN 0 AND 100),
  equipped_accessory       TEXT NOT NULL DEFAULT 'none',
  unlocked_accessories     TEXT[] NOT NULL DEFAULT ARRAY['none']::TEXT[],
  thought_topic            TEXT NOT NULL DEFAULT 'chat',
  total_interactions_count INTEGER NOT NULL DEFAULT 0,
  total_pats_count         INTEGER NOT NULL DEFAULT 0,
  total_feeds_count        INTEGER NOT NULL DEFAULT 0,
  total_plays_count        INTEGER NOT NULL DEFAULT 0,
  daily_care_by_date       JSONB NOT NULL DEFAULT '{}'::jsonb,
  recent_activities        JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_care_by_user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  last_interaction_at      TIMESTAMPTZ,
  last_fed_at              TIMESTAMPTZ,
  last_played_at           TIMESTAMPTZ,
  mood_override            TEXT,
  mood_override_until      TIMESTAMPTZ,
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS conversation_companions_xp_idx ON conversation_companions (xp DESC);

CREATE TABLE IF NOT EXISTS messages (
  id                TEXT PRIMARY KEY,
  conversation_id   TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id         TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  client_temp_id    TEXT,
  text              TEXT NOT NULL DEFAULT '',
  media_type        TEXT,
  media_asset_id    TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  external_media_url TEXT,
  voice_duration    NUMERIC(8, 2),
  status            TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sending', 'sent', 'delivered', 'read', 'failed')),
  seen_at           TIMESTAMPTZ,
  reply_to_json     JSONB,
  story_reply_json  JSONB,
  is_forwarded      BOOLEAN NOT NULL DEFAULT FALSE,
  forwarded_from_json JSONB,
  bubble_style      TEXT NOT NULL DEFAULT 'default',
  is_pinned         BOOLEAN NOT NULL DEFAULT FALSE,
  pinned_by         TEXT REFERENCES users(id) ON DELETE SET NULL,
  pinned_at         TIMESTAMPTZ,
  deleted_for_users TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS messages_conv_created_idx ON messages (conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS messages_pinned_idx ON messages (conversation_id) WHERE is_pinned = TRUE;
CREATE UNIQUE INDEX IF NOT EXISTS messages_client_temp_id_uidx
  ON messages (conversation_id, sender_id, client_temp_id)
  WHERE client_temp_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS message_reactions (
  message_id        TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji             TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (message_id, user_id)
);

CREATE TABLE IF NOT EXISTS stories (
  id                TEXT PRIMARY KEY,
  author_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  media_type        TEXT NOT NULL CHECK (media_type IN ('photo', 'video', 'text')),
  media_asset_id    TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  external_media_url TEXT,
  caption           TEXT NOT NULL DEFAULT '',
  music_title       TEXT,
  music_artist      TEXT,
  location          TEXT,
  audience          TEXT NOT NULL DEFAULT 'everyone' CHECK (audience IN ('everyone', 'subscribers', 'close_friends')),
  hidden_from_ids   TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  reply_permission  TEXT NOT NULL DEFAULT 'everyone' CHECK (reply_permission IN ('everyone', 'subscribers', 'off')),
  poll_json         JSONB,
  stickers_json     JSONB,
  question_responses_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  slider_values_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  reminder_user_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  is_archived       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at        TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS stories_author_idx ON stories (author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS stories_active_idx ON stories (expires_at DESC);

CREATE TABLE IF NOT EXISTS story_views (
  story_id          TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  viewer_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  liked             BOOLEAN NOT NULL DEFAULT FALSE,
  reacted_emoji     TEXT,
  viewed_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (story_id, viewer_id)
);

CREATE TABLE IF NOT EXISTS profile_views (
  profile_owner_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewer_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_viewed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (profile_owner_id <> viewer_id),
  PRIMARY KEY (profile_owner_id, viewer_id)
);
CREATE INDEX IF NOT EXISTS profile_views_owner_recent_idx
  ON profile_views (profile_owner_id, last_viewed_at DESC);
CREATE INDEX IF NOT EXISTS profile_views_viewer_idx
  ON profile_views (viewer_id);

CREATE TABLE IF NOT EXISTS highlights (
  id                TEXT PRIMARY KEY,
  owner_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title             TEXT NOT NULL,
  cover_image       TEXT NOT NULL DEFAULT '',
  story_ids         TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reading_streaks (
  user_id                   TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  current_streak            INTEGER NOT NULL DEFAULT 0,
  longest_streak            INTEGER NOT NULL DEFAULT 0,
  last_completed_date       DATE,
  daily_completed_keys      JSONB NOT NULL DEFAULT '{}'::jsonb,
  total_episodes_completed  INTEGER NOT NULL DEFAULT 0,
  total_reading_seconds     INTEGER NOT NULL DEFAULT 0,
  grace_restore_used_at     TIMESTAMPTZ,
  last_grace_restore_date   DATE,
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS daily_rewards (
  user_id               TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_claim_timestamp  BIGINT NOT NULL,
  streak_days           INTEGER NOT NULL DEFAULT 1 CHECK (streak_days >= 1),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS store_hearts (
  user_id               TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_claim_timestamp  BIGINT NOT NULL,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS telegram_verifications (
  user_id               TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  telegram_user_id      TEXT,
  verified_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reports (
  id                TEXT PRIMARY KEY,
  reporter_id       TEXT REFERENCES users(id) ON DELETE SET NULL,
  target_type       TEXT NOT NULL,
  target_id         TEXT NOT NULL,
  reason            TEXT NOT NULL,
  notes             TEXT,
  status            TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS reports_status_idx ON reports (status, created_at DESC);

CREATE TABLE IF NOT EXISTS audit_logs (
  id                BIGSERIAL PRIMARY KEY,
  actor_id          TEXT,
  action            TEXT NOT NULL,
  target_type       TEXT,
  target_id         TEXT,
  metadata          JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS audit_logs_created_idx ON audit_logs (created_at DESC);

COMMIT;
