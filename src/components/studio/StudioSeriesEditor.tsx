import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  ChevronRight,
  Circle,
  Eye,
  ImagePlus,
  Layers,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  AppIcon,
  Badge,
  Button,
  Dialog,
  EmptyState,
  ProgressBar,
  SmartImage,
  TextField,
  useToast,
} from '../ui';
import { useLanguage } from '../../utils/i18n';
import type { CatalogDayOfWeek, CatalogPlacement } from '../../utils/webtoonCatalogApi';
import {
  AdminCatalogApiError,
  archiveStudioSeries,
  clearStudioSeriesBanner,
  createStudioSeries,
  deleteStudioSeries,
  isValidStudioSlug,
  publishStudioSeries,
  suggestStudioSlug,
  unpublishStudioSeries,
  updateStudioSeries,
  uploadStudioSeriesArtwork,
  validateStudioImageFile,
} from '../../utils/adminCatalogApi';
import type {
  StudioChapter,
  StudioSeries,
  StudioStorageCapabilities,
} from './studioTypes';
import { getLocalizedDayLabel, getLocalizedPlacementLabel } from './studioLabels';

const DAY_VALUES: ReadonlyArray<'' | CatalogDayOfWeek> = [
  '',
  'MON',
  'TUE',
  'WED',
  'THU',
  'FRI',
  'SAT',
  'SUN',
];

const PLACEMENT_VALUES: ReadonlyArray<CatalogPlacement> = [
  'standard',
  'featured',
  'trending',
  'new_release',
  'recommended',
];

export interface StudioSeriesEditorProps {
  series: StudioSeries | null;
  chapters: StudioChapter[];
  isChaptersLoading: boolean;
  storageCapabilities: StudioStorageCapabilities;
  onSaved: (saved: StudioSeries) => void;
  onDeleted: (seriesId: string) => void;
  onCreateChapter: () => void;
  onOpenChapter: (chapterId: string) => void;
  onPreviewSeries: (draftSeries: StudioSeries) => void;
  onAuthLost: () => void;
}

