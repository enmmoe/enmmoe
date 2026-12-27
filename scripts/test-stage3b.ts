import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import {
  createRequireOwnerAdmin,
  timingSafeStringEqual,
  verifyOwnerAdminAccess,
} from '../server/adminAuth.js';
import type { AuthenticatedRequest } from '../server/auth.js';
import {
  CHAPTER_PANEL_MAX_BYTES,
  IMAGEKIT_DELETE_TIMEOUT_MS,
  deleteImageKitFileById,
  getPublicImageKitStatus,
  uploadChapterPanelToImageKit,
  uploadWebtoonArtworkToImageKit,
  validateChapterPanelUploadInput,
  validateReturnedFilePath,
  validateWebtoonArtworkUploadInput,
} from '../server/imagekit.js';
import {
  DEFAULT_OUTBOX_BATCH_SIZE,
  DEFAULT_OUTBOX_LEASE_SECONDS,
  DEFAULT_WORKER_SHUTDOWN_TIMEOUT_MS,
  computeRetryBackoffSeconds,
  computeSafeLeaseSeconds,
  runImageKitDeletionBatch,
  stopImageKitDeletionWorker,
} from '../server/imagekitDeletionWorker.js';
import type { ClaimedImageKitDeletionJob } from '../server/pgRepositories.js';
import {
  registerWebtoonCatalogRoutes,
  toPublicChapterDto,
  toPublicPanelDto,
  toPublicSeriesDto,
} from '../server/webtoonCatalogRoutes.js';

const pngMagic = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

async function testOwnerAdminAuth() {
  assert.equal(timingSafeStringEqual('owner-1', 'owner-1'), true);
  assert.equal(timingSafeStringEqual('owner-1', 'owner-2'), false);
  assert.equal(timingSafeStringEqual('short', 'much-longer-id'), false);

  const baseAuth: NonNullable<AuthenticatedRequest['auth']> = {
    userId: 'owner-1',
    username: 'enmmoe_owner',
    role: 'admin',
    sessionId: 'sess-1',
    expiresAt: Date.now() + 60_000,
    authSource: 'bearer',
  };

  // 1. Unauthenticated
  const unauth = await verifyOwnerAdminAccess(undefined, {
    isDatabaseConfigured: () => true,
    findCredentialByUserId: async () => ({ user_id: 'owner-1', username: 'owner', role: 'admin' }),
    getConfiguredAdminUserId: () => 'owner-1',
  });
  assert.equal(unauth.ok, false);
  if (!unauth.ok) assert.equal(unauth.status, 401);

  // 2. DB unavailable
  const noDb = await verifyOwnerAdminAccess(baseAuth, {
    isDatabaseConfigured: () => false,
    findCredentialByUserId: async () => ({ user_id: 'owner-1', username: 'owner', role: 'admin' }),
    getConfiguredAdminUserId: () => 'owner-1',
  });
  assert.equal(noDb.ok, false);
  if (!noDb.ok) assert.equal(noDb.status, 503);

  // 3. ADMIN_USER_ID missing
  const noEnv = await verifyOwnerAdminAccess(baseAuth, {
    isDatabaseConfigured: () => true,
    findCredentialByUserId: async () => ({ user_id: 'owner-1', username: 'owner', role: 'admin' }),
    getConfiguredAdminUserId: () => null,
  });
  assert.equal(noEnv.ok, false);
  if (!noEnv.ok) assert.equal(noEnv.status, 503);

  // 4. Non-owner user even with stale cached admin role
  const wrongUser = await verifyOwnerAdminAccess(
    { ...baseAuth, userId: 'other-user' },
    {
      isDatabaseConfigured: () => true,
      findCredentialByUserId: async () => ({
        user_id: 'other-user',
        username: 'other',
        role: 'admin',
      }),
      getConfiguredAdminUserId: () => 'owner-1',
    }
  );
  assert.equal(wrongUser.ok, false);
  if (!wrongUser.ok) assert.equal(wrongUser.status, 403);

  // 5. Telegram-only / preview user with no DB credential row
  const noCred = await verifyOwnerAdminAccess(baseAuth, {
    isDatabaseConfigured: () => true,
    findCredentialByUserId: async () => null,
    getConfiguredAdminUserId: () => 'owner-1',
  });
  assert.equal(noCred.ok, false);
  if (!noCred.ok) assert.equal(noCred.status, 403);

  // 6. Demoted account (session still says admin, DB says user)
  const demoted = await verifyOwnerAdminAccess(baseAuth, {
    isDatabaseConfigured: () => true,
    findCredentialByUserId: async () => ({ user_id: 'owner-1', username: 'owner', role: 'user' }),
    getConfiguredAdminUserId: () => 'owner-1',
  });
  assert.equal(demoted.ok, false);
  if (!demoted.ok) assert.equal(demoted.status, 403);

  // 7. DB query throws -> fail closed 503
  const dbThrow = await verifyOwnerAdminAccess(baseAuth, {
    isDatabaseConfigured: () => true,
    findCredentialByUserId: async () => {
      throw new Error('connection refused');
    },
    getConfiguredAdminUserId: () => 'owner-1',
  });
  assert.equal(dbThrow.ok, false);
  if (!dbThrow.ok) assert.equal(dbThrow.status, 503);

  // 8. Valid single-owner admin with live DB role='admin'
  const valid = await verifyOwnerAdminAccess(
    { ...baseAuth, role: 'user' }, // intentionally stale session role to prove DB wins
    {
      isDatabaseConfigured: () => true,
      findCredentialByUserId: async () => ({
        user_id: 'owner-1',
        username: 'enmmoe_owner',
        role: 'admin',
      }),
      getConfiguredAdminUserId: () => 'owner-1',
    }
  );
  assert.equal(valid.ok, true);
  if (valid.ok) assert.equal(valid.adminUserId, 'owner-1');
}

