import type { WebtoonEpisode } from '../data/webtoonData';
import type {
  CatalogChapter,
  CatalogPanel,
  CatalogSeries,
  ListCatalogSeriesParams,
} from '../utils/webtoonCatalogApi';
import { toLegacyWebtoonEpisode } from '../utils/webtoonCatalogApi';

import astralisCoverUrl from '../assets/images/dev_preview_astralis_cover_1798629228338.jpg';
import astralisBannerUrl from '../assets/images/dev_preview_astralis_banner_1798629228740.jpg';
import verdantCoverUrl from '../assets/images/dev_preview_verdant_cover_1798629229014.jpg';
import noirBannerUrl from '../assets/images/dev_preview_noir_banner_1798629229711.jpg';
import crimsonCoverUrl from '../assets/images/dev_preview_crimson_cover_1798629230106.jpg';
import studioCoverUrl from '../assets/images/dev_preview_studio_cover_1798629230170.jpg';
import emberCoverUrl from '../assets/images/dev_preview_ember_cover_1798629964348.jpg';
import sunlitCoverUrl from '../assets/images/dev_preview_sunlit_cover_1798629965328.jpg';
import meridianCoverUrl from '../assets/images/dev_preview_meridian_cover_1798629965269.jpg';
import paperCoverUrl from '../assets/images/dev_preview_paper_cover_1798629965841.jpg';

export const DEV_PREVIEW_SERIES_PREFIX = 'dev-preview-';
export const DEV_PREVIEW_BADGE_LABEL = 'Local Poster Preview · Dev-only · Read-only';

const PREVIEW_BASE_TS = 1798620000000;

