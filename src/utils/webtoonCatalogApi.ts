import { resolveApiUrl } from './socialSync';
import type { WebtoonEpisode, WebtoonItem } from '../data/webtoonData';

export type CatalogDayOfWeek = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';
export type CatalogPlacement = 'featured' | 'trending' | 'new_release' | 'recommended' | 'standard';

export interface CatalogSeries {
  id: string;
  title: string;
  authorName: string;
  genre: string;
  subGenres: string[];
  summary: string;
  coverUrl: string;
  bannerUrl: string;
  dayOfWeek: CatalogDayOfWeek | null;
  placement: CatalogPlacement;
  rankOrder: number | null;
  publishedAt: number | null;
  publishedEpisodeCount: number;
}

export interface CatalogChapter {
  id: string;
  seriesId: string;
  episodeNumber: number;
  title: string;
  thumbnailUrl: string;
  isFree: boolean;
  publishedAt: number | null;
  panelCount: number;
}

export interface CatalogPanel {
  id: string;
  chapterId: string;
  seriesId: string;
  panelOrder: number;
  cdnUrl: string;
  mimeType: string;
  width: number | null;
  height: number | null;
}

export interface ListCatalogSeriesParams {
  placement?: CatalogPlacement;
  genre?: string;
  dayOfWeek?: CatalogDayOfWeek;
  q?: string;
  limit?: number;
  forceRefresh?: boolean;
}

export type CatalogApiErrorReason =
  | 'timeout'
  | 'aborted'
  | 'network'
  | 'http'
  | 'invalid_payload';

export class CatalogApiError extends Error {
  status: number;
  isOffline: boolean;
  reason: CatalogApiErrorReason;
  isTimeout: boolean;
  isAborted: boolean;
  constructor(
    message: string,
    status: number,
    isOffline = false,
    reason?: CatalogApiErrorReason
  ) {
    super(message);
    this.name = 'CatalogApiError';
    this.status = status;
    this.isOffline = isOffline;
    const resolvedReason: CatalogApiErrorReason =
      reason ??
      (isOffline
        ? 'network'
        : status === 502
          ? 'invalid_payload'
          : status > 0
            ? 'http'
            : 'network');
    this.reason = resolvedReason;
    this.isTimeout = resolvedReason === 'timeout';
    this.isAborted = resolvedReason === 'aborted';
  }
}

const VALID_DAYS = new Set<CatalogDayOfWeek>(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']);
const VALID_PLACEMENTS = new Set<CatalogPlacement>([
  'featured',
  'trending',
  'new_release',
  'recommended',
  'standard',
]);
const SLUG_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;

export const CATALOG_LIST_CACHE_TTL_MS = 60_000;
export const CATALOG_SERIES_CACHE_TTL_MS = 60_000;
export const CATALOG_CHAPTERS_CACHE_TTL_MS = 60_000;
export const CATALOG_PANELS_CACHE_TTL_MS = 5 * 60_000;
// Generous timeout to accommodate Render Free cold starts (~30-60s) and DB wake-up.
export const CATALOG_REQUEST_TIMEOUT_MS = 75_000;

const CATALOG_LIST_CACHE_MAX = 30;
const CATALOG_SERIES_CACHE_MAX = 100;
const CATALOG_CHAPTERS_CACHE_MAX = 50;
const CATALOG_PANELS_CACHE_MAX = 12;

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const listCache = new Map<string, CacheEntry<CatalogSeries[]>>();
const seriesCache = new Map<string, CacheEntry<CatalogSeries>>();
const chaptersCache = new Map<string, CacheEntry<CatalogChapter[]>>();
const panelsCache = new Map<string, CacheEntry<CatalogPanel[]>>();

const inFlightLists = new Map<string, Promise<CatalogSeries[]>>();
const inFlightSeries = new Map<string, Promise<CatalogSeries>>();
const inFlightChapters = new Map<string, Promise<CatalogChapter[]>>();
const inFlightPanels = new Map<string, Promise<CatalogPanel[]>>();

// Subscribers notified whenever live series records are added/refreshed/evicted
const catalogListeners = new Set<() => void>();
let catalogVersion = 0;

function emitCatalogUpdate(): void {
  catalogVersion += 1;
  catalogListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Never let one subscriber break cache updates
    }
  });
}

