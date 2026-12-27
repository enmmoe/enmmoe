import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import {
  CATALOG_READY_SQL,
  defaultCheckCatalogReady,
  registerWebtoonCatalogRoutes,
} from '../server/webtoonCatalogRoutes.js';
import { parsePathToRoute } from '../src/navigation/types.js';
import {
  AdminCatalogApiError,
  DEFAULT_UPLOAD_TIMEOUT_MS,
  isValidStudioSlug,
  parseRetryAfterSeconds,
  replaceStudioPanel,
  suggestStudioSlug,
  uploadMediaWithProgress,
  uploadStudioChapterThumbnail,
  uploadStudioPanel,
  uploadStudioSeriesArtwork,
  validateStudioImageFile,
} from '../src/utils/adminCatalogApi.js';
import {
  API_SECURITY_HEADERS,
  applyApiSecurityHeaders,
  clearAuthSession,
  setAuthenticatedUserId,
} from '../src/utils/socialSync.js';
import {
  applyInsertedPanelOrder,
  applyManualPauseDuringRateLimit,
  applyRateLimitAutoResume,
  collectCompletedOrderAnchors,
  computeFileSha256Hex,
  computeTargetPanelOrder,
  findEarlierUnreconciledItem,
  formatStudioLoadError,
  mergeServerPanelsPreservingOrder,
  reconcileAbortedUpload,
} from '../src/components/studio/uploadQueueLogic.js';
import type { PanelUploadQueueItem, StudioPanel } from '../src/components/studio/studioTypes.js';

let passed = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

function createTestServer(opts: {
  authStatus?: 200 | 401;
  ownerStatus?: 200 | 403 | 503;
  catalogReady?: boolean;
  adminStatusLimiter?: express.RequestHandler;
  onOwnerCheck?: () => void;
}): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const app = express();
  app.use(express.json());

  const requireAuth: express.RequestHandler = (req, res, next) => {
    if ((opts.authStatus ?? 200) === 401) {
      res.status(401).json({ success: false, error: 'Authentication required' });
      return;
    }
    (req as express.Request & { auth?: { userId: string } }).auth = {
      userId: 'owner-user-1',
    };
    next();
  };

  const requireOwnerAdmin: express.RequestHandler = (_req, res, next) => {
    opts.onOwnerCheck?.();
    const status = opts.ownerStatus ?? 200;
    if (status === 403) {
      res.status(403).json({ success: false, error: 'Forbidden' });
      return;
    }
    if (status === 503) {
      res.status(503).json({ success: false, error: 'Database unavailable' });
      return;
    }
    next();
  };

  const passThrough: express.RequestHandler = (_req, _res, next) => next();

  registerWebtoonCatalogRoutes({
    app,
    requireAuth,
    requireOwnerAdmin,
    parseSingleImageUpload: passThrough,
    adminWriteLimiter: passThrough,
    adminUploadLimiter: passThrough,
    adminStatusLimiter: opts.adminStatusLimiter,
    asyncHandler: (fn) => (req, res, next) => {
      Promise.resolve(fn(req, res, next)).catch(next);
    },
    checkCatalogReady: async () => opts.catalogReady ?? false,
  });

  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise<void>((res) => server.close(() => res())),
      });
    });
  });
}

