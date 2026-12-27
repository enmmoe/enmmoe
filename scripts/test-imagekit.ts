import assert from 'node:assert/strict';
import {
  IMAGEKIT_TRANSFORMS,
  appendRetryCacheBuster,
  getConfiguredImageKitEndpoint,
  getOptimizedImageUrl,
  hydrateImageKitEndpoint,
  isImageKitUrl,
  normalizeImageKitEndpoint,
  resetImageKitEndpointCacheForTests,
  setConfiguredImageKitEndpoint,
} from '../src/utils/imagekit';
import {
  CHAPTER_PANEL_MAX_BYTES,
  detectChapterPanelMimeFromBytes,
  getPublicImageKitStatus,
  validateChapterPanelUploadInput,
  validateReturnedFilePath,
} from '../server/imagekit';

const FAKE_ENDPOINT = 'https://ik.imagekit.io/demo_enmmoe/';
const NORMALIZED_ENDPOINT = 'https://ik.imagekit.io/demo_enmmoe';

// 1. Endpoint normalization & ImageKit URL recognition
assert.equal(normalizeImageKitEndpoint(FAKE_ENDPOINT), NORMALIZED_ENDPOINT);
setConfiguredImageKitEndpoint(FAKE_ENDPOINT);
assert.equal(getConfiguredImageKitEndpoint(), NORMALIZED_ENDPOINT);

assert.equal(
  isImageKitUrl('https://ik.imagekit.io/demo_enmmoe/enmmoe/chapters/series-1/ep-1/panel-1.webp'),
  true
);
assert.equal(
  isImageKitUrl('https://ik.imagekit.io/demo_enmmoe/covers/series-1.jpg?v=2'),
  true
);

// 2. Invalid or untrusted ImageKit host & tenant rejection
assert.equal(normalizeImageKitEndpoint('http://ik.imagekit.io/demo_enmmoe'), null);
assert.equal(normalizeImageKitEndpoint('https://ik.imagekit.io'), null);
assert.equal(normalizeImageKitEndpoint('https://ik.imagekit.io.attacker.example/demo_enmmoe'), null);
assert.equal(normalizeImageKitEndpoint('https://user:pass@ik.imagekit.io/demo_enmmoe'), null);
assert.equal(normalizeImageKitEndpoint('https://ik.imagekit.io/demo_enmmoe?tr=w-100'), null);

assert.equal(
  isImageKitUrl('https://ik.imagekit.io/other_tenant/chapters/series-1/ep-1/panel-1.webp'),
  false
);
assert.equal(
  isImageKitUrl('https://ik.imagekit.io.evil.example/demo_enmmoe/panel-1.webp'),
  false
);
assert.equal(
  isImageKitUrl('http://ik.imagekit.io/demo_enmmoe/panel-1.webp'),
  false
);
assert.equal(
  isImageKitUrl('https://user:pass@ik.imagekit.io/demo_enmmoe/panel-1.webp'),
  false
);
assert.equal(
  isImageKitUrl('https://ik.imagekit.io/demo_enmmoe/../other_tenant/secret.webp'),
  false
);

// 3. External URL & bundled/local asset preservation (never mutated)
const unsplashUrl = 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=900&auto=format&q=85';
const bundledWebp = '/assets/otherworldly_family_cover-abc123.webp';
const dataUri = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=';
const otherTenantUrl = 'https://ik.imagekit.io/other_tenant/panel-1.webp';

assert.equal(getOptimizedImageUrl(unsplashUrl, { variant: 'panel' }), unsplashUrl);
assert.equal(getOptimizedImageUrl(bundledWebp, { variant: 'cover' }), bundledWebp);
assert.equal(getOptimizedImageUrl(dataUri, { variant: 'thumbnail' }), dataUri);
assert.equal(getOptimizedImageUrl(otherTenantUrl, { variant: 'panel' }), otherTenantUrl);