export function subscribeWebtoonCatalogUpdates(listener: () => void): () => void {
  catalogListeners.add(listener);
  return () => {
    catalogListeners.delete(listener);
  };
}

export function getWebtoonCatalogVersion(): number {
  return catalogVersion;
}

let customFetchImpl: typeof fetch | null = null;
let customNowFn: (() => number) | null = null;
let customTimeoutMs: number | null = null;

function nowMs(): number {
  return customNowFn ? customNowFn() : Date.now();
}

function resolveCatalogTimeoutMs(override?: number): number {
  if (typeof override === 'number' && Number.isFinite(override) && override > 0) {
    return Math.floor(override);
  }
  if (typeof customTimeoutMs === 'number' && Number.isFinite(customTimeoutMs) && customTimeoutMs > 0) {
    return Math.floor(customTimeoutMs);
  }
  return CATALOG_REQUEST_TIMEOUT_MS;
}

export function configureCatalogClientForTests(opts: {
  fetchImpl?: typeof fetch | null;
  now?: (() => number) | null;
  timeoutMs?: number | null;
}): void {
  if ('fetchImpl' in opts) customFetchImpl = opts.fetchImpl ?? null;
  if ('now' in opts) customNowFn = opts.now ?? null;
  if ('timeoutMs' in opts) customTimeoutMs = opts.timeoutMs ?? null;
}

export function resetWebtoonCatalogCache(): void {
  listCache.clear();
  seriesCache.clear();
  chaptersCache.clear();
  panelsCache.clear();
  inFlightLists.clear();
  inFlightSeries.clear();
  inFlightChapters.clear();
  inFlightPanels.clear();
  emitCatalogUpdate();
}

export function invalidateWebtoonCatalogCache(seriesId?: string): void {
  if (!seriesId) {
    listCache.clear();
    seriesCache.clear();
    chaptersCache.clear();
    panelsCache.clear();
    emitCatalogUpdate();
    return;
  }
  const cleanId = seriesId.trim();
  listCache.clear();
  seriesCache.delete(cleanId);
  chaptersCache.delete(cleanId);
  const panelPrefix = `${cleanId}:`;
  for (const key of panelsCache.keys()) {
    if (key.startsWith(panelPrefix)) {
      panelsCache.delete(key);
    }
  }
  emitCatalogUpdate();
}

function getBounded<T>(cache: Map<string, CacheEntry<T>>, key: string, allowStale = false): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (!allowStale && entry.expiresAt <= nowMs()) {
    cache.delete(key);
    return null;
  }
  // Refresh insertion order (LRU)
  cache.delete(key);
  cache.set(key, entry);
  return entry.data;
}

function setBounded<T>(
  cache: Map<string, CacheEntry<T>>,
  key: string,
  data: T,
  ttlMs: number,
  maxEntries: number
): void {
  cache.delete(key);
  cache.set(key, { data, expiresAt: nowMs() + ttlMs });
  while (cache.size > maxEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

export function isValidCatalogSlugId(raw: unknown): raw is string {
  return typeof raw === 'string' && SLUG_ID_RE.test(raw.trim());
}

function sanitizeAssetUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
  } catch {
    return '';
  }
  return '';
}

function parseNullableNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function parseNonNegativeInt(raw: unknown, fallback = 0): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.floor(num);
}