async function run() {
  // 1. Studio status endpoint fails closed for anonymous requests
  await test('GET /api/admin/studio/status returns 401 when unauthenticated', async () => {
    const srv = await createTestServer({ authStatus: 401 });
    try {
      const r = await fetch(`${srv.baseUrl}/api/admin/studio/status`);
      assert.equal(r.status, 401);
    } finally {
      await srv.close();
    }
  });

  // 2. Studio status endpoint fails closed for non-owner users
  await test('GET /api/admin/studio/status returns 403 for non-owner', async () => {
    const srv = await createTestServer({ authStatus: 200, ownerStatus: 403 });
    try {
      const r = await fetch(`${srv.baseUrl}/api/admin/studio/status`);
      assert.equal(r.status, 403);
    } finally {
      await srv.close();
    }
  });

  // 3. Studio status endpoint returns 503 when DB unavailable
  await test('GET /api/admin/studio/status returns 503 when DB unconfigured', async () => {
    const srv = await createTestServer({ authStatus: 200, ownerStatus: 503 });
    try {
      const r = await fetch(`${srv.baseUrl}/api/admin/studio/status`);
      assert.equal(r.status, 503);
    } finally {
      await srv.close();
    }
  });

  // 4. Studio status works independently of migrations 004 & 005 and leaks no secrets/IDs
  await test('GET /api/admin/studio/status returns 200 with catalogReady=false and no sensitive fields', async () => {
    const srv = await createTestServer({ authStatus: 200, ownerStatus: 200, catalogReady: false });
    try {
      const r = await fetch(`${srv.baseUrl}/api/admin/studio/status`);
      assert.equal(r.status, 200);
      const raw = await r.text();
      const body = JSON.parse(raw) as Record<string, unknown>;
      assert.equal(body.success, true);
      assert.equal(body.authorized, true);
      assert.equal(body.catalogReady, false);
      assert.ok(body.storage && typeof body.storage === 'object');
      const storage = body.storage as Record<string, unknown>;
      assert.equal(typeof storage.configured, 'boolean');
      assert.equal(typeof storage.uploadMode, 'string');
      assert.equal(typeof storage.maxFileBytes, 'number');
      assert.ok(Array.isArray(storage.allowedMimeTypes));
      for (const forbidden of [
        'adminUserId',
        'ownerUserId',
        'username',
        'email',
        'urlEndpoint',
        'privateKey',
        'publicKey',
        'IMAGEKIT_PRIVATE_KEY',
        'IMAGEKIT_PUBLIC_KEY',
        'owner-user-1',
      ]) {
        assert.equal(
          raw.includes(forbidden),
          false,
          `Studio status response leaked forbidden field/value: ${forbidden}`
        );
      }
    } finally {
      await srv.close();
    }
  });

  // 5. Clear artwork DELETE routes fail closed
  await test('DELETE banner and chapter thumbnail endpoints fail closed for unauthorized callers', async () => {
    const srv = await createTestServer({ authStatus: 200, ownerStatus: 403 });
    try {
      const r1 = await fetch(`${srv.baseUrl}/api/admin/webtoons/my-series/banner`, {
        method: 'DELETE',
      });
      const r2 = await fetch(
        `${srv.baseUrl}/api/admin/webtoons/my-series/chapters/ep-1/thumbnail`,
        { method: 'DELETE' }
      );
      assert.equal(r1.status, 403);
      assert.equal(r2.status, 403);
    } finally {
      await srv.close();
    }
  });

  // 6. Clear artwork DELETE routes validate slug format and require configured catalog DB
  await test('DELETE banner and chapter thumbnail reject invalid slugs before DB mutation', async () => {
    const srv = await createTestServer({ authStatus: 200, ownerStatus: 200, catalogReady: true });
    try {
      const r1 = await fetch(`${srv.baseUrl}/api/admin/webtoons/bad..slug/banner`, {
        method: 'DELETE',
      });
      const r2 = await fetch(
        `${srv.baseUrl}/api/admin/webtoons/my-series/chapters/bad..chapter/thumbnail`,
        { method: 'DELETE' }
      );
      // Either 503 (DB unconfigured in test sandbox) or 400/404 (invalid slug) — never 200!
      assert.notEqual(r1.status, 200);
      assert.notEqual(r2.status, 200);
      assert.ok([400, 404, 503].includes(r1.status), `Unexpected status ${r1.status}`);
      assert.ok([400, 404, 503].includes(r2.status), `Unexpected status ${r2.status}`);
    } finally {
      await srv.close();
    }
  });

  // 7. Navigation route parsing
  await test('parsePathToRoute handles /studio routes without breaking /pulse', () => {
    const root = parsePathToRoute('/studio');
    assert.equal(root.type, 'studio');
    assert.equal(root.path, '/studio');
    if (root.type === 'studio') {
      assert.equal(root.seriesId, undefined);
      assert.equal(root.chapterId, undefined);
    }

    const ser = parsePathToRoute('/studio/series/celestial-drift');
    assert.equal(ser.type, 'studio');
    if (ser.type === 'studio') {
      assert.equal(ser.seriesId, 'celestial-drift');
      assert.equal(ser.chapterId, undefined);
    }

    const ch = parsePathToRoute('/studio/series/celestial-drift/chapter/ep-1');
    assert.equal(ch.type, 'studio');
    if (ch.type === 'studio') {
      assert.equal(ch.seriesId, 'celestial-drift');
      assert.equal(ch.chapterId, 'ep-1');
    }

    assert.equal(parsePathToRoute('/pulse').type, 'pulse');
  });

  // 8. Client helpers: slug, Retry-After, file validation, shared security headers
  await test('adminCatalogApi validation and Retry-After helpers work properly', () => {
    assert.equal(isValidStudioSlug('echoes-of-dawn'), true);
    assert.equal(isValidStudioSlug('ep_1-intro'), true);
    assert.equal(isValidStudioSlug('-bad'), false);
    assert.equal(isValidStudioSlug('bad/slug'), false);
    assert.equal(suggestStudioSlug('  Echoes of Dawn!!  '), 'echoes-of-dawn');

    assert.equal(parseRetryAfterSeconds('45'), 45);
    assert.equal(parseRetryAfterSeconds('999'), 300);
    assert.equal(parseRetryAfterSeconds(null, 12), 12);
    const futureDate = new Date(Date.now() + 20_000).toUTCString();
    const fromDate = parseRetryAfterSeconds(futureDate);
    assert.ok(fromDate >= 15 && fromDate <= 25, `Unexpected Retry-After date seconds: ${fromDate}`);

    assert.deepEqual(
      validateStudioImageFile({ name: 'ok.webp', type: 'image/webp', size: 1024 }),
      { ok: true }
    );
    assert.equal(
      validateStudioImageFile({ name: 'empty.png', type: 'image/png', size: 0 }).ok,
      false
    );
    assert.equal(
      validateStudioImageFile({ name: 'huge.jpg', type: 'image/jpeg', size: 10 * 1024 * 1024 }).ok,
      false
    );
    assert.equal(
      validateStudioImageFile({ name: 'bad.svg', type: 'image/svg+xml', size: 512 }).ok,
      false
    );

    const captured: Record<string, string> = {};
    applyApiSecurityHeaders((k, v) => {
      captured[k] = v;
    });
    assert.equal(captured['X-Requested-With'], API_SECURITY_HEADERS['X-Requested-With']);
    assert.equal(captured['X-Requested-With'], 'enmmoe');
  });

  // 9. Static security guardrails across Studio UI components
  await test('Studio UI components stay provider-neutral and free of role/storage leaks', () => {
    const studioDir = path.resolve(process.cwd(), 'src/components/studio');
    const files = fs.readdirSync(studioDir).filter((f) => /\.(ts|tsx)$/.test(f));
    assert.ok(files.length >= 6, 'Expected all Studio component files');

    for (const file of files) {
      const content = fs.readFileSync(path.join(studioDir, file), 'utf8');
      assert.equal(/imagekit/i.test(content), false, `${file} leaked ImageKit reference`);
      assert.equal(content.includes('IMAGEKIT_'), false, `${file} leaked IMAGEKIT_ env reference`);
      assert.equal(content.includes('currentUser.role'), false, `${file} checked currentUser.role`);
      assert.equal(content.includes('localStorage'), false, `${file} accessed localStorage directly`);
      assert.equal(
        content.includes('/api/webtoons/'),
        false,
        `${file} called public /api/webtoons/ endpoint directly`
      );
    }
  });

  // 10. SettingsView & WebtoonReaderModal & adminCatalogApi contract checks
  await test('SettingsView, WebtoonReaderModal, and adminCatalogApi enforce Stage 3D contracts', () => {
    const settingsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/SettingsView.tsx'),
      'utf8'
    );
    assert.ok(settingsSrc.includes('fetchStudioStatus'));
    assert.ok(settingsSrc.includes('suppressSessionExpired: true'));
    assert.equal(settingsSrc.includes('currentUser.role'), false);

    const readerSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/WebtoonReaderModal.tsx'),
      'utf8'
    );
    assert.ok(readerSrc.includes('isPreviewMode'));
    assert.ok(readerSrc.includes('!isPreviewMode && bookId'));
    assert.ok(readerSrc.includes('if (isPreviewMode) return;'));
    assert.ok(readerSrc.includes('if (isPreviewMode || !bookId || !epId) return;'));

    const adminApiSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/utils/adminCatalogApi.ts'),
      'utf8'
    );
    assert.ok(adminApiSrc.includes('invalidateWebtoonCatalogCache'));
    assert.ok(adminApiSrc.includes('applyApiSecurityHeaders'));
    assert.ok(adminApiSrc.includes('withCredentials = true'));
    assert.ok(adminApiSrc.includes('handleApiUnauthorized'));
  });

  // 11. Migrations 001-005 remain intact (+ unapplied 006_complete_product_and_security.sql)
  await test('db/migrations contains exact migrations 001 through 006', () => {
    const migDir = path.resolve(process.cwd(), 'db/migrations');
    const files = fs.readdirSync(migDir).sort();
    assert.equal(files.length, 6, `Expected 6 migrations, found: ${files.join(', ')}`);
    assert.ok(files[0].startsWith('001_'));
    assert.ok(files[1].startsWith('002_'));
    assert.ok(files[2].startsWith('003_'));
    assert.ok(files[3].startsWith('004_'));
    assert.ok(files[4].startsWith('005_'));
    assert.equal(files[5], '006_complete_product_and_security.sql');
  });

  // 12. Server Retry-After & CORS exposure + Studio status rate limiter
  await test('server.ts exposes Retry-After over CORS and sets Retry-After on 429', async () => {
    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
    assert.ok(serverSrc.includes("'Access-Control-Expose-Headers', 'Retry-After'"));
    assert.ok(serverSrc.includes("res.setHeader('Retry-After', String(retryAfterSeconds))"));
    assert.ok(serverSrc.includes('adminStudioStatusLimiter'));
    assert.ok(serverSrc.includes('adminStatusLimiter: adminStudioStatusLimiter'));

    let ownerChecks = 0;
    let hits = 0;
    const limiter: express.RequestHandler = (_req, res, next) => {
      hits += 1;
      if (hits > 1) {
        res.setHeader('Retry-After', '12');
        res.status(429).json({ error: 'Too many checks' });
        return;
      }
      next();
    };
    const srv = await createTestServer({
      authStatus: 200,
      ownerStatus: 200,
      catalogReady: false,
      adminStatusLimiter: limiter,
      onOwnerCheck: () => {
        ownerChecks += 1;
      },
    });
    try {
      const r1 = await fetch(`${srv.baseUrl}/api/admin/studio/status`);
      assert.equal(r1.status, 200);
      assert.equal(ownerChecks, 1);

      const r2 = await fetch(`${srv.baseUrl}/api/admin/studio/status`);
      assert.equal(r2.status, 429);
      assert.equal(r2.headers.get('retry-after'), '12');
      // Limiter must short-circuit BEFORE hitting live owner DB verification
      assert.equal(ownerChecks, 1);
    } finally {
      await srv.close();
    }
  });

  // 13. catalogReady SQL checks migration 004/005 tables, functions, and enabled triggers ('O', 'A')
  await test('defaultCheckCatalogReady verifies migration 004/005 tables, functions, and O/A triggers', async () => {
    assert.ok(CATALOG_READY_SQL.includes('pg_trigger'));
    assert.ok(CATALOG_READY_SQL.includes("tg.tgenabled IN ('O', 'A')"));
    assert.equal(CATALOG_READY_SQL.includes("tg.tgenabled <> 'D'"), false);
    assert.ok(CATALOG_READY_SQL.includes('pg_proc'));
    assert.ok(CATALOG_READY_SQL.includes('to_regclass'));

    // Unconfigured DB fails closed without issuing queries
    let queried = false;
    const unconfigured = await defaultCheckCatalogReady(
      async () => {
        queried = true;
        return { rows: [{ ready: true }] };
      },
      () => false
    );
    assert.equal(unconfigured, false);
    assert.equal(queried, false);

    // Query error fails closed
    const errored = await defaultCheckCatalogReady(
      async () => {
        throw new Error('connection refused');
      },
      () => true
    );
    assert.equal(errored, false);

    // Missing/replica-only ('R') or disabled ('D') trigger reported as ready:false
    const notReady = await defaultCheckCatalogReady(
      async () => ({ rows: [{ ready: false }] }),
      () => true
    );
    assert.equal(notReady, false);

    // All required tables, functions, and O/A triggers present -> ready:true
    const ready = await defaultCheckCatalogReady(
      async (sql, values) => {
        assert.equal(sql, CATALOG_READY_SQL);
        assert.ok(Array.isArray(values) && values.length === 7);
        return { rows: [{ ready: true }] };
      },
      () => true
    );
    assert.equal(ready, true);

    // Also verify default behavior with DATABASE_URL unset fails closed
    const prevDbUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      const envReady = await defaultCheckCatalogReady();
      assert.equal(envReady, false);
    } finally {
      if (prevDbUrl !== undefined) process.env.DATABASE_URL = prevDbUrl;
    }
  });

  // 14. 429 automatic upload queue resumption logic
  await test('applyRateLimitAutoResume resumes only rate-limited items and respects manual pause', () => {
    const makeItem = (
      localId: string,
      status: PanelUploadQueueItem['status'],
      pauseReason: PanelUploadQueueItem['pauseReason'] = null
    ): PanelUploadQueueItem => ({
      localId,
      file: { name: `${localId}.webp`, type: 'image/webp', size: 100 } as unknown as File,
      fileName: `${localId}.webp`,
      sizeBytes: 100,
      previewUrl: `blob:${localId}`,
      panelOrder: 1,
      intendedOrder: 1,
      progress: 0,
      status,
      pauseReason,
      error: status === 'paused' ? 'wait' : null,
      retryAfterSeconds: pauseReason === 'rate_limit' ? 5 : null,
    });

    const queue = [
      makeItem('done', 'completed'),
      makeItem('rate', 'paused', 'rate_limit'),
      makeItem('aborted', 'paused', 'aborted'),
      makeItem('bad', 'failed'),
      makeItem('gone', 'cancelled'),
    ];

    const auto = applyRateLimitAutoResume(queue, 'rate_limit');
    assert.equal(auto.shouldResume, true);
    assert.equal(auto.nextPauseSource, null);
    assert.equal(auto.nextQueue[0].status, 'completed');
    assert.equal(auto.nextQueue[1].status, 'queued');
    assert.equal(auto.nextQueue[1].error, null);
    assert.equal(auto.nextQueue[1].retryAfterSeconds, null);
    assert.equal(auto.nextQueue[2].status, 'paused'); // aborted stays paused until user action
    assert.equal(auto.nextQueue[3].status, 'failed'); // failed not touched by auto-resume
    assert.equal(auto.nextQueue[4].status, 'cancelled');

    const manual = applyRateLimitAutoResume(queue, 'manual');
    assert.equal(manual.shouldResume, false);
    assert.equal(manual.nextPauseSource, 'manual');
    assert.equal(manual.nextQueue[1].status, 'paused');
  });

  // 15. Upload abort reconciliation prevents blind duplicate uploads
  await test('reconcileAbortedUpload distinguishes missing, exact match, and ambiguous server states', () => {
    const makePanel = (id: string, order: number, sizeBytes: number, mimeType: string): StudioPanel => ({
      id,
      chapterId: 'ch-1',
      seriesId: 's-1',
      panelOrder: order,
      cdnUrl: `https://cdn.example.com/${id}.jpg`,
      mimeType,
      sizeBytes,
      width: 800,
      height: 1200,
      createdAt: 1,
      updatedAt: 1,
    });

    const item = {
      sizeBytes: 2048,
      file: { type: 'image/jpg' } as File,
      baselinePanelIds: ['p-1'],
    };

    assert.deepEqual(reconcileAbortedUpload(item, [makePanel('p-1', 1, 1024, 'image/png')]), {
      outcome: 'missing',
    });

    const matched = reconcileAbortedUpload(item, [
      makePanel('p-1', 1, 1024, 'image/png'),
      makePanel('p-2', 2, 2048, 'image/jpeg'),
    ]);
    assert.equal(matched.outcome, 'matched');
    if (matched.outcome === 'matched') {
      assert.equal(matched.panel.id, 'p-2');
    }

    const ambiguousMismatch = reconcileAbortedUpload(item, [
      makePanel('p-1', 1, 1024, 'image/png'),
      makePanel('p-2', 2, 9999, 'image/jpeg'),
    ]);
    assert.equal(ambiguousMismatch.outcome, 'ambiguous');

    const ambiguousMultiple = reconcileAbortedUpload(item, [
      makePanel('p-1', 1, 1024, 'image/png'),
      makePanel('p-2', 2, 2048, 'image/jpeg'),
      makePanel('p-3', 3, 2048, 'image/jpeg'),
    ]);
    assert.equal(ambiguousMultiple.outcome, 'ambiguous');
  });

  // 16. Deterministic panel ordering on retry & local shift-right merge
  await test('computeTargetPanelOrder and applyInsertedPanelOrder preserve selection order', () => {
    const mkPanel = (id: string, panelOrder: number): StudioPanel => ({
      id,
      chapterId: 'ch-1',
      seriesId: 's-1',
      panelOrder,
      cdnUrl: `https://cdn.example.com/${id}.webp`,
      mimeType: 'image/webp',
      sizeBytes: 500,
      width: 800,
      height: 1200,
      createdAt: 1,
      updatedAt: 1,
    });
    const mkQ = (
      localId: string,
      intendedOrder: number,
      status: PanelUploadQueueItem['status'],
      uploadedPanel?: StudioPanel
    ): PanelUploadQueueItem => ({
      localId,
      file: { name: `${localId}.webp`, type: 'image/webp', size: 500 } as unknown as File,
      fileName: `${localId}.webp`,
      sizeBytes: 500,
      previewUrl: `blob:${localId}`,
      panelOrder: intendedOrder,
      intendedOrder,
      progress: 0,
      status,
      error: null,
      retryAfterSeconds: null,
      uploadedPanel,
    });

    const pExisting = mkPanel('p-existing', 1);
    const pA = mkPanel('p-a', 2);
    const pC = mkPanel('p-c', 3);
    const queue = [
      mkQ('q-a', 2, 'completed', pA),
      mkQ('q-b', 3, 'queued'),
      mkQ('q-c', 4, 'completed', pC),
    ];

    const targetB = computeTargetPanelOrder(queue[1], queue, [pExisting, pA, pC]);
    assert.equal(targetB, 3);

    const merged = applyInsertedPanelOrder([pExisting, pA, pC], mkPanel('p-b', 3));
    assert.deepEqual(
      merged.map((p) => `${p.id}:${p.panelOrder}`),
      ['p-existing:1', 'p-a:2', 'p-b:3', 'p-c:4']
    );

    // Even if p-existing was deleted before retrying B, B still inserts ahead of C
    const targetBAfterDelete = computeTargetPanelOrder(queue[1], queue, [
      { ...pA, panelOrder: 1 },
      { ...pC, panelOrder: 2 },
    ]);
    assert.equal(targetBAfterDelete, 2);
  });

  // 17. Localized Studio load error formatting
  await test('formatStudioLoadError differentiates 404, 503, 500, and network failures', () => {
    const t = (_k: string, d?: string) => d || _k;
    assert.match(formatStudioLoadError(404, undefined, 'series', t), /series could not be found/i);
    assert.match(formatStudioLoadError(404, undefined, 'chapter', t), /chapter could not be found/i);
    assert.match(formatStudioLoadError(503, undefined, 'panels', t), /temporarily unavailable/i);
    assert.match(formatStudioLoadError(500, undefined, 'series', t), /server error/i);
    assert.match(formatStudioLoadError(0, undefined, 'panels', t), /network error/i);
  });

  // 18. Safe URL decoding & invalid slug rejection on /studio routes
  await test('parsePathToRoute decodes valid /studio slugs and rejects malformed identifiers', () => {
    const encoded = parsePathToRoute('/studio/series/celestial%2Ddrift/chapter/ep%5F1');
    assert.equal(encoded.type, 'studio');
    if (encoded.type === 'studio') {
      assert.equal(encoded.seriesId, 'celestial-drift');
      assert.equal(encoded.chapterId, 'ep_1');
    }

    const badSeries = parsePathToRoute('/studio/series/bad..slug');
    assert.equal(badSeries.type, 'studio');
    assert.equal(badSeries.path, '/studio');
    if (badSeries.type === 'studio') {
      assert.equal(badSeries.seriesId, undefined);
      assert.equal(badSeries.chapterId, undefined);
    }

    const badChapter = parsePathToRoute('/studio/series/valid-series/chapter/%E0%A4%A');
    assert.equal(badChapter.type, 'studio');
    if (badChapter.type === 'studio') {
      assert.equal(badChapter.seriesId, 'valid-series');
      assert.equal(badChapter.chapterId, undefined);
    }
  });

  // 19. Repair contract static assertions (errors, stale state, publish readiness, RTL, i18n)
  await test('Stage 3D audit repairs remain wired across Studio and Reader components', () => {
    const studioSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/studio/AdminPublishingStudio.tsx'),
      'utf8'
    );
    assert.ok(studioSrc.includes('seriesLoadError'));
    assert.ok(studioSrc.includes('panelsLoadError'));
    assert.ok(studioSrc.includes('hydratedDeepLinkKeyRef'));
    assert.ok(studioSrc.includes('setActiveChapter((prev) =>'));

    const editorSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/studio/StudioSeriesEditor.tsx'),
      'utf8'
    );
    assert.ok(editorSrc.includes('persistedMetadataComplete'));
    assert.ok(editorSrc.includes('hasUnsavedChanges'));
    assert.ok(editorSrc.includes('getLocalizedDayLabel'));
    assert.ok(editorSrc.includes('getLocalizedPlacementLabel'));

    const listSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/studio/StudioSeriesList.tsx'),
      'utf8'
    );
    assert.ok(listSrc.includes('getLocalizedPlacementLabel'));
    assert.ok(listSrc.includes('getLocalizedDayLabel'));
    assert.equal(listSrc.includes('const PLACEMENT_LABELS'), false);

    const readerSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/WebtoonReaderModal.tsx'),
      'utf8'
    );
    assert.ok(readerSrc.includes('<ChevronRight className="w-4 h-4 rtl:rotate-180" />'));
  });

  // 20. Synchronous queueRef updates prevent stale reads & repeated reconciliation GETs
  await test('StudioPanelManager updates queueRef synchronously and avoids duplicate reconciliation GETs', async () => {
    const pmSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/studio/StudioPanelManager.tsx'),
      'utf8'
    );
    assert.ok(pmSrc.includes('const commitQueue = useCallback('));
    assert.ok(pmSrc.includes('queueRef.current = next;\n      setQueue(next);'));
    // Ensure queueRef.current is never mutated inside a setQueue(...) updater callback
    assert.equal(/setQueue\(\s*\([^)]*\)\s*=>[\s\S]*?queueRef\.current\s*=/.test(pmSrc), false);
    assert.ok(pmSrc.includes('const liveItem = queueRef.current.find((it) => it.localId === nextItem.localId);'));

    // Async driver reproducing deferred React state updates: even if setQueue never flushes
    // synchronously, commitQueue keeps queueRef synchronized so a matched item triggers ONE GET.
    const validSha = 'a'.repeat(64);
    const serverPanel: StudioPanel = {
      id: 'p-matched',
      chapterId: 'ch-1',
      seriesId: 's-1',
      panelOrder: 1,
      cdnUrl: 'https://cdn.example.com/p-matched.webp',
      mimeType: 'image/webp',
      sizeBytes: 2048,
      width: 800,
      height: 1200,
      sha256: validSha,
      createdAt: 1,
      updatedAt: 1,
    };

    let queueRefCurrent: PanelUploadQueueItem[] = [
      {
        localId: 'q-reconcile',
        file: { name: 'a.webp', type: 'image/webp', size: 2048 } as unknown as File,
        fileName: 'a.webp',
        sizeBytes: 2048,
        previewUrl: 'blob:a',
        panelOrder: 1,
        intendedOrder: 1,
        progress: 0,
        status: 'queued',
        pauseReason: 'aborted',
        needsReconcile: true,
        baselinePanelIds: [],
        sha256: validSha,
        error: null,
        retryAfterSeconds: null,
      },
    ];
    let pendingStateFlushes = 0;
    const commitQueue = (
      updater: (prev: ReadonlyArray<PanelUploadQueueItem>) => PanelUploadQueueItem[]
    ) => {
      const next = updater(queueRefCurrent);
      queueRefCurrent = next;
      pendingStateFlushes += 1; // intentionally NOT flushed synchronously
      return next;
    };

    let getCount = 0;
    let uploadCount = 0;
    while (true) {
      const nextItem = queueRefCurrent.find((it) => it.status === 'queued');
      if (!nextItem) break;
      if (nextItem.needsReconcile) {
        getCount += 1;
        const result = reconcileAbortedUpload(nextItem, [serverPanel]);
        if (result.outcome === 'matched') {
          commitQueue((prev) =>
            prev.map((it) =>
              it.localId === nextItem.localId
                ? {
                    ...it,
                    status: 'completed',
                    progress: 100,
                    needsReconcile: false,
                    uploadedPanel: result.panel,
                  }
                : it
            )
          );
          continue;
        }
      }
      uploadCount += 1;
      break;
    }

    assert.equal(getCount, 1);
    assert.equal(uploadCount, 0);
    assert.equal(queueRefCurrent[0].status, 'completed');
    assert.ok(pendingStateFlushes >= 1);
  });

  // 21. Removing an actively uploading item aborts it and drains remaining queued items
  await test('Removing an active upload continues remaining queued items unless paused', async () => {
    const pmSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/studio/StudioPanelManager.tsx'),
      'utf8'
    );
    assert.ok(pmSrc.includes('if (!isPausedRef.current) continue;'));
    assert.ok(
      pmSrc.includes('}, [queue, isPaused, rateLimitCountdown, isRunning, runSequentialQueue]);')
    );

    const mkItem = (localId: string): PanelUploadQueueItem => ({
      localId,
      file: { name: `${localId}.webp`, type: 'image/webp', size: 1024 } as unknown as File,
      fileName: `${localId}.webp`,
      sizeBytes: 1024,
      previewUrl: `blob:${localId}`,
      panelOrder: 1,
      intendedOrder: 1,
      progress: 0,
      status: 'queued',
      error: null,
      retryAfterSeconds: null,
    });

    let queueRefCurrent: PanelUploadQueueItem[] = [mkItem('q-1'), mkItem('q-2')];
    const isPausedRef = { current: false };
    let activeAbort: AbortController | null = null;
    const completedIds: string[] = [];

    const commitQueue = (
      updater: (prev: ReadonlyArray<PanelUploadQueueItem>) => PanelUploadQueueItem[]
    ) => {
      const next = updater(queueRefCurrent);
      queueRefCurrent = next;
      return next;
    };

    const removeItem = (localId: string) => {
      const wasUploading = queueRefCurrent.find((it) => it.localId === localId)?.status === 'uploading';
      commitQueue((prev) => prev.filter((it) => it.localId !== localId));
      if (wasUploading) activeAbort?.abort();
    };

    const runLoop = async () => {
      while (!isPausedRef.current) {
        const nextItem = queueRefCurrent.find((it) => it.status === 'queued');
        if (!nextItem) break;
        const controller = new AbortController();
        activeAbort = controller;
        commitQueue((prev) =>
          prev.map((it) => (it.localId === nextItem.localId ? { ...it, status: 'uploading' } : it))
        );
        try {
          if (nextItem.localId === 'q-1') {
            await new Promise<void>((_resolve, reject) => {
              controller.signal.addEventListener('abort', () => reject(new Error('aborted')));
              setTimeout(() => removeItem('q-1'), 5);
            });
          } else {
            await Promise.resolve();
          }
          completedIds.push(nextItem.localId);
          commitQueue((prev) =>
            prev.map((it) => (it.localId === nextItem.localId ? { ...it, status: 'completed' } : it))
          );
        } catch {
          if (controller.signal.aborted) {
            const stillPresent = queueRefCurrent.find((it) => it.localId === nextItem.localId);
            if (!stillPresent) {
              if (!isPausedRef.current) continue;
              break;
            }
          }
        } finally {
          activeAbort = null;
        }
      }
    };

    await runLoop();
    assert.deepEqual(completedIds, ['q-2']);
    assert.equal(queueRefCurrent.length, 1);
    assert.equal(queueRefCurrent[0].localId, 'q-2');
    assert.equal(queueRefCurrent[0].status, 'completed');
  });

  // 22. i18n stabilizes t/tPlural/setLanguage and Studio guards status re-checks
  await test('i18n keeps t/tPlural/setLanguage stable and Studio preserves active editors on status re-check', () => {
    const i18nSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/utils/i18n.tsx'), 'utf8');
    assert.ok(i18nSrc.includes('const languageRef = useRef<LanguageCode>(language);'));
    assert.ok(i18nSrc.includes('const setLanguage = useCallback((lang: LanguageCode) => {'));
    assert.ok(i18nSrc.includes('const t = useCallback((key: string, defaultVal?: string, vars?: TranslationVars): string => {'));
    assert.ok(i18nSrc.includes('[language, catalogVersion, setLanguage, t, tPlural, isRtl]'));

    const studioSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/studio/AdminPublishingStudio.tsx'),
      'utf8'
    );
    assert.ok(studioSrc.includes('statusAuthorizedRef'));
    assert.ok(studioSrc.includes('clearInMemoryDraftState'));
    assert.ok(studioSrc.includes('setAccessDenied(true)'));
  });

  // 23. SHA-256 computation & strict hash-based aborted upload reconciliation
  await test('computeFileSha256Hex and reconcileAbortedUpload match by SHA-256 and reject conflicting hashes', async () => {
    const payload = new TextEncoder().encode('enmmoe-panel-bytes');
    const expectedHash = await computeFileSha256Hex({
      arrayBuffer: async () => payload.buffer.slice(payload.byteOffset, payload.byteOffset + payload.byteLength),
    });
    assert.ok(expectedHash && /^[0-9a-f]{64}$/.test(expectedHash));

    const otherHash = 'b'.repeat(64);
    const mkPanel = (id: string, sha256: string | null | undefined, sizeBytes = 1024): StudioPanel => ({
      id,
      chapterId: 'ch-1',
      seriesId: 's-1',
      panelOrder: 1,
      cdnUrl: `https://cdn.example.com/${id}.webp`,
      mimeType: 'image/webp',
      sizeBytes,
      width: 800,
      height: 1200,
      sha256,
      createdAt: 1,
      updatedAt: 1,
    });

    const item = {
      sizeBytes: 1024,
      file: { type: 'image/webp' } as File,
      baselinePanelIds: ['p-base'],
      sha256: expectedHash,
    };

    // Baseline panel with same SHA-256 is NEVER matched
    assert.deepEqual(reconcileAbortedUpload(item, [mkPanel('p-base', expectedHash)]), {
      outcome: 'missing',
    });

    // Unique new panel matching SHA-256 returns matchMethod='sha256'
    const hashMatched = reconcileAbortedUpload(item, [
      mkPanel('p-base', expectedHash),
      mkPanel('p-new', expectedHash.toUpperCase()),
    ]);
    assert.equal(hashMatched.outcome, 'matched');
    if (hashMatched.outcome === 'matched') {
      assert.equal(hashMatched.panel.id, 'p-new');
      assert.equal(hashMatched.matchMethod, 'sha256');
    }

    // Same size & MIME but DIFFERENT SHA-256 must fail closed as ambiguous (no weak fallback)
    const hashConflict = reconcileAbortedUpload(item, [
      mkPanel('p-base', expectedHash),
      mkPanel('p-other', otherHash, 1024),
    ]);
    assert.equal(hashConflict.outcome, 'ambiguous');

    // When server omits sha256, unique size+MIME falls back with matchMethod='metadata'
    const metaFallback = reconcileAbortedUpload(item, [
      mkPanel('p-base', null),
      mkPanel('p-new', null, 1024),
    ]);
    assert.equal(metaFallback.outcome, 'matched');
    if (metaFallback.outcome === 'matched') {
      assert.equal(metaFallback.matchMethod, 'metadata');
    }

    // Ensure adminCatalogApi mapStudioPanel preserves normalized lowercase sha256
    const adminApiSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/utils/adminCatalogApi.ts'),
      'utf8'
    );
    assert.ok(adminApiSrc.includes('r.sha256.trim().toLowerCase()'));
  });

  // 24. Unsaved manual panel order preservation & conflict notice
  await test('mergeServerPanelsPreservingOrder keeps dirty local order and flags server conflicts', () => {
    const mk = (id: string, panelOrder: number, width = 800): StudioPanel => ({
      id,
      chapterId: 'ch-1',
      seriesId: 's-1',
      panelOrder,
      cdnUrl: `https://cdn.example.com/${id}.webp`,
      mimeType: 'image/webp',
      sizeBytes: 500,
      width,
      height: 1200,
      createdAt: 1,
      updatedAt: 1,
    });

    const dirtyLocal = [mk('p-2', 2), mk('p-1', 1)];
    const serverWithNew = [mk('p-1', 1, 900), mk('p-2', 2), mk('p-3', 3)];
    const mergedDirty = mergeServerPanelsPreservingOrder(dirtyLocal, serverWithNew, true);
    assert.equal(mergedDirty.isOrderDirty, true);
    assert.equal(mergedDirty.hasConflict, true);
    assert.deepEqual(
      mergedDirty.panels.map((p) => p.id),
      ['p-2', 'p-1', 'p-3']
    );
    // Updated metadata from server is preserved
    assert.equal(mergedDirty.panels[1].width, 900);

    const cleanMerge = mergeServerPanelsPreservingOrder(dirtyLocal, serverWithNew, false);
    assert.equal(cleanMerge.isOrderDirty, false);
    assert.equal(cleanMerge.hasConflict, false);
    assert.deepEqual(
      cleanMerge.panels.map((p) => p.id),
      ['p-1', 'p-2', 'p-3']
    );
  });

  // 25. Manual pause button during active 429 countdown overrides auto-resume
  await test('applyManualPauseDuringRateLimit prevents subsequent auto-resume', () => {
    const queue: PanelUploadQueueItem[] = [
      {
        localId: 'q-rl',
        file: { name: 'a.webp', type: 'image/webp', size: 100 } as unknown as File,
        fileName: 'a.webp',
        sizeBytes: 100,
        previewUrl: 'blob:a',
        panelOrder: 1,
        intendedOrder: 1,
        progress: 0,
        status: 'paused',
        pauseReason: 'rate_limit',
        error: 'wait',
        retryAfterSeconds: 20,
      },
    ];

    const held = applyManualPauseDuringRateLimit(queue);
    assert.equal(held.nextPauseSource, 'manual');
    assert.equal(held.nextQueue[0].pauseReason, 'manual');
    assert.equal(held.nextQueue[0].retryAfterSeconds, null);

    const attemptResume = applyRateLimitAutoResume(held.nextQueue, held.nextPauseSource);
    assert.equal(attemptResume.shouldResume, false);
    assert.equal(attemptResume.nextQueue[0].status, 'paused');

    const pmSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/studio/StudioPanelManager.tsx'),
      'utf8'
    );
    assert.ok(pmSrc.includes("rateLimitCountdown > 0 && pauseSource === 'rate_limit'"));
    assert.ok(pmSrc.includes('onClick={handleHoldManualPause}'));
  });

  // 26. Clear Done preserves intendedOrder anchors and prunes deleted panels
  await test('collectCompletedOrderAnchors preserves selection order across Clear Done and prunes deletions', () => {
    const mkPanel = (id: string, panelOrder: number): StudioPanel => ({
      id,
      chapterId: 'ch-1',
      seriesId: 's-1',
      panelOrder,
      cdnUrl: `https://cdn.example.com/${id}.webp`,
      mimeType: 'image/webp',
      sizeBytes: 500,
      width: 800,
      height: 1200,
      createdAt: 1,
      updatedAt: 1,
    });
    const mkQ = (
      localId: string,
      intendedOrder: number,
      status: PanelUploadQueueItem['status'],
      uploadedPanel?: StudioPanel
    ): PanelUploadQueueItem => ({
      localId,
      file: { name: `${localId}.webp`, type: 'image/webp', size: 500 } as unknown as File,
      fileName: `${localId}.webp`,
      sizeBytes: 500,
      previewUrl: `blob:${localId}`,
      panelOrder: intendedOrder,
      intendedOrder,
      progress: 0,
      status,
      error: null,
      retryAfterSeconds: null,
      uploadedPanel,
    });

    const pExisting = mkPanel('p-existing', 1);
    const pA = mkPanel('p-a', 2);
    const pC = mkPanel('p-c', 3);
    const fullQueue = [
      mkQ('q-a', 2, 'completed', pA),
      mkQ('q-b', 3, 'failed'),
      mkQ('q-c', 4, 'completed', pC),
    ];

    const anchors = collectCompletedOrderAnchors(fullQueue, [], [pExisting, pA, pC]);
    // Simulate Clear Done: only failed q-b remains in queue
    const clearedQueue = fullQueue.filter((it) => it.status !== 'completed');
    const targetB = computeTargetPanelOrder(clearedQueue[0], clearedQueue, [pExisting, pA, pC], anchors);
    assert.equal(targetB, 3);

    // Pruning removes deleted panel IDs
    const pruned = collectCompletedOrderAnchors([], anchors, [pExisting, pA]);
    assert.deepEqual(
      pruned.map((a) => a.panelId),
      ['p-a']
    );
  });

  // 27. UX readability, chapter-scoped React keys, and delimiter-free subGenres dirty check
  await test('Final Studio UX, key scoping, and subGenres comparison checks hold', () => {
    const pmSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/studio/StudioPanelManager.tsx'),
      'utf8'
    );
    assert.ok(pmSrc.includes('break-words leading-snug'));
    assert.equal(pmSrc.includes('text-[11px] text-[#FF3B30] dark:text-[#FF453A] truncate'), false);

    const chEditorSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/studio/StudioChapterEditor.tsx'),
      'utf8'
    );
    assert.ok(chEditorSrc.includes('key={`${series.id}:${chapter.id}`}'));

    const studioSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/studio/AdminPublishingStudio.tsx'),
      'utf8'
    );
    assert.ok(studioSrc.includes("key={`${activeSeries.id}:${view.chapterId || 'new-chapter'}`}"));

    const seriesEditorSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/studio/StudioSeriesEditor.tsx'),
      'utf8'
    );
    assert.equal(seriesEditorSrc.includes(".join('|')"), false);
  });

  // 28. Stage 4A: XHR upload timeout, security headers, credentials, Retry-After, and uncertainty tags
  await test('uploadMediaWithProgress sets timeout, preserves security contract, and marks uncertain errors', async () => {
    assert.ok(
      DEFAULT_UPLOAD_TIMEOUT_MS >= 60_000,
      'Default upload timeout must tolerate Render cold start + ImageKit upload'
    );

    const prevXhr = (globalThis as Record<string, unknown>).XMLHttpRequest;
    const prevWindow = (globalThis as Record<string, unknown>).window;
    const prevSessionEvt = (globalThis as Record<string, unknown>).CustomEvent;

    type Mode = 'timeout' | 'error' | 'abort' | '504' | '429' | '401' | 'ok';
    let mode: Mode = 'ok';
    let lastInstance: FakeXhr | null = null;

    class FakeXhr {
      method = '';
      url = '';
      withCredentials = false;
      timeout = 0;
      status = 0;
      responseText = '';
      headers: Record<string, string> = {};
      responseHeaders: Record<string, string> = {};
      upload: { onprogress: ((evt: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = {
        onprogress: null,
      };
      onload: (() => void) | null = null;
      ontimeout: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      open(method: string, url: string) {
        this.method = method;
        this.url = url;
        lastInstance = this;
      }
      setRequestHeader(name: string, value: string) {
        this.headers[name.toLowerCase()] = value;
      }
      getResponseHeader(name: string) {
        return this.responseHeaders[name.toLowerCase()] ?? null;
      }
      abort() {
        this.onabort?.();
      }
      send() {
        if (mode === 'timeout') {
          this.ontimeout?.();
          // Simulate browser firing trailing onabort after ontimeout (must be ignored)
          this.onabort?.();
          return;
        }
        if (mode === 'error') {
          this.onerror?.();
          return;
        }
        if (mode === 'abort') {
          this.onabort?.();
          return;
        }
        if (mode === '504') {
          this.status = 504;
          this.responseText = JSON.stringify({ error: 'Gateway Timeout' });
          this.onload?.();
          return;
        }
        if (mode === '429') {
          this.status = 429;
          this.responseHeaders['retry-after'] = '18';
          this.responseText = JSON.stringify({ error: 'Too many uploads' });
          this.onload?.();
          return;
        }
        if (mode === '401') {
          this.status = 401;
          this.responseText = JSON.stringify({ error: 'Unauthorized' });
          this.onload?.();
          return;
        }
        this.upload.onprogress?.({ lengthComputable: true, loaded: 50, total: 100 });
        this.status = 200;
        this.responseText = JSON.stringify({ panel: { id: 'p-1' } });
        this.onload?.();
      }
    }

    let unauthorizedEvents = 0;
    const fakeWindow = {
      location: { origin: 'https://enmmoe.app' },
      dispatchEvent: (evt: { type?: string }) => {
        if (evt?.type === 'enmmoe:session-expired') unauthorizedEvents += 1;
        return true;
      },
    };
    (globalThis as Record<string, unknown>).XMLHttpRequest = FakeXhr;
    (globalThis as Record<string, unknown>).window = fakeWindow;
    if (typeof prevSessionEvt === 'undefined') {
      (globalThis as Record<string, unknown>).CustomEvent = class {
        type: string;
        constructor(type: string) {
          this.type = type;
        }
      };
    }

    const fakeFile = new File([new Uint8Array([1, 2, 3])], 'panel.webp', { type: 'image/webp' });

    try {
      // Successful upload with default timeout, progress, credentials, and security header
      const progress: number[] = [];
      mode = 'ok';
      const res = await uploadMediaWithProgress<{ panel: { id: string } }>({
        method: 'POST',
        path: '/api/admin/webtoons/s1/chapters/c1/panels',
        file: fakeFile,
        fields: { panelOrder: 1 },
        onProgress: (p) => progress.push(p),
      });
      assert.equal(res.panel.id, 'p-1');
      assert.equal(lastInstance!.withCredentials, true);
      assert.equal(lastInstance!.timeout, DEFAULT_UPLOAD_TIMEOUT_MS);
      assert.equal(lastInstance!.headers['x-requested-with'], 'enmmoe');
      assert.deepEqual(progress, [50, 100]);

      // Pre-aborted signal rejects cleanly as NOT uncertain (never sent)
      const preAborted = new AbortController();
      preAborted.abort();
      await assert.rejects(
        () =>
          uploadMediaWithProgress({
            method: 'POST',
            path: '/api/admin/webtoons/s1/chapters/c1/panels',
            file: fakeFile,
            signal: preAborted.signal,
          }),
        (err: unknown) =>
          err instanceof AdminCatalogApiError &&
          err.code === 'aborted' &&
          err.completionUncertain === false
      );

      // Timeout error with custom timeoutMs -> code='timeout', completionUncertain=true
      mode = 'timeout';
      await assert.rejects(
        () =>
          uploadMediaWithProgress({
            method: 'POST',
            path: '/api/admin/webtoons/s1/chapters/c1/panels',
            file: fakeFile,
            timeoutMs: 12_345,
          }),
        (err: unknown) =>
          err instanceof AdminCatalogApiError &&
          err.code === 'timeout' &&
          err.completionUncertain === true &&
          lastInstance!.timeout === 12_345
      );

      // Network drop after send -> code='network', completionUncertain=true
      mode = 'error';
      await assert.rejects(
        () =>
          uploadMediaWithProgress({
            method: 'POST',
            path: '/api/admin/webtoons/s1/chapters/c1/panels',
            file: fakeFile,
          }),
        (err: unknown) =>
          err instanceof AdminCatalogApiError &&
          err.code === 'network' &&
          err.completionUncertain === true
      );

      // Mid-flight abort -> code='aborted', completionUncertain=true
      mode = 'abort';
      await assert.rejects(
        () =>
          uploadMediaWithProgress({
            method: 'POST',
            path: '/api/admin/webtoons/s1/chapters/c1/panels',
            file: fakeFile,
          }),
        (err: unknown) =>
          err instanceof AdminCatalogApiError &&
          err.code === 'aborted' &&
          err.completionUncertain === true
      );

      // Gateway timeout 504 -> code='http', completionUncertain=true
      mode = '504';
      await assert.rejects(
        () =>
          uploadMediaWithProgress({
            method: 'POST',
            path: '/api/admin/webtoons/s1/chapters/c1/panels',
            file: fakeFile,
          }),
        (err: unknown) =>
          err instanceof AdminCatalogApiError &&
          err.code === 'http' &&
          err.status === 504 &&
          err.completionUncertain === true
      );

      // Rate limit 429 -> code='http', completionUncertain=false, Retry-After parsed
      mode = '429';
      await assert.rejects(
        () =>
          uploadMediaWithProgress({
            method: 'POST',
            path: '/api/admin/webtoons/s1/chapters/c1/panels',
            file: fakeFile,
          }),
        (err: unknown) =>
          err instanceof AdminCatalogApiError &&
          err.status === 429 &&
          err.retryAfterSeconds === 18 &&
          err.completionUncertain === false
      );

      // 401 triggers unauthorized session-expired event when a session is active
      setAuthenticatedUserId('owner-user-1');
      mode = '401';
      await assert.rejects(
        () =>
          uploadMediaWithProgress({
            method: 'POST',
            path: '/api/admin/webtoons/s1/chapters/c1/panels',
            file: fakeFile,
          }),
        (err: unknown) => err instanceof AdminCatalogApiError && err.status === 401
      );
      assert.equal(unauthorizedEvents, 1);
    } finally {
      clearAuthSession();
      (globalThis as Record<string, unknown>).XMLHttpRequest = prevXhr;
      (globalThis as Record<string, unknown>).window = prevWindow;
      if (typeof prevSessionEvt === 'undefined') {
        delete (globalThis as Record<string, unknown>).CustomEvent;
      } else {
        (globalThis as Record<string, unknown>).CustomEvent = prevSessionEvt;
      }
    }
  });

  // 29. Stage 4A: StudioPanelManager pauses & requires reconciliation on uncertain upload failures
  await test('StudioPanelManager pauses queue and marks needsReconcile on timeout/uncertain upload errors', () => {
    const pmSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/studio/StudioPanelManager.tsx'),
      'utf8'
    );
    assert.ok(pmSrc.includes("err.code === 'timeout' || err.completionUncertain"));
    assert.ok(pmSrc.includes('studio_upload_timeout_reconcile'));
    assert.equal(
      /err\.code === 'timeout'[\s\S]{0,220}setPausedState\(true, 'manual'\)/.test(pmSrc),
      true
    );
  });

  // 30. Stage 4A audit fixes: uncertain HTTP statuses (0, 408, 500, 502, 503, 504) & malformed/empty/incomplete 2xx responses
  await test('uploadMediaWithProgress and Studio upload helpers reject uncertain HTTP statuses and invalid 2xx payloads', async () => {
    const prevXhr = (globalThis as Record<string, unknown>).XMLHttpRequest;
    const prevWindow = (globalThis as Record<string, unknown>).window;

    let nextStatus = 200;
    let nextBody = '';
    class FakeXhr {
      withCredentials = false;
      timeout = 0;
      status = 0;
      responseText = '';
      upload: { onprogress: ((evt: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = {
        onprogress: null,
      };
      onload: (() => void) | null = null;
      ontimeout: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      open() {}
      setRequestHeader() {}
      getResponseHeader() {
        return null;
      }
      abort() {
        this.onabort?.();
      }
      send() {
        this.status = nextStatus;
        this.responseText = nextBody;
        this.onload?.();
      }
    }

    (globalThis as Record<string, unknown>).XMLHttpRequest = FakeXhr;
    (globalThis as Record<string, unknown>).window = {
      location: { origin: 'https://enmmoe.app' },
      dispatchEvent: () => true,
    };

    const fakeFile = new File([new Uint8Array([1, 2, 3])], 'panel.webp', { type: 'image/webp' });
    const progressEvents: number[] = [];

    try {
      // All uncertain HTTP statuses must set completionUncertain = true
      for (const status of [0, 408, 500, 502, 503, 504]) {
        nextStatus = status;
        nextBody = JSON.stringify({ error: `HTTP ${status}` });
        await assert.rejects(
          () =>
            uploadMediaWithProgress({
              method: 'POST',
              path: '/api/admin/webtoons/s1/chapters/c1/panels',
              file: fakeFile,
            }),
          (err: unknown) =>
            err instanceof AdminCatalogApiError &&
            err.code === 'http' &&
            err.status === status &&
            err.completionUncertain === true,
          `Expected HTTP ${status} to be marked completionUncertain`
        );
      }

      // Definite pre-commit client rejections remain completionUncertain = false
      for (const status of [400, 413, 415]) {
        nextStatus = status;
        nextBody = JSON.stringify({ error: `HTTP ${status}` });
        await assert.rejects(
          () =>
            uploadMediaWithProgress({
              method: 'POST',
              path: '/api/admin/webtoons/s1/chapters/c1/panels',
              file: fakeFile,
            }),
          (err: unknown) =>
            err instanceof AdminCatalogApiError &&
            err.code === 'http' &&
            err.status === status &&
            err.completionUncertain === false
        );
      }

      // Empty, malformed, non-object, and success:false 2xx bodies reject as invalid_response + uncertain
      for (const body of ['', '   ', '<html>ok</html>', '[]', 'null', JSON.stringify({ success: false })]) {
        progressEvents.length = 0;
        nextStatus = 200;
        nextBody = body;
        await assert.rejects(
          () =>
            uploadMediaWithProgress({
              method: 'POST',
              path: '/api/admin/webtoons/s1/chapters/c1/panels',
              file: fakeFile,
              onProgress: (p) => progressEvents.push(p),
            }),
          (err: unknown) =>
            err instanceof AdminCatalogApiError &&
            err.code === 'invalid_response' &&
            err.completionUncertain === true
        );
        assert.deepEqual(progressEvents, [], 'Must not emit 100% progress on invalid 2xx payload');
      }

      // Incomplete panel upload response (missing cdnUrl/chapterId/seriesId/panelOrder) is rejected
      nextStatus = 201;
      nextBody = JSON.stringify({ success: true, panel: { id: 'p-1' } });
      await assert.rejects(
        () => uploadStudioPanel('s1', 'c1', fakeFile, 1),
        (err: unknown) =>
          err instanceof AdminCatalogApiError &&
          err.code === 'invalid_response' &&
          err.completionUncertain === true
      );

      // Valid panel upload response succeeds
      nextStatus = 201;
      nextBody = JSON.stringify({
        success: true,
        panel: {
          id: 'p-1',
          chapterId: 'c1',
          seriesId: 's1',
          panelOrder: 1,
          cdnUrl: 'https://cdn.example.com/p-1.webp',
          mimeType: 'image/webp',
          sizeBytes: 123,
        },
      });
      const uploaded = await uploadStudioPanel('s1', 'c1', fakeFile, 1);
      assert.equal(uploaded.id, 'p-1');
      assert.equal(uploaded.cdnUrl, 'https://cdn.example.com/p-1.webp');

      // replaceStudioPanel requires queuedDeletions numeric field
      nextStatus = 200;
      nextBody = JSON.stringify({
        success: true,
        panel: {
          id: 'p-1',
          chapterId: 'c1',
          seriesId: 's1',
          panelOrder: 1,
          cdnUrl: 'https://cdn.example.com/p-1b.webp',
        },
      });
      await assert.rejects(
        () => replaceStudioPanel('s1', 'c1', 'p-1', fakeFile),
        (err: unknown) =>
          err instanceof AdminCatalogApiError &&
          err.code === 'invalid_response' &&
          err.completionUncertain === true
      );

      // Artwork & thumbnail upload validators reject missing asset URL or queuedDeletions
      nextStatus = 200;
      nextBody = JSON.stringify({
        success: true,
        series: { id: 's1', title: 'Series 1', coverUrl: '' },
        queuedDeletions: 0,
      });
      await assert.rejects(
        () => uploadStudioSeriesArtwork('s1', 'cover', fakeFile),
        (err: unknown) =>
          err instanceof AdminCatalogApiError &&
          err.code === 'invalid_response' &&
          err.completionUncertain === true
      );

      nextBody = JSON.stringify({
        success: true,
        series: { id: 's1', title: 'Series 1', coverUrl: 'https://cdn.example.com/cover.webp' },
        queuedDeletions: 1,
      });
      const artwork = await uploadStudioSeriesArtwork('s1', 'cover', fakeFile);
      assert.equal(artwork.queuedDeletions, 1);

      nextBody = JSON.stringify({
        success: true,
        chapter: { id: 'c1', seriesId: 's1', title: 'Ep 1', thumbnailUrl: '' },
        queuedDeletions: 0,
      });
      await assert.rejects(
        () => uploadStudioChapterThumbnail('s1', 'c1', fakeFile),
        (err: unknown) =>
          err instanceof AdminCatalogApiError &&
          err.code === 'invalid_response' &&
          err.completionUncertain === true
      );
    } finally {
      (globalThis as Record<string, unknown>).XMLHttpRequest = prevXhr;
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  });

  // 31. Stage 4A audit fixes: findEarlierUnreconciledItem blocks out-of-order single-item retry without deadlocks
  await test('findEarlierUnreconciledItem prevents retrying later items past an earlier uncertain upload', () => {
    const mk = (
      localId: string,
      status: PanelUploadQueueItem['status'],
      needsReconcile = false
    ): PanelUploadQueueItem => ({
      localId,
      file: { name: `${localId}.webp`, type: 'image/webp', size: 100 } as unknown as File,
      fileName: `${localId}.webp`,
      sizeBytes: 100,
      previewUrl: `blob:${localId}`,
      panelOrder: 1,
      intendedOrder: 1,
      progress: 0,
      status,
      needsReconcile,
      error: null,
      retryAfterSeconds: null,
    });

    const queue = [mk('first', 'paused', true), mk('second', 'failed', false), mk('third', 'queued', false)];
    // Retrying the earlier uncertain item itself is allowed (no deadlock)
    assert.equal(findEarlierUnreconciledItem(queue, 'first'), null);
    // Retrying later items is blocked until 'first' is reconciled
    assert.equal(findEarlierUnreconciledItem(queue, 'second')?.localId, 'first');
    assert.equal(findEarlierUnreconciledItem(queue, 'third')?.localId, 'first');

    // Once 'first' is completed or cancelled, later items are immediately unblocked
    assert.equal(
      findEarlierUnreconciledItem([mk('first', 'completed', true), mk('second', 'failed', false)], 'second'),
      null
    );
    assert.equal(
      findEarlierUnreconciledItem([mk('first', 'cancelled', true), mk('second', 'failed', false)], 'second'),
      null
    );

    const pmSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/studio/StudioPanelManager.tsx'),
      'utf8'
    );
    assert.ok(pmSrc.includes('findEarlierUnreconciledItem(queueRef.current, localId)'));
    assert.ok(pmSrc.includes('studio_upload_invalid_response_reconcile'));
    // Guard must run before setPausedState(false, null) in handleRetrySingle
    const guardIdx = pmSrc.indexOf('const earlierUnreconciled = findEarlierUnreconciledItem');
    const unpauseIdx = pmSrc.indexOf('setPausedState(false, null);', guardIdx);
    assert.ok(guardIdx > 0 && unpauseIdx > guardIdx);
  });

  // 32. Stage 4A audit fixes: Delete Account copy accurately communicates local-only logout & device clear
  await test('SettingsView, translationsEnglish, and App.tsx clearly state local-only logout and data clear', () => {
    const settingsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/SettingsView.tsx'),
      'utf8'
    );
    assert.ok(settingsSrc.includes("t('clear_local_data', 'Clear Local Data & Log Out')"));
    assert.ok(settingsSrc.includes("t('clear_local_data_title', 'Clear Local Data?')"));
    assert.ok(settingsSrc.includes('not permanently deleted'));
    assert.equal(settingsSrc.includes("t('delete_account', 'Delete Account')"), false);
    assert.equal(settingsSrc.includes("t('delete_account', 'Delete Account?')"), false);

    const enSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/utils/translationsEnglish.ts'),
      'utf8'
    );
    assert.ok(enSrc.includes('"clear_local_data": "Clear Local Data & Log Out"'));
    assert.ok(enSrc.includes('"clear_local_data_description"'));
    assert.ok(enSrc.includes('not permanently deleted'));

    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    assert.ok(appSrc.includes('Your server account was not deleted.'));
    assert.ok(appSrc.includes('Future owner-account deletion safeguard requirement'));
    assert.equal(appSrc.includes('Local session cleared for account deletion'), false);
  });

  console.log(`\nStage 3D tests passed: ${passed}/${passed}`);
}

run().catch((err) => {
  console.error('Stage 3D test failed:', err);
  process.exit(1);
});
