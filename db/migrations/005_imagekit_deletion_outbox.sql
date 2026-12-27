-- enmmoe Migration 005: Durable ImageKit Deletion Outbox & Permanent Retirement Barrier
-- UNAPPLIED DRAFT ONLY. Additive, idempotent migration building on migrations 001-004.
-- Does not alter, drop, or replace any Stage 3A (004) functions or triggers.
-- Guarantees:
--   1. Transactional outbox recording for replaced/deleted ImageKit file IDs.
--   2. No physical deletion of outbox tombstones (DELETE forbidden).
--   3. Permanent re-attachment barrier across webtoon_series, webtoon_chapters,
--      webtoon_chapter_panels, and media_assets for ANY file_id present in the outbox
--      (all statuses including 'cancelled').
--   4. Deterministic "C" byte-sort advisory locking reusing acquire_webtoon_imagekit_locks().
--   5. Enforced worker lease columns and legal status transitions.

-- 1. Durable ImageKit Deletion Outbox Table
CREATE TABLE IF NOT EXISTS imagekit_deletion_outbox (
  id              TEXT PRIMARY KEY,
  file_id         TEXT NOT NULL,
  reason          TEXT NOT NULL,
  series_id       TEXT,
  chapter_id      TEXT,
  requested_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
  status          TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'processing', 'completed', 'cancelled', 'failed', 'dead_letter')),
  attempts        INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts    INTEGER NOT NULL DEFAULT 8 CHECK (max_attempts >= 1 AND max_attempts <= 50),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_until    TIMESTAMPTZ,
  lease_token     TEXT,
  last_error      TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at    TIMESTAMPTZ,
  CONSTRAINT imagekit_deletion_outbox_id_format_chk
    CHECK (id ~ '^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$'),
  CONSTRAINT imagekit_deletion_outbox_file_id_valid_chk
    CHECK (file_id = BTRIM(file_id) AND LENGTH(file_id) BETWEEN 6 AND 256),
  CONSTRAINT imagekit_deletion_outbox_reason_nonempty_chk
    CHECK (LENGTH(BTRIM(reason)) BETWEEN 1 AND 200),
  CONSTRAINT imagekit_deletion_outbox_attempts_bound_chk
    CHECK (attempts <= max_attempts),
  CONSTRAINT imagekit_deletion_outbox_completed_at_chk
    CHECK (
      (status = 'completed' AND completed_at IS NOT NULL)
      OR (status <> 'completed' AND completed_at IS NULL)
    ),
  CONSTRAINT imagekit_deletion_outbox_processing_lease_chk
    CHECK (
      (status = 'processing' AND lease_token IS NOT NULL AND LENGTH(BTRIM(lease_token)) >= 8 AND locked_until IS NOT NULL)
      OR (status <> 'processing' AND lease_token IS NULL AND locked_until IS NULL)
    )
);

-- Only one non-cancelled outbox record per file_id at any time
CREATE UNIQUE INDEX IF NOT EXISTS imagekit_deletion_outbox_non_cancelled_file_uidx
  ON imagekit_deletion_outbox (file_id)
  WHERE status <> 'cancelled';

-- Supports permanent re-attachment barrier lookups across ALL statuses (including cancelled)
CREATE INDEX IF NOT EXISTS imagekit_deletion_outbox_file_id_idx
  ON imagekit_deletion_outbox (file_id);

-- Supports efficient worker batch claiming and expired lease recovery
CREATE INDEX IF NOT EXISTS imagekit_deletion_outbox_claim_idx
  ON imagekit_deletion_outbox (status, next_attempt_at ASC, locked_until ASC NULLS FIRST, created_at ASC)
  WHERE status IN ('pending', 'failed', 'processing');

-- Supports admin outbox listing ordered newest first
CREATE INDEX IF NOT EXISTS imagekit_deletion_outbox_created_idx
  ON imagekit_deletion_outbox (created_at DESC);

-- 2. Shared Reference Check Helper (all 4 ImageKit-owning tables)
CREATE OR REPLACE FUNCTION is_imagekit_file_id_referenced(candidate_file_id TEXT)
RETURNS BOOLEAN AS $$
DECLARE
  clean_id TEXT;
