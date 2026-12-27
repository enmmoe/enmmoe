import {
  apiFetch,
  applyApiSecurityHeaders,
  handleApiUnauthorized,
  resolveApiUrl,
} from './socialSync';
import {
  type CatalogDayOfWeek,
  type CatalogPlacement,
  invalidateWebtoonCatalogCache,
} from './webtoonCatalogApi';
import type {
  CreateStudioChapterInput,
  CreateStudioSeriesInput,
  StudioChapter,
  StudioCleanupJob,
  StudioCleanupJobStatus,
  StudioPanel,
  StudioSeries,
  StudioSeriesStatus,
  StudioStatus,
  StudioStorageCapabilities,
  UpdateStudioChapterInput,
  UpdateStudioSeriesInput,
} from '../components/studio/studioTypes';

export const DEFAULT_MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const DEFAULT_ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
// Generous timeout covering Render Free cold starts, up to 5 MB multipart upload,
// 20s server->ImageKit upload timeout, and DB transaction commit.
export const DEFAULT_UPLOAD_TIMEOUT_MS = 90_000;

const SLUG_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;
const VALID_DAYS = new Set<CatalogDayOfWeek>(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']);
const VALID_PLACEMENTS = new Set<CatalogPlacement>([
  'featured',
  'trending',
  'new_release',
  'recommended',
  'standard',
]);
const VALID_SERIES_STATUSES = new Set<StudioSeriesStatus>(['draft', 'published', 'archived']);
const VALID_CLEANUP_STATUSES = new Set<StudioCleanupJobStatus>([
  'pending',
  'processing',
  'completed',
  'cancelled',
  'failed',
  'dead_letter',
]);

export type AdminCatalogApiErrorCode =
  | 'timeout'
  | 'aborted'
  | 'network'
  | 'http'
  | 'invalid_response';

const UNCERTAIN_UPLOAD_HTTP_STATUSES = new Set([0, 408, 500, 502, 503, 504]);

export class AdminCatalogApiError extends Error {
  status: number;
  retryAfterSeconds: number | null;
  code: AdminCatalogApiErrorCode;
  completionUncertain: boolean;
  constructor(
    message: string,
    status: number,
    retryAfterSeconds: number | null = null,
    opts: { code?: AdminCatalogApiErrorCode; completionUncertain?: boolean } = {}
  ) {
    super(message);
    this.name = 'AdminCatalogApiError';
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
    this.code = opts.code ?? (status > 0 ? 'http' : 'network');
    this.completionUncertain = opts.completionUncertain === true;
  }
}

export function isValidStudioSlug(raw: string): boolean {
  return SLUG_RE.test(raw.trim());
}

export function suggestStudioSlug(title: string): string {
  const cleaned = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s_-]+/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned;
}

export function parseRetryAfterSeconds(
  rawHeader: string | null | undefined,
  fallbackSeconds = 10
): number {
  if (!rawHeader) return fallbackSeconds;
  const trimmed = rawHeader.trim();
  if (!trimmed) return fallbackSeconds;
  const asNum = Number(trimmed);
  if (Number.isFinite(asNum) && asNum > 0) {
    return Math.min(300, Math.ceil(asNum));
  }
  const asDate = Date.parse(trimmed);
  if (Number.isFinite(asDate)) {
    const diffSec = Math.ceil((asDate - Date.now()) / 1000);
    if (diffSec > 0) return Math.min(300, diffSec);
  }
  return fallbackSeconds;
}

