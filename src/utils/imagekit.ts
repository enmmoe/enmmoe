import { resolveApiUrl } from './socialSync';

export type ImageKitTransformVariant = 'panel' | 'cover' | 'thumbnail' | 'banner';
export type ImageQualityTier = 'auto' | 'high' | 'data_saver';

export const IMAGEKIT_TRANSFORMS: Record<ImageKitTransformVariant, string> = {
  panel: 'f-auto,q-82,w-1080,c-at_max',
  cover: 'f-auto,q-82,w-720,c-at_max',
  thumbnail: 'f-auto,q-80,w-400,c-at_max',
  banner: 'f-auto,q-82,w-1080,c-at_max',
};

const IMAGEKIT_TRANSFORMS_HIGH: Record<ImageKitTransformVariant, string> = {
  panel: 'f-auto,q-90,w-1440,c-at_max',
  cover: 'f-auto,q-90,w-960,c-at_max',
  thumbnail: 'f-auto,q-88,w-540,c-at_max',
  banner: 'f-auto,q-90,w-1440,c-at_max',
};

const IMAGEKIT_TRANSFORMS_DATA_SAVER: Record<ImageKitTransformVariant, string> = {
  panel: 'f-auto,q-55,w-480,c-at_max',
  cover: 'f-auto,q-55,w-360,c-at_max',
  thumbnail: 'f-auto,q-52,w-240,c-at_max',
  banner: 'f-auto,q-55,w-560,c-at_max',
};

let activeImageQualityTier: ImageQualityTier = 'auto';

export function setActiveImageQualityTier(tier: ImageQualityTier): void {
  activeImageQualityTier =
    tier === 'high' || tier === 'data_saver' ? tier : 'auto';
}

export function getActiveImageQualityTier(): ImageQualityTier {
  if (activeImageQualityTier === 'auto' && typeof navigator !== 'undefined') {
    const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return 'data_saver';
  }
  return activeImageQualityTier;
}

const ENV_IMAGEKIT_ENDPOINT =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_IMAGEKIT_URL_ENDPOINT
    ? String(import.meta.env.VITE_IMAGEKIT_URL_ENDPOINT)
    : '';

let configuredEndpoint: string | null | undefined = undefined;
let hydratedFromApi = false;
let mediaConfigHydrationPromise: Promise<string | null> | null = null;
let cachedPublicMediaEndpoint: string | null = null;

function isTrustedImageKitHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (!lower) return false;
  return lower === 'ik.imagekit.io' || lower.endsWith('.imagekit.io');
}

/**
 * Validates and normalizes an ImageKit endpoint URL.
 * Rejects non-HTTPS URLs, embedded credentials, query/hash fragments,
 * bare ik.imagekit.io without an account path, and untrusted hosts.
 */
export function normalizeImageKitEndpoint(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.search || parsed.hash) return null;
    if (!isTrustedImageKitHost(parsed.hostname)) return null;

    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (cleanPath.split('/').some((seg) => seg === '..' || seg === '.')) {
      return null;
    }

    if (parsed.hostname.toLowerCase() === 'ik.imagekit.io') {
      // Standard ImageKit endpoint requires an account ID segment: https://ik.imagekit.io/<id>
      if (!/^\/[a-zA-Z0-9_-]+(\/[a-zA-Z0-9_-]+)*$/.test(cleanPath)) {
        return null;
      }
    }

    return `${parsed.origin}${cleanPath}`;
  } catch {
    return null;
  }
}

export function setConfiguredImageKitEndpoint(raw: string | null | undefined): string | null {
  const normalized = normalizeImageKitEndpoint(raw);
  configuredEndpoint = normalized;
  return normalized;
}

export function getConfiguredImageKitEndpoint(): string | null {
  if (configuredEndpoint === undefined) {
    configuredEndpoint = normalizeImageKitEndpoint(ENV_IMAGEKIT_ENDPOINT);
  }
  return configuredEndpoint;
}

/**
 * Resets cached hydration state cleanly (intended strictly for automated tests).
 */
export function resetImageKitEndpointCacheForTests(): void {
  configuredEndpoint = undefined;
  hydratedFromApi = false;
  mediaConfigHydrationPromise = null;
  cachedPublicMediaEndpoint = null;
  activeImageQualityTier = 'auto';
}

/**
 * Hydrates the public ImageKit CDN endpoint at most once per app session from
 * /api/media/config when not provided at build time via VITE_IMAGEKIT_URL_ENDPOINT.
 * Never blocks initial rendering, avoids duplicate fetches, and never touches secrets.
 */
export function hydrateImageKitEndpoint(): Promise<string | null> {
  const current = getConfiguredImageKitEndpoint();
  if (current) return Promise.resolve(current);
  if (hydratedFromApi) return Promise.resolve(cachedPublicMediaEndpoint);
  if (mediaConfigHydrationPromise) return mediaConfigHydrationPromise;
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return Promise.resolve(null);
  }

  mediaConfigHydrationPromise = (async () => {
    try {
      const res = await fetch(resolveApiUrl('/api/media/config'), {
        method: 'GET',
        credentials: 'omit',
      });
      if (!res.ok) {
        return null;
      }
      const data = await res.json().catch(() => null);
      const endpointRaw =
        data?.storage?.imagekit?.urlEndpoint ??
        (data?.storage?.provider === 'imagekit' ? data?.storage?.cdnBaseUrl : null);
      const normalized = setConfiguredImageKitEndpoint(endpointRaw);
      cachedPublicMediaEndpoint = normalized;
      if (
        normalized &&
        typeof window !== 'undefined' &&
        typeof window.dispatchEvent === 'function' &&
        typeof CustomEvent === 'function'
      ) {
        window.dispatchEvent(new CustomEvent('enmmoe:media-prefs-changed'));
      }
      return normalized;
    } catch {
      return null;
    } finally {
      hydratedFromApi = true;
    }
  })();

  return mediaConfigHydrationPromise;
}