export function parseCatalogSeriesDto(raw: unknown): CatalogSeries | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  const title = typeof r.title === 'string' ? r.title.trim() : '';
  if (!isValidCatalogSlugId(id) || !title) return null;

  const rawDay = typeof r.dayOfWeek === 'string' ? r.dayOfWeek.trim().toUpperCase() : '';
  const dayOfWeek = VALID_DAYS.has(rawDay as CatalogDayOfWeek)
    ? (rawDay as CatalogDayOfWeek)
    : null;

  const rawPlacement = typeof r.placement === 'string' ? r.placement.trim() : '';
  const placement: CatalogPlacement = VALID_PLACEMENTS.has(rawPlacement as CatalogPlacement)
    ? (rawPlacement as CatalogPlacement)
    : 'standard';

  const subGenres = Array.isArray(r.subGenres)
    ? r.subGenres
        .filter((s): s is string => typeof s === 'string')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  return {
    id,
    title,
    authorName: typeof r.authorName === 'string' ? r.authorName.trim() : '',
    genre: typeof r.genre === 'string' ? r.genre.trim() : '',
    subGenres,
    summary: typeof r.summary === 'string' ? r.summary : '',
    coverUrl: sanitizeAssetUrl(r.coverUrl),
    bannerUrl: sanitizeAssetUrl(r.bannerUrl),
    dayOfWeek,
    placement,
    rankOrder: parseNullableNumber(r.rankOrder),
    publishedAt: parseNullableNumber(r.publishedAt),
    publishedEpisodeCount: parseNonNegativeInt(r.publishedEpisodeCount, 0),
  };
}

export function parseCatalogChapterDto(raw: unknown): CatalogChapter | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  const seriesId = typeof r.seriesId === 'string' ? r.seriesId.trim() : '';
  const title = typeof r.title === 'string' ? r.title.trim() : '';
  if (!isValidCatalogSlugId(id) || !isValidCatalogSlugId(seriesId) || !title) return null;

  return {
    id,
    seriesId,
    episodeNumber: parseNonNegativeInt(r.episodeNumber, 1),
    title,
    thumbnailUrl: sanitizeAssetUrl(r.thumbnailUrl),
    isFree: r.isFree !== false,
    publishedAt: parseNullableNumber(r.publishedAt),
    panelCount: parseNonNegativeInt(r.panelCount, 0),
  };
}

export function parseCatalogPanelDto(raw: unknown): CatalogPanel | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' ? r.id.trim() : '';
  const chapterId = typeof r.chapterId === 'string' ? r.chapterId.trim() : '';
  const seriesId = typeof r.seriesId === 'string' ? r.seriesId.trim() : '';
  const cdnUrl = sanitizeAssetUrl(r.cdnUrl);
  if (!isValidCatalogSlugId(id) || !isValidCatalogSlugId(chapterId) || !isValidCatalogSlugId(seriesId) || !cdnUrl) return null;

  const rawWidth = parseNullableNumber(r.width);
  const rawHeight = parseNullableNumber(r.height);

  return {
    id,
    chapterId,
    seriesId,
    panelOrder: parseNonNegativeInt(r.panelOrder, 0),
    cdnUrl,
    mimeType: typeof r.mimeType === 'string' ? r.mimeType : '',
    width: rawWidth && rawWidth > 0 ? Math.round(rawWidth) : null,
    height: rawHeight && rawHeight > 0 ? Math.round(rawHeight) : null,
  };
}

function buildListCacheKey(params: ListCatalogSeriesParams): string {
  const sp = new URLSearchParams();
  if (params.placement && VALID_PLACEMENTS.has(params.placement)) {
    sp.set('placement', params.placement);
  }
  if (params.genre?.trim()) {
    sp.set('genre', params.genre.trim().toLowerCase());
  }
  if (params.dayOfWeek && VALID_DAYS.has(params.dayOfWeek)) {
    sp.set('dayOfWeek', params.dayOfWeek);
  }
  if (params.q?.trim()) {
    sp.set('q', params.q.trim().slice(0, 120));
  }
  const limit = Number.isFinite(params.limit)
    ? Math.max(1, Math.min(100, Math.floor(params.limit as number)))
    : 100;
  sp.set('limit', String(limit));
  return sp.toString();
}

