import type express from 'express';
import { type AuthenticatedRequest, extractBearerToken } from './auth.js';
import { dbQuery, isDatabaseConfigured } from './db.js';
import {
  getPublicImageKitStatus,
  uploadChapterPanelToImageKit,
  uploadWebtoonArtworkToImageKit,
  validateChapterPanelUploadInput,
  validateWebtoonArtworkUploadInput,
} from './imagekit.js';
import { kickImageKitDeletionWorker } from './imagekitDeletionWorker.js';
import { logEvent } from './infra.js';
import {
  type DomainWebtoonChapter,
  type DomainWebtoonChapterPanel,
  type DomainWebtoonSeries,
  type ImageKitOutboxStatus,
  type WebtoonDayOfWeek,
  type WebtoonSeriesPlacement,
  addChapterPanelDb,
  archiveWebtoonSeriesDb,
  clearWebtoonChapterThumbnailDb,
  clearWebtoonSeriesBannerDb,
  createWebtoonChapterDb,
  createWebtoonSeriesDb,
  deleteChapterPanelDb,
  deleteWebtoonChapterDb,
  deleteWebtoonSeriesDb,
  getWebtoonChapterByIdDb,
  getWebtoonSeriesByIdDb,
  listChapterPanelsDb,
  listChaptersForSeriesDb,
  listImageKitDeletionOutboxDb,
  listWebtoonSeriesDb,
  publishWebtoonChapterDb,
  publishWebtoonSeriesDb,
  recordFailedUploadOutboxDb,
  reorderChapterPanelsDb,
  replaceChapterPanelAssetDb,
  replaceWebtoonChapterThumbnailDb,
  replaceWebtoonSeriesArtworkDb,
  requeueImageKitDeletionJobDb,
  unpublishWebtoonChapterDb,
  unpublishWebtoonSeriesDb,
  updateWebtoonChapterDb,
  updateWebtoonSeriesDb,
} from './pgRepositories.js';

export interface PublicWebtoonSeriesDto {
  id: string;
  title: string;
  authorName: string;
  genre: string;
  subGenres: string[];
  summary: string;
  coverUrl: string;
  bannerUrl: string;
  dayOfWeek: WebtoonDayOfWeek | null;
  placement: WebtoonSeriesPlacement;
  rankOrder: number | null;
  publishedAt: number | null;
  publishedEpisodeCount: number;
}

export interface PublicWebtoonChapterDto {
  id: string;
  seriesId: string;
  episodeNumber: number;
  title: string;
  thumbnailUrl: string;
  isFree: boolean;
  publishedAt: number | null;
  panelCount: number;
}

export interface PublicWebtoonChapterPanelDto {
  id: string;
  chapterId: string;
  seriesId: string;
  panelOrder: number;
  cdnUrl: string;
  mimeType: string;
  width: number | null;
  height: number | null;
}

export function toPublicSeriesDto(series: DomainWebtoonSeries): PublicWebtoonSeriesDto {
  return {
    id: series.id,
    title: series.title,
    authorName: series.authorName,
    genre: series.genre,
    subGenres: series.subGenres,
    summary: series.summary,
    coverUrl: series.coverUrl,
    bannerUrl: series.bannerUrl,
    dayOfWeek: series.dayOfWeek,
    placement: series.placement,
    rankOrder: series.rankOrder,
    publishedAt: series.publishedAt,
    publishedEpisodeCount: series.publishedEpisodeCount ?? 0,
  };
}

export function toPublicChapterDto(chapter: DomainWebtoonChapter): PublicWebtoonChapterDto {
  return {
    id: chapter.id,
    seriesId: chapter.seriesId,
    episodeNumber: chapter.episodeNumber,
    title: chapter.title,
    thumbnailUrl: chapter.thumbnailUrl,
    isFree: chapter.isFree,
    publishedAt: chapter.publishedAt,
    panelCount: chapter.panelCount ?? 0,
  };
}

export function toPublicPanelDto(panel: DomainWebtoonChapterPanel): PublicWebtoonChapterPanelDto {
  return {
    id: panel.id,
    chapterId: panel.chapterId,
    seriesId: panel.seriesId,
    panelOrder: panel.panelOrder,
    cdnUrl: panel.cdnUrl,
    mimeType: panel.mimeType,
    width: panel.width,
    height: panel.height,
  };
}

const VALID_PLACEMENTS = new Set<WebtoonSeriesPlacement>([
  'featured',
  'trending',
  'new_release',
  'recommended',
  'standard',
]);

const VALID_DAYS = new Set<WebtoonDayOfWeek>(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']);

const VALID_OUTBOX_STATUSES = new Set<ImageKitOutboxStatus>([
  'pending',
  'processing',
  'completed',
  'cancelled',
  'failed',
  'dead_letter',
]);

const SLUG_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;

function isValidSlugId(raw: unknown): raw is string {
  return typeof raw === 'string' && SLUG_ID_RE.test(raw.trim());
}

function getVerifiedAdminId(req: express.Request): string {
  const verified = (req as AuthenticatedRequest & { verifiedAdminUserId?: string })
    .verifiedAdminUserId;
  if (verified) return verified;
  const auth = (req as AuthenticatedRequest).auth;
  return auth?.userId || '';
}

const requireCatalogDb: express.RequestHandler = (_req, res, next) => {
  if (!isDatabaseConfigured()) {
    return res.status(503).json({
      error: 'Webtoon catalog service is unavailable because PostgreSQL is not configured.',
    });
  }
  next();
};

const enforceAdminCookieCsrf: express.RequestHandler = (req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase())) {
    if (!extractBearerToken(req)) {
      const fetchSite = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase();
      if (fetchSite === 'cross-site') {
        logEvent('warn', 'admin_csrf_cross_site_denied', {
          path: req.originalUrl,
          method: req.method,
        });
        return res.status(403).json({ error: 'Cross-site admin request rejected.' });
      }
    }
  }
  next();
};

