import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  ImagePlus,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppIcon,
  Badge,
  Button,
  Dialog,
  EmptyState,
  ProgressBar,
  SmartImage,
  useToast,
} from '../ui';
import { useLanguage } from '../../utils/i18n';
import {
  AdminCatalogApiError,
  deleteStudioPanel,
  listStudioPanels,
  reorderStudioPanels,
  replaceStudioPanel,
  uploadStudioPanel,
  validateStudioImageFile,
} from '../../utils/adminCatalogApi';
import type {
  PanelUploadQueueItem,
  StudioPanel,
  StudioStorageCapabilities,
} from './studioTypes';
import {
  type CompletedOrderAnchor,
  type QueuePauseSource,
  applyInsertedPanelOrder,
  applyManualPauseDuringRateLimit,
  applyRateLimitAutoResume,
  collectCompletedOrderAnchors,
  computeFileSha256Hex,
  computeTargetPanelOrder,
  findEarlierUnreconciledItem,
  mergeServerPanelsPreservingOrder,
  reconcileAbortedUpload,
} from './uploadQueueLogic';

export interface StudioPanelManagerProps {
  seriesId: string;
  chapterId: string;
  chapterStatus: 'draft' | 'published';
  panels: StudioPanel[];
  storageCapabilities: StudioStorageCapabilities;
  onPanelsChange: (nextPanels: StudioPanel[], queuedDeletions?: number) => void;
  onPreviewChapter: () => void;
  onAuthLost: () => void;
}