export const StudioSeriesEditor: React.FC<StudioSeriesEditorProps> = ({
  series,
  chapters,
  isChaptersLoading,
  storageCapabilities,
  onSaved,
  onDeleted,
  onCreateChapter,
  onOpenChapter,
  onPreviewSeries,
  onAuthLost,
}) => {
  const { language, t } = useLanguage();
  const { showToast } = useToast();
  const isNew = series === null;

  const coverInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  const [slug, setSlug] = useState(series?.id || '');
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [title, setTitle] = useState(series?.title || '');
  const [authorName, setAuthorName] = useState(series?.authorName || '');
  const [genre, setGenre] = useState(series?.genre || '');
  const [subGenresText, setSubGenresText] = useState((series?.subGenres || []).join(', '));
  const [summary, setSummary] = useState(series?.summary || '');
  const [dayOfWeek, setDayOfWeek] = useState<'' | CatalogDayOfWeek>(series?.dayOfWeek || '');
  const [placement, setPlacement] = useState<CatalogPlacement>(series?.placement || 'standard');
  const [rankOrderText, setRankOrderText] = useState(
    series?.rankOrder ? String(series.rankOrder) : ''
  );

  const [isSaving, setIsSaving] = useState(false);
  const [isStatusBusy, setIsStatusBusy] = useState(false);
  const [coverProgress, setCoverProgress] = useState<number | null>(null);
  const [bannerProgress, setBannerProgress] = useState<number | null>(null);
  const [isClearingBanner, setIsClearingBanner] = useState(false);
  const [showClearBannerDialog, setShowClearBannerDialog] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    setSlug(series?.id || '');
    setSlugTouched(series !== null);
    setTitle(series?.title || '');
    setAuthorName(series?.authorName || '');
    setGenre(series?.genre || '');
    setSubGenresText((series?.subGenres || []).join(', '));
    setSummary(series?.summary || '');
    setDayOfWeek(series?.dayOfWeek || '');
    setPlacement(series?.placement || 'standard');
    setRankOrderText(series?.rankOrder ? String(series.rankOrder) : '');
    setFormError(null);
  }, [series?.id]);

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (isNew && !slugTouched) {
      setSlug(suggestStudioSlug(val));
    }
  };

  const parsedSubGenres = subGenresText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const parsedRankOrder = (() => {
    const trimmed = rankOrderText.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isInteger(n) && n >= 1 ? n : NaN;
  })();

  const persistedMetadataComplete = Boolean(
    series &&
      series.title.trim().length > 0 &&
      series.authorName.trim().length > 0 &&
      series.genre.trim().length > 0 &&
      series.summary.trim().length > 0
  );

  const normalizedSavedSubGenres = (series?.subGenres || [])
    .map((s) => s.trim())
    .filter(Boolean);
  const subGenresChanged =
    parsedSubGenres.length !== normalizedSavedSubGenres.length ||
    parsedSubGenres.some((val, idx) => val !== normalizedSavedSubGenres[idx]);

  const hasUnsavedChanges = Boolean(
    series &&
      (title.trim() !== series.title.trim() ||
        authorName.trim() !== series.authorName.trim() ||
        genre.trim() !== series.genre.trim() ||
        subGenresChanged ||
        summary.trim() !== series.summary.trim() ||
        (dayOfWeek || null) !== (series.dayOfWeek || null) ||
        placement !== series.placement ||
        (Number.isNaN(parsedRankOrder) ? true : parsedRankOrder !== (series.rankOrder ?? null)))
  );

  const hasCover = Boolean(series?.coverUrl);
  const canPublish = Boolean(
    series &&
      persistedMetadataComplete &&
      hasCover &&
      !hasUnsavedChanges &&
      series.status !== 'published'
  );

  const handleSave = async () => {
    setFormError(null);
    if (isNew && !isValidStudioSlug(slug)) {
      setFormError(
        t(
          'studio_slug_invalid',
          'Series ID must start with a letter or number and contain only letters, numbers, hyphens, or underscores.'
        )
      );
      return;
    }
    if (!title.trim() || !authorName.trim() || !genre.trim() || !summary.trim()) {
      setFormError(
        t('studio_series_required', 'Title, author, genre, and synopsis are required.')
      );
      return;
    }
    if (Number.isNaN(parsedRankOrder)) {
      setFormError(
        t('studio_rank_invalid', 'Rank order must be a whole number starting at 1.')
      );
      return;
    }

    setIsSaving(true);
    try {
      const saved = isNew
        ? await createStudioSeries({
            id: slug.trim(),
            title: title.trim(),
            authorName: authorName.trim(),
            genre: genre.trim(),
            subGenres: parsedSubGenres,
            summary: summary.trim(),
            dayOfWeek: dayOfWeek || null,
            placement,
            rankOrder: parsedRankOrder,
          })
        : await updateStudioSeries(series.id, {
            title: title.trim(),
            authorName: authorName.trim(),
            genre: genre.trim(),
            subGenres: parsedSubGenres,
            summary: summary.trim(),
            dayOfWeek: dayOfWeek || null,
            placement,
            rankOrder: parsedRankOrder,
          });
      onSaved(saved);
      showToast(
        isNew
          ? t('studio_series_created', 'Series created. You can now upload artwork and chapters.')
          : t('studio_series_saved', 'Series saved'),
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
          : t('studio_series_save_failed', 'Unable to save series.')
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleUploadArtwork = async (kind: 'cover' | 'banner', file?: File) => {
    if (!series || !file) return;
    const check = validateStudioImageFile(file, storageCapabilities);
    if (!check.ok && 'error' in check) {
      showToast(check.error, { type: 'error' });
      return;
    }

    const setProgress = kind === 'cover' ? setCoverProgress : setBannerProgress;
    setProgress(0);
    try {
      const res = await uploadStudioSeriesArtwork(series.id, kind, file, {
        onProgress: setProgress,
      });
      onSaved(res.series);
      showToast(
        kind === 'cover'
          ? t('studio_cover_updated', 'Cover updated')
          : t('studio_banner_updated', 'Banner updated'),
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
          : t('studio_artwork_upload_failed', 'Unable to upload artwork'),
        { type: 'error' }
      );
    } finally {
      setProgress(null);
    }
  };

  const handleClearBanner = async () => {
    if (!series) return;
    setIsClearingBanner(true);
    try {
      const res = await clearStudioSeriesBanner(series.id);
      onSaved(res.series);
      showToast(t('studio_banner_cleared', 'Banner removed'), { type: 'success' });
    } catch (err) {
      if (err instanceof AdminCatalogApiError && (err.status === 401 || err.status === 403)) {
        onAuthLost();
        return;
      }
      showToast(
        err instanceof Error ? err.message : t('studio_banner_clear_failed', 'Unable to remove banner'),
        { type: 'error' }
      );
    } finally {
      setIsClearingBanner(false);
      setShowClearBannerDialog(false);
    }
  };

  const handleStatusChange = async (action: 'publish' | 'unpublish' | 'archive') => {
    if (!series) return;
    setIsStatusBusy(true);
    try {
      const updated =
        action === 'publish'
          ? await publishStudioSeries(series.id)
          : action === 'unpublish'
          ? await unpublishStudioSeries(series.id)
          : await archiveStudioSeries(series.id);
      onSaved(updated);
      showToast(
        action === 'publish'
          ? t('studio_series_published', 'Series is now live')
          : action === 'unpublish'
          ? t('studio_series_unpublished', 'Series moved to Draft')
          : t('studio_series_archived', 'Series archived'),
        { type: 'success' }
      );
    } catch (err) {
      if (err instanceof AdminCatalogApiError && (err.status === 401 || err.status === 403)) {
        onAuthLost();
        return;
      }
      showToast(
        err instanceof Error ? err.message : t('studio_status_update_failed', 'Unable to update status'),
        { type: 'error' }
      );
    } finally {
      setIsStatusBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!series) return;
    setIsDeleting(true);
    try {
      await deleteStudioSeries(series.id);
      showToast(t('studio_series_deleted', 'Series deleted'), { type: 'success' });
      onDeleted(series.id);
    } catch (err) {
      if (err instanceof AdminCatalogApiError && (err.status === 401 || err.status === 403)) {
        onAuthLost();
        return;
      }
      showToast(
        err instanceof Error ? err.message : t('studio_series_delete_failed', 'Unable to delete series'),
        { type: 'error' }
      );
    } finally {
      setIsDeleting(false);
      setShowDeleteDialog(false);
    }
  };

  const maxMb = Math.round((storageCapabilities.maxFileBytes || 5 * 1024 * 1024) / (1024 * 1024));

  return (
    <div className="space-y-5 pb-28">
      {/* Header Summary */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[22px] font-bold tracking-tight text-black dark:text-white truncate">
            {isNew ? t('studio_new_series', 'New Series') : series.title}
          </h2>
          {!isNew && (
            <p className="text-[12px] text-[#636366] dark:text-[#98989D] font-mono truncate">{series.id}</p>
          )}
        </div>
        {!isNew && (
          <Badge
            variant={
              series.status === 'published'
                ? 'success'
                : series.status === 'archived'
                ? 'danger'
                : 'neutral'
            }
          >
            {series.status === 'published'
              ? t('studio_status_published', 'Published')
              : series.status === 'archived'
              ? t('studio_status_archived', 'Archived')
              : t('studio_status_draft', 'Draft')}
          </Badge>
        )}
      </div>

      {formError && (
        <div className="p-3 rounded-xl bg-[#FF3B30]/10 text-[#FF3B30] dark:text-[#FF453A] text-[14px] font-medium">
          {formError}
        </div>
      )}

      {/* Metadata Form */}
      <section className="rounded-2xl bg-[#F2F2F7] dark:bg-[#1C1C1E] p-4 space-y-3.5">
        <h3 className="text-[13px] font-semibold text-[#636366] dark:text-[#98989D] uppercase tracking-wider">
          {t('studio_series_details', 'Series Details')}
        </h3>

        <TextField
          label={t('studio_title_label', 'Title')}
          value={title}
          onChange={(e) => handleTitleChange(e.target.value)}
          placeholder={t('studio_title_placeholder', 'e.g. Echoes of Dawn')}
          className="bg-white dark:bg-[#2C2C2E]"
        />

        <TextField
          label={t('studio_slug_label', 'Series ID')}
          value={slug}
          disabled={!isNew}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(e.target.value);
          }}
          placeholder={t('studio_slug_placeholder', 'echoes-of-dawn')}
          helperText={
            isNew
              ? t('studio_slug_hint', 'Cannot be changed after creation.')
              : t('studio_slug_locked', 'Locked after creation to preserve links.')
          }
          className="bg-white dark:bg-[#2C2C2E] font-mono disabled:opacity-60"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <TextField
            label={t('studio_author_label', 'Author')}
            value={authorName}
            onChange={(e) => setAuthorName(e.target.value)}
            placeholder={t('studio_author_placeholder', 'Creator name')}
            className="bg-white dark:bg-[#2C2C2E]"
          />
          <TextField
            label={t('studio_genre_label', 'Primary Genre')}
            value={genre}
            onChange={(e) => setGenre(e.target.value)}
            placeholder={t('studio_genre_placeholder', 'e.g. Fantasy, Romance')}
            className="bg-white dark:bg-[#2C2C2E]"
          />
        </div>

        <TextField
          label={t('studio_subgenres_label', 'Sub-genres / Tags')}
          value={subGenresText}
          onChange={(e) => setSubGenresText(e.target.value)}
          placeholder={t('studio_subgenres_placeholder', 'Action, Mystery, Slow Burn')}
          helperText={t('studio_subgenres_hint', 'Separate tags with commas.')}
          className="bg-white dark:bg-[#2C2C2E]"
        />

        <div className="space-y-1.5">
          <label className="block text-[13px] font-medium text-[#636366] dark:text-[#98989D] px-1">
            {t('synopsis', 'Synopsis')}
          </label>
          <textarea
            rows={4}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder={t('studio_synopsis_placeholder', 'Describe the story premise...')}
            className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#2C2C2E] text-[15px] text-black dark:text-white placeholder-[#636366] dark:placeholder-[#98989D] border border-black/[0.06] dark:border-white/[0.08] focus:border-[#0A84FF] outline-none resize-y"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <label className="block text-[13px] font-medium text-[#636366] dark:text-[#98989D] px-1">
              {t('studio_release_day', 'Release Day')}
            </label>
            <select
              value={dayOfWeek}
              onChange={(e) => setDayOfWeek(e.target.value as '' | CatalogDayOfWeek)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#2C2C2E] text-[15px] text-black dark:text-white border border-black/[0.06] dark:border-white/[0.08] focus:border-[#0A84FF] outline-none"
            >
              {DAY_VALUES.map((val) => (
                <option key={val || 'none'} value={val}>
                  {getLocalizedDayLabel(val, language, t)}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[13px] font-medium text-[#636366] dark:text-[#98989D] px-1">
              {t('studio_placement', 'Placement')}
            </label>
            <select
              value={placement}
              onChange={(e) => setPlacement(e.target.value as CatalogPlacement)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#2C2C2E] text-[15px] text-black dark:text-white border border-black/[0.06] dark:border-white/[0.08] focus:border-[#0A84FF] outline-none"
            >
              {PLACEMENT_VALUES.map((val) => (
                <option key={val} value={val}>
                  {getLocalizedPlacementLabel(val, t)}
                </option>
              ))}
            </select>
          </div>

          <TextField
            label={t('studio_rank_order', 'Rank Order')}
            type="number"
            min={1}
            value={rankOrderText}
            onChange={(e) => setRankOrderText(e.target.value)}
            placeholder="1"
            className="bg-white dark:bg-[#2C2C2E] tabular-nums"
          />
        </div>
      </section>

      {/* Artwork Section (available after series creation) */}
      {!isNew && (
        <section className="rounded-2xl bg-[#F2F2F7] dark:bg-[#1C1C1E] p-4 space-y-4">
          <div>
            <h3 className="text-[13px] font-semibold text-[#636366] dark:text-[#98989D] uppercase tracking-wider">
              {t('studio_artwork', 'Artwork')}
            </h3>
            <p className="text-[12px] text-[#636366] dark:text-[#98989D] mt-0.5">
              {t('studio_artwork_hint', 'JPEG, PNG, or WebP up to {mb} MB.', { mb: maxMb })}
            </p>
          </div>

          <input
            ref={coverInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              handleUploadArtwork('cover', f);
            }}
          />
          <input
            ref={bannerInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              handleUploadArtwork('banner', f);
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Cover Card */}
            <div className="rounded-xl bg-white dark:bg-[#2C2C2E] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[14px] font-semibold">
                  {t('studio_cover_label', 'Cover')}
                </span>
                {hasCover ? (
                  <Badge variant="success">{t('studio_ready', 'Ready')}</Badge>
                ) : (
                  <Badge variant="neutral">{t('studio_missing', 'Missing')}</Badge>
                )}
              </div>

              <div className="aspect-[3/4] max-h-48 mx-auto rounded-xl overflow-hidden bg-[#F2F2F7] dark:bg-[#1C1C1E] flex items-center justify-center">
                {series.coverUrl ? (
                  <SmartImage
                    src={series.coverUrl}
                    alt={series.title}
                    imageVariant="cover"
                    aspectClassName="w-full h-full"
                    className="object-cover"
                  />
                ) : (
                  <AppIcon icon={ImagePlus} size="hero" className="text-[#636366] dark:text-[#98989D]" />
                )}
              </div>

              {coverProgress !== null && <ProgressBar value={coverProgress} />}

              <Button
                variant="secondary"
                size="sm"
                fullWidth
                disabled={!storageCapabilities.configured || coverProgress !== null}
                onClick={() => coverInputRef.current?.click()}
              >
                {series.coverUrl
                  ? t('studio_replace_cover', 'Replace Cover')
                  : t('studio_upload_cover', 'Upload Cover')}
              </Button>
            </div>

            {/* Banner Card */}
            <div className="rounded-xl bg-white dark:bg-[#2C2C2E] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[14px] font-semibold">
                  {t('studio_banner_label', 'Banner')}
                </span>
                {series.bannerUrl ? (
                  <Badge variant="neutral">{t('studio_set', 'Set')}</Badge>
                ) : (
                  <Badge variant="neutral">{t('studio_optional', 'Optional')}</Badge>
                )}
              </div>

              <div className="aspect-[16/10] w-full rounded-xl overflow-hidden bg-[#F2F2F7] dark:bg-[#1C1C1E] flex items-center justify-center">
                {series.bannerUrl ? (
                  <SmartImage
                    src={series.bannerUrl}
                    alt={`${series.title} banner`}
                    imageVariant="banner"
                    aspectClassName="w-full h-full"
                    className="object-cover"
                  />
                ) : (
                  <AppIcon icon={ImagePlus} size="hero" className="text-[#636366] dark:text-[#98989D]" />
                )}
              </div>

              {bannerProgress !== null && <ProgressBar value={bannerProgress} />}

              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  className="flex-1"
                  disabled={!storageCapabilities.configured || bannerProgress !== null}
                  onClick={() => bannerInputRef.current?.click()}
                >
                  {series.bannerUrl
                    ? t('studio_replace', 'Replace')
                    : t('studio_upload_banner', 'Upload Banner')}
                </Button>
                {series.bannerUrl && (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={isClearingBanner}
                    onClick={() => setShowClearBannerDialog(true)}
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

      {/* Publish Readiness Checklist */}
      {!isNew && (
        <section className="rounded-2xl bg-[#F2F2F7] dark:bg-[#1C1C1E] p-4 space-y-2.5">
          <h3 className="text-[13px] font-semibold text-[#636366] dark:text-[#98989D] uppercase tracking-wider">
            {t('studio_publish_checklist', 'Publish Readiness')}
          </h3>
          <div className="space-y-2 text-[14px]">
            <div className="flex items-center gap-2">
              {persistedMetadataComplete ? (
                <AppIcon icon={CheckCircle2} size="sm" className="text-[#0A84FF]" />
              ) : (
                <AppIcon icon={Circle} size="sm" className="text-[#636366] dark:text-[#98989D]" />
              )}
              <span>{t('studio_check_metadata', 'Saved series metadata completed')}</span>
            </div>
            <div className="flex items-center gap-2">
              {hasCover ? (
                <AppIcon icon={CheckCircle2} size="sm" className="text-[#0A84FF]" />
              ) : (
                <AppIcon icon={Circle} size="sm" className="text-[#636366] dark:text-[#98989D]" />
              )}
              <span>{t('studio_check_cover', 'Valid cover artwork uploaded')}</span>
            </div>
            {hasUnsavedChanges && (
              <div className="flex items-center gap-2 text-[#FF9500]">
                <AppIcon icon={Circle} size="sm" />
                <span>
                  {t(
                    'studio_unsaved_before_publish',
                    'Save your unsaved edits before publishing.'
                  )}
                </span>
              </div>
            )}
            <p className="text-[12px] text-[#636366] dark:text-[#98989D] pt-1">
              {t(
                'studio_coming_soon_note',
                'You can publish a series with zero chapters as a Coming Soon title. Final validation runs on the server.'
              )}
            </p>
          </div>
        </section>
      )}

      {/* Chapters Directory */}
      {!isNew && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[17px] font-semibold text-black dark:text-white flex items-center gap-2">
              <AppIcon icon={Layers} size="sm" className="text-[#0A84FF]" />
              <span>
                {t('episodes', 'Episodes')} ({chapters.length})
              </span>
            </h3>
            <Button
              id="studio-new-chapter-btn"
              variant="primary"
              size="sm"
              leftIcon={<AppIcon icon={Plus} size="sm" />}
              onClick={onCreateChapter}
            >
              {t('studio_new_chapter', 'New Chapter')}
            </Button>
          </div>

          {isChaptersLoading ? (
            <div className="p-4 rounded-2xl bg-[#F2F2F7] dark:bg-[#1C1C1E] text-center text-[14px] text-[#636366] dark:text-[#98989D]">
              {t('loading', 'Loading...')}
            </div>
          ) : chapters.length === 0 ? (
            <EmptyState
              icon={<AppIcon icon={Layers} size="hero" />}
              title={t('studio_no_chapters_yet', 'No chapters yet')}
              description={t(
                'studio_no_chapters_desc',
                'Add a chapter to upload vertical panels and publish episodes.'
              )}
              actionLabel={t('studio_new_chapter', 'New Chapter')}
              onAction={onCreateChapter}
              className="py-10 rounded-2xl bg-[#F2F2F7] dark:bg-[#1C1C1E]"
            />
          ) : (
            <div className="rounded-2xl bg-[#F2F2F7] dark:bg-[#1C1C1E] divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
              {chapters.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onOpenChapter(ch.id)}
                  className="w-full p-3 flex items-center gap-3 text-start hover:bg-black/[0.025] dark:hover:bg-white/[0.04] cursor-pointer ios-press"
                >
                  <div className="w-16 h-11 rounded-lg overflow-hidden bg-white dark:bg-[#2C2C2E] shrink-0 flex items-center justify-center">
                    {ch.thumbnailUrl || series.coverUrl ? (
                      <SmartImage
                        src={ch.thumbnailUrl || series.coverUrl}
                        alt={ch.title}
                        imageVariant="thumbnail"
                        aspectClassName="w-full h-full"
                        className="object-cover"
                      />
                    ) : (
                      <AppIcon icon={Layers} size="sm" className="text-[#636366] dark:text-[#98989D]" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-[15px] font-semibold truncate">
                        Ep. {ch.episodeNumber} · {ch.title}
                      </p>
                      <Badge variant={ch.status === 'published' ? 'success' : 'neutral'}>
                        {ch.status === 'published'
                          ? t('studio_status_published', 'Published')
                          : t('studio_status_draft', 'Draft')}
                      </Badge>
                    </div>
                    <p className="text-[12px] text-[#636366] dark:text-[#98989D] tabular-nums mt-0.5">
                      {t('studio_panel_count', '{count} panels', { count: ch.panelCount })}
                      {!ch.isFree ? ` · ${t('studio_restricted', 'Restricted')}` : ''}
                    </p>
                  </div>

                  <AppIcon icon={ChevronRight} size="md" rtlFlip className="text-[#C7C7CC] dark:text-[#636366]" />
                </button>
              ))}
            </div>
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
            {series.status === 'published'
              ? t(
                  'studio_delete_published_hint',
                  'This series is currently live. Consider unpublishing or archiving before deleting.'
                )
              : t(
                  'studio_delete_series_hint',
                  'Deleting removes the series, its chapters, and queues all media for background cleanup.'
                )}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {series.status !== 'archived' && (
              <Button
                variant="secondary"
                size="sm"
                loading={isStatusBusy}
                leftIcon={<AppIcon icon={Archive} size="sm" />}
                onClick={() => handleStatusChange('archive')}
              >
                {t('studio_archive', 'Archive')}
              </Button>
            )}
            <Button
              variant="destructive"
              size="sm"
              loading={isDeleting}
              leftIcon={<AppIcon icon={Trash2} size="sm" />}
              onClick={() => setShowDeleteDialog(true)}
            >
              {t('studio_delete_series', 'Delete Series')}
            </Button>
          </div>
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
            {isNew ? t('studio_create_series', 'Create Series') : t('save', 'Save')}
          </Button>

          {!isNew && (
            <>
              <Button
                variant="secondary"
                size="md"
                leftIcon={<AppIcon icon={Eye} size="sm" />}
                onClick={() =>
                  onPreviewSeries({
                    ...series,
                    title: title.trim() || series.title,
                    authorName: authorName.trim() || series.authorName,
                    genre: genre.trim() || series.genre,
                    subGenres: parsedSubGenres,
                    summary: summary.trim() || series.summary,
                    dayOfWeek: dayOfWeek || null,
                    placement,
                    rankOrder: Number.isNaN(parsedRankOrder) ? series.rankOrder : parsedRankOrder,
                  })
                }
              >
                {t('studio_preview_short', 'Preview')}
              </Button>

              {series.status === 'published' ? (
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
        isOpen={showClearBannerDialog}
        onClose={() => setShowClearBannerDialog(false)}
        title={t('studio_remove_banner_title', 'Remove banner?')}
        description={t(
          'studio_remove_banner_desc',
          'The banner will be cleared and scheduled for safe background cleanup. The series cover remains unchanged.'
        )}
        confirmLabel={t('studio_remove', 'Remove')}
        cancelLabel={t('cancel', 'Cancel')}
        destructive
        onConfirm={handleClearBanner}
      />

      <Dialog
        isOpen={showDeleteDialog}
        onClose={() => setShowDeleteDialog(false)}
        title={t('studio_delete_series_title', 'Delete series?')}
        description={
          series?.status === 'published'
            ? t(
                'studio_delete_published_series_warn',
                'This series is currently published and visible to readers. Deleting it will permanently remove it and all its chapters. Consider unpublishing or archiving instead.'
              )
            : t(
                'studio_delete_series_confirm_desc',
                'This permanently deletes the series and all chapters, and schedules attached media for cleanup.'
              )
        }
        confirmLabel={t('studio_delete', 'Delete')}
        cancelLabel={t('cancel', 'Cancel')}
        destructive
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