function sendCatalogError(res: express.Response, err: unknown, context: string): void {
  const anyErr = err as { code?: string; statusCode?: number; message?: string } | null;
  const code = anyErr?.code;
  const statusCode = anyErr?.statusCode;

  if (typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500) {
    res.status(statusCode).json({ error: String(anyErr?.message || 'Request failed.') });
    return;
  }
  if (code === '42P01') {
    res.status(503).json({
      error: 'Webtoon catalog database migration is pending. Please apply migrations 004 and 005.',
    });
    return;
  }
  if (code === '23505') {
    res.status(409).json({
      error: 'A conflicting catalog record or ImageKit file assignment already exists.',
    });
    return;
  }
  if (code === '23503') {
    res.status(404).json({
      error: 'Referenced catalog parent record was not found.',
    });
    return;
  }
  if (code === '23514' || code === '22P02') {
    res.status(400).json({
      error: 'Invalid catalog field value.',
    });
    return;
  }

  const msg = anyErr instanceof Error ? anyErr.message : '';
  if (
    /must be|Invalid |required|cannot |already |exceeds |not found|Use publishWebtoon|maximum limit|exact permutation|must include every/i.test(
      msg
    ) &&
    !/select |insert |update |delete |relation |column |syntax error/i.test(msg)
  ) {
    res.status(/not found/i.test(msg) ? 404 : /already /i.test(msg) ? 409 : 400).json({
      error: msg,
    });
    return;
  }

  logEvent('error', 'webtoon_catalog_route_error', {
    context,
    code: code || 'unknown',
    message: msg || 'Unexpected error',
  });
  res.status(500).json({ error: 'Internal server error.' });
}

async function handlePostUploadDbFailure(params: {
  fileId: string;
  reason: string;
  seriesId: string;
  chapterId?: string | null;
  requestedBy: string;
}): Promise<void> {
  try {
    const job = await recordFailedUploadOutboxDb(params.fileId, params.reason, {
      seriesId: params.seriesId,
      chapterId: params.chapterId ?? null,
      requestedBy: params.requestedBy,
    });
    if (job) {
      logEvent('warn', 'imagekit_post_upload_orphan_queued', {
        jobId: job.id,
        fileId: params.fileId,
        seriesId: params.seriesId,
        chapterId: params.chapterId ?? null,
        reason: params.reason,
      });
      kickImageKitDeletionWorker();
    }
  } catch (outboxErr) {
    // Explicit critical log for operator reconciliation when DB cannot record the orphan outbox entry
    logEvent('error', 'imagekit_post_upload_orphan_untracked', {
      fileId: params.fileId,
      seriesId: params.seriesId,
      chapterId: params.chapterId ?? null,
      reason: params.reason,
      outboxError: outboxErr instanceof Error ? outboxErr.message : String(outboxErr),
    });
  }
}

export interface RegisterWebtoonCatalogRoutesDeps {
  app: express.Express;
  requireAuth: express.RequestHandler;
  requireOwnerAdmin: express.RequestHandler;
  parseSingleImageUpload: express.RequestHandler;
  adminWriteLimiter: express.RequestHandler;
  adminUploadLimiter: express.RequestHandler;
  adminStatusLimiter?: express.RequestHandler;
  asyncHandler: (
    fn: (req: express.Request, res: express.Response, next: express.NextFunction) => Promise<any>
  ) => express.RequestHandler;
  checkCatalogReady?: () => Promise<boolean>;
}

const REQUIRED_CATALOG_TABLES = [
  'public.media_assets',
  'public.webtoon_series',
  'public.webtoon_chapters',
  'public.webtoon_chapter_panels',
  'public.imagekit_deletion_outbox',
] as const;

const REQUIRED_CATALOG_FUNCTIONS = [
  'acquire_webtoon_imagekit_locks',
  'check_webtoon_imagekit_file_id_exclusive',
  'is_imagekit_file_id_referenced',
  'guard_imagekit_deletion_outbox',
  'enforce_imagekit_outbox_barrier',
] as const;

const REQUIRED_CATALOG_TRIGGERS: ReadonlyArray<{ table: string; trigger: string }> = [
  { table: 'public.webtoon_series', trigger: 'webtoon_series_imagekit_file_id_exclusive_trg' },
  { table: 'public.webtoon_chapters', trigger: 'webtoon_chapters_imagekit_file_id_exclusive_trg' },
  {
    table: 'public.webtoon_chapter_panels',
    trigger: 'webtoon_chapter_panels_imagekit_file_id_exclusive_trg',
  },
  { table: 'public.media_assets', trigger: 'media_assets_imagekit_file_id_exclusive_trg' },
  { table: 'public.imagekit_deletion_outbox', trigger: 'imagekit_deletion_outbox_guard_trg' },
  { table: 'public.webtoon_series', trigger: 'zz_webtoon_series_outbox_barrier_trg' },
  { table: 'public.webtoon_chapters', trigger: 'zz_webtoon_chapters_outbox_barrier_trg' },
  {
    table: 'public.webtoon_chapter_panels',
    trigger: 'zz_webtoon_chapter_panels_outbox_barrier_trg',
  },
  { table: 'public.media_assets', trigger: 'zz_media_assets_outbox_barrier_trg' },
];

export const CATALOG_READY_SQL = `SELECT (
  (SELECT COUNT(*) FROM UNNEST($1::text[]) AS t(name) WHERE to_regclass(t.name) IS NOT NULL) = $2::int
  AND (
    SELECT COUNT(DISTINCT p.proname)
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = ANY($3::text[])
  ) = $4::int
  AND (
    SELECT COUNT(*)
    FROM UNNEST($5::text[], $6::text[]) AS req(tbl, trg)
    WHERE EXISTS (
      SELECT 1
      FROM pg_trigger tg
      WHERE tg.tgrelid = to_regclass(req.tbl)
        AND tg.tgname = req.trg
        AND NOT tg.tgisinternal
        AND tg.tgenabled IN ('O', 'A')
    )
  ) = $7::int
) AS ready`;

export async function defaultCheckCatalogReady(
  queryFn: (
    text: string,
    values?: unknown[]
  ) => Promise<{ rows: Array<{ ready?: boolean }> }> = dbQuery,
  configuredCheck: () => boolean = isDatabaseConfigured
): Promise<boolean> {
  if (!configuredCheck()) return false;
  try {
    const triggerTables = REQUIRED_CATALOG_TRIGGERS.map((x) => x.table);
    const triggerNames = REQUIRED_CATALOG_TRIGGERS.map((x) => x.trigger);
    const result = await queryFn(CATALOG_READY_SQL, [
      [...REQUIRED_CATALOG_TABLES],
      REQUIRED_CATALOG_TABLES.length,
      [...REQUIRED_CATALOG_FUNCTIONS],
      REQUIRED_CATALOG_FUNCTIONS.length,
      triggerTables,
      triggerNames,
      REQUIRED_CATALOG_TRIGGERS.length,
    ]);
    return Boolean(result.rows[0]?.ready);
  } catch {
    return false;
  }
}