// 4. Transformation parameter handling (panel, cover, thumbnail) & duplicate avoidance
const rawPanel = 'https://ik.imagekit.io/demo_enmmoe/enmmoe/chapters/s1/ep1/panel-001.webp';
const transformedPanel = getOptimizedImageUrl(rawPanel, { variant: 'panel' });
assert.equal(
  transformedPanel,
  `${rawPanel}?tr=${IMAGEKIT_TRANSFORMS.panel}`
);
assert.equal(
  transformedPanel,
  'https://ik.imagekit.io/demo_enmmoe/enmmoe/chapters/s1/ep1/panel-001.webp?tr=f-auto,q-82,w-1080,c-at_max'
);

const rawCover = 'https://ik.imagekit.io/demo_enmmoe/enmmoe/covers/s1.jpg';
assert.equal(
  getOptimizedImageUrl(rawCover, { variant: 'cover' }),
  'https://ik.imagekit.io/demo_enmmoe/enmmoe/covers/s1.jpg?tr=f-auto,q-82,w-720,c-at_max'
);

const rawThumb = 'https://ik.imagekit.io/demo_enmmoe/enmmoe/thumbs/ep1.png';
assert.equal(
  getOptimizedImageUrl(rawThumb, { variant: 'thumbnail' }),
  'https://ik.imagekit.io/demo_enmmoe/enmmoe/thumbs/ep1.png?tr=f-auto,q-80,w-400,c-at_max'
);

// Duplicate transform avoidance (idempotent + path-based tr:)
assert.equal(getOptimizedImageUrl(transformedPanel, { variant: 'panel' }), transformedPanel);
const alreadyQueryTr = 'https://ik.imagekit.io/demo_enmmoe/panel.webp?tr=w-600&v=2';
assert.equal(getOptimizedImageUrl(alreadyQueryTr, { variant: 'panel' }), alreadyQueryTr);
const alreadyPathTr = 'https://ik.imagekit.io/demo_enmmoe/tr:w-600,q-80/panel.webp';
assert.equal(getOptimizedImageUrl(alreadyPathTr, { variant: 'panel' }), alreadyPathTr);

// 5. Existing query parameter & hash preservation
const panelWithQuery = 'https://ik.imagekit.io/demo_enmmoe/enmmoe/chapters/s1/ep1/p1.webp?v=3&updatedAt=1700000#page';
assert.equal(
  getOptimizedImageUrl(panelWithQuery, { variant: 'panel' }),
  'https://ik.imagekit.io/demo_enmmoe/enmmoe/chapters/s1/ep1/p1.webp?v=3&updatedAt=1700000&tr=f-auto,q-82,w-1080,c-at_max#page'
);

// 6. Retry cache-busting compatibility (no retry param on retryCount=0; clean merge on retryCount>0)
assert.equal(appendRetryCacheBuster(transformedPanel, 0), transformedPanel);
const retriedOnce = appendRetryCacheBuster(transformedPanel, 1);
assert.equal(
  retriedOnce,
  'https://ik.imagekit.io/demo_enmmoe/enmmoe/chapters/s1/ep1/panel-001.webp?tr=f-auto,q-82,w-1080,c-at_max&retry=1'
);
const retriedTwice = appendRetryCacheBuster(retriedOnce, 2);
assert.equal(
  retriedTwice,
  'https://ik.imagekit.io/demo_enmmoe/enmmoe/chapters/s1/ep1/panel-001.webp?tr=f-auto,q-82,w-1080,c-at_max&retry=2'
);
assert.equal(appendRetryCacheBuster(dataUri, 1), dataUri);
assert.equal(appendRetryCacheBuster('/assets/cover.webp?v=1', 1), '/assets/cover.webp?v=1&retry=1');