function testPublicDtoStripping() {
  const seriesDto = toPublicSeriesDto({
    id: 'series-1',
    title: 'Sample',
    authorName: 'Author',
    publishedByUserId: 'secret-owner-id',
    genre: 'Action',
    subGenres: ['Drama'],
    summary: 'Summary',
    coverUrl: 'https://ik.imagekit.io/demo/cover.webp',
    coverFileId: 'ik-cover-file-id',
    coverMediaAssetId: 'asset-cover-1',
    bannerUrl: 'https://ik.imagekit.io/demo/banner.webp',
    bannerFileId: 'ik-banner-file-id',
    bannerMediaAssetId: 'asset-banner-1',
    dayOfWeek: 'MON',
    placement: 'featured',
    rankOrder: 1,
    status: 'published',
    publishedAt: 1000,
    createdAt: 900,
    updatedAt: 1000,
    publishedEpisodeCount: 2,
    totalEpisodeCount: 5,
  });
  for (const forbidden of [
    'publishedByUserId',
    'coverFileId',
    'coverMediaAssetId',
    'bannerFileId',
    'bannerMediaAssetId',
    'totalEpisodeCount',
    'status',
  ]) {
    assert.equal(forbidden in seriesDto, false, `Public series DTO leaked ${forbidden}`);
  }
  assert.equal(seriesDto.publishedEpisodeCount, 2);

  const chapterDto = toPublicChapterDto({
    id: 'ep-1',
    seriesId: 'series-1',
    episodeNumber: 1,
    title: 'Episode 1',
    thumbnailUrl: 'https://ik.imagekit.io/demo/thumb.webp',
    thumbnailFileId: 'ik-thumb-file-id',
    thumbnailMediaAssetId: 'asset-thumb-1',
    isFree: true,
    status: 'published',
    publishedAt: 1000,
    createdAt: 900,
    updatedAt: 1000,
    panelCount: 12,
  });
  for (const forbidden of ['thumbnailFileId', 'thumbnailMediaAssetId', 'status']) {
    assert.equal(forbidden in chapterDto, false, `Public chapter DTO leaked ${forbidden}`);
  }

  const panelDto = toPublicPanelDto({
    id: 'panel-1',
    chapterId: 'ep-1',
    seriesId: 'series-1',
    panelOrder: 1,
    mediaAssetId: 'asset-panel-1',
    imagekitFileId: 'ik-panel-file-id',
    cdnUrl: 'https://ik.imagekit.io/demo/panel.webp',
    mimeType: 'image/webp',
    sizeBytes: 12345,
    width: 800,
    height: 1200,
    sha256: 'deadbeef',
    createdAt: 900,
    updatedAt: 1000,
  });
  for (const forbidden of ['mediaAssetId', 'imagekitFileId', 'sha256', 'sizeBytes']) {
    assert.equal(forbidden in panelDto, false, `Public panel DTO leaked ${forbidden}`);
  }
}

