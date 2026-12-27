import type { PanelUploadQueueItem, StudioPanel } from './studioTypes';

export type QueuePauseSource = 'manual' | 'rate_limit' | null;

export interface CompletedOrderAnchor {
  panelId: string;
  intendedOrder: number;
}

export interface RateLimitResumeResult {
  shouldResume: boolean;
  nextPauseSource: QueuePauseSource;
  nextQueue: PanelUploadQueueItem[];
}

export interface ManualPauseDuringRateLimitResult {
  nextPauseSource: QueuePauseSource;
  nextQueue: PanelUploadQueueItem[];
}

export type AbortReconcileResult =
  | { outcome: 'matched'; panel: StudioPanel; matchMethod: 'sha256' | 'metadata' }
  | { outcome: 'missing' }
  | { outcome: 'ambiguous'; newPanels: StudioPanel[] };

export interface PreservedOrderMergeResult {
  panels: StudioPanel[];
  isOrderDirty: boolean;
  hasConflict: boolean;
}

function normalizeMime(raw: string | undefined | null): string {
  const mime = (raw || '').split(';')[0].trim().toLowerCase();
  return mime === 'image/jpg' ? 'image/jpeg' : mime;
}

function normalizeHash(raw: string | undefined | null): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase();
  return /^[0-9a-f]{64}$/.test(cleaned) ? cleaned : null;
}

/**
 * Computes lowercase hex SHA-256 of a File/Blob when Web Crypto is available.
 * Returns null cleanly if unsupported or unreadable so callers fail safe.
 */
export async function computeFileSha256Hex(
  file: { arrayBuffer?: () => Promise<ArrayBuffer> } | null | undefined
): Promise<string | null> {
  if (!file || typeof file.arrayBuffer !== 'function') return null;
  const subtle = globalThis.crypto?.subtle;
  if (!subtle || typeof subtle.digest !== 'function') return null;
  try {
    const buffer = await file.arrayBuffer();
    const digest = await subtle.digest('SHA-256', buffer);
    const bytes = new Uint8Array(digest);
    let hex = '';
    for (let i = 0; i < bytes.length; i += 1) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  } catch {
    return null;
  }
}

/**
 * Preserves intendedOrder anchors for completed queue items being cleared so
 * retrying an earlier failed item still inserts in its original selection position.
 */
export function collectCompletedOrderAnchors(
  queue: ReadonlyArray<PanelUploadQueueItem>,
  existingAnchors: ReadonlyArray<CompletedOrderAnchor> = [],
  currentPanels?: ReadonlyArray<StudioPanel>
): CompletedOrderAnchor[] {
  const byPanelId = new Map<string, number>();
  for (const anchor of existingAnchors) {
    if (anchor.panelId) {
      byPanelId.set(anchor.panelId, anchor.intendedOrder);
    }
  }
  for (const item of queue) {
    if (item.status === 'completed' && item.uploadedPanel?.id) {
      byPanelId.set(item.uploadedPanel.id, item.intendedOrder ?? item.panelOrder);
    }
  }
  if (currentPanels) {
    const liveIds = new Set(currentPanels.map((p) => p.id));
    for (const id of Array.from(byPanelId.keys())) {
      if (!liveIds.has(id)) {
        byPanelId.delete(id);
      }
    }
  }
  return Array.from(byPanelId.entries()).map(([panelId, intendedOrder]) => ({
    panelId,
    intendedOrder,
  }));
}

/**
 * Computes the server panelOrder for a queued item while preserving original
 * user selection order even if an earlier item failed/paused and a later item succeeded
 * or was cleared from the queue display.
 */
export function computeTargetPanelOrder(
  target: Pick<PanelUploadQueueItem, 'localId' | 'panelOrder' | 'intendedOrder'>,
  queue: ReadonlyArray<PanelUploadQueueItem>,
  currentPanels: ReadonlyArray<StudioPanel>,
  extraAnchors: ReadonlyArray<CompletedOrderAnchor> = []
): number {
  const targetIntended = target.intendedOrder ?? target.panelOrder;
  const maxOrder = currentPanels.reduce((max, p) => Math.max(max, p.panelOrder), 0);

  const laterCompletedIds = new Set<string>();
  for (const item of queue) {
    if (
      item.localId !== target.localId &&
      item.status === 'completed' &&
      item.uploadedPanel &&
      (item.intendedOrder ?? item.panelOrder) > targetIntended
    ) {
      laterCompletedIds.add(item.uploadedPanel.id);
    }
  }
  for (const anchor of extraAnchors) {
    if (anchor.intendedOrder > targetIntended) {
      laterCompletedIds.add(anchor.panelId);
    }
  }

  let earliestLaterOrder = Infinity;
  for (const panel of currentPanels) {
    if (laterCompletedIds.has(panel.id) && panel.panelOrder < earliestLaterOrder) {
      earliestLaterOrder = panel.panelOrder;
    }
  }

  if (Number.isFinite(earliestLaterOrder) && earliestLaterOrder >= 1) {
    return earliestLaterOrder;
  }
  return maxOrder + 1;
}