export function validateStudioImageFile(
  file: { name?: string; type?: string; size?: number },
  capabilities?: Partial<StudioStorageCapabilities>
): { ok: true } | { ok: false; error: string } {
  const maxBytes = capabilities?.maxFileBytes ?? DEFAULT_MAX_UPLOAD_BYTES;
  const allowed = capabilities?.allowedMimeTypes?.length
    ? capabilities.allowedMimeTypes
    : DEFAULT_ALLOWED_IMAGE_TYPES;

  const size = typeof file.size === 'number' ? file.size : 0;
  if (size <= 0) {
    return { ok: false, error: 'Selected image file is empty.' };
  }
  if (size > maxBytes) {
    const maxMb = (maxBytes / (1024 * 1024)).toFixed(0);
    return { ok: false, error: `Image exceeds the ${maxMb} MB file size limit.` };
  }

  const mime = (file.type || '').split(';')[0].trim().toLowerCase();
  const normalizedMime = mime === 'image/jpg' ? 'image/jpeg' : mime;
  if (!allowed.includes(normalizedMime)) {
    return { ok: false, error: 'Only JPEG, PNG, and WebP images are supported.' };
  }

  return { ok: true };
}

function toTimestamp(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function sanitizeUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:' || u.protocol === 'http:') return trimmed;
  } catch {
    return '';
  }
  return '';
}

function mapStudioSeries(raw: unknown): StudioSeries {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const dayRaw = typeof r.dayOfWeek === 'string' ? r.dayOfWeek.trim().toUpperCase() : '';
  const placementRaw = typeof r.placement === 'string' ? r.placement.trim() : '';
  const statusRaw = typeof r.status === 'string' ? r.status.trim() : '';
  return {
    id: String(r.id || ''),
    title: String(r.title || ''),
    authorName: String(r.authorName || ''),
    genre: String(r.genre || ''),
    subGenres: Array.isArray(r.subGenres)
      ? r.subGenres.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean)
      : [],
    summary: typeof r.summary === 'string' ? r.summary : '',
    coverUrl: sanitizeUrl(r.coverUrl),
    bannerUrl: sanitizeUrl(r.bannerUrl),
    dayOfWeek: VALID_DAYS.has(dayRaw as CatalogDayOfWeek) ? (dayRaw as CatalogDayOfWeek) : null,
    placement: VALID_PLACEMENTS.has(placementRaw as CatalogPlacement)
      ? (placementRaw as CatalogPlacement)
      : 'standard',
    rankOrder:
      typeof r.rankOrder === 'number' && Number.isFinite(r.rankOrder) && r.rankOrder >= 1
        ? Math.round(r.rankOrder)
        : null,
    status: VALID_SERIES_STATUSES.has(statusRaw as StudioSeriesStatus)
      ? (statusRaw as StudioSeriesStatus)
      : 'draft',
    publishedAt: toTimestamp(r.publishedAt),
    createdAt: toTimestamp(r.createdAt),
    updatedAt: toTimestamp(r.updatedAt),
    publishedEpisodeCount:
      typeof r.publishedEpisodeCount === 'number' && Number.isFinite(r.publishedEpisodeCount)
        ? Math.max(0, Math.floor(r.publishedEpisodeCount))
        : 0,
  };
}

function mapStudioChapter(raw: unknown): StudioChapter {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    id: String(r.id || ''),
    seriesId: String(r.seriesId || ''),
    episodeNumber:
      typeof r.episodeNumber === 'number' && Number.isFinite(r.episodeNumber)
        ? Math.max(1, Math.floor(r.episodeNumber))
        : 1,
    title: String(r.title || ''),
    thumbnailUrl: sanitizeUrl(r.thumbnailUrl),
    isFree: r.isFree !== false,
    status: r.status === 'published' ? 'published' : 'draft',
    publishedAt: toTimestamp(r.publishedAt),
    createdAt: toTimestamp(r.createdAt),
    updatedAt: toTimestamp(r.updatedAt),
    panelCount:
      typeof r.panelCount === 'number' && Number.isFinite(r.panelCount)
        ? Math.max(0, Math.floor(r.panelCount))
        : 0,
  };
}

