import type { WebtoonEpisode } from '../data/webtoonData';
import type {
  CatalogChapter,
  CatalogPanel,
  CatalogSeries,
  ListCatalogSeriesParams,
} from '../utils/webtoonCatalogApi';

export type PosterPreviewFixturesModule = typeof import('./posterPreviewFixtures');

const DEV_PREVIEW_STORAGE_KEY = 'enmmoe_dev_poster_preview_v1';
const DEV_PREVIEW_CHANGE_EVENT = 'enmmoe:dev-poster-preview-changed';
const DEV_PREVIEW_ID_PREFIX = 'dev-preview-';
const DEPLOYED_HOST_RE =
  /(?:^|\.)(onrender\.com|vercel\.app|fly\.dev|railway\.app|herokuapp\.com|netlify\.app|pages\.dev|web\.app|firebaseapp\.com)$|^ais-pre-/i;

/**
 * Compile-time + host guard: ONLY permitted in local Vite development mode.
 * Never activates in `vite build`, Render, Vercel, or any deployed bundle.
 */
export const IS_DEV_POSTER_PREVIEW_ALLOWED: boolean =
  typeof import.meta !== 'undefined' &&
  Boolean(import.meta.env?.DEV) &&
  !Boolean(import.meta.env?.PROD);

let cachedFixturesModule: PosterPreviewFixturesModule | null = null;
let pendingFixturesPromise: Promise<PosterPreviewFixturesModule | null> | null = null;
let previewVersion = 0;

function isSafeLocalDevHost(): boolean {
  if (!IS_DEV_POSTER_PREVIEW_ALLOWED) return false;
  if (typeof window === 'undefined') return false;
  const host = window.location?.hostname || '';
  if (host && DEPLOYED_HOST_RE.test(host)) return false;
  return true;
}

function syncUrlFlagOnLoad(): void {
  if (!isSafeLocalDevHost()) return;
  try {
    const sp = new URLSearchParams(window.location.search);
    const raw = sp.get('posterPreview');
    if (raw === '1' || raw === 'true') {
      window.localStorage.setItem(DEV_PREVIEW_STORAGE_KEY, '1');
    } else if (raw === '0' || raw === 'false') {
      window.localStorage.setItem(DEV_PREVIEW_STORAGE_KEY, '0');
    }
  } catch {
    // Ignore storage/URL access errors
  }
}

syncUrlFlagOnLoad();

function emitDevPreviewChange(): void {
  previewVersion += 1;
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(DEV_PREVIEW_CHANGE_EVENT));
  }
}

export function getDevPosterPreviewVersion(): number {
  return previewVersion;
}

export function isDevPreviewSeriesId(seriesId: string | null | undefined): boolean {
  return typeof seriesId === 'string' && seriesId.trim().startsWith(DEV_PREVIEW_ID_PREFIX);
}

export function isDevPosterPreviewActive(): boolean {
  if (!isSafeLocalDevHost()) return false;

  if (typeof window !== 'undefined') {
    try {
      const rawUrl = new URLSearchParams(window.location.search).get('posterPreview');
      if (rawUrl === '0' || rawUrl === 'false') return false;
      if (rawUrl === '1' || rawUrl === 'true') return true;
    } catch {
      // Ignore malformed search query
    }
  }

  if (typeof import.meta !== 'undefined') {
    const envFlag = import.meta.env?.VITE_DEV_POSTER_PREVIEW;
    if (envFlag === '0' || envFlag === 'false') return false;
    if (envFlag === '1' || envFlag === 'true') return true;
  }

  try {
    const stored = window.localStorage.getItem(DEV_PREVIEW_STORAGE_KEY);
    if (stored === '0') return false;
    return true;
  } catch {
    return true;
  }
}

export function enableDevPosterPreview(): boolean {
  if (!isSafeLocalDevHost()) return false;
  try {
    window.localStorage.setItem(DEV_PREVIEW_STORAGE_KEY, '1');
  } catch {
    return false;
  }
  void loadDevPosterPreviewFixtures();
  emitDevPreviewChange();
  return true;
}

export function disableDevPosterPreview(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEV_PREVIEW_STORAGE_KEY, '0');
  } catch {
    // Ignore storage access errors
  }
  emitDevPreviewChange();
}