async function testImageKitHelpers() {
  // Public status never exposes secrets or legacy endpoint
  const pub = getPublicImageKitStatus();
  assert.equal('privateKey' in pub, false);
  assert.notEqual(pub.uploadEndpoint, '/api/media/imagekit/chapter-panel');

  // Panel index aligned to 1..1000
  const idx501 = validateChapterPanelUploadInput({
    buffer: pngMagic,
    declaredMimeType: 'image/png',
    originalName: 'p.png',
    seriesId: 'my-series',
    chapterId: 'ep-1',
    panelIndex: 501,
  });
  assert.equal(idx501.ok, true);
  const idx1000 = validateChapterPanelUploadInput({
    buffer: pngMagic,
    declaredMimeType: 'image/png',
    originalName: 'p.png',
    seriesId: 'my-series',
    chapterId: 'ep-1',
    panelIndex: 1000,
  });
  assert.equal(idx1000.ok, true);
  const idx1001 = validateChapterPanelUploadInput({
    buffer: pngMagic,
    declaredMimeType: 'image/png',
    originalName: 'p.png',
    seriesId: 'my-series',
    chapterId: 'ep-1',
    panelIndex: 1001,
  });
  assert.equal(idx1001.ok, false);

  // Artwork folders & validations
  const cover = validateWebtoonArtworkUploadInput({
    kind: 'webtoon_cover',
    buffer: pngMagic,
    declaredMimeType: 'image/png',
    originalName: 'cover.png',
    seriesId: 'my-series',
  });
  assert.equal(cover.ok, true);
  if (cover.ok) assert.equal(cover.value.folder, '/enmmoe/series/my-series/cover');

  const banner = validateWebtoonArtworkUploadInput({
    kind: 'webtoon_banner',
    buffer: pngMagic,
    declaredMimeType: 'image/png',
    originalName: 'banner.png',
    seriesId: 'my-series',
  });
  assert.equal(banner.ok, true);
  if (banner.ok) assert.equal(banner.value.folder, '/enmmoe/series/my-series/banner');

  const thumb = validateWebtoonArtworkUploadInput({
    kind: 'chapter_thumbnail',
    buffer: pngMagic,
    declaredMimeType: 'image/png',
    originalName: 'thumb.png',
    seriesId: 'my-series',
    chapterId: 'ep-1',
  });
  assert.equal(thumb.ok, true);
  if (thumb.ok) assert.ok(thumb.value.folder.endsWith('/my-series/ep-1/thumbnail'));

  const badTraversal = validateWebtoonArtworkUploadInput({
    kind: 'webtoon_cover',
    buffer: pngMagic,
    declaredMimeType: 'image/png',
    seriesId: '../evil',
  });
  assert.equal(badTraversal.ok, false);

  const tooBig = validateWebtoonArtworkUploadInput({
    kind: 'webtoon_cover',
    buffer: Buffer.alloc(CHAPTER_PANEL_MAX_BYTES + 1, 0),
    declaredMimeType: 'image/png',
    seriesId: 'my-series',
  });
  assert.equal(tooBig.ok, false);

  // Mocked deleteImageKitFileById tests
  const prevPub = process.env.IMAGEKIT_PUBLIC_KEY;
  const prevPriv = process.env.IMAGEKIT_PRIVATE_KEY;
  const prevEnd = process.env.IMAGEKIT_URL_ENDPOINT;
  const originalFetch = globalThis.fetch;

  try {
    process.env.IMAGEKIT_PUBLIC_KEY = 'test_pub_key';
    process.env.IMAGEKIT_PRIVATE_KEY = 'test_priv_key';
    process.env.IMAGEKIT_URL_ENDPOINT = 'https://ik.imagekit.io/demo_test';

    let fetchCalls = 0;
    const nextResponse = (status: number) => {
      globalThis.fetch = (async () => {
        fetchCalls += 1;
        return new Response(null, { status });
      }) as typeof fetch;
    };

    const badId = await deleteImageKitFileById('bad');
    assert.equal(badId.deleted, false);
    if (!badId.deleted) assert.equal(badId.retryable, false);
    assert.equal(fetchCalls, 0);

    for (const okStatus of [200, 204, 404]) {
      nextResponse(okStatus);
      const r = await deleteImageKitFileById('file_123456');
      assert.equal(r.deleted, true);
      if (r.deleted) assert.equal(r.notFound, okStatus === 404);
    }

    for (const permFail of [400, 401, 403, 422]) {
      nextResponse(permFail);
      const r = await deleteImageKitFileById('file_123456');
      assert.equal(r.deleted, false);
      if (!r.deleted) assert.equal(r.retryable, false);
    }

    for (const retryFail of [429, 500, 503]) {
      nextResponse(retryFail);
      const r = await deleteImageKitFileById('file_123456');
      assert.equal(r.deleted, false);
      if (!r.deleted) assert.equal(r.retryable, true);
    }

    globalThis.fetch = (async () => {
      throw new Error('network down');
    }) as typeof fetch;
    const netErr = await deleteImageKitFileById('file_123456');
    assert.equal(netErr.deleted, false);
    if (!netErr.deleted) assert.equal(netErr.retryable, true);

    // AbortSignal support for graceful shutdown
    const abortCtrl = new AbortController();
    globalThis.fetch = (async (_url, init) => {
      assert.ok(init?.signal);
      abortCtrl.abort();
      throw new DOMException('Aborted', 'AbortError');
    }) as typeof fetch;
    const abortedRes = await deleteImageKitFileById('file_123456', { signal: abortCtrl.signal });
    assert.equal(abortedRes.deleted, false);
    if (!abortedRes.deleted) assert.equal(abortedRes.retryable, true);

    // Returned filePath validation on upload helpers
    assert.equal(
      validateReturnedFilePath('/enmmoe/chapters/my-series/ep-1/panel.png', '/enmmoe/chapters/my-series/ep-1', 'fallback.png').ok,
      true
    );
    for (const badPath of [
      '/other/folder/panel.png',
      '/enmmoe/chapters/my-series/ep-1-evil/panel.png',
      '/enmmoe/chapters/my-series/ep-1/../ep-2/panel.png',
      '/enmmoe/chapters/my-series/ep-1/./panel.png',
      '//enmmoe/chapters/my-series/ep-1/panel.png',
      '/enmmoe/chapters/my-series/ep-1\\panel.png',
      '/enmmoe/chapters/my-series/ep-1/%2e%2e/secret.png',
      '/enmmoe/chapters/my-series/ep-1/panel.png?tr=w-10',
      '/enmmoe/chapters/my-series/ep-1/panel.png#hash',
      '/enmmoe/chapters/my-series/ep-1/',
      12345,
    ]) {
      assert.equal(
        validateReturnedFilePath(badPath, '/enmmoe/chapters/my-series/ep-1', 'fallback.png').ok,
        false,
        `Expected badPath to be rejected: ${String(badPath)}`
      );
    }

    assert.equal(idx501.ok, true);
    if (idx501.ok) {
      // Malicious filePath returned by ImageKit is rejected with 502
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            fileId: 'ik_test_file_1',
            filePath: '/other/tenant/evil.png',
            url: 'https://ik.imagekit.io/demo_test/other/tenant/evil.png',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )) as typeof fetch;
      const badPanelUpload = await uploadChapterPanelToImageKit(idx501.value, 'owner-1');
      assert.equal(badPanelUpload.ok, false);
      if (!badPanelUpload.ok) assert.equal(badPanelUpload.status, 502);

      // Valid filePath inside input.folder succeeds
      const goodFilePath = `${idx501.value.folder}/${idx501.value.fileName}`;
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            fileId: 'ik_test_file_2',
            filePath: goodFilePath,
            url: `https://ik.imagekit.io/demo_test${goodFilePath}`,
            name: idx501.value.fileName,
            size: pngMagic.length,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )) as typeof fetch;
      const goodPanelUpload = await uploadChapterPanelToImageKit(idx501.value, 'owner-1');
      assert.equal(goodPanelUpload.ok, true);
      if (goodPanelUpload.ok) assert.equal(goodPanelUpload.asset.filePath, goodFilePath);
    }

    assert.equal(cover.ok, true);
    if (cover.ok) {
      // Traversal filePath returned by ImageKit for series artwork is rejected with 502
      globalThis.fetch = (async () =>
        new Response(
          JSON.stringify({
            fileId: 'ik_cover_bad',
            filePath: `${cover.value.folder}/../banner/hijack.png`,
            url: `https://ik.imagekit.io/demo_test${cover.value.folder}/hijack.png`,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )) as typeof fetch;
      const badCoverUpload = await uploadWebtoonArtworkToImageKit(cover.value, 'owner-1');
      assert.equal(badCoverUpload.ok, false);
      if (!badCoverUpload.ok) assert.equal(badCoverUpload.status, 502);
    }
  } finally {
    globalThis.fetch = originalFetch;
    if (prevPub === undefined) delete process.env.IMAGEKIT_PUBLIC_KEY;
    else process.env.IMAGEKIT_PUBLIC_KEY = prevPub;
    if (prevPriv === undefined) delete process.env.IMAGEKIT_PRIVATE_KEY;
    else process.env.IMAGEKIT_PRIVATE_KEY = prevPriv;
    if (prevEnd === undefined) delete process.env.IMAGEKIT_URL_ENDPOINT;
    else process.env.IMAGEKIT_URL_ENDPOINT = prevEnd;
  }
}