BEGIN
  clean_id := BTRIM(candidate_file_id);
  IF clean_id IS NULL OR clean_id = '' THEN
    RETURN FALSE;
  END IF;

  -- Direct equality predicates allow PostgreSQL to use Stage 3A's unique B-tree indexes.
  -- Repository writes normalize file IDs with trim() before persistence.
  RETURN (
    EXISTS (
      SELECT 1 FROM webtoon_series s
      WHERE s.cover_file_id = clean_id
         OR s.banner_file_id = clean_id
    )
    OR EXISTS (
      SELECT 1 FROM webtoon_chapters c
      WHERE c.thumbnail_file_id = clean_id
    )
    OR EXISTS (
      SELECT 1 FROM webtoon_chapter_panels p
      WHERE p.imagekit_file_id = clean_id
    )
    OR EXISTS (
      SELECT 1 FROM media_assets m
      WHERE m.provider = 'imagekit'
        AND m.external_file_id = clean_id
    )
  );
END;
$$ LANGUAGE plpgsql;

-- 3. Outbox Integrity, Tombstone & State-Transition Guard
CREATE OR REPLACE FUNCTION guard_imagekit_deletion_outbox()
RETURNS TRIGGER AS $$
DECLARE
  transition_allowed BOOLEAN;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Rows in imagekit_deletion_outbox are permanent tombstones and cannot be deleted.'
      USING ERRCODE = '55000';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.file_id := BTRIM(NEW.file_id);
    NEW.reason := BTRIM(NEW.reason);

    IF NEW.status <> 'pending' THEN
      RAISE EXCEPTION 'New imagekit_deletion_outbox rows must start in status "pending".'
        USING ERRCODE = '23514';
    END IF;
    IF NEW.attempts <> 0 OR NEW.completed_at IS NOT NULL OR NEW.lease_token IS NOT NULL OR NEW.locked_until IS NOT NULL THEN
      RAISE EXCEPTION 'New imagekit_deletion_outbox rows cannot carry pre-populated attempt, lease, or completion state.'
        USING ERRCODE = '23514';
    END IF;

    PERFORM acquire_webtoon_imagekit_locks(ARRAY[NEW.file_id]);

    IF is_imagekit_file_id_referenced(NEW.file_id) THEN
      RAISE EXCEPTION 'Cannot enqueue ImageKit file_id "%" for deletion while database references still exist.', NEW.file_id
        USING ERRCODE = '23505';
    END IF;

    RETURN NEW;
  END IF;

  -- TG_OP = 'UPDATE'
  -- Protect immutable identity fields
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.file_id IS DISTINCT FROM OLD.file_id
     OR NEW.reason IS DISTINCT FROM OLD.reason
     OR NEW.series_id IS DISTINCT FROM OLD.series_id
     OR NEW.chapter_id IS DISTINCT FROM OLD.chapter_id
     OR NEW.max_attempts IS DISTINCT FROM OLD.max_attempts
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Identity fields on imagekit_deletion_outbox row "%" are immutable.', OLD.id
      USING ERRCODE = '55000';
  END IF;

  -- Allow requested_by -> NULL only (to support users(id) ON DELETE SET NULL)
  IF NEW.requested_by IS DISTINCT FROM OLD.requested_by AND NEW.requested_by IS NOT NULL THEN
    RAISE EXCEPTION 'requested_by on imagekit_deletion_outbox row "%" cannot be reassigned.', OLD.id
      USING ERRCODE = '55000';
  END IF;

  -- Allow pure FK ON DELETE SET NULL housekeeping without mutating terminal state
  IF NEW.status = OLD.status
     AND NEW.attempts = OLD.attempts
     AND NEW.max_attempts = OLD.max_attempts
     AND NEW.next_attempt_at IS NOT DISTINCT FROM OLD.next_attempt_at
     AND NEW.locked_until IS NOT DISTINCT FROM OLD.locked_until
     AND NEW.lease_token IS NOT DISTINCT FROM OLD.lease_token
     AND NEW.last_error IS NOT DISTINCT FROM OLD.last_error
     AND NEW.completed_at IS NOT DISTINCT FROM OLD.completed_at THEN
    NEW.updated_at := NOW();
    RETURN NEW;
  END IF;

  -- Terminal states can never be exited or altered
  IF OLD.status IN ('completed', 'cancelled') THEN
    RAISE EXCEPTION 'imagekit_deletion_outbox row "%" is in terminal status "%" and cannot be modified.', OLD.id, OLD.status
      USING ERRCODE = '55000';
  END IF;

  transition_allowed := (
    (OLD.status = 'pending' AND NEW.status IN ('processing', 'cancelled', 'dead_letter'))
    OR (OLD.status = 'failed' AND NEW.status IN ('processing', 'pending', 'cancelled', 'dead_letter'))
    OR (OLD.status = 'processing' AND NEW.status IN ('processing', 'completed', 'failed', 'dead_letter', 'cancelled'))
    OR (OLD.status = 'dead_letter' AND NEW.status IN ('pending', 'cancelled'))
  );

  IF NOT transition_allowed THEN
    RAISE EXCEPTION 'Illegal status transition from "%" to "%" on imagekit_deletion_outbox row "%".', OLD.status, NEW.status, OLD.id
      USING ERRCODE = '23514';
  END IF;

  -- Protect active processing leases and reject expired-lease completion/failure transitions
  IF OLD.status = 'processing' AND NEW.status = 'processing' THEN
    IF OLD.locked_until IS NOT NULL AND OLD.locked_until > NOW() THEN
      RAISE EXCEPTION 'Cannot replace active lease on imagekit_deletion_outbox row "%" before locked_until expires.', OLD.id
        USING ERRCODE = '55000';
    END IF;
  ELSIF OLD.status = 'processing' AND NEW.status IN ('completed', 'failed') THEN
    IF OLD.locked_until IS NULL OR OLD.locked_until <= NOW() THEN
      RAISE EXCEPTION 'Cannot transition imagekit_deletion_outbox row "%" from processing to "%" after lease expiry.', OLD.id, NEW.status
        USING ERRCODE = '55000';
    END IF;
  ELSIF OLD.status = 'processing' AND NEW.status = 'dead_letter' THEN
    -- Expired processing leases may only move directly to dead_letter once max_attempts is exhausted
    IF (OLD.locked_until IS NULL OR OLD.locked_until <= NOW()) AND OLD.attempts < OLD.max_attempts THEN
      RAISE EXCEPTION 'Cannot dead_letter expired processing row "%" before attempts reach max_attempts.', OLD.id
        USING ERRCODE = '55000';
    END IF;
  END IF;

  -- Admin manual retry resets attempt budget only when transitioning dead_letter -> pending
  IF OLD.status = 'dead_letter' AND NEW.status = 'pending' THEN
    IF NEW.attempts <> 0 THEN
      RAISE EXCEPTION 'Requeueing dead_letter row "%" to pending must reset attempts to 0.', OLD.id
        USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.attempts < OLD.attempts THEN
    RAISE EXCEPTION 'attempts cannot decrease on imagekit_deletion_outbox row "%".', OLD.id
      USING ERRCODE = '23514';
  END IF;

  -- Enforce zero database references under advisory lock before claiming or completing deletion
  IF NEW.status IN ('processing', 'completed') THEN
    PERFORM acquire_webtoon_imagekit_locks(ARRAY[NEW.file_id]);
    IF is_imagekit_file_id_referenced(NEW.file_id) THEN
      RAISE EXCEPTION 'ImageKit file_id "%" is still referenced in the database and cannot transition to "%".', NEW.file_id, NEW.status
        USING ERRCODE = '23505';
    END IF;
  END IF;

  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS imagekit_deletion_outbox_guard_trg ON imagekit_deletion_outbox;
