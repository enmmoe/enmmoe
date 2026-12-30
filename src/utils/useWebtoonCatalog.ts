import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type CatalogChapter,
  type CatalogPanel,
  type CatalogSeries,
  CatalogApiError,
  type ListCatalogSeriesParams,
  fetchCatalogChapterPanels,
  fetchCatalogChapters,
  fetchCatalogSeriesById,
  fetchCatalogSeriesList,
  getCachedAllKnownCatalogSeries,
  getCachedCatalogSeriesById,
  getCachedCatalogSeriesList,
  getCachedChapterPanels,
  getCachedSeriesChapters,
  getWebtoonCatalogVersion,
  subscribeWebtoonCatalogUpdates,
} from './webtoonCatalogApi';
import {
  filterLoadedDevPreviewSeries,
  getLoadedDevPreviewChapters,
  getLoadedDevPreviewPanels,
  getLoadedDevPreviewSeriesById,
  isDevPosterPreviewActive,
  loadDevPosterPreviewFixtures,
  subscribeDevPosterPreview,
} from '../dev/devPosterPreview';

export interface CatalogAsyncState<T> {
  data: T;
  isLoading: boolean;
  error: CatalogApiError | null;
  retry: () => void;
}

function toCatalogError(err: unknown): CatalogApiError {
  if (err instanceof CatalogApiError) return err;
  return new CatalogApiError(
    err instanceof Error ? err.message : 'Unable to load catalog content',
    0,
    typeof navigator !== 'undefined' && navigator.onLine === false
  );
}

function useDevPosterPreviewTick(enabled: boolean): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    return subscribeDevPosterPreview(() => setTick((t) => t + 1));
  }, [enabled]);
  return tick;
}

/**
 * Fetches the live published webtoon catalog list with stale-while-revalidate caching,
 * shared request deduplication, and stale-response protection (never aborts shared fetches).
 */
export function useWebtoonCatalog(
  params: ListCatalogSeriesParams = {},
  enableDevPreview = false
): CatalogAsyncState<CatalogSeries[]> {
  const { placement, genre, dayOfWeek, q, limit } = params;
  const [retryNonce, setRetryNonce] = useState(0);
  const devPreviewTick = useDevPosterPreviewTick(enableDevPreview);
  const isDevPreview = enableDevPreview && isDevPosterPreviewActive();

  const [state, setState] = useState<{
    data: CatalogSeries[];
    isLoading: boolean;
    error: CatalogApiError | null;
  }>(() => {
    if (isDevPreview) {
      const previewItems = filterLoadedDevPreviewSeries({
        placement,
        genre,
        dayOfWeek,
        q,
        limit,
      });
      return {
        data: previewItems ?? [],
        isLoading: previewItems === null,
        error: null,
      };
    }
    const cached = getCachedCatalogSeriesList({ placement, genre, dayOfWeek, q, limit }, false);
    return {
      data: cached ?? [],
      isLoading: cached === null,
      error: null,
    };
  });

  const seqRef = useRef(0);

  const retry = useCallback(() => {
    setRetryNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    const seq = ++seqRef.current;
    const queryParams: ListCatalogSeriesParams = { placement, genre, dayOfWeek, q, limit };

    if (isDevPreview) {
      const ready = filterLoadedDevPreviewSeries(queryParams);
      if (ready !== null) {
        setState({ data: ready, isLoading: false, error: null });
        return;
      }
      setState({ data: [], isLoading: true, error: null });
      void loadDevPosterPreviewFixtures().then((mod) => {
        if (seqRef.current !== seq) return;
        setState({
          data: mod ? mod.filterDevPreviewSeries(queryParams) : [],
          isLoading: false,
          error: null,
        });
      });
      return () => {
        if (seqRef.current === seq) seqRef.current += 1;
      };
    }

    const isForce = retryNonce > 0;
    const fresh = isForce ? null : getCachedCatalogSeriesList(queryParams, false);
    const stale = fresh ?? getCachedCatalogSeriesList(queryParams, true);

    if (fresh) {
      setState({ data: fresh, isLoading: false, error: null });
      return;
    }

    setState({
      data: stale ?? [],
      isLoading: stale === null,
      error: null,
    });

    fetchCatalogSeriesList({ ...queryParams, forceRefresh: isForce })
      .then((items) => {
        if (seqRef.current !== seq) return;
        setState({ data: items, isLoading: false, error: null });
      })
      .catch((err) => {
        if (seqRef.current !== seq) return;
        const catalogErr = toCatalogError(err);
        setState((prev) => ({
          data: stale ?? prev.data,
          isLoading: false,
          error: catalogErr,
        }));
      });

    return () => {
      if (seqRef.current === seq) {
        seqRef.current += 1;
      }
    };
  }, [placement, genre, dayOfWeek, q, limit, retryNonce, isDevPreview, devPreviewTick]);

  return { ...state, retry };
}

/**
 * Fetches a single live published series by ID. Returns 404 error without any demo fallback.
 */