function buildListRequestPath(params: ListCatalogSeriesParams): string {
  const sp = new URLSearchParams();
  if (params.placement && VALID_PLACEMENTS.has(params.placement)) {
    sp.set('placement', params.placement);
  }
  if (params.genre?.trim()) {
    sp.set('genre', params.genre.trim().slice(0, 60));
  }
  if (params.dayOfWeek && VALID_DAYS.has(params.dayOfWeek)) {
    sp.set('dayOfWeek', params.dayOfWeek);
  }
  if (params.q?.trim()) {
    sp.set('q', params.q.trim().slice(0, 120));
  }
  const limit = Number.isFinite(params.limit)
    ? Math.max(1, Math.min(100, Math.floor(params.limit as number)))
    : 100;
  sp.set('limit', String(limit));
  return `/api/webtoons?${sp.toString()}`;
}

function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: unknown }).name === 'AbortError'
  );
}

async function fetchPublicJson(
  path: string,
  opts: { timeoutMs?: number; signal?: AbortSignal } = {}
): Promise<any> {
  if (opts.signal?.aborted) {
    throw new CatalogApiError('Catalog request was cancelled.', 0, false, 'aborted');
  }

  const doFetch = customFetchImpl ?? fetch;
  const timeoutMs = resolveCatalogTimeoutMs(opts.timeoutMs);
  const controller = new AbortController();
  let timedOut = false;
  let callerAborted = false;

  const onCallerAbort = () => {
    callerAborted = true;
    controller.abort();
  };

  if (opts.signal) {
    opts.signal.addEventListener('abort', onCallerAbort, { once: true });
  }

  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let res: Response;
  let data: any = null;
  try {
    try {
      res = await doFetch(resolveApiUrl(path), {
        method: 'GET',
        credentials: 'omit',
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
        },
      });
    } catch (err) {
      if (timedOut) {
        throw new CatalogApiError(
          'Request timed out while waiting for the catalog service. Please try again.',
          0,
          false,
          'timeout'
        );
      }
      if (callerAborted || opts.signal?.aborted || isAbortError(err)) {
        throw new CatalogApiError('Catalog request was cancelled.', 0, false, 'aborted');
      }
      const offline =
        typeof navigator !== 'undefined' && navigator.onLine === false;
      throw new CatalogApiError(
        err instanceof Error ? err.message : 'Network error loading webtoon catalog.',
        0,
        offline || true,
        'network'
      );
    }

    try {
      data = await res.json();
    } catch (err) {
      if (timedOut) {
        throw new CatalogApiError(
          'Request timed out while waiting for the catalog service. Please try again.',
          0,
          false,
          'timeout'
        );
      }
      if (callerAborted || opts.signal?.aborted || isAbortError(err)) {
        throw new CatalogApiError('Catalog request was cancelled.', 0, false, 'aborted');
      }
      data = null;
    }
  } finally {
    clearTimeout(timeoutId);
    if (opts.signal) {
      opts.signal.removeEventListener('abort', onCallerAbort);
    }
  }

  if (!res.ok) {
    const message =
      (data && typeof data.error === 'string' && data.error.trim()) ||
      `Catalog request failed (${res.status}).`;
    throw new CatalogApiError(message, res.status, false, 'http');
  }

  if (!data || typeof data !== 'object') {
    throw new CatalogApiError('Invalid catalog response payload.', 502, false, 'invalid_payload');
  }

  return data;
}

export function getCachedCatalogSeriesList(
  params: ListCatalogSeriesParams = {},
  allowStale = false
): CatalogSeries[] | null {
  return getBounded(listCache, buildListCacheKey(params), allowStale);
}

export function getCachedCatalogSeriesById(
  seriesId: string,
  allowStale = false
): CatalogSeries | null {
  const cleanId = seriesId.trim();
  if (!cleanId) return null;
  return getBounded(seriesCache, cleanId, allowStale);
}