export const DEV_PREVIEW_SERIES: CatalogSeries[] = [
  {
    id: 'dev-preview-astralis-orbit',
    title: 'Astralis Orbit',
    authorName: 'Preview · Aria Venn',
    genre: 'Sci-Fi',
    subGenres: ['Cosmic', 'Mystery', 'Space Opera'],
    summary:
      'Local preview fixture only — A lone celestial surveyor maps drifting orbital rings above an ancient violet nebula.',
    coverUrl: astralisCoverUrl,
    bannerUrl: astralisBannerUrl,
    dayOfWeek: 'MON',
    placement: 'featured',
    rankOrder: 1,
    publishedAt: PREVIEW_BASE_TS,
    publishedEpisodeCount: 3,
  },
  {
    id: 'dev-preview-crimson-vow',
    title: 'Ash & Vermilion',
    authorName: 'Preview · Kenji Sato',
    genre: 'Action',
    subGenres: ['Swordplay', 'Drama'],
    summary:
      'Local preview fixture only — On a windswept scarlet cliffside, a banished sentinel guards the final citadel pass.',
    coverUrl: crimsonCoverUrl,
    bannerUrl: noirBannerUrl,
    dayOfWeek: 'WED',
    placement: 'featured',
    rankOrder: 2,
    publishedAt: PREVIEW_BASE_TS - 86_400_000,
    publishedEpisodeCount: 2,
  },
  {
    id: 'dev-preview-rooftop-cello',
    title: 'Rooftop Cello',
    authorName: 'Preview · Hana Sol',
    genre: 'Slice of Life',
    subGenres: ['Music', 'Afternoon'],
    summary:
      'Local preview fixture only — Bright afternoon rehearsals unfold among potted citrus trees above the city skyline.',
    coverUrl: studioCoverUrl,
    bannerUrl: astralisBannerUrl,
    dayOfWeek: 'FRI',
    placement: 'featured',
    rankOrder: 3,
    publishedAt: PREVIEW_BASE_TS - 2 * 86_400_000,
    publishedEpisodeCount: 2,
  },
  {
    id: 'dev-preview-verdant-lanterns',
    title: 'Glasshouse Lanterns',
    authorName: 'Preview · Linnea Moss',
    genre: 'Fantasy',
    subGenres: ['Botanical', 'Cozy'],
    summary:
      'Local preview fixture only — Inside an overgrown crystal conservatory, glowing lanterns guide lost travelers home.',
    coverUrl: verdantCoverUrl,
    bannerUrl: verdantCoverUrl,
    dayOfWeek: 'TUE',
    placement: 'trending',
    rankOrder: 1,
    publishedAt: PREVIEW_BASE_TS - 3 * 86_400_000,
    publishedEpisodeCount: 4,
  },
  {
    id: 'dev-preview-rainline-terminal',
    title: 'Rainline Terminal',
    authorName: 'Preview · M. Noir',
    genre: 'Thriller',
    subGenres: ['Neo Noir', 'Suspense'],
    summary:
      'Local preview fixture only — Late-night rain falls across neon station tracks where every platform hides a clue.',
    coverUrl: noirBannerUrl,
    bannerUrl: noirBannerUrl,
    dayOfWeek: 'THU',
    placement: 'trending',
    rankOrder: 2,
    publishedAt: PREVIEW_BASE_TS - 4 * 86_400_000,
    publishedEpisodeCount: 2,
  },
  {
    id: 'dev-preview-ember-watch',
    title: 'Ember Watch',
    authorName: 'Preview · Taro Ren',
    genre: 'Action',
    subGenres: ['Fantasy', 'Dark Horizon'],
    summary:
      'Local preview fixture only — High above storm-tossed seas, lantern-bearers march up the basalt watchtower.',
    coverUrl: emberCoverUrl,
    bannerUrl: astralisBannerUrl,
    dayOfWeek: 'SUN',
    placement: 'trending',
    rankOrder: 3,
    publishedAt: PREVIEW_BASE_TS - 5 * 86_400_000,
    publishedEpisodeCount: 3,
  },
  {
    id: 'dev-preview-sunlit-practice',
    title: 'Sunlit Conservatory',
    authorName: 'Preview · Claire Yu',
    genre: 'Romance',
    subGenres: ['Classical', 'Warm Light'],
    summary:
      'Local preview fixture only — Morning sunlight pours across parquet floors and an ivory grand piano between recitals.',
    coverUrl: sunlitCoverUrl,
    bannerUrl: sunlitCoverUrl,
    dayOfWeek: 'SAT',
    placement: 'new_release',
    rankOrder: 4,
    publishedAt: PREVIEW_BASE_TS - 6 * 86_400_000,
    publishedEpisodeCount: 1,
  },
  {
    id: 'dev-preview-coming-soon',
    title: 'Glass Meridian (Coming Soon)',
    authorName: 'Preview · Studio Zero',
    genre: 'Drama',
    subGenres: ['Clockwork', 'Upcoming'],
    summary:
      'Local preview fixture only — Zero-episode coming-soon fixture verifying Coming Soon badges and disabled Read CTA.',
    coverUrl: meridianCoverUrl,
    bannerUrl: noirBannerUrl,
    dayOfWeek: 'MON',
    placement: 'new_release',
    rankOrder: 5,
    publishedAt: PREVIEW_BASE_TS - 7 * 86_400_000,
    publishedEpisodeCount: 0,
  },
  {
    id: 'dev-preview-paper-observatory',
    title: 'Paper Observatory',
    authorName: 'Preview · S. Kael',
    genre: 'Fantasy',
    subGenres: ['Astronomy', 'Folklore'],
    summary:
      'Local preview fixture only — Recommended shelf midnight indigo and origami candlelight artwork.',
    coverUrl: paperCoverUrl,
    bannerUrl: astralisBannerUrl,
    dayOfWeek: 'WED',
    placement: 'recommended',
    rankOrder: 6,
    publishedAt: PREVIEW_BASE_TS - 8 * 86_400_000,
    publishedEpisodeCount: 2,
  },
  {
    id: 'dev-preview-missing-artwork',
    title: 'Citadel Horizon',
    authorName: 'Preview · Elena Voss',
    genre: 'Mystery',
    subGenres: ['Sci-Fi', 'Worldbuilding'],
    summary:
      'Local preview fixture only — A suspended sky-bridge spans floating observatory domes above a violet nebula.',
    coverUrl: astralisBannerUrl,
    bannerUrl: astralisBannerUrl,
    dayOfWeek: 'FRI',
    placement: 'recommended',
    rankOrder: 7,
    publishedAt: PREVIEW_BASE_TS - 9 * 86_400_000,
    publishedEpisodeCount: 2,
  },
];

const SERIES_BY_ID = new Map<string, CatalogSeries>(
  DEV_PREVIEW_SERIES.map((series) => [series.id, series])
);

const EPISODE_TITLES: Record<string, string[]> = {
  'dev-preview-astralis-orbit': [
    'Preview Ep. 1: Orbital Terrace',
    'Preview Ep. 2: Twilight Bridge',
    'Preview Ep. 3: Violet Horizon',
  ],
  'dev-preview-crimson-vow': [
    'Preview Ep. 1: Scarlet Wind',
    'Preview Ep. 2: Rain at Platform Nine',
  ],
  'dev-preview-rooftop-cello': [
    'Preview Ep. 1: Citrus Afternoon',
    'Preview Ep. 2: Dusk Duet',
  ],
  'dev-preview-verdant-lanterns': [
    'Preview Ep. 1: Stone Arch',
    'Preview Ep. 2: Amber Lanterns',
    'Preview Ep. 3: Conservatory Rain',
    'Preview Ep. 4: Quiet Bloom',
  ],
  'dev-preview-rainline-terminal': [
    'Preview Ep. 1: Midnight Express',
    'Preview Ep. 2: Wet Pavement',
  ],
  'dev-preview-ember-watch': [
    'Preview Ep. 1: Ridge Beacon',
    'Preview Ep. 2: Autumn Ash',
    'Preview Ep. 3: Steel Eclipse',
  ],
  'dev-preview-sunlit-practice': ['Preview Ep. 1: Open Sky Practice'],
  'dev-preview-paper-observatory': [
    'Preview Ep. 1: Pressed Petals',
    'Preview Ep. 2: Sky Map',
  ],
  'dev-preview-missing-artwork': [
    'Preview Ep. 1: Skyward Bridge',
    'Preview Ep. 2: Nebula Vault',
  ],
};