export function useCatalogSeries(
  seriesId: string | null | undefined,
  enabled = true,
  enableDevPreview = false
): CatalogAsyncState<CatalogSeries | null> {
  const cleanId = (seriesId || '').trim();
  const [retryNonce, setRetryNonce] = useState(0);
  const devPreviewTick = useDevPosterPreviewTick(enableDevPreview);
  const isDevPreview = enableDevPreview && isDevPosterPreviewActive();

  const [state, setState] = useState<{
    data: CatalogSeries | null;
    isLoading: boolean;
    error: CatalogApiError | null;
  }>(() => {
    if (!enabled || !cleanId) return { data: null, isLoading: false, error: null };
    if (isDevPreview) {
      const previewItem = getLoadedDevPreviewSeriesById(cleanId);
      return { data: previewItem, isLoading: previewItem === null, error: null };
    }
    const cached = getCachedCatalogSeriesById(cleanId, false);
    return { data: cached, isLoading: cached === null, error: null };
  });

  const seqRef = useRef(0);

  const retry = useCallback(() => {
    setRetryNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!enabled || !cleanId) {
      setState({ data: null, isLoading: false, error: null });
      return;
    }
    const seq = ++seqRef.current;

    if (isDevPreview) {
      const ready = getLoadedDevPreviewSeriesById(cleanId);
      if (ready !== null) {
        setState({ data: ready, isLoading: false, error: null });
        return;
      }
      setState({ data: null, isLoading: true, error: null });
      void loadDevPosterPreviewFixtures().then((mod) => {
        if (seqRef.current !== seq) return;
        const found = mod ? mod.getDevPreviewSeriesById(cleanId) : null;
        setState({
          data: found,
          isLoading: false,
          error: found ? null : new CatalogApiError('Webtoon series not found', 404),
        });
      });
      return () => {
        if (seqRef.current === seq) seqRef.current += 1;
      };
    }

    const isForce = retryNonce > 0;
    const fresh = isForce ? null : getCachedCatalogSeriesById(cleanId, false);
    const stale = fresh ?? getCachedCatalogSeriesById(cleanId, true);

    if (fresh) {
      setState({ data: fresh, isLoading: false, error: null });
      return;
    }

    setState({ data: stale, isLoading: stale === null, error: null });

    fetchCatalogSeriesById(cleanId, { forceRefresh: isForce })
      .then((item) => {
        if (seqRef.current !== seq) return;
        setState({ data: item, isLoading: false, error: null });
      })
      .catch((err) => {
        if (seqRef.current !== seq) return;
        const catalogErr = toCatalogError(err);
        setState({
          data: catalogErr.status === 404 ? null : stale,
          isLoading: false,
          error: catalogErr,
        });
      });

    return () => {
      if (seqRef.current === seq) {
        seqRef.current += 1;
      }
    };
  }, [cleanId, enabled, retryNonce, isDevPreview, devPreviewTick]);

  return { ...state, retry };
}

/**
 * Fetches published chapters for a live series.
 */
export function useSeriesChapters(
  seriesId: string | null | undefined,
  enabled = true,
  enableDevPreview = false
): CatalogAsyncState<CatalogChapter[]> {
  const cleanId = (seriesId || '').trim();
  const [retryNonce, setRetryNonce] = useState(0);
  const devPreviewTick = useDevPosterPreviewTick(enableDevPreview);
  const isDevPreview = enableDevPreview && isDevPosterPreviewActive();

  const [state, setState] = useState<{
    data: CatalogChapter[];
    isLoading: boolean;
    error: CatalogApiError | null;
  }>(() => {
    if (!enabled || !cleanId) return { data: [], isLoading: false, error: null };
    if (isDevPreview) {
      const chapters = getLoadedDevPreviewChapters(cleanId);
      return { data: chapters ?? [], isLoading: chapters === null, error: null };
    }
    const cached = getCachedSeriesChapters(cleanId, false);
    return { data: cached ?? [], isLoading: cached === null, error: null };
  });

  const seqRef = useRef(0);

  const retry = useCallback(() => {
    setRetryNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!enabled || !cleanId) {
      setState({ data: [], isLoading: false, error: null });
      return;
    }
    const seq = ++seqRef.current;

    if (isDevPreview) {
      const ready = getLoadedDevPreviewChapters(cleanId);
      if (ready !== null) {
        setState({ data: ready, isLoading: false, error: null });
        return;
      }
      setState({ data: [], isLoading: true, error: null });
      void loadDevPosterPreviewFixtures().then((mod) => {
        if (seqRef.current !== seq) return;
        setState({
          data: mod ? mod.getDevPreviewChapters(cleanId) : [],
          isLoading: false,
          error: null,
        });
      });
      return () => {
        if (seqRef.current === seq) seqRef.current += 1;
      };
    }

    const isForce = retryNonce > 0;
    const fresh = isForce ? null : getCachedSeriesChapters(cleanId, false);
    const stale = fresh ?? getCachedSeriesChapters(cleanId, true);

    if (fresh) {
      setState({ data: fresh, isLoading: false, error: null });
      return;
    }

    setState({ data: stale ?? [], isLoading: stale === null, error: null });

    fetchCatalogChapters(cleanId, { forceRefresh: isForce })
      .then((chapters) => {
        if (seqRef.current !== seq) return;
        setState({ data: chapters, isLoading: false, error: null });
      })
      .catch((err) => {
        if (seqRef.current !== seq) return;
        const catalogErr = toCatalogError(err);
        setState({
          data: catalogErr.status === 404 ? [] : stale ?? [],
          isLoading: false,
          error: catalogErr,
        });
      });

    return () => {
      if (seqRef.current === seq) {
        seqRef.current += 1;
      }
    };
  }, [cleanId, enabled, retryNonce, isDevPreview, devPreviewTick]);

  return { ...state, retry };
}

