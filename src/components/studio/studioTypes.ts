import type { CatalogDayOfWeek, CatalogPlacement } from '../../utils/webtoonCatalogApi';

export type StudioSeriesStatus = 'draft' | 'published' | 'archived';
export type StudioChapterStatus = 'draft' | 'published';

export type StudioCleanupJobStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'cancelled'
  | 'failed'
  | 'dead_letter';

export interface StudioStorageCapabilities {
  configured: boolean;
  uploadMode: string;
  maxFileBytes: number;
  allowedMimeTypes: string[];
}

export interface StudioStatus {
  authorized: boolean;
  catalogReady: boolean;
  storage: StudioStorageCapabilities;
}

export interface StudioSeries {
  id: string;
  title: string;
  authorName: string;
  genre: string;
  subGenres: string[];
  summary: string;
  coverUrl: string;
  bannerUrl: string;
  dayOfWeek: CatalogDayOfWeek | null;
  placement: CatalogPlacement;
  rankOrder: number | null;
  status: StudioSeriesStatus;
  publishedAt: number | null;
  createdAt: number | null;
  updatedAt: number | null;
  publishedEpisodeCount: number;
}

export interface StudioChapter {
  id: string;
  seriesId: string;
  episodeNumber: number;
  title: string;
  thumbnailUrl: string;
  isFree: boolean;
  status: StudioChapterStatus;
  publishedAt: number | null;
  createdAt: number | null;
  updatedAt: number | null;
  panelCount: number;
}

export interface StudioPanel {
  id: string;
  chapterId: string;
  seriesId: string;
  panelOrder: number;
  cdnUrl: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  sha256?: string | null;
  createdAt: number | null;
  updatedAt: number | null;
}

export interface StudioCleanupJob {
  id: string;
  reason: string;
  seriesId: string | null;
  chapterId: string | null;
  status: StudioCleanupJobStatus;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  createdAt: number | null;
  updatedAt: number | null;
  completedAt: number | null;
}

export interface CreateStudioSeriesInput {
  id: string;
  title: string;
  authorName: string;
  genre: string;
  subGenres: string[];
  summary: string;
  dayOfWeek: CatalogDayOfWeek | null;
  placement: CatalogPlacement;
  rankOrder: number | null;
}

export interface UpdateStudioSeriesInput {
  title?: string;
  authorName?: string;
  genre?: string;
  subGenres?: string[];
  summary?: string;
  dayOfWeek?: CatalogDayOfWeek | null;
  placement?: CatalogPlacement;
  rankOrder?: number | null;
}

export interface CreateStudioChapterInput {
  id: string;
  episodeNumber: number;
  title: string;
  isFree: boolean;
}

export interface UpdateStudioChapterInput {
  episodeNumber?: number;
  title?: string;
  isFree?: boolean;
}

export type PanelUploadItemStatus =
  | 'queued'
  | 'uploading'
  | 'completed'
  | 'failed'
  | 'paused'
  | 'cancelled';

export interface PanelUploadQueueItem {
  localId: string;
  file: File;
  fileName: string;
  sizeBytes: number;
  previewUrl: string;
  panelOrder: number;
  intendedOrder?: number;
  progress: number;
  status: PanelUploadItemStatus;
  pauseReason?: 'manual' | 'rate_limit' | 'aborted' | null;
  needsReconcile?: boolean;
  baselinePanelIds?: string[];
  sha256?: string | null;
  error: string | null;
  retryAfterSeconds: number | null;
  uploadedPanel?: StudioPanel;
}