/**
 * Returns true only when `rawUrl` is a valid HTTPS URL belonging to the
 * configured ImageKit endpoint origin and base path (blocking other tenants/hosts).
 */
export function isImageKitUrl(rawUrl: string, endpointOverride?: string | null): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  const endpoint =
    endpointOverride !== undefined
      ? normalizeImageKitEndpoint(endpointOverride)
      : getConfiguredImageKitEndpoint();
  if (!endpoint) return false;

  try {
    const parsedUrl = new URL(rawUrl.trim());
    const parsedEndpoint = new URL(endpoint);

    if (parsedUrl.protocol !== 'https:') return false;
    if (parsedUrl.username || parsedUrl.password) return false;
    if (!isTrustedImageKitHost(parsedUrl.hostname)) return false;
    if (parsedUrl.origin !== parsedEndpoint.origin) return false;

    const segments = parsedUrl.pathname.split('/');
    if (segments.some((seg) => seg === '..' || seg === '.')) return false;

    const endpointPath = parsedEndpoint.pathname.replace(/\/+$/, '');
    if (endpointPath) {
      const matchesBase =
        parsedUrl.pathname === endpointPath ||
        parsedUrl.pathname.startsWith(`${endpointPath}/`);
      if (!matchesBase) return false;
    }

    return true;
  } catch {
    return false;
  }
}

function serializeQueryWithReadableTr(searchParams: URLSearchParams, trValue?: string): string {
  const parts: string[] = [];
  searchParams.forEach((value, key) => {
    if (key.toLowerCase() === 'tr') {
      parts.push(`tr=${value}`);
    } else {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
    }
  });
  if (trValue !== undefined) {
    parts.push(`tr=${trValue}`);
  }
  return parts.length > 0 ? `?${parts.join('&')}` : '';
}

function hasExistingImageKitTransform(parsed: URL): boolean {
  for (const key of parsed.searchParams.keys()) {
    if (key.toLowerCase() === 'tr') {
      return true;
    }
  }
  return parsed.pathname.split('/').some((seg) => seg.startsWith('tr:'));
}

export interface OptimizeImageUrlOptions {
  variant?: ImageKitTransformVariant;
  endpoint?: string | null;
  quality?: ImageQualityTier;
}

/**
 * Applies ImageKit CDN delivery transforms solely to verified ImageKit URLs.
 * Bundled assets, Unsplash URLs, data/blob URIs, and other external URLs pass
 * through completely untouched. Existing query params and existing `tr`
 * transforms are preserved without duplication.
 */
export function getOptimizedImageUrl(
  rawUrl: string,
  options: OptimizeImageUrlOptions = {}
): string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return rawUrl;
  const trimmed = rawUrl.trim();
  const variant = options.variant;
  if (!variant) return rawUrl;

  if (!isImageKitUrl(trimmed, options.endpoint)) {
    return rawUrl;
  }

  try {
    const parsed = new URL(trimmed);
    if (hasExistingImageKitTransform(parsed)) {
      return rawUrl;
    }

    const effectiveQuality = options.quality ?? getActiveImageQualityTier();
    const tr =
      effectiveQuality === 'high'
        ? IMAGEKIT_TRANSFORMS_HIGH[variant]
        : effectiveQuality === 'data_saver'
        ? IMAGEKIT_TRANSFORMS_DATA_SAVER[variant]
        : IMAGEKIT_TRANSFORMS[variant];
    const query = serializeQueryWithReadableTr(parsed.searchParams, tr);
    return `${parsed.origin}${parsed.pathname}${query}${parsed.hash}`;
  } catch {
    return rawUrl;
  }
}

/**
 * Appends or updates `retry=N` only when retryCount > 0 while preserving existing
 * ImageKit `tr=...` and all other query parameters.
 */
export function appendRetryCacheBuster(rawUrl: string, retryCount: number): string {
  if (
    typeof rawUrl !== 'string' ||
    !rawUrl.trim() ||
    !Number.isFinite(retryCount) ||
    retryCount <= 0
  ) {
    return rawUrl;
  }

  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return rawUrl;
  }

  const count = Math.floor(retryCount);
  const isAbsolute = /^https?:\/\//i.test(trimmed);

  try {
    const parsed = isAbsolute ? new URL(trimmed) : new URL(trimmed, 'https://placeholder.local');
    parsed.searchParams.delete('retry');
    parsed.searchParams.set('retry', String(count));
    const query = serializeQueryWithReadableTr(parsed.searchParams);
    if (isAbsolute) {
      return `${parsed.origin}${parsed.pathname}${query}${parsed.hash}`;
    }
    const basePath = trimmed.startsWith('/') ? parsed.pathname : parsed.pathname.replace(/^\//, '');
    return `${basePath}${query}${parsed.hash}`;
  } catch {
    return `${trimmed}${trimmed.includes('?') ? '&' : '?'}retry=${count}`;
  }
}