function resolveChapterArtwork(series: CatalogSeries, idx: number): string[] {
  const pool = [
    series.coverUrl,
    series.bannerUrl,
    astralisBannerUrl,
    emberCoverUrl,
    paperCoverUrl,
    verdantCoverUrl,
    meridianCoverUrl,
  ].filter(Boolean);
  const rotated = pool.slice(idx % pool.length).concat(pool.slice(0, idx % pool.length));
  return rotated.slice(0, 3);
}

export function filterDevPreviewSeries(params: ListCatalogSeriesParams = {}): CatalogSeries[] {
  let out = [...DEV_PREVIEW_SERIES];

  if (params.placement) {
    out = out.filter((s) => s.placement === params.placement);
  }
  if (params.genre?.trim()) {
    const g = params.genre.trim().toLowerCase();
    out = out.filter(
      (s) =>
        s.genre.toLowerCase() === g || s.subGenres.some((sg) => sg.toLowerCase() === g)
    );
  }
  if (params.dayOfWeek) {
    out = out.filter((s) => s.dayOfWeek === params.dayOfWeek);
  }
  if (params.q?.trim()) {
    const q = params.q.trim().toLowerCase();
    out = out.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.authorName.toLowerCase().includes(q) ||
        s.genre.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q) ||
        s.subGenres.some((sg) => sg.toLowerCase().includes(q))
    );
  }

  const limit = Number.isFinite(params.limit)
    ? Math.max(1, Math.min(100, Math.floor(params.limit as number)))
    : 100;
  return out.slice(0, limit);
}

export function getDevPreviewSeriesById(seriesId: string): CatalogSeries | null {
  return SERIES_BY_ID.get(seriesId.trim()) ?? null;
}

export function getDevPreviewChapters(seriesId: string): CatalogChapter[] {
  const series = getDevPreviewSeriesById(seriesId);
  if (!series || series.publishedEpisodeCount <= 0) return [];

  const titles = EPISODE_TITLES[series.id] || [];
  const chapters: CatalogChapter[] = [];
  for (let i = 0; i < series.publishedEpisodeCount; i += 1) {
    const epNum = i + 1;
    const thumb =
      i === 0
        ? series.bannerUrl || series.coverUrl
        : series.coverUrl || series.bannerUrl;

    chapters.push({
      id: `${series.id}-ep-${epNum}`,
      seriesId: series.id,
      episodeNumber: epNum,
      title: titles[i] || `Preview Ep. ${epNum}`,
      thumbnailUrl: thumb,
      isFree: true,
      publishedAt: (series.publishedAt ?? PREVIEW_BASE_TS) + i * 86_400_000,
      panelCount: 3,
    });
  }
  return chapters;
}

export function getDevPreviewPanels(seriesId: string, chapterId: string): CatalogPanel[] {
  const series = getDevPreviewSeriesById(seriesId);
  const chapters = getDevPreviewChapters(seriesId);
  if (!series || chapters.length === 0) return [];

  const chIdx = chapters.findIndex((c) => c.id === chapterId.trim());
  if (chIdx < 0) return [];

  const urls = resolveChapterArtwork(series, chIdx);
  return urls.map((cdnUrl, idx) => {
    const isWide = cdnUrl === astralisBannerUrl || cdnUrl === noirBannerUrl;
    return {
      id: `${chapterId}-panel-${idx + 1}`,
      chapterId,
      seriesId: series.id,
      panelOrder: idx + 1,
      cdnUrl,
      mimeType: 'image/jpeg',
      width: isWide ? 1600 : 900,
      height: isWide ? 900 : 1200,
    };
  });
}

export function getDevPreviewModalData(seriesId: string): {
  chapters: WebtoonEpisode[];
  panelsByChapterId: Record<string, CatalogPanel[]>;
  label: string;
} | null {
  const series = getDevPreviewSeriesById(seriesId);
  if (!series) return null;

  const chapters = getDevPreviewChapters(series.id);
  const panelsByChapterId: Record<string, CatalogPanel[]> = {};
  const adaptedChapters: WebtoonEpisode[] = chapters.map((ch) => {
    const panels = getDevPreviewPanels(series.id, ch.id);
    panelsByChapterId[ch.id] = panels;
    return {
      ...toLegacyWebtoonEpisode(ch, series.coverUrl, panels),
      isLiveCatalog: true,
    };
  });

  return {
    chapters: adaptedChapters,
    panelsByChapterId,
    label: DEV_PREVIEW_BADGE_LABEL,
  };
}