export function getCachedAllKnownCatalogSeries(): CatalogSeries[] {
  const seen = new Set<string>();
  const out: CatalogSeries[] = [];
  for (const entry of seriesCache.values()) {
    if (!seen.has(entry.data.id)) {
      seen.add(entry.data.id);
      out.push(entry.data);
    }
  }
  return out;
}

export function getCachedSeriesChapters(
  seriesId: string,
  allowStale = false
): CatalogChapter[] | null {
  const cleanId = seriesId.trim();
  if (!cleanId) return null;
  return getBounded(chaptersCache, cleanId, allowStale);
}

export function getCachedChapterPanels(
  seriesId: string,
  chapterId: string,
  allowStale = false
): CatalogPanel[] | null {
  const cleanSeriesId = seriesId.trim();
  const cleanChapterId = chapterId.trim();
  if (!cleanSeriesId || !cleanChapterId) return null;
  return getBounded(panelsCache, `${cleanSeriesId}:${cleanChapterId}`, allowStale);
}

/**
 * Fetches published webtoon series. Shared in-flight requests are NEVER cancelled
 * when an individual component unmounts; callers guard state updates themselves.
 */
export function fetchCatalogSeriesList(
  params: ListCatalogSeriesParams = {}
): Promise<CatalogSeries[]> {
  const key = buildListCacheKey(params);
  if (!params.forceRefresh) {
    const cached = getBounded(listCache, key, false);
    if (cached) return Promise.resolve(cached);
  }

  const existing = inFlightLists.get(key);
  if (existing) return existing;

  const request = (async () => {
    const data = await fetchPublicJson(buildListRequestPath(params));
    if (!Array.isArray(data.series)) {
      throw new CatalogApiError('Invalid series list response.', 502);
    }
    const parsed = data.series
      .map(parseCatalogSeriesDto)
      .filter((s: CatalogSeries | null): s is CatalogSeries => s !== null);

    setBounded(listCache, key, parsed, CATALOG_LIST_CACHE_TTL_MS, CATALOG_LIST_CACHE_MAX);
    for (const s of parsed) {
      setBounded(seriesCache, s.id, s, CATALOG_SERIES_CACHE_TTL_MS, CATALOG_SERIES_CACHE_MAX);
    }
    emitCatalogUpdate();
    return parsed;
  })();

  inFlightLists.set(key, request);
  request.finally(() => {
    if (inFlightLists.get(key) === request) {
      inFlightLists.delete(key);
    }
  }).catch(() => {});

  return request;
}

export function fetchCatalogSeriesById(
  seriesId: string,
  opts: { forceRefresh?: boolean } = {}
): Promise<CatalogSeries> {
  const cleanId = seriesId.trim();
  if (!isValidCatalogSlugId(cleanId)) {
    return Promise.reject(new CatalogApiError('Webtoon series not found.', 404));
  }

  if (!opts.forceRefresh) {
    const cached = getBounded(seriesCache, cleanId, false);
    if (cached) return Promise.resolve(cached);
  }

  const existing = inFlightSeries.get(cleanId);
  if (existing) return existing;

  const request = (async () => {
    try {
      const data = await fetchPublicJson(`/api/webtoons/${encodeURIComponent(cleanId)}`);
      const parsed = parseCatalogSeriesDto(data.series);
      if (!parsed) {
        throw new CatalogApiError('Invalid series response.', 502);
      }
      setBounded(seriesCache, cleanId, parsed, CATALOG_SERIES_CACHE_TTL_MS, CATALOG_SERIES_CACHE_MAX);
      emitCatalogUpdate();
      return parsed;
    } catch (err) {
      if (err instanceof CatalogApiError && err.status === 404) {
        seriesCache.delete(cleanId);
        chaptersCache.delete(cleanId);
        emitCatalogUpdate();
      }
      throw err;
    }
  })();

  inFlightSeries.set(cleanId, request);
  request.finally(() => {
    if (inFlightSeries.get(cleanId) === request) {
      inFlightSeries.delete(cleanId);
    }
  }).catch(() => {});

  return request;
}