async function testDeletionWorker() {
  assert.equal(computeRetryBackoffSeconds(1), 15);
  assert.equal(computeRetryBackoffSeconds(2), 30);
  assert.equal(computeRetryBackoffSeconds(3), 60);
  assert.equal(computeRetryBackoffSeconds(20), 3600);

  const makeJob = (id: string, fileId: string, attempts: number, maxAttempts: number): ClaimedImageKitDeletionJob => ({
    id,
    fileId,
    reason: 'deleted_panel',
    seriesId: 's1',
    chapterId: 'c1',
    requestedBy: 'owner-1',
    status: 'processing',
    attempts,
    maxAttempts,
    nextAttemptAt: Date.now(),
    lockedUntil: Date.now() + 60_000,
    lastError: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    completedAt: null,
    leaseToken: `lease_${id}_12345678`,
  });

  const completedIds: string[] = [];
  const failedRecords: Array<{ id: string; retryable: boolean; backoff: number }> = [];

  const summary = await runImageKitDeletionBatch(
    { batchSize: 10 },
    {
      isDatabaseConfigured: () => true,
      claimJobs: async () => [
        makeJob('j1', 'file_ok_200', 1, 8),
        makeJob('j2', 'file_ok_404', 1, 8),
        makeJob('j3', 'file_retry_503', 2, 8),
        makeJob('j4', 'file_perm_403', 1, 8),
        makeJob('j5', 'file_exhausted', 8, 8),
      ],
      deleteRemoteFile: async (fileId) => {
        if (fileId === 'file_ok_200') return { deleted: true, status: 200, notFound: false };
        if (fileId === 'file_ok_404') return { deleted: true, status: 404, notFound: true };
        if (fileId === 'file_perm_403') return { deleted: false, status: 403, retryable: false, error: 'forbidden' };
        return { deleted: false, status: 503, retryable: true, error: 'transient' };
      },
      completeJob: async (id) => {
        completedIds.push(id);
        return true;
      },
      failJob: async (id, _token, _err, retryable, backoff) => {
        failedRecords.push({ id, retryable, backoff });
        return null;
      },
    }
  );

  assert.equal(summary.claimed, 5);
  assert.equal(summary.completed, 2);
  assert.equal(summary.retried, 1);
  assert.equal(summary.deadLettered, 2);
  assert.deepEqual(completedIds, ['j1', 'j2']);
  assert.equal(failedRecords.find((r) => r.id === 'j3')?.backoff, 30);

  // Graceful 42P01 handling when migration 005 is not yet applied
  const pendingSummary = await runImageKitDeletionBatch(
    {},
    {
      isDatabaseConfigured: () => true,
      claimJobs: async () => {
        const err = new Error('relation "imagekit_deletion_outbox" does not exist');
        (err as any).code = '42P01';
        throw err;
      },
      deleteRemoteFile: async () => ({ deleted: true, status: 200, notFound: false }),
      completeJob: async () => true,
      failJob: async () => null,
    }
  );
  assert.equal(pendingSummary.skippedMigrationPending, true);
  assert.equal(pendingSummary.claimed, 0);

  // Lease math & shutdown budget checks
  assert.equal(DEFAULT_OUTBOX_BATCH_SIZE, 3);
  assert.equal(DEFAULT_OUTBOX_LEASE_SECONDS, 120);
  assert.ok(
    (DEFAULT_OUTBOX_BATCH_SIZE * IMAGEKIT_DELETE_TIMEOUT_MS) / 1000 + 45 <= DEFAULT_OUTBOX_LEASE_SECONDS
  );
  assert.equal(computeSafeLeaseSeconds(10), 195);
  assert.equal(computeSafeLeaseSeconds(3, 30), 90);
  assert.ok(DEFAULT_WORKER_SHUTDOWN_TIMEOUT_MS <= 7_000);

  let observedLimit = 0;
  let observedLease = 0;
  await runImageKitDeletionBatch(
    {},
    {
      isDatabaseConfigured: () => true,
      claimJobs: async (limit, leaseSeconds) => {
        observedLimit = limit;
        observedLease = leaseSeconds;
        return [];
      },
      deleteRemoteFile: async () => ({ deleted: true, status: 200, notFound: false }),
      completeJob: async () => true,
      failJob: async () => null,
    }
  );
  assert.equal(observedLimit, DEFAULT_OUTBOX_BATCH_SIZE);
  assert.equal(observedLease, DEFAULT_OUTBOX_LEASE_SECONDS);

  // Per-job completeJob / failJob DB error isolation (does not abandon rest of batch)
  const isolatedCompleted: string[] = [];
  const isolatedFailed: string[] = [];
  const isolatedSummary = await runImageKitDeletionBatch(
    {},
    {
      isDatabaseConfigured: () => true,
      claimJobs: async () => [
        makeJob('b1', 'file_complete_err', 1, 8),
        makeJob('b2', 'file_fail_err', 1, 8),
        makeJob('b3', 'file_succeeds', 1, 8),
      ],
      deleteRemoteFile: async (fid) =>
        fid === 'file_fail_err'
          ? { deleted: false, status: 503, retryable: true, error: 'temporary' }
          : { deleted: true, status: 200, notFound: false },
      completeJob: async (id) => {
        if (id === 'b1') throw new Error('db hiccup on complete');
        isolatedCompleted.push(id);
        return true;
      },
      failJob: async (id) => {
        if (id === 'b2') throw new Error('db hiccup on fail');
        isolatedFailed.push(id);
        return null;
      },
    }
  );
  assert.equal(isolatedSummary.claimed, 3);
  assert.equal(isolatedSummary.completed, 1);
  assert.equal(isolatedSummary.bookkeepingErrors, 2);
  assert.deepEqual(isolatedCompleted, ['b3']);
  assert.deepEqual(isolatedFailed, []);

  // Graceful shutdown abort skips failJob and stops remaining jobs in batch
  const shutdownCtrl = new AbortController();
  const attemptedDuringShutdown: string[] = [];
  let failCalledDuringShutdown = false;
  const shutdownSummary = await runImageKitDeletionBatch(
    { signal: shutdownCtrl.signal },
    {
      isDatabaseConfigured: () => true,
      claimJobs: async () => [
        makeJob('s1', 'file_abort_1', 1, 8),
        makeJob('s2', 'file_abort_2', 1, 8),
      ],
      deleteRemoteFile: async (fid) => {
        attemptedDuringShutdown.push(fid);
        shutdownCtrl.abort();
        return { deleted: false, status: null, retryable: true, error: 'aborted' };
      },
      completeJob: async () => true,
      failJob: async () => {
        failCalledDuringShutdown = true;
        return null;
      },
    }
  );
  assert.equal(shutdownSummary.abortedForShutdown, true);
  assert.deepEqual(attemptedDuringShutdown, ['file_abort_1']);
  assert.equal(failCalledDuringShutdown, false);

  await stopImageKitDeletionWorker(100);
}