/**
 * Fetches ordered panels for a specific (seriesId, chapterId) with strict stale-response
 * guards so rapid chapter switching never displays panels from a previous chapter.
 */
export function useChapterPanels(
  seriesId: string | null | undefined,
  chapterId: string | null | undefined,
  enabled = true,
  enableDevPreview = false
): CatalogAsyncState<CatalogPanel[]> {
  const cleanSeriesId = (seriesId || '').trim();
  const cleanChapterId = (chapterId || '').trim();
  const [retryNonce, setRetryNonce] = useState(0);
  const devPreviewTick = useDevPosterPreviewTick(enableDevPreview);
  const isDevPreview = enableDevPreview && isDevPosterPreviewActive();

  const [state, setState] = useState<{
    key: string;
    data: CatalogPanel[];
    isLoading: boolean;
    error: CatalogApiError | null;
  }>(() => {
    const key = `${cleanSeriesId}:${cleanChapterId}`;
    if (!enabled || !cleanSeriesId || !cleanChapterId) {
      return { key, data: [], isLoading: false, error: null };
    }
    if (isDevPreview) {
      const panels = getLoadedDevPreviewPanels(cleanSeriesId, cleanChapterId);
      return { key, data: panels ?? [], isLoading: panels === null, error: null };
    }
    const cached = getCachedChapterPanels(cleanSeriesId, cleanChapterId, false);
    return { key, data: cached ?? [], isLoading: cached === null, error: null };
  });

  const seqRef = useRef(0);

  const retry = useCallback(() => {
    setRetryNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    const key = `${cleanSeriesId}:${cleanChapterId}`;
    if (!enabled || !cleanSeriesId || !cleanChapterId) {
      setState({ key, data: [], isLoading: false, error: null });
      return;
    }

    const seq = ++seqRef.current;

    if (isDevPreview) {
      const ready = getLoadedDevPreviewPanels(cleanSeriesId, cleanChapterId);
      if (ready !== null) {
        setState({ key, data: ready, isLoading: false, error: null });
        return;
      }
      setState({ key, data: [], isLoading: true, error: null });
      void loadDevPosterPreviewFixtures().then((mod) => {
        if (seqRef.current !== seq) return;
        setState({
          key,
          data: mod ? mod.getDevPreviewPanels(cleanSeriesId, cleanChapterId) : [],
          isLoading: false,
          error: null,
        });
      });
      return () => {
        if (seqRef.current === seq) seqRef.current += 1;
      };
    }

    const isForce = retryNonce > 0;
    const fresh = isForce ? null : getCachedChapterPanels(cleanSeriesId, cleanChapterId, false);
    const stale = fresh ?? getCachedChapterPanels(cleanSeriesId, cleanChapterId, true);

    if (fresh) {
      setState({ key, data: fresh, isLoading: false, error: null });
      return;
    }

    setState({ key, data: stale ?? [], isLoading: stale === null, error: null });

    fetchCatalogChapterPanels(cleanSeriesId, cleanChapterId, { forceRefresh: isForce })
      .then((panels) => {
        if (seqRef.current !== seq) return;
        setState({ key, data: panels, isLoading: false, error: null });
      })
      .catch((err) => {
        if (seqRef.current !== seq) return;
        const catalogErr = toCatalogError(err);
        setState({
          key,
          data: catalogErr.status === 404 ? [] : stale ?? [],
          isLoading: false,
          error: catalogErr,
        });
      });

    return () => {
      if (seqRef.current === seq) {
        seqRef.current += 1;
      }
    };
  }, [cleanSeriesId, cleanChapterId, enabled, retryNonce, isDevPreview, devPreviewTick]);

  const activeKey = `${cleanSeriesId}:${cleanChapterId}`;
  const isCurrentKey = state.key === activeKey;

  return {
    data: isCurrentKey ? state.data : [],
    isLoading: isCurrentKey ? state.isLoading : Boolean(enabled && cleanSeriesId && cleanChapterId),
    error: isCurrentKey ? state.error : null,
    retry,
  };
}

/**
 * Reactively reads all live published series currently cached in memory (used by ProfileView / App).
 */
export function useCachedCatalogSnapshot(): CatalogSeries[] {
  const [, setVersion] = useState(getWebtoonCatalogVersion);
  useEffect(() => subscribeWebtoonCatalogUpdates(() => setVersion(getWebtoonCatalogVersion())), []);
  return getCachedAllKnownCatalogSeries();
}