export function fetchCatalogChapters(
  seriesId: string,
  opts: { forceRefresh?: boolean } = {}
): Promise<CatalogChapter[]> {
  const cleanId = seriesId.trim();
  if (!isValidCatalogSlugId(cleanId)) {
    return Promise.reject(new CatalogApiError('Webtoon series not found.', 404));
  }

  if (!opts.forceRefresh) {
    const cached = getBounded(chaptersCache, cleanId, false);
    if (cached) return Promise.resolve(cached);
  }

  const existing = inFlightChapters.get(cleanId);
  if (existing) return existing;

  const request = (async () => {
    try {
      const data = await fetchPublicJson(`/api/webtoons/${encodeURIComponent(cleanId)}/chapters`);
      if (!Array.isArray(data.chapters)) {
        throw new CatalogApiError('Invalid chapter list response.', 502);
      }
      const parsed = data.chapters
        .map(parseCatalogChapterDto)
        .filter((c: CatalogChapter | null): c is CatalogChapter => c !== null)
        .sort((a: CatalogChapter, b: CatalogChapter) => a.episodeNumber - b.episodeNumber);

      setBounded(
        chaptersCache,
        cleanId,
        parsed,
        CATALOG_CHAPTERS_CACHE_TTL_MS,
        CATALOG_CHAPTERS_CACHE_MAX
      );
      return parsed;
    } catch (err) {
      if (err instanceof CatalogApiError && err.status === 404) {
        chaptersCache.delete(cleanId);
        seriesCache.delete(cleanId);
        emitCatalogUpdate();
      }
      throw err;
    }
  })();

  inFlightChapters.set(cleanId, request);
  request.finally(() => {
    if (inFlightChapters.get(cleanId) === request) {
      inFlightChapters.delete(cleanId);
    }
  }).catch(() => {});

  return request;
}

export function fetchCatalogChapterById(
  seriesId: string,
  chapterId: string,
  opts: { signal?: AbortSignal; timeoutMs?: number } = {}
): Promise<CatalogChapter> {
  const cleanSeriesId = seriesId.trim();
  const cleanChapterId = chapterId.trim();
  if (!isValidCatalogSlugId(cleanSeriesId) || !isValidCatalogSlugId(cleanChapterId)) {
    return Promise.reject(new CatalogApiError('Chapter not found.', 404, false, 'http'));
  }

  const cachedChapters = getBounded(chaptersCache, cleanSeriesId, false);
  const found = cachedChapters?.find((c) => c.id === cleanChapterId);
  if (found) return Promise.resolve(found);

  return fetchPublicJson(
    `/api/webtoons/${encodeURIComponent(cleanSeriesId)}/chapters/${encodeURIComponent(cleanChapterId)}`,
    opts
  ).then((data) => {
    const parsed = parseCatalogChapterDto(data.chapter);
    if (!parsed) throw new CatalogApiError('Invalid chapter response.', 502, false, 'invalid_payload');
    return parsed;
  });
}

export function fetchCatalogChapterPanels(
  seriesId: string,
  chapterId: string,
  opts: { forceRefresh?: boolean } = {}
): Promise<CatalogPanel[]> {
  const cleanSeriesId = seriesId.trim();
  const cleanChapterId = chapterId.trim();
  if (!isValidCatalogSlugId(cleanSeriesId) || !isValidCatalogSlugId(cleanChapterId)) {
    return Promise.reject(new CatalogApiError('Chapter not found.', 404));
  }

  const key = `${cleanSeriesId}:${cleanChapterId}`;
  if (!opts.forceRefresh) {
    const cached = getBounded(panelsCache, key, false);
    if (cached) return Promise.resolve(cached);
  }

  const existing = inFlightPanels.get(key);
  if (existing) return existing;

  const request = (async () => {
    try {
      const data = await fetchPublicJson(
        `/api/webtoons/${encodeURIComponent(cleanSeriesId)}/chapters/${encodeURIComponent(cleanChapterId)}/panels`
      );
      if (!Array.isArray(data.panels)) {
        throw new CatalogApiError('Invalid panels response.', 502);
      }
      const parsed = data.panels
        .map(parseCatalogPanelDto)
        .filter((p: CatalogPanel | null): p is CatalogPanel => p !== null)
        .sort((a: CatalogPanel, b: CatalogPanel) => a.panelOrder - b.panelOrder);

      setBounded(panelsCache, key, parsed, CATALOG_PANELS_CACHE_TTL_MS, CATALOG_PANELS_CACHE_MAX);
      return parsed;
    } catch (err) {
      if (err instanceof CatalogApiError && err.status === 404) {
        panelsCache.delete(key);
      }
      throw err;
    }
  })();

  inFlightPanels.set(key, request);
  request.finally(() => {
    if (inFlightPanels.get(key) === request) {
      inFlightPanels.delete(key);
    }
  }).catch(() => {});

  return request;
}