function mapStudioPanel(raw: unknown): StudioPanel {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    id: String(r.id || ''),
    chapterId: String(r.chapterId || ''),
    seriesId: String(r.seriesId || ''),
    panelOrder:
      typeof r.panelOrder === 'number' && Number.isFinite(r.panelOrder)
        ? Math.max(1, Math.floor(r.panelOrder))
        : 1,
    cdnUrl: sanitizeUrl(r.cdnUrl),
    mimeType: typeof r.mimeType === 'string' ? r.mimeType : '',
    sizeBytes:
      typeof r.sizeBytes === 'number' && Number.isFinite(r.sizeBytes) ? Math.max(0, r.sizeBytes) : 0,
    width: typeof r.width === 'number' && r.width > 0 ? Math.round(r.width) : null,
    height: typeof r.height === 'number' && r.height > 0 ? Math.round(r.height) : null,
    sha256:
      typeof r.sha256 === 'string' && r.sha256.trim()
        ? r.sha256.trim().toLowerCase()
        : null,
    createdAt: toTimestamp(r.createdAt),
    updatedAt: toTimestamp(r.updatedAt),
  };
}

function mapStudioCleanupJob(raw: unknown): StudioCleanupJob {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawStatus = typeof r.status === 'string' ? r.status.trim() : '';
  return {
    id: String(r.id || ''),
    reason: typeof r.reason === 'string' ? r.reason : '',
    seriesId: typeof r.seriesId === 'string' ? r.seriesId : null,
    chapterId: typeof r.chapterId === 'string' ? r.chapterId : null,
    status: VALID_CLEANUP_STATUSES.has(rawStatus as StudioCleanupJobStatus)
      ? (rawStatus as StudioCleanupJobStatus)
      : 'pending',
    attempts: typeof r.attempts === 'number' ? Math.max(0, Math.floor(r.attempts)) : 0,
    maxAttempts: typeof r.maxAttempts === 'number' ? Math.max(1, Math.floor(r.maxAttempts)) : 8,
    lastError: typeof r.lastError === 'string' && r.lastError.trim() ? r.lastError.trim() : null,
    createdAt: toTimestamp(r.createdAt),
    updatedAt: toTimestamp(r.updatedAt),
    completedAt: toTimestamp(r.completedAt),
  };
}

