-- enmmoe Migration 006: Complete Product Persistence, Preferences & Purpose-Isolated Verification
-- STATUS: UNAPPLIED ON DISK — Do NOT auto-run against production until reviewed and scheduled.
-- Additive, idempotent migration (PostgreSQL 15+). Does NOT alter or drop existing user data.
-- Compatible with migrations 001–005.

-- 1. Extend user_privacy with Dynamic Type scale, granular notification prefs & media prefs
ALTER TABLE user_privacy
  ADD COLUMN IF NOT EXISTS text_size TEXT NOT NULL DEFAULT 'default';
ALTER TABLE user_privacy DROP CONSTRAINT IF EXISTS user_privacy_text_size_check;
ALTER TABLE user_privacy
  ADD CONSTRAINT user_privacy_text_size_check
  CHECK (text_size IN ('small', 'default', 'large', 'xlarge'));

ALTER TABLE user_privacy
  ADD COLUMN IF NOT EXISTS notification_prefs_json JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE user_privacy
  ADD COLUMN IF NOT EXISTS media_prefs_json JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 2. Purpose-isolate email_verifications (signup vs password_reset vs email_confirm)
ALTER TABLE email_verifications
  ADD COLUMN IF NOT EXISTS purpose TEXT NOT NULL DEFAULT 'signup';
ALTER TABLE email_verifications DROP CONSTRAINT IF EXISTS email_verifications_purpose_check;
ALTER TABLE email_verifications
  ADD CONSTRAINT email_verifications_purpose_check
  CHECK (purpose IN ('signup', 'password_reset', 'email_confirm'));

DROP INDEX IF EXISTS email_verifications_active_email_uidx;
CREATE UNIQUE INDEX IF NOT EXISTS email_verifications_active_email_purpose_uidx
  ON email_verifications (email, purpose)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS email_verifications_email_purpose_status_idx
  ON email_verifications (email, purpose, status);

-- 3. Expand content_likes target_type to support post & episode comment likes
ALTER TABLE content_likes DROP CONSTRAINT IF EXISTS content_likes_target_type_check;
ALTER TABLE content_likes
  ADD CONSTRAINT content_likes_target_type_check
  CHECK (target_type IN ('series', 'episode', 'post', 'story', 'post_comment', 'episode_comment'));

-- 4. Notifications Inbox
CREATE TABLE IF NOT EXISTS notifications (
  id                TEXT PRIMARY KEY,
  recipient_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_id          TEXT REFERENCES users(id) ON DELETE SET NULL,
  notif_type        TEXT NOT NULL CHECK (notif_type IN ('like', 'comment', 'follow', 'message', 'streak', 'achievement', 'new_episode', 'repost', 'system')),
  title             TEXT NOT NULL DEFAULT '',
  body              TEXT NOT NULL DEFAULT '',
  target_type       TEXT,
  target_id         TEXT,
  metadata_json     JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_read           BOOLEAN NOT NULL DEFAULT FALSE,
  read_at           TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS notifications_recipient_created_idx
  ON notifications (recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_recipient_unread_idx
  ON notifications (recipient_id, is_read)
  WHERE is_read = FALSE;

-- 5. Social Posts, Reactions, Comments, Poll Votes, Bookmarks & Reposts
CREATE TABLE IF NOT EXISTS posts (
  id                TEXT PRIMARY KEY,
  author_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text              TEXT NOT NULL DEFAULT '',
  media_urls        TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  poll_json         JSONB,
  tags              TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  visibility        TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'subscribers', 'private')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS posts_created_idx ON posts (created_at DESC);
CREATE INDEX IF NOT EXISTS posts_author_created_idx ON posts (author_id, created_at DESC);

CREATE TABLE IF NOT EXISTS post_reactions (
  post_id           TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji             TEXT NOT NULL CHECK (LENGTH(BTRIM(emoji)) BETWEEN 1 AND 16),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS post_reactions_post_idx ON post_reactions (post_id);

CREATE TABLE IF NOT EXISTS post_comments (
  id                TEXT PRIMARY KEY,
  post_id           TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id         TEXT REFERENCES post_comments(id) ON DELETE CASCADE,
  text              TEXT NOT NULL CHECK (LENGTH(BTRIM(text)) BETWEEN 1 AND 1000),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS post_comments_post_created_idx ON post_comments (post_id, created_at ASC);

CREATE TABLE IF NOT EXISTS post_poll_votes (
  post_id           TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  option_id         TEXT NOT NULL CHECK (LENGTH(BTRIM(option_id)) BETWEEN 1 AND 80),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS post_poll_votes_post_idx ON post_poll_votes (post_id);

CREATE TABLE IF NOT EXISTS post_bookmarks (
  post_id           TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS post_bookmarks_user_created_idx ON post_bookmarks (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS post_reposts (
  post_id           TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX IF NOT EXISTS post_reposts_user_created_idx ON post_reposts (user_id, created_at DESC);

-- 6. Webtoon Reading Progress, Ratings & Episode Comments
CREATE TABLE IF NOT EXISTS reading_progress (
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  series_id         TEXT NOT NULL,
  chapter_id        TEXT NOT NULL,
  chapter_number    INTEGER NOT NULL DEFAULT 1 CHECK (chapter_number >= 1),
  progress_pct      NUMERIC(5, 2) NOT NULL DEFAULT 0 CHECK (progress_pct >= 0 AND progress_pct <= 100),
  scroll_y          INTEGER NOT NULL DEFAULT 0 CHECK (scroll_y >= 0),
  completed         BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at      TIMESTAMPTZ,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, series_id)
);
CREATE INDEX IF NOT EXISTS reading_progress_user_updated_idx
  ON reading_progress (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS series_ratings (
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  series_id         TEXT NOT NULL,
  score             INTEGER NOT NULL CHECK (score BETWEEN 1 AND 5),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, series_id)
);
CREATE INDEX IF NOT EXISTS series_ratings_series_idx ON series_ratings (series_id);

CREATE TABLE IF NOT EXISTS episode_comments (
  id                TEXT PRIMARY KEY,
  series_id         TEXT NOT NULL,
  chapter_id        TEXT NOT NULL,
  author_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text              TEXT NOT NULL CHECK (LENGTH(BTRIM(text)) BETWEEN 1 AND 1000),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS episode_comments_series_chapter_created_idx
  ON episode_comments (series_id, chapter_id, created_at DESC);

-- 7. Server-Evaluated User Achievements & Showcase Pins
CREATE TABLE IF NOT EXISTS user_achievements (
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  achievement_id    TEXT NOT NULL CHECK (LENGTH(BTRIM(achievement_id)) BETWEEN 1 AND 64),
  unlocked_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_pinned         BOOLEAN NOT NULL DEFAULT FALSE,
  pin_order         INTEGER CHECK (pin_order IS NULL OR pin_order BETWEEN 1 AND 6),
  PRIMARY KEY (user_id, achievement_id)
);
CREATE INDEX IF NOT EXISTS user_achievements_user_pinned_idx
  ON user_achievements (user_id, is_pinned, pin_order ASC NULLS LAST);
