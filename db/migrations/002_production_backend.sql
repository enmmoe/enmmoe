-- enmmoe Migration 002: Production Backend Additions
-- Additive, idempotent migration for Telegram auth, retry deduplication,
-- persistent rewards/hearts/verification, per-member conversation preferences,
-- preferred language, and report deletion integrity.

-- 1. Telegram account identity on users (validated exclusively via backend HMAC initData)
ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_username TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS users_telegram_id_uidx
  ON users (telegram_id) WHERE telegram_id IS NOT NULL;

-- 2. Preferred UI language on user_privacy
ALTER TABLE user_privacy ADD COLUMN IF NOT EXISTS preferred_language TEXT;

-- 3. Session metadata for auditability and active-session revocation
ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS device_label TEXT;
ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;

-- 4. Per-member conversation preferences (pin, mute, folder, nickname)
ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS is_muted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS folder TEXT CHECK (folder IN ('primary', 'general'));
ALTER TABLE conversation_members ADD COLUMN IF NOT EXISTS nickname TEXT;

-- 5. Message retry idempotency key & expanded status constraint
ALTER TABLE messages ADD COLUMN IF NOT EXISTS client_temp_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS messages_client_temp_id_uidx
  ON messages (conversation_id, sender_id, client_temp_id)
  WHERE client_temp_id IS NOT NULL;

ALTER TABLE messages DROP CONSTRAINT IF EXISTS messages_status_check;
ALTER TABLE messages
  ADD CONSTRAINT messages_status_check
  CHECK (status IN ('sending', 'sent', 'delivered', 'read', 'failed'));

-- 6. Safe deletion support for reports (matches ON DELETE SET NULL)
ALTER TABLE reports ALTER COLUMN reporter_id DROP NOT NULL;

-- 7. Story metadata fields needed when persisting stories in PostgreSQL
ALTER TABLE stories ADD COLUMN IF NOT EXISTS music_title TEXT;
ALTER TABLE stories ADD COLUMN IF NOT EXISTS music_artist TEXT;
ALTER TABLE stories ADD COLUMN IF NOT EXISTS hidden_from_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE stories ADD COLUMN IF NOT EXISTS poll_json JSONB;
ALTER TABLE stories ADD COLUMN IF NOT EXISTS stickers_json JSONB;
ALTER TABLE stories ADD COLUMN IF NOT EXISTS question_responses_json JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE stories ADD COLUMN IF NOT EXISTS slider_values_json JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE stories ADD COLUMN IF NOT EXISTS reminder_user_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- 8. Persistent rewards, hearts, and Telegram channel verification state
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