// 7. Confirm Stage 1 backend helpers remain intact
const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
assert.equal(detectChapterPanelMimeFromBytes(pngMagic), 'image/png');
const stage1Valid = validateChapterPanelUploadInput({
  buffer: pngMagic,
  declaredMimeType: 'image/png',
  originalName: 'panel.png',
  seriesId: 'demo-series',
  chapterId: 'ep-1',
  panelIndex: 1,
});
assert.equal(stage1Valid.ok, true);
const stage1TooLarge = validateChapterPanelUploadInput({
  buffer: Buffer.alloc(CHAPTER_PANEL_MAX_BYTES + 1, 0xff),
  declaredMimeType: 'image/jpeg',
  seriesId: 'demo-series',
  chapterId: 'ep-1',
});
assert.equal(stage1TooLarge.ok, false);
assert.equal('privateKey' in getPublicImageKitStatus(), false);
assert.equal(
  validateReturnedFilePath('/enmmoe/chapters/demo-series/ep-1/panel.png', '/enmmoe/chapters/demo-series/ep-1', 'panel.png').ok,
  true
);
assert.equal(
  validateReturnedFilePath('/enmmoe/chapters/demo-series/ep-1/../ep-2/panel.png', '/enmmoe/chapters/demo-series/ep-1', 'panel.png').ok,
  false
);
assert.equal(
  validateReturnedFilePath('/other/panel.png', '/enmmoe/chapters/demo-series/ep-1', 'panel.png').ok,
  false
);

// 8. Non-blocking /api/media/config hydration fetches strictly once and caches/reuses result
async function runHydrationTests() {
  const originalWindow = (globalThis as Record<string, unknown>).window;
  const originalFetch = globalThis.fetch;

  try {
    (globalThis as Record<string, unknown>).window = {};
    let fetchCount = 0;

    resetImageKitEndpointCacheForTests();
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      fetchCount += 1;
      assert.ok(String(input).endsWith('/api/media/config'));
      assert.equal(init?.credentials, 'omit');
      return new Response(
        JSON.stringify({
          success: true,
          storage: {
            provider: 'imagekit',
            imagekit: {
              configured: true,
              urlEndpoint: 'https://ik.imagekit.io/demo_enmmoe/',
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    // Concurrent calls (e.g., React StrictMode double mount) must fire only 1 network request
    const [r1, r2] = await Promise.all([hydrateImageKitEndpoint(), hydrateImageKitEndpoint()]);
    assert.equal(r1, 'https://ik.imagekit.io/demo_enmmoe');
    assert.equal(r2, 'https://ik.imagekit.io/demo_enmmoe');
    assert.equal(fetchCount, 1);

    // Subsequent calls reuse cached endpoint with zero extra network calls
    const r3 = await hydrateImageKitEndpoint();
    assert.equal(r3, 'https://ik.imagekit.io/demo_enmmoe');
    assert.equal(fetchCount, 1);
    assert.equal(getConfiguredImageKitEndpoint(), 'https://ik.imagekit.io/demo_enmmoe');

    // Untrusted endpoint returned by /api/media/config is rejected and still cached once
    resetImageKitEndpointCacheForTests();
    fetchCount = 0;
    globalThis.fetch = (async () => {
      fetchCount += 1;
      return new Response(
        JSON.stringify({
          success: true,
          storage: {
            provider: 'imagekit',
            imagekit: {
              configured: true,
              urlEndpoint: 'https://ik.imagekit.io.evil.example/demo_enmmoe',
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const badEndpoint = await hydrateImageKitEndpoint();
    const badEndpointSecondCall = await hydrateImageKitEndpoint();
    assert.equal(badEndpoint, null);
    assert.equal(badEndpointSecondCall, null);
    assert.equal(fetchCount, 1);
  } finally {
    if (originalWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = originalWindow;
    }
    globalThis.fetch = originalFetch;
    resetImageKitEndpointCacheForTests();
  }
}

await runHydrationTests();
console.log('ALL_STAGE2_IMAGEKIT_TESTS_PASSED');