export function toggleDevPosterPreview(): boolean {
  if (isDevPosterPreviewActive()) {
    disableDevPosterPreview();
    return false;
  }
  return enableDevPosterPreview();
}

export function subscribeDevPosterPreview(listener: () => void): () => void {
  if (!isSafeLocalDevHost()) return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === DEV_PREVIEW_STORAGE_KEY) {
      listener();
    }
  };
  window.addEventListener(DEV_PREVIEW_CHANGE_EVENT, listener);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(DEV_PREVIEW_CHANGE_EVENT, listener);
    window.removeEventListener('storage', onStorage);
  };
}

export function getLoadedDevPosterPreviewFixturesSync(): PosterPreviewFixturesModule | null {
  if (!isSafeLocalDevHost()) return null;
  return cachedFixturesModule;
}

/**
 * Dynamically loads local preview fixtures ONLY in local development builds.
 * Literal `import.meta.env?.DEV && !import.meta.env?.PROD` lets Vite tree-shake
 * `posterPreviewFixtures.ts` and all temporary preview images out of production `dist/`.
 */
export async function loadDevPosterPreviewFixtures(): Promise<PosterPreviewFixturesModule | null> {
  if (import.meta.env?.DEV && !import.meta.env?.PROD) {
    if (!isSafeLocalDevHost()) return null;
    if (cachedFixturesModule) return cachedFixturesModule;
    if (!pendingFixturesPromise) {
      pendingFixturesPromise = import('./posterPreviewFixtures')
        .then((mod) => {
          cachedFixturesModule = mod;
          emitDevPreviewChange();
          return mod;
        })
        .catch(() => null)
        .finally(() => {
          pendingFixturesPromise = null;
        });
    }
    return pendingFixturesPromise;
  }
  return null;
}

export function filterLoadedDevPreviewSeries(
  params: ListCatalogSeriesParams = {}
): CatalogSeries[] | null {
  if (!isDevPosterPreviewActive()) return null;
  return cachedFixturesModule ? cachedFixturesModule.filterDevPreviewSeries(params) : null;
}

export function getLoadedDevPreviewContinueSeriesId(): string | null {
  if (!isDevPosterPreviewActive()) return null;
  return cachedFixturesModule?.DEV_PREVIEW_SERIES[0]?.id ?? null;
}

export function getLoadedDevPreviewSeriesById(seriesId: string): CatalogSeries | null {
  if (!isDevPosterPreviewActive()) return null;
  return cachedFixturesModule ? cachedFixturesModule.getDevPreviewSeriesById(seriesId) : null;
}

export function getLoadedDevPreviewChapters(seriesId: string): CatalogChapter[] | null {
  if (!isDevPosterPreviewActive()) return null;
  return cachedFixturesModule ? cachedFixturesModule.getDevPreviewChapters(seriesId) : null;
}

export function getLoadedDevPreviewPanels(
  seriesId: string,
  chapterId: string
): CatalogPanel[] | null {
  if (!isDevPosterPreviewActive()) return null;
  return cachedFixturesModule
    ? cachedFixturesModule.getDevPreviewPanels(seriesId, chapterId)
    : null;
}

export function getLoadedDevPreviewModalData(seriesId: string): {
  chapters: WebtoonEpisode[];
  panelsByChapterId: Record<string, CatalogPanel[]>;
  label: string;
} | null {
  if (!isDevPosterPreviewActive()) return null;
  return cachedFixturesModule ? cachedFixturesModule.getDevPreviewModalData(seriesId) : null;
}

if (import.meta.env?.DEV && !import.meta.env?.PROD && typeof window !== 'undefined') {
  if (isDevPosterPreviewActive()) {
    void loadDevPosterPreviewFixtures();
  }
  (
    window as unknown as {
      __ENMMOE_DEV_POSTER_PREVIEW__?: {
        isActive: () => boolean;
        enable: () => boolean;
        disable: () => void;
        toggle: () => boolean;
      };
    }
  ).__ENMMOE_DEV_POSTER_PREVIEW__ = {
    isActive: isDevPosterPreviewActive,
    enable: enableDevPosterPreview,
    disable: disableDevPosterPreview,
    toggle: toggleDevPosterPreview,
  };
}