function testMigration005Structure() {
  const sql = fs.readFileSync(
    path.resolve(process.cwd(), 'db/migrations/005_imagekit_deletion_outbox.sql'),
    'utf8'
  );
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS imagekit_deletion_outbox'));
  assert.ok(sql.includes('imagekit_deletion_outbox_non_cancelled_file_uidx'));
  assert.ok(sql.includes("WHERE status <> 'cancelled'"));
  assert.ok(sql.includes("IF TG_OP = 'DELETE' THEN"));
  assert.ok(sql.includes('acquire_webtoon_imagekit_locks'));
  assert.ok(sql.includes('zz_webtoon_series_outbox_barrier_trg'));
  assert.ok(sql.includes('zz_webtoon_chapters_outbox_barrier_trg'));
  assert.ok(sql.includes('zz_webtoon_chapter_panels_outbox_barrier_trg'));
  assert.ok(sql.includes('zz_media_assets_outbox_barrier_trg'));
  assert.ok(!/DROP\s+TRIGGER.*imagekit_file_id_exclusive_trg/i.test(sql));
  assert.ok(!/IF\s+TG_OP\s*=\s*'INSERT'\s+OR\s+.*OLD\./i.test(sql));

  // Index-friendly direct equality checks in is_imagekit_file_id_referenced()
  assert.ok(sql.includes('WHERE s.cover_file_id = clean_id'));
  assert.ok(sql.includes('OR s.banner_file_id = clean_id'));
  assert.ok(sql.includes('WHERE c.thumbnail_file_id = clean_id'));
  assert.ok(sql.includes('WHERE p.imagekit_file_id = clean_id'));
  assert.ok(sql.includes('AND m.external_file_id = clean_id'));
  assert.ok(!/BTRIM\((s\.cover_file_id|s\.banner_file_id|c\.thumbnail_file_id|p\.imagekit_file_id|m\.external_file_id)\)/i.test(sql));

  // Immutable max_attempts and active/expired lease guards
  assert.ok(sql.includes('NEW.max_attempts IS DISTINCT FROM OLD.max_attempts'));
  assert.ok(sql.includes("IF OLD.status = 'processing' AND NEW.status = 'processing' THEN"));
  assert.ok(sql.includes('OLD.locked_until IS NOT NULL AND OLD.locked_until > NOW()'));
  assert.ok(sql.includes("ELSIF OLD.status = 'processing' AND NEW.status IN ('completed', 'failed') THEN"));
  assert.ok(sql.includes('OLD.locked_until IS NULL OR OLD.locked_until <= NOW()'));
  assert.ok(sql.includes("ELSIF OLD.status = 'processing' AND NEW.status = 'dead_letter' THEN"));
  assert.ok(sql.includes('AND OLD.attempts < OLD.max_attempts'));
}