async function readAdminJson<T>(
  path: string,
  options: RequestInit & { suppressSessionExpired?: boolean } = {}
): Promise<T> {
  const res = await apiFetch(path, options);
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg =
      data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (HTTP ${res.status}).`;
    const retryAfter =
      res.status === 429 ? parseRetryAfterSeconds(res.headers.get('Retry-After')) : null;
    throw new AdminCatalogApiError(msg, res.status, retryAfter);
  }
  return (data || {}) as T;
}

function isPlainRecord(raw: unknown): raw is Record<string, unknown> {
  return Boolean(raw) && typeof raw === 'object' && !Array.isArray(raw);
}

function hasNonEmptyText(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.trim().length > 0;
}

function hasNonNegativeFiniteNumber(raw: unknown): raw is number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0;
}

function isValidUploadedSeriesResponse(
  data: Record<string, unknown>,
  kind: 'cover' | 'banner'
): boolean {
  if (!isPlainRecord(data.series)) return false;
  if (!hasNonNegativeFiniteNumber(data.queuedDeletions)) return false;
  const s = data.series;
  const assetUrl = kind === 'cover' ? sanitizeUrl(s.coverUrl) : sanitizeUrl(s.bannerUrl);
  return hasNonEmptyText(s.id) && hasNonEmptyText(s.title) && Boolean(assetUrl);
}

function isValidUploadedChapterResponse(data: Record<string, unknown>): boolean {
  if (!isPlainRecord(data.chapter)) return false;
  if (!hasNonNegativeFiniteNumber(data.queuedDeletions)) return false;
  const c = data.chapter;
  return (
    hasNonEmptyText(c.id) &&
    hasNonEmptyText(c.seriesId) &&
    hasNonEmptyText(c.title) &&
    Boolean(sanitizeUrl(c.thumbnailUrl))
  );
}

function isValidUploadedPanelRecord(raw: unknown): boolean {
  if (!isPlainRecord(raw)) return false;
  return (
    hasNonEmptyText(raw.id) &&
    hasNonEmptyText(raw.chapterId) &&
    hasNonEmptyText(raw.seriesId) &&
    Boolean(sanitizeUrl(raw.cdnUrl)) &&
    typeof raw.panelOrder === 'number' &&
    Number.isFinite(raw.panelOrder) &&
    raw.panelOrder >= 1
  );
}

export interface UploadMediaOptions {
  method: 'POST' | 'PUT';
  path: string;
  file: File;
  fields?: Record<string, string | number>;
  signal?: AbortSignal;
  timeoutMs?: number;
  onProgress?: (percent: number) => void;
  suppressSessionExpired?: boolean;
  validateResponse?: (data: Record<string, unknown>) => boolean;
}

function resolveUploadTimeoutMs(raw?: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.floor(raw);
  }
  return DEFAULT_UPLOAD_TIMEOUT_MS;
}

/**
 * Sends a single multipart image upload via XMLHttpRequest to report real upload progress
 * while strictly reusing apiFetch's authenticated credentials, CSRF/security headers,
 * and 401 session-expiration handling.
 */
export function uploadMediaWithProgress<T = Record<string, unknown>>(
  options: UploadMediaOptions
): Promise<T> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(
        new AdminCatalogApiError('Upload cancelled.', 0, null, {
          code: 'aborted',
          completionUncertain: false,
        })
      );
      return;
    }

    const xhr = new XMLHttpRequest();
    const form = new FormData();
    form.append('file', options.file, options.file.name);
    if (options.fields) {
      for (const [key, val] of Object.entries(options.fields)) {
        form.append(key, String(val));
      }
    }

    let settled = false;

    const onAbort = () => {
      try {
        xhr.abort();
      } catch {
        // Ignore abort race
      }
    };

    const cleanup = () => {
      options.signal?.removeEventListener('abort', onAbort);
    };

    xhr.open(options.method, resolveApiUrl(options.path), true);
    xhr.withCredentials = true;
    xhr.timeout = resolveUploadTimeoutMs(options.timeoutMs);
    applyApiSecurityHeaders((name, value) => xhr.setRequestHeader(name, value));

    if (options.signal) {
      options.signal.addEventListener('abort', onAbort, { once: true });
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        const pct = Math.max(0, Math.min(100, Math.round((evt.loaded / evt.total) * 100)));
        options.onProgress?.(pct);
      }
    };

    xhr.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();
      handleApiUnauthorized(xhr.status, options.suppressSessionExpired);
      const rawText = typeof xhr.responseText === 'string' ? xhr.responseText.trim() : '';
      let parsed: Record<string, unknown> | null = null;
      if (rawText) {
        try {
          const decoded: unknown = JSON.parse(rawText);
          if (isPlainRecord(decoded)) {
            parsed = decoded;
          }
        } catch {
          parsed = null;
        }
      }

      if (xhr.status >= 200 && xhr.status < 300) {
        if (!parsed || parsed.success === false) {
          reject(
            new AdminCatalogApiError(
              'Server returned an invalid or empty upload confirmation. Check server status before retrying to prevent duplicates.',
              xhr.status,
              null,
              { code: 'invalid_response', completionUncertain: true }
            )
          );
          return;
        }
        if (options.validateResponse && !options.validateResponse(parsed)) {
          reject(
            new AdminCatalogApiError(
              'Server returned an incomplete upload confirmation. Check server status before retrying to prevent duplicates.',
              xhr.status,
              null,
              { code: 'invalid_response', completionUncertain: true }
            )
          );
          return;
        }
        options.onProgress?.(100);
        resolve(parsed as T);
        return;
      }

      const message =
        parsed && typeof parsed.error === 'string'
          ? parsed.error
          : `Upload failed (HTTP ${xhr.status}).`;
      const retryAfter =
        xhr.status === 429
          ? parseRetryAfterSeconds(xhr.getResponseHeader('Retry-After'))
          : null;
      const completionUncertain = UNCERTAIN_UPLOAD_HTTP_STATUSES.has(xhr.status);
      reject(
        new AdminCatalogApiError(message, xhr.status, retryAfter, {
          code: 'http',
          completionUncertain,
        })
      );
    };

    xhr.ontimeout = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new AdminCatalogApiError(
          'Upload timed out before confirmation. Check server status before retrying to prevent duplicates.',
          0,
          null,
          { code: 'timeout', completionUncertain: true }
        )
      );
    };

    xhr.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new AdminCatalogApiError(
          'Network error while uploading image. Check server status before retrying to prevent duplicates.',
          0,
          null,
          { code: 'network', completionUncertain: true }
        )
      );
    };

    xhr.onabort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new AdminCatalogApiError('Upload cancelled.', 0, null, {
          code: 'aborted',
          completionUncertain: true,
        })
      );
    };

    xhr.send(form);
  });
}

// ================= STUDIO ACCESS & CAPABILITIES =================

export async function fetchStudioStatus(
  opts: { suppressSessionExpired?: boolean } = {}
): Promise<StudioStatus> {
  const data = await readAdminJson<{
    authorized?: boolean;
    catalogReady?: boolean;
    storage?: Partial<StudioStorageCapabilities>;
  }>('/api/admin/studio/status', {
    method: 'GET',
    suppressSessionExpired: opts.suppressSessionExpired,
  });

  return {
    authorized: data.authorized === true,
    catalogReady: data.catalogReady === true,
    storage: {
      configured: data.storage?.configured === true,
      uploadMode:
        typeof data.storage?.uploadMode === 'string' ? data.storage.uploadMode : 'server_proxy',
      maxFileBytes:
        typeof data.storage?.maxFileBytes === 'number' && data.storage.maxFileBytes > 0
          ? data.storage.maxFileBytes
          : DEFAULT_MAX_UPLOAD_BYTES,
      allowedMimeTypes: Array.isArray(data.storage?.allowedMimeTypes)
        ? data.storage!.allowedMimeTypes.filter((x): x is string => typeof x === 'string')
        : DEFAULT_ALLOWED_IMAGE_TYPES,
    },
  };
}

// ================= SERIES OPERATIONS =================

export async function listStudioSeries(params: { q?: string; limit?: number } = {}): Promise<StudioSeries[]> {
  const sp = new URLSearchParams();
  if (params.q?.trim()) sp.set('q', params.q.trim().slice(0, 120));
  sp.set('limit', String(params.limit ?? 200));
  const data = await readAdminJson<{ series?: unknown[] }>(`/api/admin/webtoons?${sp.toString()}`);
  return Array.isArray(data.series) ? data.series.map(mapStudioSeries) : [];
}

export async function getStudioSeries(seriesId: string): Promise<StudioSeries> {
  const data = await readAdminJson<{ series?: unknown }>(
    `/api/admin/webtoons/${encodeURIComponent(seriesId)}`
  );
  return mapStudioSeries(data.series);
}

export async function createStudioSeries(input: CreateStudioSeriesInput): Promise<StudioSeries> {
  const data = await readAdminJson<{ series?: unknown }>('/api/admin/webtoons', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const created = mapStudioSeries(data.series);
  invalidateWebtoonCatalogCache(created.id);
  return created;
}

export async function updateStudioSeries(
  seriesId: string,
  input: UpdateStudioSeriesInput
): Promise<StudioSeries> {
  const data = await readAdminJson<{ series?: unknown }>(
    `/api/admin/webtoons/${encodeURIComponent(seriesId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }
  );
  const updated = mapStudioSeries(data.series);
  invalidateWebtoonCatalogCache(seriesId);
  return updated;
}