CREATE TRIGGER imagekit_deletion_outbox_guard_trg
  BEFORE INSERT OR UPDATE OR DELETE ON imagekit_deletion_outbox
  FOR EACH ROW
  EXECUTE FUNCTION guard_imagekit_deletion_outbox();

-- 4. Permanent Re-Attachment Barrier Across All 4 ImageKit-Owning Tables
-- Trigger names start with "zz_" so PostgreSQL fires them AFTER Stage 3A's
-- *_imagekit_file_id_exclusive_trg triggers. Does not modify any Stage 3A trigger.
CREATE OR REPLACE FUNCTION enforce_imagekit_outbox_barrier()
RETURNS TRIGGER AS $$
DECLARE
  candidates TEXT[] := ARRAY[]::TEXT[];
  retired_found BOOLEAN := FALSE;
BEGIN
  IF TG_TABLE_NAME = 'webtoon_series' THEN
    IF NEW.cover_file_id IS NOT NULL AND BTRIM(NEW.cover_file_id) <> '' THEN
      IF TG_OP = 'INSERT' THEN
        candidates := candidates || ARRAY[BTRIM(NEW.cover_file_id)];
      ELSIF NEW.cover_file_id IS DISTINCT FROM OLD.cover_file_id THEN
        candidates := candidates || ARRAY[BTRIM(NEW.cover_file_id)];
      END IF;
    END IF;
    IF NEW.banner_file_id IS NOT NULL AND BTRIM(NEW.banner_file_id) <> '' THEN
      IF TG_OP = 'INSERT' THEN
        candidates := candidates || ARRAY[BTRIM(NEW.banner_file_id)];
      ELSIF NEW.banner_file_id IS DISTINCT FROM OLD.banner_file_id THEN
        candidates := candidates || ARRAY[BTRIM(NEW.banner_file_id)];
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'webtoon_chapters' THEN
    IF NEW.thumbnail_file_id IS NOT NULL AND BTRIM(NEW.thumbnail_file_id) <> '' THEN
      IF TG_OP = 'INSERT' THEN
        candidates := candidates || ARRAY[BTRIM(NEW.thumbnail_file_id)];
      ELSIF NEW.thumbnail_file_id IS DISTINCT FROM OLD.thumbnail_file_id THEN
        candidates := candidates || ARRAY[BTRIM(NEW.thumbnail_file_id)];
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'webtoon_chapter_panels' THEN
    IF NEW.imagekit_file_id IS NOT NULL AND BTRIM(NEW.imagekit_file_id) <> '' THEN
      IF TG_OP = 'INSERT' THEN
        candidates := candidates || ARRAY[BTRIM(NEW.imagekit_file_id)];
      ELSIF NEW.imagekit_file_id IS DISTINCT FROM OLD.imagekit_file_id THEN
        candidates := candidates || ARRAY[BTRIM(NEW.imagekit_file_id)];
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'media_assets' THEN
    IF NEW.provider = 'imagekit' AND NEW.external_file_id IS NOT NULL AND BTRIM(NEW.external_file_id) <> '' THEN
      IF TG_OP = 'INSERT' THEN
        candidates := candidates || ARRAY[BTRIM(NEW.external_file_id)];
      ELSIF OLD.provider IS DISTINCT FROM 'imagekit' OR NEW.external_file_id IS DISTINCT FROM OLD.external_file_id THEN
        candidates := candidates || ARRAY[BTRIM(NEW.external_file_id)];
      END IF;
    END IF;
  END IF;

  IF COALESCE(array_length(candidates, 1), 0) = 0 THEN
    RETURN NEW;
  END IF;

  -- Serialize with outbox insertion/claiming in deterministic "C" byte-sort order
  PERFORM acquire_webtoon_imagekit_locks(candidates);

  -- Match ANY status in the deletion outbox (including 'cancelled') for permanent retirement
  SELECT EXISTS (
    SELECT 1
    FROM imagekit_deletion_outbox o
    WHERE o.file_id = ANY(candidates)
  ) INTO retired_found;

  IF retired_found THEN
    RAISE EXCEPTION 'ImageKit file_id is permanently retired by imagekit_deletion_outbox and cannot be re-attached on %.', TG_TABLE_NAME
      USING ERRCODE = '23505';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS zz_webtoon_series_outbox_barrier_trg ON webtoon_series;