export function registerWebtoonCatalogRoutes(deps: RegisterWebtoonCatalogRoutesDeps): void {
  const {
    app,
    requireAuth,
    requireOwnerAdmin,
    parseSingleImageUpload,
    adminWriteLimiter,
    adminUploadLimiter,
    adminStatusLimiter,
    asyncHandler,
    checkCatalogReady = defaultCheckCatalogReady,
  } = deps;

  const adminGuard: express.RequestHandler[] = [
    requireAuth,
    requireOwnerAdmin,
    enforceAdminCookieCsrf,
    requireCatalogDb,
  ];

  // ================= PUBLIC PUBLISHED-ONLY CATALOG ROUTES =================

  app.get(
    '/api/webtoons',
    requireCatalogDb,
    asyncHandler(async (req, res) => {
      try {
        const rawPlacement = typeof req.query.placement === 'string' ? req.query.placement.trim() : '';
        if (rawPlacement && !VALID_PLACEMENTS.has(rawPlacement as WebtoonSeriesPlacement)) {
          return res.status(400).json({ error: 'Invalid placement filter.' });
        }
        const rawDay = typeof req.query.dayOfWeek === 'string' ? req.query.dayOfWeek.trim().toUpperCase() : '';
        if (rawDay && !VALID_DAYS.has(rawDay as WebtoonDayOfWeek)) {
          return res.status(400).json({ error: 'Invalid dayOfWeek filter.' });
        }
        const genre = typeof req.query.genre === 'string' ? req.query.genre.trim().slice(0, 60) : undefined;
        const query =
          typeof req.query.q === 'string'
            ? req.query.q.trim().slice(0, 120)
            : typeof req.query.query === 'string'
              ? req.query.query.trim().slice(0, 120)
              : undefined;
        const rawLimit = Number(req.query.limit);
        const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(100, Math.floor(rawLimit))) : 50;

        const items = await listWebtoonSeriesDb({
          includeUnpublished: false,
          placement: rawPlacement ? (rawPlacement as WebtoonSeriesPlacement) : undefined,
          genre: genre || undefined,
          dayOfWeek: rawDay ? (rawDay as WebtoonDayOfWeek) : undefined,
          query: query || undefined,
          limit,
        });

        return res.json({
          success: true,
          series: items.map(toPublicSeriesDto),
        });
      } catch (err) {
        sendCatalogError(res, err, 'public_list_series');
      }
    })
  );

  app.get(
    '/api/webtoons/:seriesId',
    requireCatalogDb,
    asyncHandler(async (req, res) => {
      if (!isValidSlugId(req.params.seriesId)) {
        return res.status(404).json({ error: 'Webtoon series not found.' });
      }
      try {
        const series = await getWebtoonSeriesByIdDb(req.params.seriesId, {
          includeUnpublished: false,
        });
        if (!series) {
          return res.status(404).json({ error: 'Webtoon series not found.' });
        }
        return res.json({
          success: true,
          series: toPublicSeriesDto(series),
        });
      } catch (err) {
        sendCatalogError(res, err, 'public_get_series');
      }
    })
  );

  app.get(
    '/api/webtoons/:seriesId/chapters',
    requireCatalogDb,
    asyncHandler(async (req, res) => {
      if (!isValidSlugId(req.params.seriesId)) {
        return res.status(404).json({ error: 'Webtoon series not found.' });
      }
      try {
        const series = await getWebtoonSeriesByIdDb(req.params.seriesId, {
          includeUnpublished: false,
        });
        if (!series) {
          return res.status(404).json({ error: 'Webtoon series not found.' });
        }
        const chapters = await listChaptersForSeriesDb(series.id, { includeUnpublished: false });
        return res.json({
          success: true,
          chapters: chapters.map(toPublicChapterDto),
        });
      } catch (err) {
        sendCatalogError(res, err, 'public_list_chapters');
      }
    })
  );

  app.get(
    '/api/webtoons/:seriesId/chapters/:chapterId',
    requireCatalogDb,
    asyncHandler(async (req, res) => {
      if (!isValidSlugId(req.params.seriesId) || !isValidSlugId(req.params.chapterId)) {
        return res.status(404).json({ error: 'Chapter not found.' });
      }
      try {
        const chapter = await getWebtoonChapterByIdDb(req.params.seriesId, req.params.chapterId, {
          includeUnpublished: false,
        });
        if (!chapter) {
          return res.status(404).json({ error: 'Chapter not found.' });
        }
        return res.json({
          success: true,
          chapter: toPublicChapterDto(chapter),
        });
      } catch (err) {
        sendCatalogError(res, err, 'public_get_chapter');
      }
    })
  );

  app.get(
    '/api/webtoons/:seriesId/chapters/:chapterId/panels',
    requireCatalogDb,
    asyncHandler(async (req, res) => {
      if (!isValidSlugId(req.params.seriesId) || !isValidSlugId(req.params.chapterId)) {
        return res.status(404).json({ error: 'Chapter not found.' });
      }
      try {
        const chapter = await getWebtoonChapterByIdDb(req.params.seriesId, req.params.chapterId, {
          includeUnpublished: false,
        });
        if (!chapter) {
          return res.status(404).json({ error: 'Chapter not found.' });
        }
        const panels = await listChapterPanelsDb(chapter.seriesId, chapter.id, {
          includeUnpublished: false,
        });
        return res.json({
          success: true,
          panels: panels.map(toPublicPanelDto),
        });
      } catch (err) {
        sendCatalogError(res, err, 'public_list_panels');
      }
    })
  );

  // ================= ADMIN STUDIO STATUS (MIGRATION-INDEPENDENT) =================
  // Verifies live owner-admin authorization without requiring migrations 004/005 to be applied.
  // Returns only authorization confirmation and non-secret storage capability metadata.
  const statusMiddleware: express.RequestHandler[] = [requireAuth];
  if (adminStatusLimiter) {
    statusMiddleware.push(adminStatusLimiter);
  }
  statusMiddleware.push(requireOwnerAdmin);

  app.get(
    '/api/admin/studio/status',
    ...statusMiddleware,
    asyncHandler(async (_req, res) => {
      const mediaStatus = getPublicImageKitStatus();
      const catalogReady = await checkCatalogReady();
      return res.json({
        success: true,
        authorized: true,
        catalogReady,
        storage: {
          configured: mediaStatus.configured,
          uploadMode: mediaStatus.uploadMode,
          maxFileBytes: mediaStatus.maxPanelBytes,
          allowedMimeTypes: mediaStatus.allowedMimeTypes,
        },
      });
    })
  );

  // ================= ADMIN SERIES MANAGEMENT ROUTES =================

  app.get(
    '/api/admin/webtoons',
    ...adminGuard,
    asyncHandler(async (req, res) => {
      try {
        const rawPlacement = typeof req.query.placement === 'string' ? req.query.placement.trim() : '';
        if (rawPlacement && !VALID_PLACEMENTS.has(rawPlacement as WebtoonSeriesPlacement)) {
          return res.status(400).json({ error: 'Invalid placement filter.' });
        }
        const rawDay = typeof req.query.dayOfWeek === 'string' ? req.query.dayOfWeek.trim().toUpperCase() : '';
        if (rawDay && !VALID_DAYS.has(rawDay as WebtoonDayOfWeek)) {
          return res.status(400).json({ error: 'Invalid dayOfWeek filter.' });
        }
        const genre = typeof req.query.genre === 'string' ? req.query.genre.trim().slice(0, 60) : undefined;
        const query =
          typeof req.query.q === 'string'
            ? req.query.q.trim().slice(0, 120)
            : typeof req.query.query === 'string'
              ? req.query.query.trim().slice(0, 120)
              : undefined;
        const rawLimit = Number(req.query.limit);
        const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, Math.floor(rawLimit))) : 100;

        const items = await listWebtoonSeriesDb({
          includeUnpublished: true,
          placement: rawPlacement ? (rawPlacement as WebtoonSeriesPlacement) : undefined,
          genre: genre || undefined,
          dayOfWeek: rawDay ? (rawDay as WebtoonDayOfWeek) : undefined,
          query: query || undefined,
          limit,
        });
        return res.json({ success: true, series: items });
      } catch (err) {
        sendCatalogError(res, err, 'admin_list_series');
      }
    })
  );

  app.get(
    '/api/admin/webtoons/:seriesId',
    ...adminGuard,
    asyncHandler(async (req, res) => {
      if (!isValidSlugId(req.params.seriesId)) {
        return res.status(404).json({ error: 'Webtoon series not found.' });
      }
      try {
        const series = await getWebtoonSeriesByIdDb(req.params.seriesId, {
          includeUnpublished: true,
        });
        if (!series) {
          return res.status(404).json({ error: 'Webtoon series not found.' });
        }
        return res.json({ success: true, series });
      } catch (err) {
        sendCatalogError(res, err, 'admin_get_series');
      }
    })
  );

  app.post(
    '/api/admin/webtoons',
    ...adminGuard,
    adminWriteLimiter,
    asyncHandler(async (req, res) => {
      const adminId = getVerifiedAdminId(req);
      try {
        const body = req.body || {};
        // Always force new series to draft; publishing requires the dedicated /publish endpoint
        const created = await createWebtoonSeriesDb({
          id: body.id,
          title: body.title,
          authorName: body.authorName,
          publishedByUserId: adminId,
          actorUserId: adminId,
          genre: body.genre,
          subGenres: Array.isArray(body.subGenres) ? body.subGenres : undefined,
          summary: typeof body.summary === 'string' ? body.summary : '',
          dayOfWeek: body.dayOfWeek ?? null,
          placement: body.placement || 'standard',
          rankOrder: body.rankOrder ?? null,
          status: 'draft',
        });

        return res.status(201).json({ success: true, series: created });
      } catch (err) {
        sendCatalogError(res, err, 'admin_create_series');
      }
    })
  );

  app.patch(
    '/api/admin/webtoons/:seriesId',
    ...adminGuard,
    adminWriteLimiter,
    asyncHandler(async (req, res) => {
      if (!isValidSlugId(req.params.seriesId)) {
        return res.status(404).json({ error: 'Webtoon series not found.' });
      }
      const adminId = getVerifiedAdminId(req);
      const body = req.body || {};
      if (body.status === 'published') {
        return res.status(400).json({
          error: 'Use POST /api/admin/webtoons/:seriesId/publish to publish a series.',
        });
      }
      try {
        const updated = await updateWebtoonSeriesDb(
          req.params.seriesId,
          {
            title: body.title,
            authorName: body.authorName,
            genre: body.genre,
            subGenres: Array.isArray(body.subGenres) ? body.subGenres : undefined,
            summary: typeof body.summary === 'string' ? body.summary : undefined,
            dayOfWeek: body.dayOfWeek,
            placement: body.placement,
            rankOrder: body.rankOrder,
            status: body.status,
          },
          {
            actorUserId: adminId,
            auditFields: Object.keys(body).slice(0, 20),
          }
        );
        if (!updated) {
          return res.status(404).json({ error: 'Webtoon series not found.' });
        }

        return res.json({ success: true, series: updated });
      } catch (err) {
        sendCatalogError(res, err, 'admin_update_series');
      }
    })
  );

  app.post(
    '/api/admin/webtoons/:seriesId/publish',
    ...adminGuard,
    adminWriteLimiter,
    asyncHandler(async (req, res) => {
      if (!isValidSlugId(req.params.seriesId)) {
        return res.status(404).json({ error: 'Webtoon series not found.' });
      }
      try {
        const series = await publishWebtoonSeriesDb(req.params.seriesId, getVerifiedAdminId(req));
        if (!series) {
          return res.status(404).json({ error: 'Webtoon series not found.' });
        }
        return res.json({ success: true, series });
      } catch (err) {
        sendCatalogError(res, err, 'admin_publish_series');
      }
    })
  );

  app.post(
    '/api/admin/webtoons/:seriesId/archive',
    ...adminGuard,
    adminWriteLimiter,
    asyncHandler(async (req, res) => {
      if (!isValidSlugId(req.params.seriesId)) {
        return res.status(404).json({ error: 'Webtoon series not found.' });
      }
      try {
        const series = await archiveWebtoonSeriesDb(req.params.seriesId, getVerifiedAdminId(req));
        if (!series) {
          return res.status(404).json({ error: 'Webtoon series not found.' });
        }
        return res.json({ success: true, series });
      } catch (err) {
        sendCatalogError(res, err, 'admin_archive_series');
      }
    })
  );

  app.post(
    '/api/admin/webtoons/:seriesId/unpublish',
    ...adminGuard,
    adminWriteLimiter,
    asyncHandler(async (req, res) => {
      if (!isValidSlugId(req.params.seriesId)) {
        return res.status(404).json({ error: 'Webtoon series not found.' });
      }
      try {
        const series = await unpublishWebtoonSeriesDb(req.params.seriesId, getVerifiedAdminId(req));
        if (!series) {
          return res.status(404).json({ error: 'Webtoon series not found.' });
        }
        return res.json({ success: true, series });
      } catch (err) {
        sendCatalogError(res, err, 'admin_unpublish_series');
      }
    })
  );

  app.delete(
    '/api/admin/webtoons/:seriesId',
    ...adminGuard,
    adminWriteLimiter,
    asyncHandler(async (req, res) => {
      if (!isValidSlugId(req.params.seriesId)) {
        return res.status(404).json({ error: 'Webtoon series not found.' });
      }
      try {
        const result = await deleteWebtoonSeriesDb(req.params.seriesId, {
          requestedBy: getVerifiedAdminId(req),
          enqueueOutbox: true,
        });
        if (!result.deleted) {
          return res.status(404).json({ error: 'Webtoon series not found.' });
        }
        if (result.queuedOutboxJobs.length > 0) {
          kickImageKitDeletionWorker();
        }
        return res.json({
          success: true,
          deleted: true,
          queuedDeletions: result.queuedOutboxJobs.length,
        });
      } catch (err) {
        sendCatalogError(res, err, 'admin_delete_series');
      }
    })
  );

  const registerSeriesArtworkRoute = (kind: 'cover' | 'banner') => {
    const purpose = kind === 'cover' ? 'webtoon_cover' : 'webtoon_banner';
    app.put(
      `/api/admin/webtoons/:seriesId/${kind}`,
      ...adminGuard,
      adminUploadLimiter,
      parseSingleImageUpload,
      asyncHandler(async (req, res) => {
        const seriesId = req.params.seriesId;
        if (!isValidSlugId(seriesId)) {
          return res.status(404).json({ error: 'Webtoon series not found.' });
        }
        const adminId = getVerifiedAdminId(req);
        try {
          if (!getPublicImageKitStatus().configured) {
            return res.status(503).json({
              error: 'ImageKit credentials are not configured on the server.',
            });
          }
          const existing = await getWebtoonSeriesByIdDb(seriesId, { includeUnpublished: true });
          if (!existing) {
            return res.status(404).json({ error: 'Webtoon series not found.' });
          }

          const uploadedFile = (req as express.Request & { file?: Express.Multer.File }).file;
          const validation = validateWebtoonArtworkUploadInput({
            kind: purpose,
            buffer: uploadedFile?.buffer,
            declaredMimeType: uploadedFile?.mimetype,
            originalName: uploadedFile?.originalname,
            seriesId,
          });
          if (validation.ok === false) {
            const failure = validation as { ok: false; status: number; error: string };
            return res.status(failure.status).json({ error: failure.error });
          }

          const uploadResult = await uploadWebtoonArtworkToImageKit(validation.value, adminId);
          if (uploadResult.ok === false) {
            const failure = uploadResult as { ok: false; status: number; error: string };
            return res.status(failure.status).json({ error: failure.error });
          }

          let replaced;
          try {
            replaced = await replaceWebtoonSeriesArtworkDb(
              seriesId,
              kind,
              {
                cdnUrl: uploadResult.asset.url,
                fileId: uploadResult.asset.fileId,
                ownerId: adminId,
                objectKey: uploadResult.asset.filePath,
                mimeType: uploadResult.asset.mimeType,
                sizeBytes: uploadResult.asset.sizeBytes,
                width: uploadResult.asset.width,
                height: uploadResult.asset.height,
                folderPath: uploadResult.asset.folder,
                sha256: uploadResult.asset.sha256,
              },
              { requestedBy: adminId, enqueueOutbox: true }
            );
          } catch (dbErr) {
            await handlePostUploadDbFailure({
              fileId: uploadResult.asset.fileId,
              reason: `failed_series_${kind}_db_write`,
              seriesId,
              requestedBy: adminId,
            });
            throw dbErr;
          }

          if (!replaced) {
            await handlePostUploadDbFailure({
              fileId: uploadResult.asset.fileId,
              reason: `series_missing_after_${kind}_upload`,
              seriesId,
              requestedBy: adminId,
            });
            return res.status(404).json({ error: 'Webtoon series not found.' });
          }

          if (replaced.queuedOutboxJobs.length > 0) {
            kickImageKitDeletionWorker();
          }

          return res.json({
            success: true,
            series: replaced.series,
            queuedDeletions: replaced.queuedOutboxJobs.length,
          });
        } catch (err) {
          sendCatalogError(res, err, `admin_put_series_${kind}`);
        }
      })
    );
  };

  registerSeriesArtworkRoute('cover');
  registerSeriesArtworkRoute('banner');

  app.delete(
    '/api/admin/webtoons/:seriesId/banner',
    ...adminGuard,
    adminWriteLimiter,
    asyncHandler(async (req, res) => {
      const seriesId = req.params.seriesId;
      if (!isValidSlugId(seriesId)) {
        return res.status(404).json({ error: 'Webtoon series not found.' });
      }
      try {
        const result = await clearWebtoonSeriesBannerDb(seriesId, {
          requestedBy: getVerifiedAdminId(req),
          enqueueOutbox: true,
        });
        if (!result) {
          return res.status(404).json({ error: 'Webtoon series not found.' });
        }
        if (result.queuedOutboxJobs.length > 0) {
          kickImageKitDeletionWorker();
        }
        return res.json({
          success: true,
          series: result.series,
          queuedDeletions: result.queuedOutboxJobs.length,
        });
      } catch (err) {
        sendCatalogError(res, err, 'admin_delete_series_banner');
      }
    })
  );

  // ================= ADMIN CHAPTER MANAGEMENT ROUTES =================

  app.get(
    '/api/admin/webtoons/:seriesId/chapters',
    ...adminGuard,
    asyncHandler(async (req, res) => {
      if (!isValidSlugId(req.params.seriesId)) {
        return res.status(404).json({ error: 'Webtoon series not found.' });
      }
      try {
        const series = await getWebtoonSeriesByIdDb(req.params.seriesId, {
          includeUnpublished: true,
        });
        if (!series) {
          return res.status(404).json({ error: 'Webtoon series not found.' });
        }
        const chapters = await listChaptersForSeriesDb(series.id, { includeUnpublished: true });
        return res.json({ success: true, chapters });
      } catch (err) {
        sendCatalogError(res, err, 'admin_list_chapters');
      }
    })
  );

  app.get(
    '/api/admin/webtoons/:seriesId/chapters/:chapterId',
    ...adminGuard,
    asyncHandler(async (req, res) => {
      if (!isValidSlugId(req.params.seriesId) || !isValidSlugId(req.params.chapterId)) {
        return res.status(404).json({ error: 'Chapter not found.' });
      }
      try {
        const chapter = await getWebtoonChapterByIdDb(req.params.seriesId, req.params.chapterId, {
          includeUnpublished: true,
        });
        if (!chapter) {
          return res.status(404).json({ error: 'Chapter not found.' });
        }
        return res.json({ success: true, chapter });
      } catch (err) {
        sendCatalogError(res, err, 'admin_get_chapter');
      }
    })
  );

  app.post(
    '/api/admin/webtoons/:seriesId/chapters',
    ...adminGuard,
    adminWriteLimiter,
    asyncHandler(async (req, res) => {
      if (!isValidSlugId(req.params.seriesId)) {
        return res.status(404).json({ error: 'Webtoon series not found.' });
      }
      const adminId = getVerifiedAdminId(req);
      try {
        const body = req.body || {};
        // Always force new chapters to draft; publishing requires panels + /publish endpoint
        const created = await createWebtoonChapterDb({
          id: body.id,
          seriesId: req.params.seriesId,
          episodeNumber: Number(body.episodeNumber),
          title: body.title,
          isFree: body.isFree !== false,
          status: 'draft',
          actorUserId: adminId,
        });

        return res.status(201).json({ success: true, chapter: created });
      } catch (err) {
        sendCatalogError(res, err, 'admin_create_chapter');
      }
    })
  );

  app.patch(
    '/api/admin/webtoons/:seriesId/chapters/:chapterId',
    ...adminGuard,
    adminWriteLimiter,
    asyncHandler(async (req, res) => {
      if (!isValidSlugId(req.params.seriesId) || !isValidSlugId(req.params.chapterId)) {
        return res.status(404).json({ error: 'Chapter not found.' });
      }
      const body = req.body || {};
      if (body.status === 'published') {
        return res.status(400).json({
          error:
            'Use POST /api/admin/webtoons/:seriesId/chapters/:chapterId/publish to publish a chapter.',
        });
      }
      const adminId = getVerifiedAdminId(req);
      try {
        const updated = await updateWebtoonChapterDb(
          req.params.seriesId,
          req.params.chapterId,
          {
            episodeNumber:
              body.episodeNumber !== undefined ? Number(body.episodeNumber) : undefined,
            title: body.title,
            isFree: body.isFree,
            status: body.status,
          },
          {
            actorUserId: adminId,
            auditFields: Object.keys(body).slice(0, 20),
          }
        );
        if (!updated) {
          return res.status(404).json({ error: 'Chapter not found.' });
        }

        return res.json({ success: true, chapter: updated });
      } catch (err) {
        sendCatalogError(res, err, 'admin_update_chapter');
      }
    })
  );

  app.put(
    '/api/admin/webtoons/:seriesId/chapters/:chapterId/thumbnail',
    ...adminGuard,
    adminUploadLimiter,
    parseSingleImageUpload,
    asyncHandler(async (req, res) => {
      const { seriesId, chapterId } = req.params;
      if (!isValidSlugId(seriesId) || !isValidSlugId(chapterId)) {
        return res.status(404).json({ error: 'Chapter not found.' });
      }
      const adminId = getVerifiedAdminId(req);
      try {
        if (!getPublicImageKitStatus().configured) {
          return res.status(503).json({
            error: 'ImageKit credentials are not configured on the server.',
          });
        }
        const existing = await getWebtoonChapterByIdDb(seriesId, chapterId, {
          includeUnpublished: true,
        });
        if (!existing) {
          return res.status(404).json({ error: 'Chapter not found.' });
        }

        const uploadedFile = (req as express.Request & { file?: Express.Multer.File }).file;
        const validation = validateWebtoonArtworkUploadInput({
          kind: 'chapter_thumbnail',
          buffer: uploadedFile?.buffer,
          declaredMimeType: uploadedFile?.mimetype,
          originalName: uploadedFile?.originalname,
          seriesId,
          chapterId,
        });
        if (validation.ok === false) {
          const failure = validation as { ok: false; status: number; error: string };
          return res.status(failure.status).json({ error: failure.error });
        }

        const uploadResult = await uploadWebtoonArtworkToImageKit(validation.value, adminId);
        if (uploadResult.ok === false) {
          const failure = uploadResult as { ok: false; status: number; error: string };
          return res.status(failure.status).json({ error: failure.error });
        }

        let replaced;
        try {
          replaced = await replaceWebtoonChapterThumbnailDb(
            seriesId,
            chapterId,
            {
              cdnUrl: uploadResult.asset.url,
              fileId: uploadResult.asset.fileId,
              ownerId: adminId,
              objectKey: uploadResult.asset.filePath,
              mimeType: uploadResult.asset.mimeType,
              sizeBytes: uploadResult.asset.sizeBytes,
              width: uploadResult.asset.width,
              height: uploadResult.asset.height,
              folderPath: uploadResult.asset.folder,
              sha256: uploadResult.asset.sha256,
            },
            { requestedBy: adminId, enqueueOutbox: true }
          );
        } catch (dbErr) {
          await handlePostUploadDbFailure({
            fileId: uploadResult.asset.fileId,
            reason: 'failed_chapter_thumbnail_db_write',
            seriesId,
            chapterId,
            requestedBy: adminId,
          });
          throw dbErr;
        }

        if (!replaced) {
          await handlePostUploadDbFailure({
            fileId: uploadResult.asset.fileId,
            reason: 'chapter_missing_after_thumbnail_upload',
            seriesId,
            chapterId,
            requestedBy: adminId,
          });
          return res.status(404).json({ error: 'Chapter not found.' });
        }

        if (replaced.queuedOutboxJobs.length > 0) {
          kickImageKitDeletionWorker();
        }

        return res.json({
          success: true,
          chapter: replaced.chapter,
          queuedDeletions: replaced.queuedOutboxJobs.length,
        });
      } catch (err) {
        sendCatalogError(res, err, 'admin_put_chapter_thumbnail');
      }
    })
  );

  app.delete(
    '/api/admin/webtoons/:seriesId/chapters/:chapterId/thumbnail',
    ...adminGuard,
    adminWriteLimiter,
    asyncHandler(async (req, res) => {
      const { seriesId, chapterId } = req.params;
      if (!isValidSlugId(seriesId) || !isValidSlugId(chapterId)) {
        return res.status(404).json({ error: 'Chapter not found.' });
      }
      try {
        const result = await clearWebtoonChapterThumbnailDb(seriesId, chapterId, {
          requestedBy: getVerifiedAdminId(req),
          enqueueOutbox: true,
        });
        if (!result) {
          return res.status(404).json({ error: 'Chapter not found.' });
        }
        if (result.queuedOutboxJobs.length > 0) {
          kickImageKitDeletionWorker();
        }
        return res.json({
          success: true,
          chapter: result.chapter,
          queuedDeletions: result.queuedOutboxJobs.length,
        });
      } catch (err) {
        sendCatalogError(res, err, 'admin_delete_chapter_thumbnail');
      }
    })
  );

  app.post(
    '/api/admin/webtoons/:seriesId/chapters/:chapterId/publish',
    ...adminGuard,
    adminWriteLimiter,
    asyncHandler(async (req, res) => {
      if (!isValidSlugId(req.params.seriesId) || !isValidSlugId(req.params.chapterId)) {
        return res.status(404).json({ error: 'Chapter not found.' });
      }
      try {
        const chapter = await publishWebtoonChapterDb(
          req.params.seriesId,
          req.params.chapterId,
          getVerifiedAdminId(req)
        );
        if (!chapter) {
          return res.status(404).json({ error: 'Chapter not found.' });
        }
        return res.json({ success: true, chapter });
      } catch (err) {
        sendCatalogError(res, err, 'admin_publish_chapter');
      }
    })
  );

  app.post(
    '/api/admin/webtoons/:seriesId/chapters/:chapterId/unpublish',
    ...adminGuard,
    adminWriteLimiter,
    asyncHandler(async (req, res) => {
      if (!isValidSlugId(req.params.seriesId) || !isValidSlugId(req.params.chapterId)) {
        return res.status(404).json({ error: 'Chapter not found.' });
      }
      try {
        const chapter = await unpublishWebtoonChapterDb(
          req.params.seriesId,
          req.params.chapterId,
          getVerifiedAdminId(req)
        );
        if (!chapter) {
          return res.status(404).json({ error: 'Chapter not found.' });
        }
        return res.json({ success: true, chapter });
      } catch (err) {
        sendCatalogError(res, err, 'admin_unpublish_chapter');
      }
    })
  );

  app.delete(
    '/api/admin/webtoons/:seriesId/chapters/:chapterId',
    ...adminGuard,
    adminWriteLimiter,
    asyncHandler(async (req, res) => {
      if (!isValidSlugId(req.params.seriesId) || !isValidSlugId(req.params.chapterId)) {
        return res.status(404).json({ error: 'Chapter not found.' });
      }
      try {
        const result = await deleteWebtoonChapterDb(req.params.seriesId, req.params.chapterId, {
          requestedBy: getVerifiedAdminId(req),
          enqueueOutbox: true,
        });
        if (!result.deleted) {
          return res.status(404).json({ error: 'Chapter not found.' });
        }
        if (result.queuedOutboxJobs.length > 0) {
          kickImageKitDeletionWorker();
        }
        return res.json({
          success: true,
          deleted: true,
          queuedDeletions: result.queuedOutboxJobs.length,
        });
      } catch (err) {
        sendCatalogError(res, err, 'admin_delete_chapter');
      }
    })
  );

  // ================= ADMIN CHAPTER PANEL MANAGEMENT ROUTES =================

  app.get(
    '/api/admin/webtoons/:seriesId/chapters/:chapterId/panels',
    ...adminGuard,
    asyncHandler(async (req, res) => {
      if (!isValidSlugId(req.params.seriesId) || !isValidSlugId(req.params.chapterId)) {
        return res.status(404).json({ error: 'Chapter not found.' });
      }
      try {
        const chapter = await getWebtoonChapterByIdDb(req.params.seriesId, req.params.chapterId, {
          includeUnpublished: true,
        });
        if (!chapter) {
          return res.status(404).json({ error: 'Chapter not found.' });
        }
        const panels = await listChapterPanelsDb(chapter.seriesId, chapter.id, {
          includeUnpublished: true,
        });
        return res.json({ success: true, panels });
      } catch (err) {
        sendCatalogError(res, err, 'admin_list_panels');
      }
    })
  );

  app.post(
    '/api/admin/webtoons/:seriesId/chapters/:chapterId/panels',
    ...adminGuard,
    adminUploadLimiter,
    parseSingleImageUpload,
    asyncHandler(async (req, res) => {
      const { seriesId, chapterId } = req.params;
      if (!isValidSlugId(seriesId) || !isValidSlugId(chapterId)) {
        return res.status(404).json({ error: 'Chapter not found.' });
      }
      const adminId = getVerifiedAdminId(req);
      try {
        if (!getPublicImageKitStatus().configured) {
          return res.status(503).json({
            error: 'ImageKit credentials are not configured on the server.',
          });
        }
        const chapter = await getWebtoonChapterByIdDb(seriesId, chapterId, {
          includeUnpublished: true,
        });
        if (!chapter) {
          return res.status(404).json({ error: 'Chapter not found.' });
        }

        const uploadedFile = (req as express.Request & { file?: Express.Multer.File }).file;
        const requestedOrder = req.body?.panelOrder ?? req.body?.panelIndex;
        const validation = validateChapterPanelUploadInput({
          buffer: uploadedFile?.buffer,
          declaredMimeType: uploadedFile?.mimetype,
          originalName: uploadedFile?.originalname,
          seriesId,
          chapterId,
          panelIndex: requestedOrder,
        });
        if (validation.ok === false) {
          const failure = validation as { ok: false; status: number; error: string };
          return res.status(failure.status).json({ error: failure.error });
        }

        const uploadResult = await uploadChapterPanelToImageKit(validation.value, adminId);
        if (uploadResult.ok === false) {
          const failure = uploadResult as { ok: false; status: number; error: string };
          return res.status(failure.status).json({ error: failure.error });
        }

        let panel: DomainWebtoonChapterPanel;
        try {
          panel = await addChapterPanelDb({
            seriesId,
            chapterId,
            panelOrder: validation.value.panelIndex,
            imagekitFileId: uploadResult.asset.fileId,
            cdnUrl: uploadResult.asset.url,
            mimeType: uploadResult.asset.mimeType,
            sizeBytes: uploadResult.asset.sizeBytes,
            width: uploadResult.asset.width,
            height: uploadResult.asset.height,
            sha256: uploadResult.asset.sha256,
            ownerId: adminId,
            actorUserId: adminId,
            objectKey: uploadResult.asset.filePath,
            folderPath: uploadResult.asset.folder,
          });
        } catch (dbErr) {
          await handlePostUploadDbFailure({
            fileId: uploadResult.asset.fileId,
            reason: 'failed_chapter_panel_db_insert',
            seriesId,
            chapterId,
            requestedBy: adminId,
          });
          throw dbErr;
        }

        return res.status(201).json({ success: true, panel });
      } catch (err) {
        sendCatalogError(res, err, 'admin_add_panel');
      }
    })
  );

  // Registered before /:panelId so "order" is matched literally
  app.put(
    '/api/admin/webtoons/:seriesId/chapters/:chapterId/panels/order',
    ...adminGuard,
    adminWriteLimiter,
    asyncHandler(async (req, res) => {
      const { seriesId, chapterId } = req.params;
      if (!isValidSlugId(seriesId) || !isValidSlugId(chapterId)) {
        return res.status(404).json({ error: 'Chapter not found.' });
      }
      const adminId = getVerifiedAdminId(req);
      try {
        const orderedPanelIds = req.body?.orderedPanelIds;
        const panels = await reorderChapterPanelsDb(seriesId, chapterId, orderedPanelIds, {
          actorUserId: adminId,
        });

        return res.json({ success: true, panels });
      } catch (err) {
        sendCatalogError(res, err, 'admin_reorder_panels');
      }
    })
  );

  app.put(
    '/api/admin/webtoons/:seriesId/chapters/:chapterId/panels/:panelId',
    ...adminGuard,
    adminUploadLimiter,
    parseSingleImageUpload,
    asyncHandler(async (req, res) => {
      const { seriesId, chapterId, panelId } = req.params;
      if (!isValidSlugId(seriesId) || !isValidSlugId(chapterId) || !panelId?.trim()) {
        return res.status(404).json({ error: 'Chapter panel not found.' });
      }
      const adminId = getVerifiedAdminId(req);
      try {
        if (!getPublicImageKitStatus().configured) {
          return res.status(503).json({
            error: 'ImageKit credentials are not configured on the server.',
          });
        }
        const existingPanels = await listChapterPanelsDb(seriesId, chapterId, {
          includeUnpublished: true,
        });
        const target = existingPanels.find((p) => p.id === panelId);
        if (!target) {
          return res.status(404).json({ error: 'Chapter panel not found.' });
        }

        const uploadedFile = (req as express.Request & { file?: Express.Multer.File }).file;
        const validation = validateChapterPanelUploadInput({
          buffer: uploadedFile?.buffer,
          declaredMimeType: uploadedFile?.mimetype,
          originalName: uploadedFile?.originalname,
          seriesId,
          chapterId,
          panelIndex: target.panelOrder,
        });
        if (validation.ok === false) {
          const failure = validation as { ok: false; status: number; error: string };
          return res.status(failure.status).json({ error: failure.error });
        }

        const uploadResult = await uploadChapterPanelToImageKit(validation.value, adminId);
        if (uploadResult.ok === false) {
          const failure = uploadResult as { ok: false; status: number; error: string };
          return res.status(failure.status).json({ error: failure.error });
        }

        let replaced;
        try {
          replaced = await replaceChapterPanelAssetDb(
            seriesId,
            chapterId,
            panelId,
            {
              imagekitFileId: uploadResult.asset.fileId,
              cdnUrl: uploadResult.asset.url,
              mimeType: uploadResult.asset.mimeType,
              sizeBytes: uploadResult.asset.sizeBytes,
              width: uploadResult.asset.width,
              height: uploadResult.asset.height,
              sha256: uploadResult.asset.sha256,
              ownerId: adminId,
              objectKey: uploadResult.asset.filePath,
              folderPath: uploadResult.asset.folder,
            },
            { requestedBy: adminId, enqueueOutbox: true }
          );
        } catch (dbErr) {
          await handlePostUploadDbFailure({
            fileId: uploadResult.asset.fileId,
            reason: 'failed_chapter_panel_replace_db_write',
            seriesId,
            chapterId,
            requestedBy: adminId,
          });
          throw dbErr;
        }

        if (!replaced) {
          await handlePostUploadDbFailure({
            fileId: uploadResult.asset.fileId,
            reason: 'panel_missing_after_replace_upload',
            seriesId,
            chapterId,
            requestedBy: adminId,
          });
          return res.status(404).json({ error: 'Chapter panel not found.' });
        }

        if (replaced.queuedOutboxJobs.length > 0) {
          kickImageKitDeletionWorker();
        }

        return res.json({
          success: true,
          panel: replaced.panel,
          queuedDeletions: replaced.queuedOutboxJobs.length,
        });
      } catch (err) {
        sendCatalogError(res, err, 'admin_replace_panel');
      }
    })
  );

  app.delete(
    '/api/admin/webtoons/:seriesId/chapters/:chapterId/panels/:panelId',
    ...adminGuard,
    adminWriteLimiter,
    asyncHandler(async (req, res) => {
      const { seriesId, chapterId, panelId } = req.params;
      if (!isValidSlugId(seriesId) || !isValidSlugId(chapterId) || !panelId?.trim()) {
        return res.status(404).json({ error: 'Chapter panel not found.' });
      }
      try {
        const result = await deleteChapterPanelDb(seriesId, chapterId, panelId, {
          requestedBy: getVerifiedAdminId(req),
          enqueueOutbox: true,
        });
        if (!result.deleted) {
          return res.status(404).json({ error: 'Chapter panel not found.' });
        }
        if (result.queuedOutboxJobs.length > 0) {
          kickImageKitDeletionWorker();
        }
        return res.json({
          success: true,
          deleted: true,
          panels: result.panels,
          queuedDeletions: result.queuedOutboxJobs.length,
        });
      } catch (err) {
        sendCatalogError(res, err, 'admin_delete_panel');
      }
    })
  );

  // ================= ADMIN IMAGEKIT DELETION OUTBOX ROUTES =================

  app.get(
    '/api/admin/media/deletion-outbox',
    ...adminGuard,
    asyncHandler(async (req, res) => {
      try {
        const rawStatus = typeof req.query.status === 'string' ? req.query.status.trim() : '';
        if (rawStatus && !VALID_OUTBOX_STATUSES.has(rawStatus as ImageKitOutboxStatus)) {
          return res.status(400).json({ error: 'Invalid deletion outbox status filter.' });
        }
        const rawLimit = Number(req.query.limit);
        const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, Math.floor(rawLimit))) : 50;

        const jobs = await listImageKitDeletionOutboxDb({
          status: rawStatus ? (rawStatus as ImageKitOutboxStatus) : undefined,
          limit,
        });
        return res.json({ success: true, jobs });
      } catch (err) {
        sendCatalogError(res, err, 'admin_list_deletion_outbox');
      }
    })
  );

  app.post(
    '/api/admin/media/deletion-outbox/:id/retry',
    ...adminGuard,
    adminWriteLimiter,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!id || id.length > 128) {
        return res.status(404).json({ error: 'Deletion outbox job not found.' });
      }
      try {
        const job = await requeueImageKitDeletionJobDb(id, getVerifiedAdminId(req));
        if (!job) {
          return res.status(404).json({ error: 'Deletion outbox job not found.' });
        }
        kickImageKitDeletionWorker();
        return res.json({ success: true, job });
      } catch (err) {
        sendCatalogError(res, err, 'admin_retry_deletion_outbox');
      }
    })
  );
}