export async function publishStudioSeries(seriesId: string): Promise<StudioSeries> {
  const data = await readAdminJson<{ series?: unknown }>(
    `/api/admin/webtoons/${encodeURIComponent(seriesId)}/publish`,
    { method: 'POST' }
  );
  invalidateWebtoonCatalogCache(seriesId);
  return mapStudioSeries(data.series);
}

export async function unpublishStudioSeries(seriesId: string): Promise<StudioSeries> {
  const data = await readAdminJson<{ series?: unknown }>(
    `/api/admin/webtoons/${encodeURIComponent(seriesId)}/unpublish`,
    { method: 'POST' }
  );
  invalidateWebtoonCatalogCache(seriesId);
  return mapStudioSeries(data.series);
}

export async function archiveStudioSeries(seriesId: string): Promise<StudioSeries> {
  const data = await readAdminJson<{ series?: unknown }>(
    `/api/admin/webtoons/${encodeURIComponent(seriesId)}/archive`,
    { method: 'POST' }
  );
  invalidateWebtoonCatalogCache(seriesId);
  return mapStudioSeries(data.series);
}

export async function deleteStudioSeries(
  seriesId: string
): Promise<{ deleted: boolean; queuedDeletions: number }> {
  const data = await readAdminJson<{ deleted?: boolean; queuedDeletions?: number }>(
    `/api/admin/webtoons/${encodeURIComponent(seriesId)}`,
    { method: 'DELETE' }
  );
  invalidateWebtoonCatalogCache(seriesId);
  return {
    deleted: data.deleted === true,
    queuedDeletions: typeof data.queuedDeletions === 'number' ? data.queuedDeletions : 0,
  };
}