function testTransactionalAuditWiring() {
  const routesSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'server/webtoonCatalogRoutes.ts'),
    'utf8'
  );
  assert.equal(routesSrc.includes('writeAuditLog'), false, 'Catalog routes must not write audit logs outside DB transactions');

  const repoSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'server/pgRepositories.ts'),
    'utf8'
  );
  for (const action of [
    'webtoon_series_created',
    'webtoon_series_updated',
    'webtoon_chapter_created',
    'webtoon_chapter_updated',
    'webtoon_chapter_panel_added',
    'webtoon_chapter_panels_reordered',
  ]) {
    assert.ok(repoSrc.includes(`action: '${action}'`), `Missing transactional audit log action ${action}`);
  }
  assert.ok(repoSrc.includes('AND locked_until > NOW()'));
}

async function testHttpRoutingAndGuards() {
  const prevDbUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;

  const app = express();
  app.use(express.json());

  const fakeRequireAuth: express.RequestHandler = (req, res, next) => {
    const authHeader = String(req.headers.authorization || '');
    const cookieHeader = String(req.headers.cookie || '');
    if (authHeader === 'Bearer owner-token') {
      (req as AuthenticatedRequest).auth = {
        userId: 'owner-1',
        username: 'owner',
        role: 'admin',
        sessionId: 's1',
        expiresAt: Date.now() + 60_000,
        authSource: 'bearer',
      };
      return next();
    }
    if (cookieHeader.includes('session=owner-cookie')) {
      (req as AuthenticatedRequest).auth = {
        userId: 'owner-1',
        username: 'owner',
        role: 'admin',
        sessionId: 's2',
        expiresAt: Date.now() + 60_000,
        authSource: 'cookie',
      };
      return next();
    }
    return res.status(401).json({ error: 'Authentication required.' });
  };

  const fakeOwnerAdmin = createRequireOwnerAdmin({
    isDatabaseConfigured: () => true,
    findCredentialByUserId: async (uid) =>
      uid === 'owner-1' ? { user_id: 'owner-1', username: 'owner', role: 'admin' } : null,
    getConfiguredAdminUserId: () => 'owner-1',
  });

  registerWebtoonCatalogRoutes({
    app,
    requireAuth: fakeRequireAuth,
    requireOwnerAdmin: fakeOwnerAdmin,
    parseSingleImageUpload: (_req, _res, next) => next(),
    adminWriteLimiter: (_req, _res, next) => next(),
    adminUploadLimiter: (_req, _res, next) => next(),
    asyncHandler: (fn) => (req, res, next) => {
      Promise.resolve(fn(req, res, next)).catch(next);
    },
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // Public endpoint returns 503 when DATABASE_URL is absent (no demo fallback)
    const pubRes = await fetch(`${baseUrl}/api/webtoons`);
    assert.equal(pubRes.status, 503);

    // Admin endpoint rejects unauthenticated callers with 401
    const unauthRes = await fetch(`${baseUrl}/api/admin/webtoons`, { method: 'GET' });
    assert.equal(unauthRes.status, 401);

    // Cookie-auth cross-site mutation rejected by CSRF guard with 403
    const csrfRes = await fetch(`${baseUrl}/api/admin/webtoons`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: 'session=owner-cookie',
        'Sec-Fetch-Site': 'cross-site',
      },
      body: JSON.stringify({ id: 's1', title: 'T', authorName: 'A', genre: 'Action' }),
    });
    assert.equal(csrfRes.status, 403);

    // Valid bearer auth passes auth & CSRF, hits requireCatalogDb -> 503 (never 401/403)
    const bearerRes = await fetch(`${baseUrl}/api/admin/webtoons`, {
      method: 'GET',
      headers: { Authorization: 'Bearer owner-token' },
    });
    assert.equal(bearerRes.status, 503);

    // Verify /panels/order route matches before /:panelId
    const orderRes = await fetch(`${baseUrl}/api/admin/webtoons/s1/chapters/c1/panels/order`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer owner-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ orderedPanelIds: [] }),
    });
    assert.equal(orderRes.status, 503);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (prevDbUrl !== undefined) process.env.DATABASE_URL = prevDbUrl;
  }
}

async function main() {
  await testOwnerAdminAuth();
  testPublicDtoStripping();
  await testImageKitHelpers();
  await testDeletionWorker();
  testMigration005Structure();
  testTransactionalAuditWiring();
  await testHttpRoutingAndGuards();
  console.log('ALL_STAGE3B_TESTS_PASSED');
}

main().catch((err) => {
  console.error('STAGE3B_TEST_FAILED', err);
  process.exit(1);
});
