import React, { useEffect, useRef, useState } from 'react';
import { Eye, ImagePlus, Trash2 } from 'lucide-react';
import {
  AppIcon,
  Badge,
  Button,
  Dialog,
  ErrorState,
  ProgressBar,
  SmartImage,
  TextField,
  Toggle,
  useToast,
} from '../ui';
import { useLanguage } from '../../utils/i18n';
import {
  AdminCatalogApiError,
  clearStudioChapterThumbnail,
  createStudioChapter,
  deleteStudioChapter,
  isValidStudioSlug,
  publishStudioChapter,
  suggestStudioSlug,
  unpublishStudioChapter,
  updateStudioChapter,
  uploadStudioChapterThumbnail,
  validateStudioImageFile,
} from '../../utils/adminCatalogApi';
import { StudioPanelManager } from './StudioPanelManager';
import type {
  StudioChapter,
  StudioPanel,
  StudioSeries,
  StudioStorageCapabilities,
} from './studioTypes';

export interface StudioChapterEditorProps {
  series: StudioSeries;
  chapter: StudioChapter | null;
  suggestedEpisodeNumber: number;
  panels: StudioPanel[];
  isPanelsLoading: boolean;
  panelsError?: string | null;
  onRetryPanels?: () => void;
  storageCapabilities: StudioStorageCapabilities;
  onChapterSaved: (saved: StudioChapter) => void;
  onChapterDeleted: (chapterId: string) => void;
  onPanelsChange: (nextPanels: StudioPanel[], queuedDeletions?: number) => void;
  onPreviewChapter: (chapter: StudioChapter, panels: StudioPanel[]) => void;
  onAuthLost: () => void;
}

