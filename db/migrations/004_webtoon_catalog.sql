-- enmmoe Migration 004: Production Webtoon Catalog, Ordered Chapter Panels & ImageKit Media Tracking
-- Additive, idempotent migration. Does not alter or drop any existing accounts, messages,
-- subscriptions, reading progress, or migrations 001-003.
-- Production catalog starts empty (zero demo rows seeded). Only admin accounts manage catalog content.

-- 1. Extend media_assets carefully to track ImageKit (and future object storage) file IDs & CDN URLs
ALTER TABLE media_assets
  ADD COLUMN IF NOT EXISTS provider TEXT NOT NULL DEFAULT 'local';
ALTER TABLE media_assets
  ADD COLUMN IF NOT EXISTS external_file_id TEXT;
ALTER TABLE media_assets
  ADD COLUMN IF NOT EXISTS cdn_url TEXT;
ALTER TABLE media_assets
  ADD COLUMN IF NOT EXISTS folder_path TEXT;
ALTER TABLE media_assets
  ADD COLUMN IF NOT EXISTS sha256 TEXT;
ALTER TABLE media_assets
  ADD COLUMN IF NOT EXISTS series_id TEXT;
ALTER TABLE media_assets
  ADD COLUMN IF NOT EXISTS chapter_id TEXT;
ALTER TABLE media_assets
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE media_assets DROP CONSTRAINT IF EXISTS media_assets_provider_check;
ALTER TABLE media_assets
  ADD CONSTRAINT media_assets_provider_check
  CHECK (provider IN ('local', 'imagekit', 'gcs', 's3', 'r2'));

CREATE UNIQUE INDEX IF NOT EXISTS media_assets_provider_file_id_uidx
  ON media_assets (provider, external_file_id)
  WHERE external_file_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS media_assets_series_chapter_idx
  ON media_assets (series_id, chapter_id)
  WHERE series_id IS NOT NULL;

