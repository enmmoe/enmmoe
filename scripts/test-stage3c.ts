import { register } from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  CATALOG_LIST_CACHE_TTL_MS,
  CATALOG_PANELS_CACHE_TTL_MS,
  CATALOG_REQUEST_TIMEOUT_MS,
  CatalogApiError,
  configureCatalogClientForTests,
  fetchCatalogChapterById,
  fetchCatalogChapterPanels,
  fetchCatalogChapters,
  fetchCatalogSeriesById,
  fetchCatalogSeriesList,
  getCachedCatalogSeriesById,
  getCachedChapterPanels,
  invalidateWebtoonCatalogCache,
  parseCatalogChapterDto,
  parseCatalogPanelDto,
  parseCatalogSeriesDto,
  partitionHomeCatalog,
  resetWebtoonCatalogCache,
  toLegacyWebtoonEpisode,
  toLegacyWebtoonItem,
} from '../src/utils/webtoonCatalogApi.js';
import { parsePathToRoute } from '../src/navigation/types.js';

// Stub static image imports so webtoonInteractions -> webtoonData loads cleanly in Node/tsx
register(
  `data:text/javascript,${encodeURIComponent(
    `export async function load(url, context, nextLoad) {
      if (/\\.(webp|png|jpe?g|gif|svg|avif)(\\?.*)?$/i.test(url)) {
        return { format: 'module', shortCircuit: true, source: 'export default "asset://stub";' };
      }
      return nextLoad(url, context);
    }`
  )}`
);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeSeriesDto(overrides: Record<string, unknown> = {}) {
  return {
    id: 'celestial-drift',
    title: 'Celestial Drift',
    authorName: 'Mina Park',
    genre: 'Fantasy',
    subGenres: ['Sci-Fi', 'Drama'],
    summary: 'A courier travels between shattered moons.',
    coverUrl: 'https://ik.imagekit.io/enmmoe/webtoons/celestial-drift/cover.webp',
    bannerUrl: '',
    dayOfWeek: 'FRI',
    placement: 'featured',
    rankOrder: 1,
    publishedAt: 1730000000000,
    publishedEpisodeCount: 2,
    ...overrides,
  };
}

function makeChapterDto(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ch-001',
    seriesId: 'celestial-drift',
    episodeNumber: 1,
    title: 'First Orbit',
    thumbnailUrl: '',
    isFree: true,
    publishedAt: 1730001000000,
    panelCount: 2,
    ...overrides,
  };
}

function makePanelDto(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pnl-001',
    chapterId: 'ch-001',
    seriesId: 'celestial-drift',
    panelOrder: 1,
    cdnUrl: 'https://ik.imagekit.io/enmmoe/webtoons/celestial-drift/ch-001/1.webp',
    mimeType: 'image/webp',
    width: 800,
    height: 1280,
    ...overrides,
  };
}