/**
 * Merges a newly inserted server panel into local state using the same
 * shift-right 1..N invariant enforced by addChapterPanelDb.
 */
export function applyInsertedPanelOrder(
  currentPanels: ReadonlyArray<StudioPanel>,
  inserted: StudioPanel
): StudioPanel[] {
  const existingWithoutInserted = currentPanels.filter((p) => p.id !== inserted.id);
  const needsShift = existingWithoutInserted.some((p) => p.panelOrder >= inserted.panelOrder);
  const adjusted = needsShift
    ? existingWithoutInserted.map((p) =>
        p.panelOrder >= inserted.panelOrder
          ? { ...p, panelOrder: p.panelOrder + 1 }
          : p
      )
    : existingWithoutInserted;
  return [...adjusted, inserted].sort((a, b) => a.panelOrder - b.panelOrder);
}

/**
 * Reconciles incoming server panel data against the user's local panel list
 * without silently wiping unsaved manual reordering (isOrderDirty).
 */
export function mergeServerPanelsPreservingOrder(
  localOrderedPanels: ReadonlyArray<StudioPanel>,
  serverPanels: ReadonlyArray<StudioPanel>,
  isOrderDirty: boolean
): PreservedOrderMergeResult {
  if (!isOrderDirty) {
    return {
      panels: [...serverPanels],
      isOrderDirty: false,
      hasConflict: false,
    };
  }

  const serverById = new Map<string, StudioPanel>();
  for (const p of serverPanels) {
    serverById.set(p.id, p);
  }

  const seenIds = new Set<string>();
  const kept: StudioPanel[] = [];
  let removedLocalCount = 0;

  for (const local of localOrderedPanels) {
    const fresh = serverById.get(local.id);
    if (fresh) {
      kept.push(fresh);
      seenIds.add(local.id);
    } else {
      removedLocalCount += 1;
    }
  }

  const addedFromServer = serverPanels
    .filter((p) => !seenIds.has(p.id))
    .sort((a, b) => a.panelOrder - b.panelOrder);

  return {
    panels: [...kept, ...addedFromServer],
    isOrderDirty: true,
    hasConflict: addedFromServer.length > 0 || removedLocalCount > 0,
  };
}

/**
 * Resolves automatic resumption when the Retry-After countdown reaches zero.
 * Manual pauses always win over automatic rate-limit resumption, and completed,
 * failed, or cancelled items are never re-queued.
 */
export function applyRateLimitAutoResume(
  queue: ReadonlyArray<PanelUploadQueueItem>,
  pauseSource: QueuePauseSource
): RateLimitResumeResult {
  if (pauseSource !== 'rate_limit') {
    return {
      shouldResume: false,
      nextPauseSource: pauseSource,
      nextQueue: [...queue],
    };
  }

  const nextQueue = queue.map((item) => {
    if (item.status === 'paused' && item.pauseReason === 'rate_limit') {
      return {
        ...item,
        status: 'queued' as const,
        progress: 0,
        error: null,
        retryAfterSeconds: null,
        pauseReason: null,
      };
    }
    return item;
  });

  return {
    shouldResume: true,
    nextPauseSource: null,
    nextQueue,
  };
}

/**
 * Returns the first earlier active queue item whose previous upload outcome is still
 * unverified (needsReconcile), preventing a later item from bypassing reconciliation
 * and uploading out of order.
 */
export function findEarlierUnreconciledItem(
  queue: ReadonlyArray<PanelUploadQueueItem>,
  targetLocalId: string
): PanelUploadQueueItem | null {
  const targetIdx = queue.findIndex((item) => item.localId === targetLocalId);
  if (targetIdx <= 0) return null;
  for (let i = 0; i < targetIdx; i += 1) {
    const candidate = queue[i];
    if (
      candidate.status !== 'cancelled' &&
      candidate.status !== 'completed' &&
      candidate.needsReconcile
    ) {
      return candidate;
    }
  }
  return null;
}