-- 2. Production Webtoon Series Catalog
CREATE TABLE IF NOT EXISTS webtoon_series (
  id                      TEXT PRIMARY KEY,
  title                   TEXT NOT NULL,
  author_name             TEXT NOT NULL,
  published_by_user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  genre                   TEXT NOT NULL,
  sub_genres              TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  summary                 TEXT NOT NULL DEFAULT '',
  cover_url               TEXT NOT NULL DEFAULT '',
  cover_file_id           TEXT,
  cover_media_asset_id    TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  banner_url              TEXT NOT NULL DEFAULT '',
  banner_file_id          TEXT,
  banner_media_asset_id   TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  day_of_week             TEXT CHECK (day_of_week IS NULL OR day_of_week IN ('MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN')),
  placement               TEXT NOT NULL DEFAULT 'standard'
                          CHECK (placement IN ('featured', 'trending', 'new_release', 'recommended', 'standard')),
  rank_order              INTEGER CHECK (rank_order IS NULL OR rank_order >= 1),
  status                  TEXT NOT NULL DEFAULT 'draft'
                          CHECK (status IN ('draft', 'published', 'archived')),
  published_at            TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT webtoon_series_id_format_chk
    CHECK (id ~ '^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$'),
  CONSTRAINT webtoon_series_title_nonempty_chk
    CHECK (LENGTH(BTRIM(title)) BETWEEN 1 AND 160),
  CONSTRAINT webtoon_series_author_nonempty_chk
    CHECK (LENGTH(BTRIM(author_name)) BETWEEN 1 AND 120),
  CONSTRAINT webtoon_series_genre_nonempty_chk
    CHECK (LENGTH(BTRIM(genre)) BETWEEN 1 AND 60),
  CONSTRAINT webtoon_series_cover_url_https_chk
    CHECK (cover_url = '' OR cover_url ~ '^https://'),
  CONSTRAINT webtoon_series_banner_url_https_chk
    CHECK (banner_url = '' OR banner_url ~ '^https://'),
  CONSTRAINT webtoon_series_cover_file_id_nonempty_chk
    CHECK (cover_file_id IS NULL OR LENGTH(BTRIM(cover_file_id)) >= 6),
  CONSTRAINT webtoon_series_banner_file_id_nonempty_chk
    CHECK (banner_file_id IS NULL OR LENGTH(BTRIM(banner_file_id)) >= 6),
  CONSTRAINT webtoon_series_distinct_artwork_file_ids_chk
    CHECK (cover_file_id IS NULL OR banner_file_id IS NULL OR cover_file_id <> banner_file_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS webtoon_series_cover_file_id_uidx
  ON webtoon_series (cover_file_id)
  WHERE cover_file_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS webtoon_series_banner_file_id_uidx
  ON webtoon_series (banner_file_id)
  WHERE banner_file_id IS NOT NULL;

DROP INDEX IF EXISTS webtoon_series_status_placement_idx;
CREATE INDEX IF NOT EXISTS webtoon_series_status_placement_idx
  ON webtoon_series (status, placement, rank_order ASC NULLS LAST, COALESCE(published_at, created_at) DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS webtoon_series_genre_status_idx
  ON webtoon_series (genre, status);

-- 3. Production Webtoon Chapters / Episodes
CREATE TABLE IF NOT EXISTS webtoon_chapters (
  id                          TEXT PRIMARY KEY,
  series_id                   TEXT NOT NULL REFERENCES webtoon_series(id) ON DELETE CASCADE,
  episode_number              INTEGER NOT NULL CHECK (episode_number >= 1),
  title                       TEXT NOT NULL,
  thumbnail_url               TEXT NOT NULL DEFAULT '',
  thumbnail_file_id           TEXT,
  thumbnail_media_asset_id    TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  is_free                     BOOLEAN NOT NULL DEFAULT TRUE,
  status                      TEXT NOT NULL DEFAULT 'draft'
                              CHECK (status IN ('draft', 'published')),
  published_at                TIMESTAMPTZ,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT webtoon_chapters_id_format_chk
    CHECK (id ~ '^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$'),
  CONSTRAINT webtoon_chapters_title_nonempty_chk
    CHECK (LENGTH(BTRIM(title)) BETWEEN 1 AND 180),
  CONSTRAINT webtoon_chapters_thumbnail_url_https_chk
    CHECK (thumbnail_url = '' OR thumbnail_url ~ '^https://'),
  CONSTRAINT webtoon_chapters_thumbnail_file_id_nonempty_chk
    CHECK (thumbnail_file_id IS NULL OR LENGTH(BTRIM(thumbnail_file_id)) >= 6),
  CONSTRAINT webtoon_chapters_series_episode_ukey
    UNIQUE (series_id, episode_number),
  CONSTRAINT webtoon_chapters_series_id_id_ukey
    UNIQUE (series_id, id)
);

CREATE UNIQUE INDEX IF NOT EXISTS webtoon_chapters_thumbnail_file_id_uidx
  ON webtoon_chapters (thumbnail_file_id)
  WHERE thumbnail_file_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS webtoon_chapters_series_status_ep_idx
  ON webtoon_chapters (series_id, status, episode_number ASC);

-- 4. Ordered Chapter Panels Backed by ImageKit CDN URLs & File IDs
CREATE TABLE IF NOT EXISTS webtoon_chapter_panels (
  id                  TEXT PRIMARY KEY,
  chapter_id          TEXT NOT NULL,
  series_id           TEXT NOT NULL,
  panel_order         INTEGER NOT NULL CHECK (panel_order >= 1 AND panel_order <= 1000),
  media_asset_id      TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  imagekit_file_id    TEXT NOT NULL CHECK (LENGTH(BTRIM(imagekit_file_id)) >= 6),
  cdn_url             TEXT NOT NULL CHECK (cdn_url ~ '^https://'),
  mime_type           TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes          INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 5242880),
  width               INTEGER CHECK (width IS NULL OR width > 0),
  height              INTEGER CHECK (height IS NULL OR height > 0),
  sha256              TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT webtoon_chapter_panels_chapter_fkey
    FOREIGN KEY (series_id, chapter_id)
    REFERENCES webtoon_chapters (series_id, id)
    ON DELETE CASCADE,
  CONSTRAINT webtoon_chapter_panels_chapter_order_ukey
    UNIQUE (chapter_id, panel_order) DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT webtoon_chapter_panels_file_id_ukey
    UNIQUE (imagekit_file_id)
);

CREATE INDEX IF NOT EXISTS webtoon_chapter_panels_chapter_order_idx
  ON webtoon_chapter_panels (series_id, chapter_id, panel_order ASC);

CREATE INDEX IF NOT EXISTS webtoon_chapter_panels_series_idx
  ON webtoon_chapter_panels (series_id);

-- 5. Cross-Table Exclusive ImageKit File-ID Serialization & Ownership Guard
-- Acquires transaction-scoped advisory locks in deterministic "C" byte-sort order to prevent
-- READ COMMITTED write-skew races and lock-order deadlocks, and enforces catalog + media_assets ownership.
CREATE OR REPLACE FUNCTION acquire_webtoon_imagekit_locks(file_ids TEXT[])
RETURNS VOID AS $$
DECLARE
  lock_row RECORD;
BEGIN
  FOR lock_row IN
    SELECT sub.file_id
    FROM (
      SELECT DISTINCT BTRIM(u.val) AS file_id
      FROM UNNEST(file_ids) AS u(val)
      WHERE u.val IS NOT NULL AND BTRIM(u.val) <> ''
    ) AS sub
    ORDER BY sub.file_id COLLATE "C" ASC
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('enmmoe:ik:' || lock_row.file_id, 0));
  END LOOP;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION check_webtoon_imagekit_file_id_exclusive()
RETURNS TRIGGER AS $$
DECLARE
  conflict_found BOOLEAN;
  asset_row RECORD;
  slot_idx INTEGER;
  slot_purpose TEXT;
  slot_file_id TEXT;
  slot_asset_id TEXT;
  lock_candidates TEXT[];
BEGIN
  IF TG_TABLE_NAME = 'webtoon_series' THEN
    lock_candidates := ARRAY[NEW.cover_file_id, NEW.banner_file_id];
    IF TG_OP = 'UPDATE' THEN
      lock_candidates := lock_candidates || ARRAY[OLD.cover_file_id, OLD.banner_file_id];
    END IF;
    PERFORM acquire_webtoon_imagekit_locks(lock_candidates);

    IF NEW.cover_file_id IS NOT NULL AND NEW.banner_file_id IS NOT NULL AND NEW.cover_file_id = NEW.banner_file_id THEN
      RAISE EXCEPTION 'cover_file_id and banner_file_id must be distinct on webtoon_series "%".', NEW.id
        USING ERRCODE = '23514';
    END IF;

    FOR slot_idx IN 1..2 LOOP
      IF slot_idx = 1 THEN
        slot_purpose := 'webtoon_cover';
        slot_file_id := NEW.cover_file_id;
        slot_asset_id := NEW.cover_media_asset_id;
      ELSE
        slot_purpose := 'webtoon_banner';
        slot_file_id := NEW.banner_file_id;
        slot_asset_id := NEW.banner_media_asset_id;
      END IF;

      IF slot_asset_id IS NOT NULL THEN
        IF slot_file_id IS NULL THEN
          RAISE EXCEPTION 'media_asset_id "%" requires a matching ImageKit file_id on webtoon_series (%).', slot_asset_id, slot_purpose
            USING ERRCODE = '23514';
        END IF;
        SELECT id, provider, external_file_id, purpose, series_id, chapter_id
        INTO asset_row
        FROM media_assets
        WHERE id = slot_asset_id;
        IF NOT FOUND
           OR asset_row.provider <> 'imagekit'
           OR asset_row.purpose <> slot_purpose
           OR asset_row.chapter_id IS NOT NULL
           OR asset_row.series_id IS DISTINCT FROM NEW.id
           OR asset_row.external_file_id IS DISTINCT FROM slot_file_id THEN
          RAISE EXCEPTION 'media_asset_id "%" fails ownership validation for series "%" (%).', slot_asset_id, NEW.id, slot_purpose
            USING ERRCODE = '23505';
        END IF;
      END IF;

      IF slot_file_id IS NOT NULL THEN
        SELECT (
          EXISTS (
            SELECT 1 FROM webtoon_series s
            WHERE s.id <> NEW.id
              AND (s.cover_file_id = slot_file_id OR s.banner_file_id = slot_file_id)
          )
          OR EXISTS (
            SELECT 1 FROM webtoon_chapters c
            WHERE c.thumbnail_file_id = slot_file_id
          )
          OR EXISTS (
            SELECT 1 FROM webtoon_chapter_panels p
            WHERE p.imagekit_file_id = slot_file_id
          )
          OR EXISTS (
            SELECT 1 FROM media_assets m
            WHERE m.provider = 'imagekit'
              AND m.external_file_id = slot_file_id
              AND (
                m.purpose <> slot_purpose
                OR m.chapter_id IS NOT NULL
                OR m.series_id IS DISTINCT FROM NEW.id
                OR slot_asset_id IS NULL
                OR m.id <> slot_asset_id
              )
          )
        ) INTO conflict_found;
        IF conflict_found THEN
          RAISE EXCEPTION 'ImageKit file_id "%" is already assigned or owned by an incompatible asset.', slot_file_id
            USING ERRCODE = '23505';
        END IF;
      END IF;
    END LOOP;

  ELSIF TG_TABLE_NAME = 'webtoon_chapters' THEN
    lock_candidates := ARRAY[NEW.thumbnail_file_id];
    IF TG_OP = 'UPDATE' THEN
      lock_candidates := lock_candidates || ARRAY[OLD.thumbnail_file_id];
    END IF;
    PERFORM acquire_webtoon_imagekit_locks(lock_candidates);

    IF NEW.thumbnail_media_asset_id IS NOT NULL THEN
      IF NEW.thumbnail_file_id IS NULL THEN
        RAISE EXCEPTION 'thumbnail_media_asset_id "%" requires thumbnail_file_id.', NEW.thumbnail_media_asset_id
          USING ERRCODE = '23514';
      END IF;
      SELECT id, provider, external_file_id, purpose, series_id, chapter_id
      INTO asset_row
      FROM media_assets
      WHERE id = NEW.thumbnail_media_asset_id;
      IF NOT FOUND
         OR asset_row.provider <> 'imagekit'
         OR asset_row.purpose <> 'chapter_thumbnail'
         OR asset_row.series_id IS DISTINCT FROM NEW.series_id
         OR asset_row.chapter_id IS DISTINCT FROM NEW.id
         OR asset_row.external_file_id IS DISTINCT FROM NEW.thumbnail_file_id THEN
        RAISE EXCEPTION 'thumbnail_media_asset_id "%" fails ownership validation for chapter "%".', NEW.thumbnail_media_asset_id, NEW.id
          USING ERRCODE = '23505';
      END IF;
    END IF;

    IF NEW.thumbnail_file_id IS NOT NULL THEN
      SELECT (
        EXISTS (
          SELECT 1 FROM webtoon_series s
          WHERE s.cover_file_id = NEW.thumbnail_file_id OR s.banner_file_id = NEW.thumbnail_file_id
        )
        OR EXISTS (
          SELECT 1 FROM webtoon_chapters c
          WHERE c.id <> NEW.id AND c.thumbnail_file_id = NEW.thumbnail_file_id
        )
        OR EXISTS (
          SELECT 1 FROM webtoon_chapter_panels p
          WHERE p.imagekit_file_id = NEW.thumbnail_file_id
        )
        OR EXISTS (
          SELECT 1 FROM media_assets m
          WHERE m.provider = 'imagekit'
            AND m.external_file_id = NEW.thumbnail_file_id
            AND (
              m.purpose <> 'chapter_thumbnail'
              OR m.series_id IS DISTINCT FROM NEW.series_id
              OR m.chapter_id IS DISTINCT FROM NEW.id
              OR NEW.thumbnail_media_asset_id IS NULL
              OR m.id <> NEW.thumbnail_media_asset_id
            )
        )
      ) INTO conflict_found;
      IF conflict_found THEN
        RAISE EXCEPTION 'ImageKit file_id "%" is already assigned or owned by an incompatible asset.', NEW.thumbnail_file_id
          USING ERRCODE = '23505';
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'webtoon_chapter_panels' THEN
    lock_candidates := ARRAY[NEW.imagekit_file_id];
    IF TG_OP = 'UPDATE' THEN
      lock_candidates := lock_candidates || ARRAY[OLD.imagekit_file_id];
    END IF;
    PERFORM acquire_webtoon_imagekit_locks(lock_candidates);

    IF NEW.media_asset_id IS NOT NULL THEN
      SELECT id, provider, external_file_id, purpose, series_id, chapter_id
      INTO asset_row
      FROM media_assets
      WHERE id = NEW.media_asset_id;
      IF NOT FOUND
         OR asset_row.provider <> 'imagekit'
         OR asset_row.purpose <> 'chapter_panel'
         OR asset_row.series_id IS DISTINCT FROM NEW.series_id
         OR asset_row.chapter_id IS DISTINCT FROM NEW.chapter_id
         OR asset_row.external_file_id IS DISTINCT FROM NEW.imagekit_file_id THEN
        RAISE EXCEPTION 'media_asset_id "%" fails ownership validation for panel "%".', NEW.media_asset_id, NEW.id
          USING ERRCODE = '23505';
      END IF;
    END IF;

    SELECT (
      EXISTS (
        SELECT 1 FROM webtoon_series s
        WHERE s.cover_file_id = NEW.imagekit_file_id OR s.banner_file_id = NEW.imagekit_file_id
      )
      OR EXISTS (
        SELECT 1 FROM webtoon_chapters c
        WHERE c.thumbnail_file_id = NEW.imagekit_file_id
      )
      OR EXISTS (
        SELECT 1 FROM webtoon_chapter_panels p
        WHERE p.id <> NEW.id AND p.imagekit_file_id = NEW.imagekit_file_id
      )
      OR EXISTS (
        SELECT 1 FROM media_assets m
        WHERE m.provider = 'imagekit'
          AND m.external_file_id = NEW.imagekit_file_id
          AND (
            m.purpose <> 'chapter_panel'
            OR m.series_id IS DISTINCT FROM NEW.series_id
            OR m.chapter_id IS DISTINCT FROM NEW.chapter_id
            OR NEW.media_asset_id IS NULL
            OR m.id <> NEW.media_asset_id
          )
      )
    ) INTO conflict_found;
    IF conflict_found THEN
      RAISE EXCEPTION 'ImageKit file_id "%" is already assigned or owned by an incompatible asset.', NEW.imagekit_file_id
        USING ERRCODE = '23505';
    END IF;

  ELSIF TG_TABLE_NAME = 'media_assets' THEN
    IF NEW.chapter_id IS NOT NULL AND NEW.series_id IS NULL THEN
      RAISE EXCEPTION 'media_assets "%" cannot set chapter_id without series_id.', NEW.id
        USING ERRCODE = '23514';
    END IF;

    -- Acquire advisory locks for both NEW and OLD ImageKit file IDs in deterministic "C" order
    lock_candidates := ARRAY[]::TEXT[];
    IF NEW.provider = 'imagekit' AND NEW.external_file_id IS NOT NULL THEN
      lock_candidates := lock_candidates || ARRAY[NEW.external_file_id];
    END IF;
    IF TG_OP = 'UPDATE' AND OLD.provider = 'imagekit' AND OLD.external_file_id IS NOT NULL THEN
      lock_candidates := lock_candidates || ARRAY[OLD.external_file_id];
    END IF;
    PERFORM acquire_webtoon_imagekit_locks(lock_candidates);

    -- Issue 1: Protect OLD ImageKit identity when changing provider away from ImageKit or clearing/changing external_file_id
    IF TG_OP = 'UPDATE' AND OLD.provider = 'imagekit' AND OLD.external_file_id IS NOT NULL THEN
      IF NEW.provider <> 'imagekit' OR NEW.external_file_id IS DISTINCT FROM OLD.external_file_id THEN
        SELECT (
          EXISTS (
            SELECT 1 FROM webtoon_series s
            WHERE s.cover_file_id = OLD.external_file_id
               OR s.banner_file_id = OLD.external_file_id
               OR s.cover_media_asset_id = OLD.id
               OR s.banner_media_asset_id = OLD.id
          )
          OR EXISTS (
            SELECT 1 FROM webtoon_chapters c
            WHERE c.thumbnail_file_id = OLD.external_file_id
               OR c.thumbnail_media_asset_id = OLD.id
          )
          OR EXISTS (
            SELECT 1 FROM webtoon_chapter_panels p
            WHERE p.imagekit_file_id = OLD.external_file_id
               OR p.media_asset_id = OLD.id
          )
        ) INTO conflict_found;
        IF conflict_found THEN
          RAISE EXCEPTION 'Cannot change or clear ImageKit identity "%" on media_assets "%" while catalog references exist.', OLD.external_file_id, OLD.id
            USING ERRCODE = '23505';
        END IF;
      END IF;
    END IF;

    -- Forward ownership/exclusivity check when NEW carries an ImageKit file_id
    IF NEW.provider = 'imagekit' AND NEW.external_file_id IS NOT NULL THEN
      SELECT (
        EXISTS (
          SELECT 1 FROM webtoon_series s
          WHERE (
            s.cover_file_id = NEW.external_file_id
            AND (
              NEW.purpose <> 'webtoon_cover'
              OR NEW.chapter_id IS NOT NULL
              OR NEW.series_id IS DISTINCT FROM s.id
              OR (s.cover_media_asset_id IS NOT NULL AND s.cover_media_asset_id <> NEW.id)
            )
          ) OR (
            s.banner_file_id = NEW.external_file_id
            AND (
              NEW.purpose <> 'webtoon_banner'
              OR NEW.chapter_id IS NOT NULL
              OR NEW.series_id IS DISTINCT FROM s.id
              OR (s.banner_media_asset_id IS NOT NULL AND s.banner_media_asset_id <> NEW.id)
            )
          )
        )
        OR EXISTS (
          SELECT 1 FROM webtoon_chapters c
          WHERE c.thumbnail_file_id = NEW.external_file_id
            AND (
              NEW.purpose <> 'chapter_thumbnail'
              OR NEW.series_id IS DISTINCT FROM c.series_id
              OR NEW.chapter_id IS DISTINCT FROM c.id
              OR (c.thumbnail_media_asset_id IS NOT NULL AND c.thumbnail_media_asset_id <> NEW.id)
            )
        )
        OR EXISTS (
          SELECT 1 FROM webtoon_chapter_panels p
          WHERE p.imagekit_file_id = NEW.external_file_id
            AND (
              NEW.purpose <> 'chapter_panel'
              OR NEW.series_id IS DISTINCT FROM p.series_id
              OR NEW.chapter_id IS DISTINCT FROM p.chapter_id
              OR (p.media_asset_id IS NOT NULL AND p.media_asset_id <> NEW.id)
            )
        )
      ) INTO conflict_found;
      IF conflict_found THEN
        RAISE EXCEPTION 'media_assets external_file_id "%" conflicts with existing catalog ownership.', NEW.external_file_id
          USING ERRCODE = '23505';
      END IF;
    END IF;

    -- Issue 2: Unconditional reverse ownership validation for every catalog record referencing NEW.id
    SELECT (
      EXISTS (
        SELECT 1 FROM webtoon_series s
        WHERE s.cover_media_asset_id = NEW.id
          AND NOT (
            NEW.provider = 'imagekit'
            AND NEW.external_file_id IS NOT NULL
            AND s.cover_file_id IS NOT DISTINCT FROM NEW.external_file_id
            AND NEW.purpose = 'webtoon_cover'
            AND NEW.series_id IS NOT DISTINCT FROM s.id
            AND NEW.chapter_id IS NULL
          )
      )
      OR EXISTS (
        SELECT 1 FROM webtoon_series s
        WHERE s.banner_media_asset_id = NEW.id
          AND NOT (
            NEW.provider = 'imagekit'
            AND NEW.external_file_id IS NOT NULL
            AND s.banner_file_id IS NOT DISTINCT FROM NEW.external_file_id
            AND NEW.purpose = 'webtoon_banner'
            AND NEW.series_id IS NOT DISTINCT FROM s.id
            AND NEW.chapter_id IS NULL
          )
      )
      OR EXISTS (
        SELECT 1 FROM webtoon_chapters c
        WHERE c.thumbnail_media_asset_id = NEW.id
          AND NOT (
            NEW.provider = 'imagekit'
            AND NEW.external_file_id IS NOT NULL
            AND c.thumbnail_file_id IS NOT DISTINCT FROM NEW.external_file_id
            AND NEW.purpose = 'chapter_thumbnail'
            AND NEW.series_id IS NOT DISTINCT FROM c.series_id
            AND NEW.chapter_id IS NOT DISTINCT FROM c.id
          )
      )
      OR EXISTS (
        SELECT 1 FROM webtoon_chapter_panels p
        WHERE p.media_asset_id = NEW.id
          AND NOT (
            NEW.provider = 'imagekit'
            AND NEW.external_file_id IS NOT NULL
            AND p.imagekit_file_id IS NOT DISTINCT FROM NEW.external_file_id
            AND NEW.purpose = 'chapter_panel'
            AND NEW.series_id IS NOT DISTINCT FROM p.series_id
            AND NEW.chapter_id IS NOT DISTINCT FROM p.chapter_id
          )
      )
    ) INTO conflict_found;
    IF conflict_found THEN
      RAISE EXCEPTION 'media_assets "%" cannot violate existing catalog reference ownership.', NEW.id
        USING ERRCODE = '23505';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS webtoon_series_imagekit_file_id_exclusive_trg ON webtoon_series;
CREATE TRIGGER webtoon_series_imagekit_file_id_exclusive_trg
  BEFORE INSERT OR UPDATE OF id, cover_file_id, banner_file_id, cover_media_asset_id, banner_media_asset_id ON webtoon_series
  FOR EACH ROW
  EXECUTE FUNCTION check_webtoon_imagekit_file_id_exclusive();

DROP TRIGGER IF EXISTS webtoon_chapters_imagekit_file_id_exclusive_trg ON webtoon_chapters;
CREATE TRIGGER webtoon_chapters_imagekit_file_id_exclusive_trg
  BEFORE INSERT OR UPDATE OF id, thumbnail_file_id, thumbnail_media_asset_id, series_id ON webtoon_chapters
  FOR EACH ROW
  EXECUTE FUNCTION check_webtoon_imagekit_file_id_exclusive();

DROP TRIGGER IF EXISTS webtoon_chapter_panels_imagekit_file_id_exclusive_trg ON webtoon_chapter_panels;
CREATE TRIGGER webtoon_chapter_panels_imagekit_file_id_exclusive_trg
  BEFORE INSERT OR UPDATE OF imagekit_file_id, media_asset_id, series_id, chapter_id ON webtoon_chapter_panels
  FOR EACH ROW
  EXECUTE FUNCTION check_webtoon_imagekit_file_id_exclusive();

DROP TRIGGER IF EXISTS media_assets_imagekit_file_id_exclusive_trg ON media_assets;
CREATE TRIGGER media_assets_imagekit_file_id_exclusive_trg
  BEFORE INSERT OR UPDATE OF id, provider, external_file_id, purpose, series_id, chapter_id ON media_assets
  FOR EACH ROW
  EXECUTE FUNCTION check_webtoon_imagekit_file_id_exclusive();