export const StudioChapterEditor: React.FC<StudioChapterEditorProps> = ({
  series,
  chapter,
  suggestedEpisodeNumber,
  panels,
  isPanelsLoading,
  panelsError = null,
  onRetryPanels,
  storageCapabilities,
  onChapterSaved,
  onChapterDeleted,
  onPanelsChange,
  onPreviewChapter,
  onAuthLost,
}) => {
  const { t } = useLanguage();
  const { showToast } = useToast();
  const isNew = chapter === null;
  const thumbInputRef = useRef<HTMLInputElement>(null);

  const [slug, setSlug] = useState(chapter?.id || '');
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [episodeNumberText, setEpisodeNumberText] = useState(
    String(chapter?.episodeNumber ?? suggestedEpisodeNumber)
  );
  const [title, setTitle] = useState(chapter?.title || '');
  const [isFree, setIsFree] = useState(chapter?.isFree ?? true);

  const [isSaving, setIsSaving] = useState(false);
  const [isStatusBusy, setIsStatusBusy] = useState(false);
  const [thumbProgress, setThumbProgress] = useState<number | null>(null);
  const [isClearingThumb, setIsClearingThumb] = useState(false);
  const [showClearThumbDialog, setShowClearThumbDialog] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setSlug(chapter?.id || '');
    setSlugTouched(chapter !== null);
    setEpisodeNumberText(String(chapter?.episodeNumber ?? suggestedEpisodeNumber));
    setTitle(chapter?.title || '');
    setIsFree(chapter?.isFree ?? true);
    setFormError(null);
  }, [chapter?.id, suggestedEpisodeNumber]);

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (isNew && !slugTouched) {
      const epNum = Math.max(1, parseInt(episodeNumberText, 10) || suggestedEpisodeNumber);
      const base = suggestStudioSlug(val);
      setSlug(base ? `ep-${epNum}-${base}`.slice(0, 64) : `ep-${epNum}`);
    }
  };

  const parsedEpisodeNum = Number(episodeNumberText);
  const canPublish = Boolean(
    chapter &&
      chapter.status !== 'published' &&
      !isPanelsLoading &&
      !panelsError &&
      panels.length >= 1
  );

  const handleSave = async () => {
    setFormError(null);
    if (isNew && !isValidStudioSlug(slug)) {
      setFormError(
        t(
          'studio_chapter_slug_invalid',
          'Chapter ID must start with a letter or number and contain only letters, numbers, hyphens, or underscores.'
        )
      );
      return;
    }
    if (!Number.isInteger(parsedEpisodeNum) || parsedEpisodeNum < 1) {
      setFormError(t('studio_episode_num_invalid', 'Episode number must be 1 or greater.'));
      return;
    }
    if (!title.trim()) {
      setFormError(t('studio_chapter_title_required', 'Chapter title is required.'));
      return;
    }

    setIsSaving(true);
    try {
      const saved = isNew
        ? await createStudioChapter(series.id, {
            id: slug.trim(),
            episodeNumber: parsedEpisodeNum,
            title: title.trim(),
            isFree,
          })
        : await updateStudioChapter(series.id, chapter.id, {
            episodeNumber: parsedEpisodeNum,
            title: title.trim(),
            isFree,
          });
      onChapterSaved(saved);
      showToast(
        isNew
          ? t('studio_chapter_created', 'Chapter created. You can now add panels.')
          : t('studio_chapter_saved', 'Chapter saved'),
        { type: 'success' }
      );
    } catch (err) {
      if (err instanceof AdminCatalogApiError && (err.status === 401 || err.status === 403)) {
        onAuthLost();
        return;
      }
      setFormError(
        err instanceof Error
          ? err.message
          : t('studio_chapter_save_failed', 'Unable to save chapter.')
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleUploadThumbnail = async (file?: File) => {
    if (!chapter || !file) return;
    const check = validateStudioImageFile(file, storageCapabilities);
    if (!check.ok && 'error' in check) {
      showToast(check.error, { type: 'error' });
      return;
    }
    setThumbProgress(0);
    try {
      const res = await uploadStudioChapterThumbnail(series.id, chapter.id, file, {
        onProgress: setThumbProgress,
      });
      onChapterSaved(res.chapter);
      showToast(t('studio_thumbnail_updated', 'Thumbnail updated'), { type: 'success' });
    } catch (err) {
      if (err instanceof AdminCatalogApiError && (err.status === 401 || err.status === 403)) {
        onAuthLost();
        return;
      }
      showToast(
        err instanceof Error
          ? err.message
          : t('studio_thumbnail_upload_failed', 'Unable to upload thumbnail'),
        { type: 'error' }
      );
    } finally {
      setThumbProgress(null);
    }
  };

  const handleClearThumbnail = async () => {
    if (!chapter) return;
    setIsClearingThumb(true);
    try {
      const res = await clearStudioChapterThumbnail(series.id, chapter.id);
      onChapterSaved(res.chapter);
      showToast(t('studio_thumbnail_cleared', 'Thumbnail removed'), { type: 'success' });
    } catch (err) {
      if (err instanceof AdminCatalogApiError && (err.status === 401 || err.status === 403)) {
        onAuthLost();
        return;
      }
      showToast(
        err instanceof Error
          ? err.message
          : t('studio_thumbnail_clear_failed', 'Unable to remove thumbnail'),
        { type: 'error' }
      );
    } finally {
      setIsClearingThumb(false);
      setShowClearThumbDialog(false);
    }
  };

  const handleStatusChange = async (action: 'publish' | 'unpublish') => {
    if (!chapter) return;
    setIsStatusBusy(true);
    try {
      const updated =
        action === 'publish'
          ? await publishStudioChapter(series.id, chapter.id)
          : await unpublishStudioChapter(series.id, chapter.id);
      onChapterSaved(updated);
      showToast(
        action === 'publish'
          ? t('studio_chapter_published', 'Chapter published')
          : t('studio_chapter_unpublished', 'Chapter moved to Draft'),
        { type: 'success' }
      );
    } catch (err) {
      if (err instanceof AdminCatalogApiError && (err.status === 401 || err.status === 403)) {
        onAuthLost();
        return;
      }
      showToast(
        err instanceof Error
          ? err.message
          : t('studio_status_update_failed', 'Unable to update status'),
        { type: 'error' }
      );
    } finally {
      setIsStatusBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!chapter) return;
    setIsDeleting(true);
    try {
      await deleteStudioChapter(series.id, chapter.id);
      showToast(t('studio_chapter_deleted', 'Chapter deleted'), { type: 'success' });
      onChapterDeleted(chapter.id);
    } catch (err) {
      if (err instanceof AdminCatalogApiError && (err.status === 401 || err.status === 403)) {
        onAuthLost();
        return;
      }
      showToast(
        err instanceof Error
          ? err.message
          : t('studio_chapter_delete_failed', 'Unable to delete chapter'),
        { type: 'error' }
      );
    } finally {
      setIsDeleting(false);
      setShowDeleteDialog(false);
    }
  };

  return (
    <div className="space-y-5 pb-28">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-[#0A84FF] truncate">{series.title}</p>
          <h2 className="text-[22px] font-bold tracking-tight text-black dark:text-white truncate">
            {isNew ? t('studio_new_chapter', 'New Chapter') : `Ep. ${chapter.episodeNumber} · ${chapter.title}`}
          </h2>
        </div>
        {!isNew && (
          <Badge variant={chapter.status === 'published' ? 'success' : 'neutral'}>
            {chapter.status === 'published'
              ? t('studio_status_published', 'Published')
              : t('studio_status_draft', 'Draft')}
          </Badge>
        )}
      </div>

      {formError && (
        <div className="p-3 rounded-xl bg-[#FF3B30]/10 text-[#FF3B30] dark:text-[#FF453A] text-[14px] font-medium">
          {formError}
        </div>
      )}

      {/* Chapter Details */}
      <section className="rounded-2xl bg-[#F2F2F7] dark:bg-[#1C1C1E] p-4 space-y-3.5">
        <h3 className="text-[13px] font-semibold text-[#636366] dark:text-[#98989D] uppercase tracking-wider">
          {t('studio_chapter_details', 'Chapter Details')}
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <TextField
            label={t('studio_episode_number', 'Episode #')}
            type="number"
            min={1}
            value={episodeNumberText}
            onChange={(e) => setEpisodeNumberText(e.target.value)}
            className="bg-white dark:bg-[#2C2C2E] tabular-nums"
          />
          <div className="sm:col-span-2">
            <TextField
              label={t('studio_chapter_title', 'Title')}
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder={t('studio_chapter_title_placeholder', 'e.g. The First Signal')}
              className="bg-white dark:bg-[#2C2C2E]"
            />
          </div>
        </div>

        <TextField
          label={t('studio_chapter_slug', 'Chapter ID')}
          value={slug}
          disabled={!isNew}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(e.target.value);
          }}
          placeholder={`ep-${suggestedEpisodeNumber}`}
          helperText={
            isNew
              ? t('studio_slug_hint', 'Cannot be changed after creation.')
              : t('studio_slug_locked', 'Locked after creation to preserve links.')
          }
          className="bg-white dark:bg-[#2C2C2E] font-mono disabled:opacity-60"
        />

        <div className="bg-white dark:bg-[#2C2C2E] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div>
            <p className="text-[15px] font-semibold">{t('studio_free_chapter', 'Free to read')}</p>
            <p className="text-[12px] text-[#636366] dark:text-[#98989D]">
              {isFree
                ? t('studio_free_desc', 'Visible in the public catalog once published.')
                : t('studio_restricted_desc', 'Marked as restricted episode access.')}
            </p>
          </div>
          <Toggle
            checked={isFree}
            onChange={setIsFree}
            ariaLabel={t('studio_free_chapter', 'Toggle free chapter access')}
          />
        </div>
      </section>

      {/* Optional Thumbnail */}
      {!isNew && (
        <section className="rounded-2xl bg-[#F2F2F7] dark:bg-[#1C1C1E] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-[13px] font-semibold text-[#636366] dark:text-[#98989D] uppercase tracking-wider">
                {t('studio_thumbnail_label', 'Episode Thumbnail')}
              </h3>
              <p className="text-[12px] text-[#636366] dark:text-[#98989D] mt-0.5">
                {t('studio_thumbnail_fallback_hint', 'Readers see the series cover if no thumbnail is set.')}
              </p>
            </div>
          </div>

          <input
            ref={thumbInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              handleUploadThumbnail(f);
            }}
          />

          <div className="rounded-xl bg-white dark:bg-[#2C2C2E] p-3 flex flex-col sm:flex-row items-center gap-3">
            <div className="w-28 aspect-[16/10] rounded-lg overflow-hidden bg-[#F2F2F7] dark:bg-[#1C1C1E] shrink-0 flex items-center justify-center">
              {chapter.thumbnailUrl || series.coverUrl ? (
                <SmartImage
                  src={chapter.thumbnailUrl || series.coverUrl}
                  alt={chapter.title}
                  imageVariant="thumbnail"
                  aspectClassName="w-full h-full"
                  className="object-cover"
                />
              ) : (
                <AppIcon icon={ImagePlus} size="xl" className="text-[#636366] dark:text-[#98989D]" />
              )}
            </div>

            <div className="flex-1 w-full space-y-2">
              {thumbProgress !== null && <ProgressBar value={thumbProgress} />}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!storageCapabilities.configured || thumbProgress !== null}
                  onClick={() => thumbInputRef.current?.click()}
                >
                  {chapter.thumbnailUrl
                    ? t('studio_replace', 'Replace')
                    : t('studio_upload_thumbnail', 'Upload Thumbnail')}
                </Button>
                {chapter.thumbnailUrl && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={isClearingThumb}
                    onClick={() => setShowClearThumbDialog(true)}
                    className="text-[#FF3B30]"
                  >
                    {t('studio_remove', 'Remove')}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Panels Manager */}
      {!isNew && (
        <section className="space-y-2">
          {isPanelsLoading ? (
            <div className="p-6 rounded-2xl bg-[#F2F2F7] dark:bg-[#1C1C1E] text-center text-[14px] text-[#636366] dark:text-[#98989D]">
              {t('loading', 'Loading...')}
            </div>
          ) : panelsError ? (
            <div className="rounded-2xl bg-[#F2F2F7] dark:bg-[#1C1C1E] p-4">
              <ErrorState
                title={t('studio_panels_load_error', 'Unable to load chapter panels')}
                description={panelsError}
                onRetry={onRetryPanels}
                retryLabel={t('retry', 'Retry')}
              />
            </div>
          ) : (
            <StudioPanelManager
              key={`${series.id}:${chapter.id}`}
              seriesId={series.id}
              chapterId={chapter.id}
              chapterStatus={chapter.status}
              panels={panels}
              storageCapabilities={storageCapabilities}
              onPanelsChange={onPanelsChange}
              onPreviewChapter={() =>
                onPreviewChapter(
                  {
                    ...chapter,
                    title: title.trim() || chapter.title,
                    episodeNumber:
                      Number.isInteger(parsedEpisodeNum) && parsedEpisodeNum >= 1
                        ? parsedEpisodeNum
                        : chapter.episodeNumber,
                    isFree,
                  },
                  panels
                )
              }
              onAuthLost={onAuthLost}
            />
          )}
        </section>
      )}

      {/* Danger Zone */}
      {!isNew && (
        <section className="rounded-2xl border border-[#FF3B30]/25 bg-[#FF3B30]/[0.04] p-4 space-y-2.5">
          <h3 className="text-[13px] font-semibold text-[#FF3B30] uppercase tracking-wider">
            {t('studio_danger_zone', 'Danger Zone')}
          </h3>
          <p className="text-[13px] text-[#636366] dark:text-[#98989D]">
            {t(
              'studio_delete_chapter_hint',
              'Deleting removes this chapter and queues its thumbnail and panels for background cleanup.'
            )}
          </p>
          <Button
            variant="destructive"
            size="sm"
            loading={isDeleting}
            leftIcon={<AppIcon icon={Trash2} size="sm" />}
            onClick={() => setShowDeleteDialog(true)}
          >
            {t('studio_delete_chapter', 'Delete Chapter')}
          </Button>
        </section>
      )}

      {/* Sticky Bottom Action Bar */}
      <div className="fixed bottom-0 inset-x-0 z-20 bg-white/92 dark:bg-[#1C1C1E]/92 backdrop-blur-md border-t border-black/[0.08] dark:border-white/[0.1] pb-safe">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center gap-2.5">
          <Button
            variant="primary"
            size="md"
            loading={isSaving}
            onClick={handleSave}
            className="flex-1"
          >
            {isNew ? t('studio_create_chapter', 'Create Chapter') : t('save', 'Save')}
          </Button>

          {!isNew && (
            <>
              <Button
                variant="secondary"
                size="md"
                leftIcon={<AppIcon icon={Eye} size="sm" />}
                onClick={() =>
                  onPreviewChapter(
                    {
                      ...chapter,
                      title: title.trim() || chapter.title,
                      episodeNumber:
                        Number.isInteger(parsedEpisodeNum) && parsedEpisodeNum >= 1
                          ? parsedEpisodeNum
                          : chapter.episodeNumber,
                      isFree,
                    },
                    panels
                  )
                }
              >
                {t('studio_preview_short', 'Preview')}
              </Button>

              {chapter.status === 'published' ? (
                <Button
                  variant="outline"
                  size="md"
                  loading={isStatusBusy}
                  onClick={() => handleStatusChange('unpublish')}
                >
                  {t('studio_unpublish', 'Unpublish')}
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="md"
                  loading={isStatusBusy}
                  disabled={!canPublish}
                  onClick={() => handleStatusChange('publish')}
                >
                  {t('studio_publish', 'Publish')}
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      <Dialog
        isOpen={showClearThumbDialog}
        onClose={() => setShowClearThumbDialog(false)}
        title={t('studio_remove_thumbnail_title', 'Remove thumbnail?')}
        description={t(
          'studio_remove_thumbnail_desc',
          'The custom thumbnail will be cleared and scheduled for background cleanup. Readers will see the series cover instead.'
        )}
        confirmLabel={t('studio_remove', 'Remove')}
        cancelLabel={t('cancel', 'Cancel')}
        destructive
        onConfirm={handleClearThumbnail}
      />

      <Dialog
        isOpen={showDeleteDialog}
        onClose={() => setShowDeleteDialog(false)}
        title={t('studio_delete_chapter_title', 'Delete chapter?')}
        description={t(
          'studio_delete_chapter_confirm_desc',
          'This permanently deletes this chapter and queues all its panels for cleanup.'
        )}
        confirmLabel={t('studio_delete', 'Delete')}
        cancelLabel={t('cancel', 'Cancel')}
        destructive
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