/**
 * Converts an active rate-limit pause into a deliberate manual pause so the
 * Retry-After countdown cannot automatically resume uploads against the user's intent.
 */
export function applyManualPauseDuringRateLimit(
  queue: ReadonlyArray<PanelUploadQueueItem>
): ManualPauseDuringRateLimitResult {
  const nextQueue = queue.map((item) => {
    if (item.status === 'paused' && item.pauseReason === 'rate_limit') {
      return {
        ...item,
        pauseReason: 'manual' as const,
        retryAfterSeconds: null,
      };
    }
    return item;
  });

  return {
    nextPauseSource: 'manual',
    nextQueue,
  };
}

/**
 * Compares server panels against the pre-upload snapshot captured before an
 * aborted upload request so we never blindly duplicate a panel the server committed.
 * Prefers SHA-256 content hash matching when available on both sides, falling back
 * to exact size + normalized MIME only when no conflicting hash exists.
 *
 * NOTE: Client-side reconciliation cannot provide atomic race-free idempotency
 * against a slow original server request committing AFTER this GET completes.
 * Race-free guarantees require a future additive DB migration and idempotency key.
 */
export function reconcileAbortedUpload(
  item: Pick<PanelUploadQueueItem, 'sizeBytes' | 'file' | 'baselinePanelIds' | 'sha256'>,
  serverPanels: ReadonlyArray<StudioPanel>
): AbortReconcileResult {
  const baseline = new Set(item.baselinePanelIds || []);
  const newlyAppeared = serverPanels.filter((p) => !baseline.has(p.id));
  if (newlyAppeared.length === 0) {
    return { outcome: 'missing' };
  }

  const expectedMime = normalizeMime(item.file?.type);
  const expectedSize = item.sizeBytes;
  const expectedSha = normalizeHash(item.sha256);

  const metadataMatches = (p: StudioPanel): boolean => {
    const sizeMatches = p.sizeBytes > 0 && expectedSize > 0 && p.sizeBytes === expectedSize;
    const mimeMatches = !expectedMime || !p.mimeType || normalizeMime(p.mimeType) === expectedMime;
    return sizeMatches && mimeMatches;
  };

  if (expectedSha) {
    const panelsWithHash = newlyAppeared.filter((p) => normalizeHash(p.sha256) !== null);
    if (panelsWithHash.length > 0) {
      const hashMatches = panelsWithHash.filter(
        (p) => normalizeHash(p.sha256) === expectedSha && metadataMatches(p)
      );
      if (hashMatches.length === 1) {
        return { outcome: 'matched', panel: hashMatches[0], matchMethod: 'sha256' };
      }
      // If hash-bearing new panels exist and do not uniquely match our SHA-256,
      // treat as ambiguous rather than falling back to weak size/MIME matching.
      return { outcome: 'ambiguous', newPanels: newlyAppeared };
    }
  }

  const exactMatches = newlyAppeared.filter(metadataMatches);
  if (exactMatches.length === 1) {
    return { outcome: 'matched', panel: exactMatches[0], matchMethod: 'metadata' };
  }
  return { outcome: 'ambiguous', newPanels: newlyAppeared };
}

export type TranslateFn = (key: string, defaultVal?: string) => string;

export function formatStudioLoadError(
  status: number | null | undefined,
  rawMessage: string | undefined,
  target: 'series' | 'chapter' | 'panels',
  t: TranslateFn
): string {
  if (status === 404) {
    if (target === 'chapter') {
      return t('studio_chapter_not_found', 'This chapter could not be found.');
    }
    if (target === 'panels') {
      return t('studio_panels_not_found', 'This chapter is no longer available.');
    }
    return t('studio_series_not_found', 'This series could not be found.');
  }
  if (status === 503) {
    return t(
      'studio_service_unavailable',
      'The catalog service is temporarily unavailable. Please try again shortly.'
    );
  }
  if (typeof status === 'number' && status >= 500) {
    return t(
      'studio_server_error',
      'A server error occurred while loading this item. Please try again.'
    );
  }
  if (status === 0) {
    return t(
      'studio_network_error',
      'Network error. Check your connection and try again.'
    );
  }
  if (rawMessage && rawMessage.trim()) {
    return rawMessage.trim();
  }
  if (target === 'panels') {
    return t('studio_panels_load_error', 'Unable to load chapter panels.');
  }
  if (target === 'chapter') {
    return t('studio_chapter_load_error', 'Unable to load chapter.');
  }
  return t('studio_series_load_error', 'Unable to load series.');
}