async function runTests() {
  let passed = 0;
  const check = async (name: string, fn: () => Promise<void> | void) => {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  // Mock in-memory localStorage for account-isolation tests
  const memStore = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => memStore.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memStore.set(k, String(v));
    },
    removeItem: (k: string) => {
      memStore.delete(k);
    },
    clear: () => memStore.clear(),
    key: (i: number) => Array.from(memStore.keys())[i] ?? null,
    get length() {
      return memStore.size;
    },
  };
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: mockLocalStorage, location: { origin: 'https://enmmoe.app' } },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockLocalStorage,
    configurable: true,
  });

  await check('1. DTO parsing & URL sanitization', () => {
    const series = parseCatalogSeriesDto(makeSeriesDto());
    assert.ok(series);
    assert.equal(series.id, 'celestial-drift');
    assert.equal(series.bannerUrl, '');
    assert.equal(series.publishedEpisodeCount, 2);

    // Unsafe URL scheme is sanitized to empty string (never rendered)
    const badSeries = parseCatalogSeriesDto(
      makeSeriesDto({ coverUrl: 'javascript:alert(1)' })
    );
    assert.ok(badSeries);
    assert.equal(badSeries.coverUrl, '');

    // Reject unsafe slug id
    assert.equal(parseCatalogSeriesDto(makeSeriesDto({ id: '../evil' })), null);

    // Optional thumbnail on chapter allowed
    const chapter = parseCatalogChapterDto(makeChapterDto({ thumbnailUrl: '' }));
    assert.ok(chapter);
    assert.equal(chapter.thumbnailUrl, '');

    // Panel preserves dimensions
    const panel = parseCatalogPanelDto(makePanelDto());
    assert.ok(panel);
    assert.equal(panel.width, 800);
    assert.equal(panel.height, 1280);
    assert.equal(parseCatalogPanelDto(makePanelDto({ cdnUrl: 'data:text/html,hi' })), null);
  });

  await check('2. Non-fabricating legacy adapters', () => {
    const series = parseCatalogSeriesDto(makeSeriesDto({ publishedEpisodeCount: 0 }))!;
    const legacy = toLegacyWebtoonItem(series);
    assert.equal(legacy.isLiveCatalog, true);
    assert.equal(legacy.hasAggregateStats, false);
    assert.equal(legacy.rating, 0);
    assert.equal(legacy.viewsCount, '');
    assert.equal(legacy.subscribersCount, '');
    assert.equal(legacy.subLabel, '');
    assert.equal(legacy.totalEpisodes, 0);
    assert.equal(legacy.bannerImage, undefined);

    const chapter = parseCatalogChapterDto(makeChapterDto({ thumbnailUrl: '' }))!;
    const ep = toLegacyWebtoonEpisode(chapter, series.coverUrl);
    assert.equal(ep.thumbnail, series.coverUrl);
    assert.equal(ep.likes, 0);
    assert.equal(ep.isLiveCatalog, true);
    assert.equal(ep.panelCount, 2);
  });

  await check('3. Request deduplication & credentials: omit', async () => {
    resetWebtoonCatalogCache();
    let calls = 0;
    let seenCredentials: RequestCredentials | undefined;
    let resolveFetch!: (r: Response) => void;
    const deferred = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
    configureCatalogClientForTests({
      now: () => 1_000,
      fetchImpl: (async (_url, init) => {
        calls += 1;
        seenCredentials = init?.credentials;
        return deferred;
      }) as typeof fetch,
    });

    const p1 = fetchCatalogSeriesList({ limit: 50 });
    const p2 = fetchCatalogSeriesList({ limit: 50 });
    assert.equal(calls, 1);
    assert.equal(seenCredentials, 'omit');

    resolveFetch(jsonResponse({ success: true, series: [makeSeriesDto()] }));
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.equal(r1.length, 1);
    assert.equal(r2.length, 1);
    assert.equal(r1[0].id, 'celestial-drift');
    assert.equal(calls, 1);
  });

  await check('4. Bounded TTL cache hit, expiry, invalidation & LRU eviction', async () => {
    resetWebtoonCatalogCache();
    let clock = 10_000;
    let calls = 0;
    configureCatalogClientForTests({
      now: () => clock,
      fetchImpl: (async (url) => {
        calls += 1;
        const u = String(url);
        if (u.includes('/panels')) {
          const match = u.match(/chapters\/([^/]+)\/panels/);
          const chId = match?.[1] ?? 'ch-0';
          return jsonResponse({
            success: true,
            panels: [makePanelDto({ id: `p-${chId}`, chapterId: chId })],
          });
        }
        return jsonResponse({ success: true, series: [makeSeriesDto()] });
      }) as typeof fetch,
    });

    // Cache hit before TTL expires
    await fetchCatalogSeriesList({ limit: 50 });
    await fetchCatalogSeriesList({ limit: 50 });
    assert.equal(calls, 1);

    // Expire TTL
    clock += CATALOG_LIST_CACHE_TTL_MS + 1;
    await fetchCatalogSeriesList({ limit: 50 });
    assert.equal(calls, 2);

    // Manual invalidation
    invalidateWebtoonCatalogCache('celestial-drift');
    await fetchCatalogSeriesList({ limit: 50 });
    assert.equal(calls, 3);

    // Panels LRU bound (max 12 chapters)
    for (let i = 1; i <= 13; i += 1) {
      await fetchCatalogChapterPanels('celestial-drift', `ch-${i}`);
    }
    assert.equal(getCachedChapterPanels('celestial-drift', 'ch-1'), null);
    assert.ok(getCachedChapterPanels('celestial-drift', 'ch-13'));

    // Panels TTL expiry
    clock += CATALOG_PANELS_CACHE_TTL_MS + 1;
    assert.equal(getCachedChapterPanels('celestial-drift', 'ch-13'), null);
  });

  await check('5. 404 eviction, 503, malformed 502 & network failures never cache or fall back', async () => {
    resetWebtoonCatalogCache();
    let mode: 'ok' | '404' | '503' | 'bad' | 'net' = 'ok';
    let calls = 0;
    configureCatalogClientForTests({
      now: () => 50_000,
      fetchImpl: (async () => {
        calls += 1;
        if (mode === 'ok') return jsonResponse({ success: true, series: makeSeriesDto() });
        if (mode === '404') return jsonResponse({ error: 'Not found' }, 404);
        if (mode === '503') return jsonResponse({ error: 'Unavailable' }, 503);
        if (mode === 'bad') return jsonResponse({ success: true, series: 'oops' }, 200);
        throw new TypeError('Failed to fetch');
      }) as typeof fetch,
    });

    const ok = await fetchCatalogSeriesById('celestial-drift');
    assert.equal(ok.id, 'celestial-drift');
    assert.ok(getCachedCatalogSeriesById('celestial-drift'));

    // 404 evicts stale cached series
    mode = '404';
    await assert.rejects(
      () => fetchCatalogSeriesById('celestial-drift', { forceRefresh: true }),
      (err: unknown) => err instanceof CatalogApiError && err.status === 404
    );
    assert.equal(getCachedCatalogSeriesById('celestial-drift'), null);

    // 503 error is not cached
    mode = '503';
    const callsBefore503 = calls;
    await assert.rejects(
      () => fetchCatalogSeriesById('celestial-drift'),
      (err: unknown) => err instanceof CatalogApiError && err.status === 503
    );
    await assert.rejects(
      () => fetchCatalogSeriesById('celestial-drift'),
      (err: unknown) => err instanceof CatalogApiError && err.status === 503
    );
    assert.equal(calls, callsBefore503 + 2);

    // Malformed payload -> 502
    mode = 'bad';
    await assert.rejects(
      () => fetchCatalogSeriesById('celestial-drift'),
      (err: unknown) => err instanceof CatalogApiError && err.status === 502
    );

    // Network failure -> isOffline true
    mode = 'net';
    await assert.rejects(
      () => fetchCatalogSeriesById('celestial-drift'),
      (err: unknown) => err instanceof CatalogApiError && err.isOffline === true
    );

    // Invalid slug never calls network
    const callsBeforeBadSlug = calls;
    await assert.rejects(
      () => fetchCatalogSeriesById('bad slug!!'),
      (err: unknown) => err instanceof CatalogApiError && err.status === 404
    );
    assert.equal(calls, callsBeforeBadSlug);
  });

  await check('6. Empty catalog and Coming Soon (0-chapter) series', async () => {
    resetWebtoonCatalogCache();
    configureCatalogClientForTests({
      now: () => 100_000,
      fetchImpl: (async (url) => {
        const u = String(url);
        if (u.includes('/chapters')) {
          return jsonResponse({ success: true, chapters: [] });
        }
        return jsonResponse({ success: true, series: [] });
      }) as typeof fetch,
    });

    const list = await fetchCatalogSeriesList({ limit: 100 });
    assert.deepEqual(list, []);

    const chapters = await fetchCatalogChapters('coming-soon-series');
    assert.deepEqual(chapters, []);
  });

  await check('7. partitionHomeCatalog ordering uses live series only', () => {
    const a = parseCatalogSeriesDto(
      makeSeriesDto({ id: 's-1', placement: 'featured', rankOrder: 2, publishedAt: 10 })
    )!;
    const b = parseCatalogSeriesDto(
      makeSeriesDto({ id: 's-2', placement: 'featured', rankOrder: 1, publishedAt: 20 })
    )!;
    const c = parseCatalogSeriesDto(
      makeSeriesDto({ id: 's-3', placement: 'trending', rankOrder: 1, publishedAt: 30 })
    )!;
    const d = parseCatalogSeriesDto(
      makeSeriesDto({ id: 's-4', placement: 'new_release', rankOrder: null, publishedAt: 40 })
    )!;
    const partitioned = partitionHomeCatalog([a, b, c, d]);
    assert.deepEqual(
      partitioned.featured.map((s) => s.id),
      ['s-2', 's-1']
    );
    assert.deepEqual(
      partitioned.trending.map((s) => s.id),
      ['s-3']
    );
    assert.deepEqual(
      partitioned.newReleases.map((s) => s.id),
      ['s-4']
    );
  });

  await check('8. Route parsing has no hardcoded demo IDs', () => {
    assert.equal(parsePathToRoute('/book').type, 'discover');
    assert.equal(parsePathToRoute('/chapter').type, 'discover');

    const fullChapter = parsePathToRoute('/book/celestial-drift/chapter/ch-001');
    assert.equal(fullChapter.type, 'chapter');
    if (fullChapter.type === 'chapter') {
      assert.equal(fullChapter.bookId, 'celestial-drift');
      assert.equal(fullChapter.chapterId, 'ch-001');
    }

    const queryChapter = parsePathToRoute('/chapter/ch-009?seriesId=celestial-drift');
    assert.equal(queryChapter.type, 'chapter');
    if (queryChapter.type === 'chapter') {
      assert.equal(queryChapter.bookId, 'celestial-drift');
      assert.equal(queryChapter.chapterId, 'ch-009');
    }

    const navSource = fs.readFileSync(path.resolve('src/navigation/types.ts'), 'utf8');
    assert.equal(navSource.includes('otherworldly-family-man'), false);
    assert.equal(navSource.includes("'ep-1'"), false);
  });

  await check('9. Account isolation & no fabricated likes/subscriptions on live items', async () => {
    const {
      getLikedWebtoonItemsFromCatalog,
      getSeriesBaseLikesCount,
      getSeriesDisplayLikesCount,
      isWebtoonSubscribed,
      loadLikedWebtoons,
      saveLikedWebtoons,
      toggleWebtoonLike,
    } = await import('../src/utils/webtoonInteractions.js');

    memStore.clear();
    const series = parseCatalogSeriesDto(makeSeriesDto())!;
    const liveItem = toLegacyWebtoonItem(series);

    assert.equal(getSeriesBaseLikesCount(liveItem), 0);
    assert.equal(getSeriesDisplayLikesCount(liveItem, false), 0);
    assert.equal(getSeriesDisplayLikesCount(liveItem, true), 1);
    assert.equal(isWebtoonSubscribed({}, liveItem.id, false), false);

    // User A likes live series; User B must remain unaffected
    const { nextMap: userALikes } = toggleWebtoonLike({}, 'celestial-drift');
    saveLikedWebtoons(userALikes, 'user-a');
    const loadedA = loadLikedWebtoons('user-a');
    const loadedB = loadLikedWebtoons('user-b');
    assert.equal(getLikedWebtoonItemsFromCatalog(loadedA, [liveItem]).length, 1);
    assert.equal(getLikedWebtoonItemsFromCatalog(loadedB, [liveItem]).length, 0);
  });

  await check('10. Static checks: no demo fallbacks in wired frontend views', () => {
    for (const rel of [
      'src/components/HomeFeedView.tsx',
      'src/components/DiscoverView.tsx',
      'src/App.tsx',
      'src/components/ProfileView.tsx',
    ]) {
      const content = fs.readFileSync(path.resolve(rel), 'utf8');
      assert.equal(
        content.includes('ALL_WEBTOONS[0]'),
        false,
        `${rel} must not fall back to ALL_WEBTOONS[0]`
      );
    }
    const homeSource = fs.readFileSync(path.resolve('src/components/HomeFeedView.tsx'), 'utf8');
    assert.equal(
      /\b(ALL_WEBTOONS|UNIQUE_WEBTOONS|FEATURED_SLIDES|NEW_RELEASES|TRENDING_WEBTOONS|resolveWebtoonById)\b/.test(homeSource),
      false,
      'HomeFeedView must not import demo catalog data or resolvers'
    );
    const discoverSource = fs.readFileSync(path.resolve('src/components/DiscoverView.tsx'), 'utf8');
    assert.equal(
      /\b(ALL_WEBTOONS|UNIQUE_WEBTOONS|FEATURED_SLIDES|NEW_RELEASES|TRENDING_WEBTOONS|resolveWebtoonById)\b/.test(discoverSource),
      false,
      'DiscoverView must not import demo catalog data or resolvers'
    );

    const apiSource = fs.readFileSync(path.resolve('src/utils/webtoonCatalogApi.ts'), 'utf8');
    assert.equal(apiSource.includes("credentials: 'omit'"), true);
    assert.equal(apiSource.includes('SESSION_EXPIRED_EVENT'), false);
  });

  await check('11. Stage 4A: timeout, cancellation, error distinction, non-caching & retry recovery', async () => {
    assert.ok(
      CATALOG_REQUEST_TIMEOUT_MS >= 60_000,
      'Default catalog timeout must tolerate Render Free cold starts (~30-60s)'
    );

    resetWebtoonCatalogCache();
    let calls = 0;
    let shouldTimeout = true;

    configureCatalogClientForTests({
      now: () => 200_000,
      timeoutMs: 30,
      fetchImpl: (async (_url, init) => {
        calls += 1;
        if (shouldTimeout) {
          return new Promise<Response>((_resolve, reject) => {
            const sig = init?.signal;
            if (!sig) return;
            if (sig.aborted) {
              const e = new Error('Aborted');
              e.name = 'AbortError';
              reject(e);
              return;
            }
            sig.addEventListener(
              'abort',
              () => {
                const e = new Error('Aborted');
                e.name = 'AbortError';
                reject(e);
              },
              { once: true }
            );
          });
        }
        return jsonResponse({ success: true, series: [makeSeriesDto()] });
      }) as typeof fetch,
    });

    // Two concurrent subscribers share a single timed-out request (deduplication preserved)
    const [r1, r2] = await Promise.allSettled([
      fetchCatalogSeriesList({ limit: 20 }),
      fetchCatalogSeriesList({ limit: 20 }),
    ]);
    assert.equal(calls, 1);
    assert.equal(r1.status, 'rejected');
    assert.equal(r2.status, 'rejected');
    if (r1.status === 'rejected') {
      assert.ok(r1.reason instanceof CatalogApiError);
      assert.equal(r1.reason.reason, 'timeout');
      assert.equal(r1.reason.isTimeout, true);
      assert.equal(r1.reason.isAborted, false);
      assert.equal(r1.reason.isOffline, false);
      assert.equal(r1.reason.status, 0);
    }

    // Timeout is never cached; retry succeeds cleanly
    shouldTimeout = false;
    const recovered = await fetchCatalogSeriesList({ limit: 20, forceRefresh: true });
    assert.equal(calls, 2);
    assert.equal(recovered.length, 1);
    assert.equal(recovered[0].id, 'celestial-drift');

    // Intentional cancellation via AbortSignal on non-shared chapter fetch
    const manualController = new AbortController();
    configureCatalogClientForTests({
      timeoutMs: 5_000,
      fetchImpl: (async (_url, init) => {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => {
              const e = new Error('Aborted');
              e.name = 'AbortError';
              reject(e);
            },
            { once: true }
          );
          setTimeout(() => manualController.abort(), 5);
        });
      }) as typeof fetch,
    });

    await assert.rejects(
      () => fetchCatalogChapterById('celestial-drift', 'ch-001', { signal: manualController.signal }),
      (err: unknown) =>
        err instanceof CatalogApiError &&
        err.reason === 'aborted' &&
        err.isAborted === true &&
        err.isTimeout === false &&
        err.isOffline === false
    );

    // HTTP 503 vs network distinction
    configureCatalogClientForTests({
      timeoutMs: 5_000,
      fetchImpl: (async () => jsonResponse({ error: 'Down' }, 503)) as typeof fetch,
    });
    await assert.rejects(
      () => fetchCatalogSeriesById('celestial-drift', { forceRefresh: true }),
      (err: unknown) =>
        err instanceof CatalogApiError &&
        err.reason === 'http' &&
        err.status === 503 &&
        err.isTimeout === false &&
        err.isOffline === false
    );

    configureCatalogClientForTests({
      timeoutMs: 5_000,
      fetchImpl: (async () => {
        throw new TypeError('Failed to fetch');
      }) as typeof fetch,
    });
    await assert.rejects(
      () => fetchCatalogSeriesById('celestial-drift', { forceRefresh: true }),
      (err: unknown) =>
        err instanceof CatalogApiError &&
        err.reason === 'network' &&
        err.isOffline === true &&
        err.isTimeout === false
    );
  });

  configureCatalogClientForTests({ fetchImpl: null, now: null, timeoutMs: null });
  resetWebtoonCatalogCache();
  console.log(`\nStage 3C tests passed: ${passed}/${passed}`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