// ================= LEGACY ADAPTERS (NO FABRICATED STATS) =================

export function toLegacyWebtoonEpisode(
  chapter: CatalogChapter,
  seriesCoverUrl: string,
  panels: CatalogPanel[] = []
): WebtoonEpisode {
  const sortedPanels = [...panels].sort((a, b) => a.panelOrder - b.panelOrder);
  return {
    id: chapter.id,
    number: chapter.episodeNumber,
    title: chapter.title,
    thumbnail: chapter.thumbnailUrl || seriesCoverUrl,
    date: '',
    likes: 0,
    isFree: chapter.isFree,
    panels: sortedPanels.map((p) => p.cdnUrl),
    isLiveCatalog: true,
    publishedAt: chapter.publishedAt,
    panelCount: chapter.panelCount,
    panelItems: sortedPanels,
  };
}

export function toLegacyWebtoonItem(
  series: CatalogSeries,
  chapters: CatalogChapter[] = []
): WebtoonItem {
  return {
    id: series.id,
    title: series.title,
    author: series.authorName,
    genre: series.genre,
    subGenres: series.subGenres,
    coverImage: series.coverUrl,
    bannerImage: series.bannerUrl || undefined,
    summary: series.summary,
    rating: 0,
    viewsCount: '',
    subscribersCount: '',
    subLabel: '',
    rank: series.rankOrder ?? undefined,
    dayOfWeek: series.dayOfWeek ?? undefined,
    totalEpisodes: series.publishedEpisodeCount,
    episodes: chapters.map((ch) => toLegacyWebtoonEpisode(ch, series.coverUrl)),
    isLiveCatalog: true,
    hasAggregateStats: false,
    placement: series.placement,
    publishedAt: series.publishedAt,
  };
}

export function sortCatalogSeries(items: CatalogSeries[]): CatalogSeries[] {
  return [...items].sort((a, b) => {
    const rankA = a.rankOrder ?? Number.POSITIVE_INFINITY;
    const rankB = b.rankOrder ?? Number.POSITIVE_INFINITY;
    if (rankA !== rankB) return rankA - rankB;
    const pubA = a.publishedAt ?? 0;
    const pubB = b.publishedAt ?? 0;
    return pubB - pubA;
  });
}

export interface PartitionedHomeCatalog {
  featured: CatalogSeries[];
  trending: CatalogSeries[];
  newReleases: CatalogSeries[];
  recommended: CatalogSeries[];
}

export function partitionHomeCatalog(allSeries: CatalogSeries[]): PartitionedHomeCatalog {
  const ordered = sortCatalogSeries(allSeries);
  const featured = ordered.filter((s) => s.placement === 'featured').slice(0, 3);
  const trending = ordered.filter((s) => s.placement === 'trending');
  const newReleases = [...ordered]
    .filter((s) => s.placement === 'new_release')
    .sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0));
  const recommended = ordered.filter((s) => s.placement === 'recommended');

  return {
    featured: featured.length > 0 ? featured : ordered.slice(0, 3),
    trending,
    newReleases,
    recommended,
  };
}