export const StudioPanelManager: React.FC<StudioPanelManagerProps> = ({
  seriesId,
  chapterId,
  chapterStatus,
  panels,
  storageCapabilities,
  onPanelsChange,
  onPreviewChapter,
  onAuthLost,
}) => {
  const { t } = useLanguage();
  const { showToast } = useToast();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replaceTargetIdRef = useRef<string | null>(null);

  const [queue, setQueue] = useState<PanelUploadQueueItem[]>([]);
  const [isPaused, setIsPaused] = useState(false);
  const [pauseSource, setPauseSource] = useState<QueuePauseSource>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [rateLimitCountdown, setRateLimitCountdown] = useState(0);

  const [orderedPanels, setOrderedPanels] = useState<StudioPanel[]>(panels);
  const [isOrderDirty, setIsOrderDirty] = useState(false);
  const [orderConflictNotice, setOrderConflictNotice] = useState<string | null>(null);
  const [isSavingOrder, setIsSavingOrder] = useState(false);

  const [replacingPanelId, setReplacingPanelId] = useState<string | null>(null);
  const [replaceProgress, setReplaceProgress] = useState(0);
  const [panelToDelete, setPanelToDelete] = useState<StudioPanel | null>(null);
  const [isDeletingPanel, setIsDeletingPanel] = useState(false);

  const queueRef = useRef<PanelUploadQueueItem[]>(queue);
  const isPausedRef = useRef(isPaused);
  const pauseSourceRef = useRef<QueuePauseSource>(null);
  const activeAbortRef = useRef<AbortController | null>(null);
  const runningRef = useRef(false);
  const unmountedRef = useRef(false);
  const panelsRef = useRef<StudioPanel[]>(panels);
  const orderedPanelsRef = useRef<StudioPanel[]>(orderedPanels);
  const isOrderDirtyRef = useRef(isOrderDirty);
  const clearedCompletedAnchorsRef = useRef<CompletedOrderAnchor[]>([]);
  const previewUrlsRef = useRef<Set<string>>(new Set());

  panelsRef.current = panels;
  orderedPanelsRef.current = orderedPanels;
  isOrderDirtyRef.current = isOrderDirty;

  // Single synchronous source of truth: always compute next state against queueRef.current
  // and update queueRef.current immediately before scheduling the React state update.
  // Never mutate refs inside a React setState updater callback.
  const commitQueue = useCallback(
    (
      updater:
        | PanelUploadQueueItem[]
        | ((prev: ReadonlyArray<PanelUploadQueueItem>) => PanelUploadQueueItem[])
    ): PanelUploadQueueItem[] => {
      const next = typeof updater === 'function' ? updater(queueRef.current) : updater;
      queueRef.current = next;
      setQueue(next);
      return next;
    },
    []
  );

  const setPausedState = useCallback((paused: boolean, source: QueuePauseSource) => {
    const nextSource = paused ? source : null;
    pauseSourceRef.current = nextSource;
    isPausedRef.current = paused;
    setPauseSource(nextSource);
    setIsPaused(paused);
  }, []);

  useEffect(() => {
    const merged = mergeServerPanelsPreservingOrder(
      orderedPanelsRef.current,
      panels,
      isOrderDirtyRef.current
    );
    orderedPanelsRef.current = merged.panels;
    setOrderedPanels(merged.panels);
    if (!merged.isOrderDirty) {
      isOrderDirtyRef.current = false;
      setIsOrderDirty(false);
      setOrderConflictNotice(null);
    } else if (merged.hasConflict) {
      setOrderConflictNotice(
        t(
          'studio_order_conflict_preserved',
          'Your unsaved panel order was preserved while server changes were reconciled. Review the order before saving.'
        )
      );
    }
  }, [panels, t]);

  // Revoke any object URLs on unmount to avoid memory leaks (StrictMode-safe)
  useEffect(() => {
    unmountedRef.current = false;
    const urls = previewUrlsRef.current;
    return () => {
      unmountedRef.current = true;
      activeAbortRef.current?.abort();
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
      urls.clear();
    };
  }, []);

  // Rate-limit Retry-After countdown timer (StrictMode-safe single-step timeout)
  useEffect(() => {
    if (rateLimitCountdown <= 0) return;
    const timer = setTimeout(() => {
      if (rateLimitCountdown <= 1) {
        setRateLimitCountdown(0);
        const resumed = applyRateLimitAutoResume(queueRef.current, pauseSourceRef.current);
        if (resumed.shouldResume) {
          commitQueue(resumed.nextQueue);
          setPausedState(false, null);
        }
      } else {
        setRateLimitCountdown((prev) => Math.max(0, prev - 1));
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [rateLimitCountdown, commitQueue, setPausedState]);

  const updateQueueItem = useCallback(
    (localId: string, updater: (item: PanelUploadQueueItem) => PanelUploadQueueItem) => {
      commitQueue((prev) => prev.map((it) => (it.localId === localId ? updater(it) : it)));
    },
    [commitQueue]
  );

  const runSequentialQueue = useCallback(async () => {
    if (runningRef.current || unmountedRef.current) return;
    runningRef.current = true;
    setIsRunning(true);

    try {
      while (!isPausedRef.current && !unmountedRef.current) {
        const nextItem = queueRef.current.find((item) => item.status === 'queued');
        if (!nextItem) break;

        // Reconcile previously aborted uploads before allowing any re-upload
        if (nextItem.needsReconcile) {
          updateQueueItem(nextItem.localId, (it) => ({
            ...it,
            error: t('studio_upload_checking', 'Checking whether this panel was already saved...'),
          }));
          try {
            const serverPanels = await listStudioPanels(seriesId, chapterId);
            if (unmountedRef.current) break;

            // The item may have been removed while the reconciliation GET was in flight.
            const liveItem = queueRef.current.find((it) => it.localId === nextItem.localId);
            if (!liveItem || liveItem.status === 'cancelled') {
              panelsRef.current = serverPanels;
              onPanelsChange(serverPanels);
              continue;
            }

            const reconciliation = reconcileAbortedUpload(liveItem, serverPanels);
            panelsRef.current = serverPanels;
            onPanelsChange(serverPanels);

            if (reconciliation.outcome === 'matched') {
              updateQueueItem(nextItem.localId, (it) => ({
                ...it,
                status: 'completed',
                progress: 100,
                error: null,
                retryAfterSeconds: null,
                pauseReason: null,
                needsReconcile: false,
                baselinePanelIds: undefined,
                uploadedPanel: reconciliation.panel,
              }));
              continue;
            }

            if (reconciliation.outcome === 'ambiguous') {
              setPausedState(true, 'manual');
              updateQueueItem(nextItem.localId, (it) => ({
                ...it,
                status: 'paused',
                progress: 0,
                pauseReason: 'aborted',
                needsReconcile: true,
                error: t(
                  'studio_upload_reconcile_ambiguous',
                  'A new panel appeared after interruption. Check the panel list before retrying or removing this item.'
                ),
              }));
              break;
            }

            updateQueueItem(nextItem.localId, (it) => ({
              ...it,
              needsReconcile: false,
              baselinePanelIds: undefined,
              pauseReason: null,
              error: null,
            }));
          } catch (reconcileErr) {
            if (unmountedRef.current) break;
            if (
              reconcileErr instanceof AdminCatalogApiError &&
              (reconcileErr.status === 401 || reconcileErr.status === 403)
            ) {
              onAuthLost();
              return;
            }
            setPausedState(true, 'manual');
            updateQueueItem(nextItem.localId, (it) => ({
              ...it,
              status: 'paused',
              progress: 0,
              pauseReason: 'aborted',
              needsReconcile: true,
              error: t(
                'studio_upload_reconcile_failed',
                'Could not verify previous upload status. Retry when connected to avoid duplicates.'
              ),
            }));
            break;
          }
        }

        if (isPausedRef.current || unmountedRef.current) break;
        const freshTarget = queueRef.current.find(
          (it) => it.localId === nextItem.localId && it.status === 'queued'
        );
        if (!freshTarget) continue;

        // Compute content SHA-256 once before upload so abort reconciliation can match by hash
        const sha256 = freshTarget.sha256 ?? (await computeFileSha256Hex(freshTarget.file));
        if (isPausedRef.current || unmountedRef.current) break;

        const stillQueued = queueRef.current.find(
          (it) => it.localId === freshTarget.localId && it.status === 'queued'
        );
        if (!stillQueued) continue;

        const controller = new AbortController();
        activeAbortRef.current = controller;

        const baselinePanelIds = panelsRef.current.map((p) => p.id);
        const assignedOrder = computeTargetPanelOrder(
          stillQueued,
          queueRef.current,
          panelsRef.current,
          clearedCompletedAnchorsRef.current
        );

        updateQueueItem(stillQueued.localId, (it) => ({
          ...it,
          status: 'uploading',
          progress: 0,
          error: null,
          retryAfterSeconds: null,
          pauseReason: null,
          panelOrder: assignedOrder,
          baselinePanelIds,
          sha256,
        }));

        try {
          const uploaded = await uploadStudioPanel(
            seriesId,
            chapterId,
            stillQueued.file,
            assignedOrder,
            {
              signal: controller.signal,
              onProgress: (pct) => {
                if (unmountedRef.current) return;
                updateQueueItem(stillQueued.localId, (it) => ({
                  ...it,
                  progress: pct,
                }));
              },
            }
          );

          if (unmountedRef.current) break;
          const nextPanels = applyInsertedPanelOrder(panelsRef.current, uploaded);
          panelsRef.current = nextPanels;
          onPanelsChange(nextPanels);

          updateQueueItem(stillQueued.localId, (it) => ({
            ...it,
            status: 'completed',
            progress: 100,
            error: null,
            retryAfterSeconds: null,
            pauseReason: null,
            needsReconcile: false,
            baselinePanelIds: undefined,
            panelOrder: uploaded.panelOrder,
            sha256: uploaded.sha256 ?? sha256,
            uploadedPanel: uploaded,
          }));
        } catch (err) {
          if (unmountedRef.current) break;
          if (err instanceof AdminCatalogApiError && (err.status === 401 || err.status === 403)) {
            onAuthLost();
            return;
          }

          if (controller.signal.aborted) {
            const stillPresent = queueRef.current.find(
              (it) => it.localId === stillQueued.localId && it.status !== 'cancelled'
            );
            if (!stillPresent) {
              // Item was explicitly removed while uploading: keep draining remaining queued items
              // unless the user also paused the queue.
              if (!isPausedRef.current) continue;
              break;
            }
            updateQueueItem(stillQueued.localId, (it) => ({
              ...it,
              status: 'paused',
              progress: 0,
              pauseReason: 'aborted',
              needsReconcile: true,
              baselinePanelIds,
              sha256,
              error: t(
                'studio_upload_aborted_reconcile',
                'Upload interrupted. Will check the server before retrying to prevent duplicates.'
              ),
            }));
            break;
          }

          if (
            err instanceof AdminCatalogApiError &&
            (err.code === 'timeout' || err.completionUncertain)
          ) {
            setPausedState(true, 'manual');
            updateQueueItem(stillQueued.localId, (it) => ({
              ...it,
              status: 'paused',
              progress: 0,
              pauseReason: 'aborted',
              needsReconcile: true,
              baselinePanelIds,
              sha256,
              error:
                err.code === 'timeout'
                  ? t(
                      'studio_upload_timeout_reconcile',
                      'Upload timed out before confirmation. Queue paused — resuming will check the server first to prevent duplicates.'
                    )
                  : err.code === 'invalid_response'
                    ? t(
                        'studio_upload_invalid_response_reconcile',
                        'Upload confirmation was incomplete. Queue paused — resuming will check the server first to prevent duplicates.'
                      )
                    : err.message ||
                      t(
                        'studio_upload_aborted_reconcile',
                        'Upload interrupted. Will check the server before retrying to prevent duplicates.'
                      ),
            }));
            break;
          }

          if (err instanceof AdminCatalogApiError && err.status === 429) {
            const waitSec = err.retryAfterSeconds ?? 15;
            setPausedState(true, 'rate_limit');
            setRateLimitCountdown(waitSec);
            updateQueueItem(stillQueued.localId, (it) => ({
              ...it,
              status: 'paused',
              progress: 0,
              pauseReason: 'rate_limit',
              retryAfterSeconds: waitSec,
              error: t(
                'studio_rate_limited_wait',
                'Upload limit reached. Resuming automatically in {seconds}s.',
                { seconds: waitSec }
              ),
            }));
            break;
          }

          updateQueueItem(stillQueued.localId, (it) => ({
            ...it,
            status: 'failed',
            progress: 0,
            pauseReason: null,
            needsReconcile: false,
            baselinePanelIds: undefined,
            error:
              err instanceof Error
                ? err.message
                : t('studio_panel_upload_failed', 'Upload failed'),
          }));
        } finally {
          activeAbortRef.current = null;
        }
      }
    } finally {
      runningRef.current = false;
      if (!unmountedRef.current) {
        setIsRunning(false);
      }
    }
  }, [seriesId, chapterId, onPanelsChange, onAuthLost, t, updateQueueItem, setPausedState]);

  // Automatically start/restart queue when queued items exist and not paused/rate-limited
  useEffect(() => {
    const hasQueued = queue.some((it) => it.status === 'queued');
    if (
      hasQueued &&
      !isPaused &&
      !isPausedRef.current &&
      rateLimitCountdown === 0 &&
      !isRunning &&
      !runningRef.current
    ) {
      runSequentialQueue();
    }
  }, [queue, isPaused, rateLimitCountdown, isRunning, runSequentialQueue]);

  const handleSelectFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    if (fileList.length === 0) return;

    const added: PanelUploadQueueItem[] = [];
    const maxServerOrder = panelsRef.current.reduce((max, p) => Math.max(max, p.panelOrder), 0);
    const maxQueueOrder = queueRef.current.reduce(
      (max, it) => (it.status !== 'cancelled' ? Math.max(max, it.intendedOrder ?? it.panelOrder) : max),
      0
    );
    let nextIntendedOrder = Math.max(maxServerOrder, maxQueueOrder);

    for (const file of fileList) {
      const check = validateStudioImageFile(file, storageCapabilities);
      const previewUrl = URL.createObjectURL(file);
      previewUrlsRef.current.add(previewUrl);
      nextIntendedOrder += 1;

      added.push({
        localId: `pnl-q-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        fileName: file.name,
        sizeBytes: file.size,
        previewUrl,
        panelOrder: nextIntendedOrder,
        intendedOrder: nextIntendedOrder,
        progress: 0,
        status: check.ok ? 'queued' : 'failed',
        pauseReason: null,
        needsReconcile: false,
        error: 'error' in check ? check.error : null,
        retryAfterSeconds: null,
      });
    }

    commitQueue((prev) => [...prev, ...added]);
  };

  const handlePauseToggle = () => {
    if (isPaused) {
      setRateLimitCountdown(0);
      setPausedState(false, null);
      commitQueue((prev) =>
        prev.map((it) =>
          it.status === 'paused'
            ? {
                ...it,
                status: 'queued' as const,
                pauseReason: null,
                error: it.needsReconcile ? it.error : null,
              }
            : it
        )
      );
    } else {
      setPausedState(true, 'manual');
      activeAbortRef.current?.abort();
    }
  };

  const handleHoldManualPause = () => {
    setRateLimitCountdown(0);
    const held = applyManualPauseDuringRateLimit(queueRef.current);
    setPausedState(true, held.nextPauseSource);
    commitQueue(held.nextQueue);
  };

  const handleRetryFailed = () => {
    setRateLimitCountdown(0);
    setPausedState(false, null);
    commitQueue((prev) =>
      prev.map((it) =>
        it.status === 'failed' || it.status === 'paused'
          ? {
              ...it,
              status: 'queued' as const,
              progress: 0,
              pauseReason: null,
              error: it.needsReconcile ? it.error : null,
              retryAfterSeconds: null,
            }
          : it
      )
    );
  };

  const handleRetrySingle = (localId: string) => {
    const earlierUnreconciled = findEarlierUnreconciledItem(queueRef.current, localId);
    if (earlierUnreconciled) {
      showToast(
        t(
          'studio_reconcile_earlier_first',
          'Check "{name}" first to prevent duplicate or out-of-order panels.',
          { name: earlierUnreconciled.fileName }
        ),
        { type: 'info' }
      );
      return;
    }
    setRateLimitCountdown(0);
    setPausedState(false, null);
    updateQueueItem(localId, (it) => ({
      ...it,
      status: 'queued',
      progress: 0,
      pauseReason: null,
      error: it.needsReconcile ? it.error : null,
      retryAfterSeconds: null,
    }));
  };

  const handleRemoveQueueItem = (localId: string) => {
    const target = queueRef.current.find((it) => it.localId === localId);
    const wasUploading = target?.status === 'uploading';
    // Synchronously mark cancelled & remove BEFORE aborting so the loop sees it was deleted
    commitQueue((prev) => prev.filter((it) => it.localId !== localId));
    if (wasUploading) {
      activeAbortRef.current?.abort();
      showToast(
        t(
          'studio_removed_uploading_hint',
          'Upload cancelled. If the panel was nearly finished, refresh to confirm it was not saved.'
        ),
        { type: 'info' }
      );
    }
    if (target?.previewUrl) {
      URL.revokeObjectURL(target.previewUrl);
      previewUrlsRef.current.delete(target.previewUrl);
    }
  };

  const handleClearCompletedQueue = () => {
    clearedCompletedAnchorsRef.current = collectCompletedOrderAnchors(
      queueRef.current,
      clearedCompletedAnchorsRef.current,
      panelsRef.current
    );
    commitQueue((prev) => {
      const keep: PanelUploadQueueItem[] = [];
      for (const it of prev) {
        if (it.status === 'completed' || it.status === 'cancelled') {
          URL.revokeObjectURL(it.previewUrl);
          previewUrlsRef.current.delete(it.previewUrl);
        } else {
          keep.push(it);
        }
      }
      return keep;
    });
  };

  const handleMovePanel = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= orderedPanels.length) return;
    const next = [...orderedPanels];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    orderedPanelsRef.current = next;
    isOrderDirtyRef.current = true;
    setOrderedPanels(next);
    setIsOrderDirty(true);
  };

  const handleSaveOrder = async () => {
    setIsSavingOrder(true);
    try {
      const saved = await reorderStudioPanels(
        seriesId,
        chapterId,
        orderedPanels.map((p) => p.id)
      );
      panelsRef.current = saved;
      orderedPanelsRef.current = saved;
      isOrderDirtyRef.current = false;
      setOrderedPanels(saved);
      setIsOrderDirty(false);
      setOrderConflictNotice(null);
      onPanelsChange(saved);
      showToast(t('studio_panel_order_saved', 'Panel order saved'), { type: 'success' });
    } catch (err) {
      if (err instanceof AdminCatalogApiError && (err.status === 401 || err.status === 403)) {
        onAuthLost();
        return;
      }
      showToast(
        err instanceof Error
          ? err.message
          : t('studio_panel_order_failed', 'Unable to save panel order'),
        { type: 'error' }
      );
    } finally {
      setIsSavingOrder(false);
    }
  };

  const handleStartReplace = (panelId: string) => {
    replaceTargetIdRef.current = panelId;
    replaceInputRef.current?.click();
  };

  const handleReplaceFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetId = replaceTargetIdRef.current;
    replaceTargetIdRef.current = null;
    if (!file || !targetId) return;

    const check = validateStudioImageFile(file, storageCapabilities);
    if (!check.ok && 'error' in check) {
      showToast(check.error, { type: 'error' });
      return;
    }

    setReplacingPanelId(targetId);
    setReplaceProgress(0);
    try {
      const res = await replaceStudioPanel(seriesId, chapterId, targetId, file, {
        onProgress: setReplaceProgress,
      });
      const next = panelsRef.current.map((p) => (p.id === targetId ? res.panel : p));
      panelsRef.current = next;
      onPanelsChange(next, res.queuedDeletions);
      showToast(t('studio_panel_replaced', 'Panel replaced'), { type: 'success' });
    } catch (err) {
      if (err instanceof AdminCatalogApiError && (err.status === 401 || err.status === 403)) {
        onAuthLost();
        return;
      }
      showToast(
        err instanceof Error ? err.message : t('studio_panel_replace_failed', 'Unable to replace panel'),
        { type: 'error' }
      );
    } finally {
      setReplacingPanelId(null);
      setReplaceProgress(0);
    }
  };

  const handleConfirmDeletePanel = async () => {
    if (!panelToDelete) return;
    setIsDeletingPanel(true);
    try {
      const res = await deleteStudioPanel(seriesId, chapterId, panelToDelete.id);
      clearedCompletedAnchorsRef.current = clearedCompletedAnchorsRef.current.filter(
        (anchor) => anchor.panelId !== panelToDelete.id
      );
      panelsRef.current = res.panels;
      onPanelsChange(res.panels, res.queuedDeletions);
      showToast(t('studio_panel_deleted', 'Panel removed'), { type: 'success' });
    } catch (err) {
      if (err instanceof AdminCatalogApiError && (err.status === 401 || err.status === 403)) {
        onAuthLost();
        return;
      }
      showToast(
        err instanceof Error ? err.message : t('studio_panel_delete_failed', 'Unable to delete panel'),
        { type: 'error' }
      );
    } finally {
      setIsDeletingPanel(false);
      setPanelToDelete(null);
    }
  };

  const completedCount = queue.filter((q) => q.status === 'completed').length;
  const failedCount = queue.filter((q) => q.status === 'failed').length;
  const pendingCount = queue.filter((q) => q.status === 'queued' || q.status === 'uploading' || q.status === 'paused').length;
  const maxMb = Math.round((storageCapabilities.maxFileBytes || 5 * 1024 * 1024) / (1024 * 1024));
  const isDeletingLastPublishedPanel =
    panelToDelete !== null && chapterStatus === 'published' && panels.length <= 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[17px] font-semibold text-black dark:text-white">
            {t('studio_panels_title', 'Chapter Panels')} ({panels.length})
          </h3>
          <p className="text-[12px] text-[#636366] dark:text-[#98989D]">
            {t('studio_panels_hint', 'JPEG, PNG, or WebP up to {mb} MB each. Uploaded one at a time.', {
              mb: maxMb,
            })}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<AppIcon icon={Eye} size="sm" />}
            onClick={onPreviewChapter}
          >
            {t('studio_preview_chapter', 'Preview')}
          </Button>
          <Button
            id="studio-upload-panels-btn"
            variant="primary"
            size="sm"
            disabled={!storageCapabilities.configured}
            leftIcon={<AppIcon icon={ImagePlus} size="sm" />}
            onClick={() => fileInputRef.current?.click()}
          >
            {t('studio_add_panels', 'Add Panels')}
          </Button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleSelectFiles}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleReplaceFileSelected}
      />

      {/* Sequential Upload Queue */}
      {queue.length > 0 && (
        <div className="rounded-2xl bg-[#F2F2F7] dark:bg-[#1C1C1E] p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[13px] font-semibold text-black dark:text-white flex items-center gap-2">
              <AppIcon icon={Upload} size="sm" className="text-[#0A84FF]" />
              <span>
                {t('studio_upload_queue_summary', '{done} done · {pending} waiting · {failed} failed', {
                  done: completedCount,
                  pending: pendingCount,
                  failed: failedCount,
                })}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(isRunning || pendingCount > 0) && (
                <>
                  {rateLimitCountdown > 0 && pauseSource === 'rate_limit' && (
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<AppIcon icon={Pause} size="xs" />}
                      onClick={handleHoldManualPause}
                    >
                      {t('studio_pause', 'Pause')}
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<AppIcon icon={isPaused ? Play : Pause} size="xs" />}
                    onClick={handlePauseToggle}
                  >
                    {isPaused ? t('studio_resume', 'Resume') : t('studio_pause', 'Pause')}
                  </Button>
                </>
              )}
              {failedCount > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<AppIcon icon={RotateCcw} size="xs" />}
                  onClick={handleRetryFailed}
                >
                  {t('studio_retry_failed', 'Retry Failed')}
                </Button>
              )}
              {completedCount > 0 && !isRunning && (
                <button
                  type="button"
                  onClick={handleClearCompletedQueue}
                  className="text-[13px] font-medium text-[#0A84FF] px-2 py-1 cursor-pointer"
                >
                  {t('studio_clear_done', 'Clear Done')}
                </button>
              )}
            </div>
          </div>

          {rateLimitCountdown > 0 && (
            <div className="px-3 py-2 rounded-xl bg-[#0A84FF]/10 text-[#0A84FF] text-[13px] font-medium tabular-nums">
              {t(
                'studio_rate_limited_banner',
                'Upload limit reached. Automatically resuming in {seconds}s without duplicating finished panels.',
                { seconds: rateLimitCountdown }
              )}
            </div>
          )}

          <div className="space-y-2 max-h-64 overflow-y-auto">
            {queue.map((item) => (
              <div
                key={item.localId}
                className="p-2.5 rounded-xl bg-white dark:bg-[#2C2C2E] flex items-center gap-3"
              >
                <img
                  src={item.previewUrl}
                  alt={item.fileName}
                  className="w-10 h-12 rounded-lg object-cover bg-[#F2F2F7] dark:bg-[#1C1C1E] shrink-0"
                />
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[13px] font-semibold truncate">{item.fileName}</p>
                    <span className="text-[11px] font-semibold text-[#636366] dark:text-[#98989D] tabular-nums shrink-0">
                      {item.status === 'completed' ? (
                        <AppIcon icon={CheckCircle2} size="sm" className="text-[#0A84FF]" />
                      ) : item.status === 'uploading' ? (
                        `${item.progress}%`
                      ) : item.status === 'failed' ? (
                        t('studio_job_failed', 'Failed')
                      ) : item.status === 'paused' ? (
                        t('studio_paused', 'Paused')
                      ) : (
                        t('studio_queued', 'Queued')
                      )}
                    </span>
                  </div>

                  {item.status === 'uploading' && <ProgressBar value={item.progress} />}
                  {item.error && (
                    <p className="text-[11px] text-[#FF3B30] dark:text-[#FF453A] break-words leading-snug">
                      {item.error}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {(item.status === 'failed' || item.status === 'paused') && (
                    <button
                      type="button"
                      onClick={() => handleRetrySingle(item.localId)}
                      aria-label={t('retry', 'Retry')}
                      className="min-w-[32px] min-h-[32px] rounded-full flex items-center justify-center text-[#0A84FF] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] active:opacity-75 transition-opacity duration-150 cursor-pointer"
                    >
                      <AppIcon icon={RefreshCw} size="xl" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveQueueItem(item.localId)}
                    aria-label={t('studio_remove_item', 'Remove')}
                    className="min-w-[32px] min-h-[32px] rounded-full flex items-center justify-center text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white active:opacity-75 transition-opacity duration-150 cursor-pointer"
                  >
                    <AppIcon icon={X} size="xl" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Save Order Sticky Callout */}
      {isOrderDirty && (
        <div className="p-3 rounded-2xl bg-[#0A84FF]/10 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-[#0A84FF]">
              {t('studio_order_unsaved', 'Panel order has unsaved changes')}
            </p>
            {orderConflictNotice && (
              <p className="text-[12px] text-[#0A84FF]/85 break-words leading-snug">
                {orderConflictNotice}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                orderedPanelsRef.current = panels;
                isOrderDirtyRef.current = false;
                setOrderedPanels(panels);
                setIsOrderDirty(false);
                setOrderConflictNotice(null);
              }}
            >
              {t('cancel', 'Cancel')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={isSavingOrder}
              onClick={handleSaveOrder}
            >
              {t('studio_save_order', 'Save Order')}
            </Button>
          </div>
        </div>
      )}

      {/* Uploaded Panels List */}
      {orderedPanels.length === 0 ? (
        <EmptyState
          icon={<AppIcon icon={ImagePlus} size="hero" />}
          title={t('studio_no_panels_yet', 'No panels uploaded')}
          description={t(
            'studio_no_panels_desc',
            'Add one or more vertical comic panels to enable chapter publishing.'
          )}
          actionLabel={storageCapabilities.configured ? t('studio_add_panels', 'Add Panels') : undefined}
          onAction={storageCapabilities.configured ? () => fileInputRef.current?.click() : undefined}
          className="py-10 rounded-2xl bg-[#F2F2F7] dark:bg-[#1C1C1E]"
        />
      ) : (
        <div className="rounded-2xl bg-[#F2F2F7] dark:bg-[#1C1C1E] divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
          {orderedPanels.map((panel, index) => {
            const isReplacing = replacingPanelId === panel.id;
            return (
              <div key={panel.id} className="p-3 flex items-center gap-3">
                <div className="w-12 h-16 rounded-lg overflow-hidden bg-white dark:bg-[#2C2C2E] shrink-0">
                  <SmartImage
                    src={panel.cdnUrl}
                    alt={`Panel ${index + 1}`}
                    imageVariant="thumbnail"
                    aspectClassName="w-full h-full"
                    className="object-cover"
                  />
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <Badge variant="neutral">#{index + 1}</Badge>
                    {panel.width && panel.height && (
                      <span className="text-[12px] text-[#636366] dark:text-[#98989D] tabular-nums">
                        {panel.width}×{panel.height}
                      </span>
                    )}
                    <span className="text-[12px] text-[#636366] dark:text-[#98989D] tabular-nums">
                      {Math.max(1, Math.round(panel.sizeBytes / 1024))} KB
                    </span>
                  </div>
                  {isReplacing ? (
                    <ProgressBar value={replaceProgress} />
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!storageCapabilities.configured || replacingPanelId !== null}
                        onClick={() => handleStartReplace(panel.id)}
                        className="text-[13px] font-medium text-[#0A84FF] cursor-pointer disabled:opacity-40"
                      >
                        {t('studio_replace', 'Replace')}
                      </button>
                      <button
                        type="button"
                        disabled={isDeletingPanel}
                        onClick={() => setPanelToDelete(panel)}
                        className="text-[13px] font-medium text-[#FF3B30] cursor-pointer inline-flex items-center gap-1 disabled:opacity-40"
                      >
                        <AppIcon icon={Trash2} size="xs" />
                        <span>{t('studio_delete', 'Delete')}</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={index === 0 || isSavingOrder}
                    aria-label={t('studio_move_up', 'Move panel up')}
                    onClick={() => handleMovePanel(index, -1)}
                    className="min-w-[34px] min-h-[30px] rounded-full bg-white dark:bg-[#2C2C2E] flex items-center justify-center text-[#0A84FF] disabled:opacity-30 active:opacity-75 transition-opacity duration-150 cursor-pointer"
                  >
                    <AppIcon icon={ArrowUp} size="xl" />
                  </button>
                  <button
                    type="button"
                    disabled={index === orderedPanels.length - 1 || isSavingOrder}
                    aria-label={t('studio_move_down', 'Move panel down')}
                    onClick={() => handleMovePanel(index, 1)}
                    className="min-w-[34px] min-h-[30px] rounded-full bg-white dark:bg-[#2C2C2E] flex items-center justify-center text-[#0A84FF] disabled:opacity-30 active:opacity-75 transition-opacity duration-150 cursor-pointer"
                  >
                    <AppIcon icon={ArrowDown} size="xl" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Dialog
        isOpen={Boolean(panelToDelete)}
        onClose={() => setPanelToDelete(null)}
        title={t('studio_delete_panel_title', 'Delete panel?')}
        description={
          isDeletingLastPublishedPanel
            ? t(
                'studio_delete_last_panel_warn',
                'This is the last panel of a published chapter. Deleting it will move this chapter back to Draft so readers do not see an empty episode.'
              )
            : t(
                'studio_delete_panel_desc',
                'This panel will be removed from the chapter and scheduled for background cleanup.'
              )
        }
        confirmLabel={t('studio_delete', 'Delete')}
        cancelLabel={t('cancel', 'Cancel')}
        destructive
        onConfirm={handleConfirmDeletePanel}
      />
    </div>
  );
};