export async function uploadStudioSeriesArtwork(
  seriesId: string,
  kind: 'cover' | 'banner',
  file: File,
  opts: { onProgress?: (pct: number) => void; signal?: AbortSignal; timeoutMs?: number } = {}
): Promise<{ series: StudioSeries; queuedDeletions: number }> {
  const data = await uploadMediaWithProgress<{ series: unknown; queuedDeletions: number }>({
    method: 'PUT',
    path: `/api/admin/webtoons/${encodeURIComponent(seriesId)}/${kind}`,
    file,
    onProgress: opts.onProgress,
    signal: opts.signal,
    timeoutMs: opts.timeoutMs,
    validateResponse: (payload) => isValidUploadedSeriesResponse(payload, kind),
  });
  invalidateWebtoonCatalogCache(seriesId);
  return {
    series: mapStudioSeries(data.series),
    queuedDeletions: data.queuedDeletions,
  };
}

export async function clearStudioSeriesBanner(
  seriesId: string
): Promise<{ series: StudioSeries; queuedDeletions: number }> {
  const data = await readAdminJson<{ series?: unknown; queuedDeletions?: number }>(
    `/api/admin/webtoons/${encodeURIComponent(seriesId)}/banner`,
    { method: 'DELETE' }
  );
  invalidateWebtoonCatalogCache(seriesId);
  return {
    series: mapStudioSeries(data.series),
    queuedDeletions: typeof data.queuedDeletions === 'number' ? data.queuedDeletions : 0,
  };
}

// ================= CHAPTER OPERATIONS =================

export async function listStudioChapters(seriesId: string): Promise<StudioChapter[]> {
  const data = await readAdminJson<{ chapters?: unknown[] }>(
    `/api/admin/webtoons/${encodeURIComponent(seriesId)}/chapters`
  );
  return Array.isArray(data.chapters) ? data.chapters.map(mapStudioChapter) : [];
}

export async function getStudioChapter(seriesId: string, chapterId: string): Promise<StudioChapter> {
  const data = await readAdminJson<{ chapter?: unknown }>(
    `/api/admin/webtoons/${encodeURIComponent(seriesId)}/chapters/${encodeURIComponent(chapterId)}`
  );
  return mapStudioChapter(data.chapter);
}

export async function createStudioChapter(
  seriesId: string,
  input: CreateStudioChapterInput
): Promise<StudioChapter> {
  const data = await readAdminJson<{ chapter?: unknown }>(
    `/api/admin/webtoons/${encodeURIComponent(seriesId)}/chapters`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }
  );
  invalidateWebtoonCatalogCache(seriesId);
  return mapStudioChapter(data.chapter);
}