CREATE TRIGGER zz_webtoon_series_outbox_barrier_trg
  BEFORE INSERT OR UPDATE OF cover_file_id, banner_file_id ON webtoon_series
  FOR EACH ROW
  EXECUTE FUNCTION enforce_imagekit_outbox_barrier();

DROP TRIGGER IF EXISTS zz_webtoon_chapters_outbox_barrier_trg ON webtoon_chapters;
CREATE TRIGGER zz_webtoon_chapters_outbox_barrier_trg
  BEFORE INSERT OR UPDATE OF thumbnail_file_id ON webtoon_chapters
  FOR EACH ROW
  EXECUTE FUNCTION enforce_imagekit_outbox_barrier();

DROP TRIGGER IF EXISTS zz_webtoon_chapter_panels_outbox_barrier_trg ON webtoon_chapter_panels;
CREATE TRIGGER zz_webtoon_chapter_panels_outbox_barrier_trg
  BEFORE INSERT OR UPDATE OF imagekit_file_id ON webtoon_chapter_panels
  FOR EACH ROW
  EXECUTE FUNCTION enforce_imagekit_outbox_barrier();

DROP TRIGGER IF EXISTS zz_media_assets_outbox_barrier_trg ON media_assets;
CREATE TRIGGER zz_media_assets_outbox_barrier_trg
  BEFORE INSERT OR UPDATE OF provider, external_file_id ON media_assets
  FOR EACH ROW
  EXECUTE FUNCTION enforce_imagekit_outbox_barrier();
