import { getIntlLocale, type LanguageCode } from '../../utils/i18n';
import type { CatalogDayOfWeek, CatalogPlacement } from '../../utils/webtoonCatalogApi';

type TranslateFn = (key: string, defaultVal?: string) => string;

const DAY_INDEX_MAP: Record<CatalogDayOfWeek, number> = {
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6,
  SUN: 7,
};

const DAY_FALLBACK_LABELS: Record<CatalogDayOfWeek, string> = {
  MON: 'Monday',
  TUE: 'Tuesday',
  WED: 'Wednesday',
  THU: 'Thursday',
  FRI: 'Friday',
  SAT: 'Saturday',
  SUN: 'Sunday',
};

export function getLocalizedDayLabel(
  day: CatalogDayOfWeek | '' | null | undefined,
  language: LanguageCode,
  t: TranslateFn,
  width: 'long' | 'short' = 'long'
): string {
  if (!day) {
    return t('studio_day_none', 'None / Flexible');
  }
  const dayNum = DAY_INDEX_MAP[day];
  if (!dayNum) return String(day);
  try {
    // 2024-01-01 is Monday in UTC
    const date = new Date(Date.UTC(2024, 0, dayNum));
    return new Intl.DateTimeFormat(getIntlLocale(language), {
      weekday: width,
      timeZone: 'UTC',
    }).format(date);
  } catch {
    return DAY_FALLBACK_LABELS[day];
  }
}

export function getLocalizedPlacementLabel(
  placement: CatalogPlacement | string,
  t: TranslateFn
): string {
  switch (placement) {
    case 'featured':
      return t('featured', 'Featured');
    case 'trending':
      return t('studio_placement_trending', 'Trending');
    case 'new_release':
      return t('studio_placement_new_release', 'New Release');
    case 'recommended':
      return t('studio_placement_recommended', 'Recommended');
    case 'standard':
      return t('studio_placement_standard', 'Standard');
    default:
      return placement;
  }
}