export async function updateStudioChapter(
  seriesId: string,
  chapterId: string,
  input: UpdateStudioChapterInput
): Promise<StudioChapter> {
  const data = await readAdminJson<{ chapter?: unknown }>(
    `/api/admin/webtoons/${encodeURIComponent(seriesId)}/chapters/${encodeURIComponent(chapterId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }
  );
  invalidateWebtoonCatalogCache(seriesId);
  return mapStudioChapter(data.chapter);
}

export async function publishStudioChapter(
  seriesId: string,
  chapterId: string
): Promise<StudioChapter> {
  const data = await readAdminJson<{ chapter?: unknown }>(
    `/api/admin/webtoons/${encodeURIComponent(seriesId)}/chapters/${encodeURIComponent(chapterId)}/publish`,
    { method: 'POST' }
  );
  invalidateWebtoonCatalogCache(seriesId);
  return mapStudioChapter(data.chapter);
}

export async function unpublishStudioChapter(
  seriesId: string,
  chapterId: string
): Promise<StudioChapter> {
  const data = await readAdminJson<{ chapter?: unknown }>(
    `/api/admin/webtoons/${encodeURIComponent(seriesId)}/chapters/${encodeURIComponent(chapterId)}/unpublish`,
    { method: 'POST' }
  );
  invalidateWebtoonCatalogCache(seriesId);
  return mapStudioChapter(data.chapter);
}

export async function deleteStudioChapter(
  seriesId: string,
  chapterId: string
): Promise<{ deleted: boolean; queuedDeletions: number }> {
  const data = await readAdminJson<{ deleted?: boolean; queuedDeletions?: number }>(
    `/api/admin/webtoons/${encodeURIComponent(seriesId)}/chapters/${encodeURIComponent(chapterId)}`,
    { method: 'DELETE' }
  );
  invalidateWebtoonCatalogCache(seriesId);
  return {
    deleted: data.deleted === true,
    queuedDeletions: typeof data.queuedDeletions === 'number' ? data.queuedDeletions : 0,
  };
}

export async function uploadStudioChapterThumbnail(
  seriesId: string,
  chapterId: string,
  file: File,
  opts: { onProgress?: (pct: number) => void; signal?: AbortSignal; timeoutMs?: number } = {}
): Promise<{ chapter: StudioChapter; queuedDeletions: number }> {
  const data = await uploadMediaWithProgress<{ chapter: unknown; queuedDeletions: number }>({
    method: 'PUT',
    path: `/api/admin/webtoons/${encodeURIComponent(seriesId)}/chapters/${encodeURIComponent(chapterId)}/thumbnail`,
    file,
    onProgress: opts.onProgress,
    signal: opts.signal,
    timeoutMs: opts.timeoutMs,
    validateResponse: isValidUploadedChapterResponse,
  });
  invalidateWebtoonCatalogCache(seriesId);
  return {
    chapter: mapStudioChapter(data.chapter),
    queuedDeletions: data.queuedDeletions,
  };
}

export async function clearStudioChapterThumbnail(
  seriesId: string,
  chapterId: string
): Promise<{ chapter: StudioChapter; queuedDeletions: number }> {
  const data = await readAdminJson<{ chapter?: unknown; queuedDeletions?: number }>(
    `/api/admin/webtoons/${encodeURIComponent(seriesId)}/chapters/${encodeURIComponent(chapterId)}/thumbnail`,
    { method: 'DELETE' }
  );
  invalidateWebtoonCatalogCache(seriesId);
  return {
    chapter: mapStudioChapter(data.chapter),
    queuedDeletions: typeof data.queuedDeletions === 'number' ? data.queuedDeletions : 0,
  };
}

// ================= PANEL OPERATIONS =================

export async function listStudioPanels(seriesId: string, chapterId: string): Promise<StudioPanel[]> {
  const data = await readAdminJson<{ panels?: unknown[] }>(
    `/api/admin/webtoons/${encodeURIComponent(seriesId)}/chapters/${encodeURIComponent(chapterId)}/panels`
  );
  return Array.isArray(data.panels) ? data.panels.map(mapStudioPanel) : [];
}

export async function uploadStudioPanel(
  seriesId: string,
  chapterId: string,
  file: File,
  panelOrder: number,
  opts: { onProgress?: (pct: number) => void; signal?: AbortSignal; timeoutMs?: number } = {}
): Promise<StudioPanel> {
  const data = await uploadMediaWithProgress<{ panel: unknown }>({
    method: 'POST',
    path: `/api/admin/webtoons/${encodeURIComponent(seriesId)}/chapters/${encodeURIComponent(chapterId)}/panels`,
    file,
    fields: { panelOrder },
    onProgress: opts.onProgress,
    signal: opts.signal,
    timeoutMs: opts.timeoutMs,
    validateResponse: (payload) => isValidUploadedPanelRecord(payload.panel),
  });
  invalidateWebtoonCatalogCache(seriesId);
  return mapStudioPanel(data.panel);
}

export async function replaceStudioPanel(
  seriesId: string,
  chapterId: string,
  panelId: string,
  file: File,
  opts: { onProgress?: (pct: number) => void; signal?: AbortSignal; timeoutMs?: number } = {}
): Promise<{ panel: StudioPanel; queuedDeletions: number }> {
  const data = await uploadMediaWithProgress<{ panel: unknown; queuedDeletions: number }>({
    method: 'PUT',
    path: `/api/admin/webtoons/${encodeURIComponent(seriesId)}/chapters/${encodeURIComponent(chapterId)}/panels/${encodeURIComponent(panelId)}`,
    file,
    onProgress: opts.onProgress,
    signal: opts.signal,
    timeoutMs: opts.timeoutMs,
    validateResponse: (payload) =>
      isValidUploadedPanelRecord(payload.panel) &&
      hasNonNegativeFiniteNumber(payload.queuedDeletions),
  });
  invalidateWebtoonCatalogCache(seriesId);
  return {
    panel: mapStudioPanel(data.panel),
    queuedDeletions: data.queuedDeletions,
  };
}

export async function reorderStudioPanels(
  seriesId: string,
  chapterId: string,
  orderedPanelIds: string[]
): Promise<StudioPanel[]> {
  const data = await readAdminJson<{ panels?: unknown[] }>(
    `/api/admin/webtoons/${encodeURIComponent(seriesId)}/chapters/${encodeURIComponent(chapterId)}/panels/order`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderedPanelIds }),
    }
  );
  invalidateWebtoonCatalogCache(seriesId);
  return Array.isArray(data.panels) ? data.panels.map(mapStudioPanel) : [];
}

export async function deleteStudioPanel(
  seriesId: string,
  chapterId: string,
  panelId: string
): Promise<{ deleted: boolean; panels: StudioPanel[]; queuedDeletions: number }> {
  const data = await readAdminJson<{
    deleted?: boolean;
    panels?: unknown[];
    queuedDeletions?: number;
  }>(
    `/api/admin/webtoons/${encodeURIComponent(seriesId)}/chapters/${encodeURIComponent(chapterId)}/panels/${encodeURIComponent(panelId)}`,
    { method: 'DELETE' }
  );
  invalidateWebtoonCatalogCache(seriesId);
  return {
    deleted: data.deleted === true,
    panels: Array.isArray(data.panels) ? data.panels.map(mapStudioPanel) : [],
    queuedDeletions: typeof data.queuedDeletions === 'number' ? data.queuedDeletions : 0,
  };
}

// ================= MEDIA CLEANUP QUEUE =================

export async function listStudioCleanupJobs(
  status?: StudioCleanupJobStatus,
  limit = 50
): Promise<StudioCleanupJob[]> {
  const sp = new URLSearchParams();
  if (status) sp.set('status', status);
  sp.set('limit', String(limit));
  const data = await readAdminJson<{ jobs?: unknown[] }>(
    `/api/admin/media/deletion-outbox?${sp.toString()}`
  );
  return Array.isArray(data.jobs) ? data.jobs.map(mapStudioCleanupJob) : [];
}

export async function retryStudioCleanupJob(jobId: string): Promise<StudioCleanupJob> {
  const data = await readAdminJson<{ job?: unknown }>(
    `/api/admin/media/deletion-outbox/${encodeURIComponent(jobId)}/retry`,
    { method: 'POST' }
  );
  return mapStudioCleanupJob(data.job);
}
