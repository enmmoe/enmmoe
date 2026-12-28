import React from 'react';
import { AchievementItem } from '../types';

export interface AchievementBadgeTheme {
  outer: string;
  inner: string;
  highlight: string;
  stroke: string;
  emblem: string;
  accent: string;
  shape: 'shield' | 'crest' | 'hexagon' | 'diamond' | 'rounded_shield';
  motif:
    | 'hammer'
    | 'stars'
    | 'trophy'
    | 'heart'
    | 'flame'
    | 'medal'
    | 'pen'
    | 'books'
    | 'laurel'
    | 'page'
    | 'bookmark'
    | 'moon'
    | 'crown'
    | 'sunrise'
    | 'bolt'
    | 'chat'
    | 'gem'
    | 'planet'
    | 'clock'
    | 'owl'
    | 'award_rank';
}

export interface PersonalRecordCardData {
  id: string;
  badgeId: string;
  value: string;
  label: string;
  subtitle: string;
}

const DEFAULT_THEME: AchievementBadgeTheme = {
  outer: '#0A84FF',
  inner: '#3399FF',
  highlight: '#82C2FF',
  stroke: '#004E9E',
  emblem: '#FFFFFF',
  accent: '#FFD60A',
  shape: 'shield',
  motif: 'stars',
};

const ACHIEVEMENT_THEMES: Record<string, AchievementBadgeTheme> = {
  // Personal Record shields
  record_awards: {
    outer: '#E03E3E',
    inner: '#FF6B63',
    highlight: '#FFA59E',
    stroke: '#8F1D1D',
    emblem: '#FFF5F5',
    accent: '#FFD166',
    shape: 'hexagon',
    motif: 'award_rank',
  },
  record_streak: {
    outer: '#D95300',
    inner: '#FF7D26',
    highlight: '#FFBA7A',
    stroke: '#8A3000',
    emblem: '#FFF7ED',
    accent: '#FFE066',
    shape: 'crest',
    motif: 'flame',
  },
  record_episodes: {
    outer: '#D99100',
    inner: '#FFC42E',
    highlight: '#FFE794',
    stroke: '#8C5800',
    emblem: '#FFFBEB',
    accent: '#FFFFFF',
    shape: 'rounded_shield',
    motif: 'books',
  },
  record_hours: {
    outer: '#26993D',
    inner: '#4CD964',
    highlight: '#A2F0B0',
    stroke: '#166125',
    emblem: '#F0FFF3',
    accent: '#FFE066',
    shape: 'shield',
    motif: 'clock',
  },

  // 21 Real enmmoe Achievements
  wrecker: {
    outer: '#D9433B',
    inner: '#FF6B63',
    highlight: '#FFA8A3',
    stroke: '#851F19',
    emblem: '#FFF5F5',
    accent: '#FFD60A',
    shape: 'hexagon',
    motif: 'hammer',
  },
  three_stars: {
    outer: '#D69200',
    inner: '#FFC52E',
    highlight: '#FFE699',
    stroke: '#8A5A00',
    emblem: '#FFFDF0',
    accent: '#FFFFFF',
    shape: 'shield',
    motif: 'stars',
  },
  early_access: {
    outer: '#B87A14',
    inner: '#E5A93C',
    highlight: '#F6D78F',
    stroke: '#704706',
    emblem: '#FFFDF2',
    accent: '#56C257',
    shape: 'crest',
    motif: 'trophy',
  },
  first_fan: {
    outer: '#C83B78',
    inner: '#F264A0',
    highlight: '#FFA8CE',
    stroke: '#7A1B45',
    emblem: '#FFF5F9',
    accent: '#FFE066',
    shape: 'rounded_shield',
    motif: 'heart',
  },
  devoted: {
    outer: '#D95A00',
    inner: '#FF8426',
    highlight: '#FFC085',
    stroke: '#8C3500',
    emblem: '#FFF8F0',
    accent: '#FFE066',
    shape: 'crest',
    motif: 'flame',
  },
  veteran: {
    outer: '#1E6F5C',
    inner: '#2BB673',
    highlight: '#96F0AA',
    stroke: '#114A3B',
    emblem: '#F2FFF6',
    accent: '#FFD60A',
    shape: 'shield',
    motif: 'medal',
  },
  author: {
    outer: '#E08C00',
    inner: '#FFB833',
    highlight: '#FFDE8C',
    stroke: '#8C5300',
    emblem: '#FFFDF2',
    accent: '#FF5A52',
    shape: 'rounded_shield',
    motif: 'pen',
  },
  prolific: {
    outer: '#0062CC',
    inner: '#0A84FF',
    highlight: '#7AC0FF',
    stroke: '#003D80',
    emblem: '#F0F7FF',
    accent: '#FFD60A',
    shape: 'crest',
    motif: 'books',
  },
  reading_champion: {
    outer: '#26993D',
    inner: '#50D166',
    highlight: '#A6F0B2',
    stroke: '#146123',
    emblem: '#F0FFF3',
    accent: '#FFE066',
    shape: 'shield',
    motif: 'laurel',
  },
  first_chapter: {
    outer: '#0077B6',
    inner: '#24B0F5',
    highlight: '#8CE0FF',
    stroke: '#004A73',
    emblem: '#F0FAFF',
    accent: '#FFE066',
    shape: 'rounded_shield',
    motif: 'page',
  },
  dedicated_reader: {
    outer: '#1E8A4C',
    inner: '#3CC973',
    highlight: '#99EAB8',
    stroke: '#11572E',
    emblem: '#F0FFF6',
    accent: '#FFD60A',
    shape: 'hexagon',
    motif: 'bookmark',
  },
  midnight_reader: {
    outer: '#5E35B1',
    inner: '#8E62E8',
    highlight: '#C8B0FA',
    stroke: '#361A6E',
    emblem: '#F8F5FF',
    accent: '#FFE066',
    shape: 'shield',
    motif: 'moon',
  },
  bookworm: {
    outer: '#3B9C2F',
    inner: '#68D44E',
    highlight: '#B4F0A1',
    stroke: '#216119',
    emblem: '#F3FFF0',
    accent: '#FFD60A',
    shape: 'rounded_shield',
    motif: 'books',
  },
  story_master: {
    outer: '#CC8A00',
    inner: '#FFCC29',
    highlight: '#FFEB94',
    stroke: '#805300',
    emblem: '#FFFDF0',
    accent: '#0A84FF',
    shape: 'crest',
    motif: 'crown',
  },
  early_reader: {
    outer: '#0072E6',
    inner: '#3A9EFF',
    highlight: '#96CCFF',
    stroke: '#00468F',
    emblem: '#F0F8FF',
    accent: '#FFD60A',
    shape: 'shield',
    motif: 'sunrise',
  },
  speed_demon: {
    outer: '#D63838',
    inner: '#FF5E57',
    highlight: '#FFA8A3',
    stroke: '#851D1D',
    emblem: '#FFF5F5',
    accent: '#FFE066',
    shape: 'rounded_shield',
    motif: 'bolt',
  },
  community_voice: {
    outer: '#7E3FD6',
    inner: '#A96BFF',
    highlight: '#D6B8FF',
    stroke: '#4A1F8A',
    emblem: '#F9F5FF',
    accent: '#FF6B9D',
    shape: 'hexagon',
    motif: 'chat',
  },
  creator_patron: {
    outer: '#008BA3',
    inner: '#24C6DC',
    highlight: '#91E9F5',
    stroke: '#005566',
    emblem: '#F0FCFF',
    accent: '#FFE066',
    shape: 'diamond',
    motif: 'gem',
  },
  genre_explorer: {
    outer: '#B06A2E',
    inner: '#DE944E',
    highlight: '#F5C99A',
    stroke: '#6E3D14',
    emblem: '#FFF8F0',
    accent: '#5AC8FA',
    shape: 'hexagon',
    motif: 'planet',
  },
  marathon_hundred: {
    outer: '#D93B4E',
    inner: '#FF5E73',
    highlight: '#FFA6B2',
    stroke: '#871C29',
    emblem: '#FFF2F4',
    accent: '#FFE066',
    shape: 'crest',
    motif: 'clock',
  },
  night_owl_ultra: {
    outer: '#4A38A8',
    inner: '#7461DE',
    highlight: '#B9AEF5',
    stroke: '#291D69',
    emblem: '#F4F2FF',
    accent: '#FFE066',
    shape: 'shield',
    motif: 'owl',
  },
};

export function getAchievementBadgeTheme(id: string): AchievementBadgeTheme {
  return ACHIEVEMENT_THEMES[id] || DEFAULT_THEME;
}

/**
 * Returns the compact milestone number shown across the bottom of the shield,
 * or undefined for clean one-shot crest awards with no numeric target.
 */
export function getAchievementBadgeNumber(ach: AchievementItem): string | undefined {
  if (ach.id === 'early_access' || ach.id === 'first_fan' || ach.id === 'early_reader') {
    return undefined;
  }
  if (ach.id === 'reading_champion') return '50';
  const max = ach.progress?.max;
  if (typeof max === 'number' && max > 0) {
    return String(max);
  }
  return undefined;
}

function getShapePath(shape: AchievementBadgeTheme['shape']): { outer: string; inner: string } {
  switch (shape) {
    case 'hexagon':
      return {
        outer: 'M32 5 L56 17 L56 41 C56 49 44 58 32 61 C20 58 8 49 8 41 L8 17 Z',
        inner: 'M32 10.5 L51 20 L51 39.5 C51 45.8 41.5 53 32 55.6 C22.5 53 13 45.8 13 39.5 L13 20 Z',
      };
    case 'crest':
      return {
        outer: 'M32 4 C41 4 49 9 54 14 L56 32 C56 46 44 56 32 61 C20 56 8 46 8 32 L10 14 C15 9 23 4 32 4 Z',
        inner: 'M32 9.5 C39.5 9.5 45.5 13.5 49.5 17.5 L51 31.5 C51 43 41.5 51.5 32 55.5 C22.5 51.5 13 43 13 31.5 L14.5 17.5 C18.5 13.5 24.5 9.5 32 9.5 Z',
      };
    case 'rounded_shield':
      return {
        outer: 'M16 9 H48 C53 9 56 12 56 17 V34 C56 48 44 57 32 61 C20 57 8 48 8 34 V17 C8 12 11 9 16 9 Z',
        inner: 'M17.5 14 H46.5 C49.8 14 51.5 15.8 51.5 19 V33.5 C51.5 44.5 41.8 52 32 55.5 C22.2 52 12.5 44.5 12.5 33.5 V19 C12.5 15.8 14.2 14 17.5 14 Z',
      };
    case 'diamond':
      return {
        outer: 'M32 4 L57 26 L46 54 L32 61 L18 54 L7 26 Z',
        inner: 'M32 10 L51 27 L42.5 49.5 L32 55 L21.5 49.5 L13 27 Z',
      };
    case 'shield':
    default:
      return {
        outer: 'M32 5 L55 13 V32 C55 46 43 56 32 61 C21 56 9 46 9 32 V13 Z',
        inner: 'M32 10.5 L50 17 V31.5 C50 42.8 40.8 51.2 32 55.4 C23.2 51.2 14 42.8 14 31.5 V17 Z',
      };
  }
}

function renderMotif(
  motif: AchievementBadgeTheme['motif'],
  emblemColor: string,
  accentColor: string,
  locked: boolean
) {
  const fill = locked ? 'currentColor' : emblemColor;
  const acc = locked ? 'currentColor' : accentColor;

  switch (motif) {
    case 'flame':
      return (
        <g>
          <path
            d="M32 15 C32 15 43 24 43 34 C43 40.5 38.2 45 32 45 C25.8 45 21 40.5 21 34 C21 29.5 23.8 25.5 26 23.5 C26 26.5 27.6 28 29 28 C29 23 30.8 18.2 32 15 Z"
            fill={fill}
          />
          {!locked && (
            <path
              d="M32.5 27 C32.5 27 37.5 31 37.5 35.8 C37.5 39 35.1 41.5 32 41.5 C28.9 41.5 26.5 39 26.5 35.8 C26.5 33.4 28 31.5 29.5 30.2 C29.5 31.8 30.5 32.5 31.2 32.5 C31.2 30.3 31.9 28.4 32.5 27 Z"
              fill={acc}
            />
          )}
        </g>
      );
    case 'crown':
      return (
        <g>
          <path
            d="M17 39 L19 22 L27 29 L32 18 L37 29 L45 22 L47 39 Z"
            fill={fill}
            stroke={locked ? 'none' : fill}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <rect x="17" y="40.5" width="30" height="4" rx="2" fill={acc} />
          {!locked && (
            <>
              <circle cx="19" cy="20.5" r="2.2" fill={acc} />
              <circle cx="32" cy="16.5" r="2.6" fill={acc} />
              <circle cx="45" cy="20.5" r="2.2" fill={acc} />
            </>
          )}
        </g>
      );
    case 'stars':
      return (
        <g>
          <path
            d="M32 16 L35.2 23.6 L43.4 24.3 L37.2 29.7 L39.1 37.7 L32 33.4 L24.9 37.7 L26.8 29.7 L20.6 24.3 L28.8 23.6 Z"
            fill={fill}
          />
          {!locked && (
            <>
              <circle cx="20" cy="19" r="2.1" fill={acc} />
              <circle cx="44.5" cy="18.5" r="1.9" fill={acc} />
              <circle cx="46" cy="36" r="1.6" fill={acc} />
            </>
          )}
        </g>
      );
    case 'trophy':
      return (
        <g>
          <path
            d="M23 19 H41 V27 C41 32.5 37 36 32 36 C27 36 23 32.5 23 27 Z"
            fill={fill}
          />
          <path
            d="M23 22 H18 C18 27 20.2 30 23.5 30 M41 22 H46 C46 27 43.8 30 40.5 30"
            fill="none"
            stroke={fill}
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <rect x="29.5" y="35.5" width="5" height="6" rx="1.5" fill={fill} />
          <rect x="24" y="40.5" width="16" height="4" rx="2" fill={acc} />
        </g>
      );
    case 'heart':
      return (
        <g>
          <path
            d="M32 42 C32 42 18 33.5 18 24.5 C18 20.2 21.3 17 25.4 17 C28.3 17 30.8 18.7 32 21.2 C33.2 18.7 35.7 17 38.6 17 C42.7 17 46 20.2 46 24.5 C46 33.5 32 42 32 42 Z"
            fill={fill}
          />
          {!locked && <circle cx="43.5" cy="18.5" r="2.2" fill={acc} />}
        </g>
      );
    case 'books':
      return (
        <g>
          <rect x="18" y="21" width="12" height="20" rx="2.5" fill={fill} />
          <rect x="31.5" y="18" width="12.5" height="23" rx="2.5" fill={acc} />
          <rect x="20.5" y="25" width="7" height="2.4" rx="1.2" fill={locked ? 'currentColor' : '#00000022'} />
          <rect x="34" y="22.5" width="7.5" height="2.4" rx="1.2" fill={locked ? 'currentColor' : '#00000022'} />
        </g>
      );
    case 'page':
      return (
        <g>
          <path
            d="M20 19 C25.5 19 29.5 20.5 32 23 C34.5 20.5 38.5 19 44 19 V39 C38.5 39 34.5 40.2 32 42.5 C29.5 40.2 25.5 39 20 39 Z"
            fill={fill}
          />
          <line x1="32" y1="23" x2="32" y2="41.5" stroke={locked ? 'currentColor' : '#00000024'} strokeWidth="2" />
          {!locked && <circle cx="44" cy="16.5" r="2.2" fill={acc} />}
        </g>
      );
    case 'bookmark':
      return (
        <g>
          <path d="M23 16 H41 V43 L32 36.5 L23 43 Z" fill={fill} stroke={fill} strokeWidth="2" strokeLinejoin="round" />
          {!locked && <circle cx="32" cy="26" r="3.5" fill={acc} />}
        </g>
      );
    case 'moon':
      return (
        <g>
          <path
            d="M36 16 C28.5 16.8 22.5 23.2 22.5 31 C22.5 39.2 29 45.5 37.2 45.5 C40.5 45.5 43.5 44.4 45.8 42.6 C44.5 42.9 43.2 43 41.8 43 C33.5 43 27 36.6 27 28.4 C27 23.2 30.8 18.4 36 16 Z"
            fill={fill}
          />
          {!locked && (
            <>
              <circle cx="41.5" cy="21" r="2.4" fill={acc} />
              <circle cx="46" cy="29" r="1.5" fill={acc} />
            </>
          )}
        </g>
      );
    case 'bolt':
      return (
        <path
          d="M35 14 L21 32 H31 L29 45 L43 27 H33 Z"
          fill={fill}
          stroke={acc}
          strokeWidth={locked ? 0 : 1.6}
          strokeLinejoin="round"
        />
      );
    case 'chat':
      return (
        <g>
          <path
            d="M19 20 C19 17.8 20.8 16 23 16 H41 C43.2 16 45 17.8 45 20 V33 C45 35.2 43.2 37 41 37 H31 L24 43 V37 H23 C20.8 37 19 35.2 19 33 Z"
            fill={fill}
          />
          {!locked && (
            <>
              <circle cx="27" cy="26.5" r="2" fill={acc} />
              <circle cx="32" cy="26.5" r="2" fill={acc} />
              <circle cx="37" cy="26.5" r="2" fill={acc} />
            </>
          )}
        </g>
      );
    case 'gem':
      return (
        <g>
          <path d="M23 18 H41 L47 26 L32 43 L17 26 Z" fill={fill} />
          {!locked && (
            <path d="M23 18 L32 26 L41 18 M17 26 H47 M32 26 L32 43" stroke={acc} strokeWidth="1.6" fill="none" strokeLinejoin="round" />
          )}
        </g>
      );
    case 'clock':
      return (
        <g>
          <circle cx="32" cy="30" r="12.5" fill={fill} />
          <path d="M32 22.5 V30 L37 33.5" fill="none" stroke={locked ? 'currentColor' : '#1C1C1E55'} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="28" y="13.5" width="8" height="3" rx="1.5" fill={acc} />
        </g>
      );
    case 'pen':
      return (
        <g>
          <path
            d="M40 16 L46 22 L28 40 L20 42 L22 34 Z"
            fill={fill}
            stroke={fill}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          {!locked && <path d="M35 21 L41 27" stroke={acc} strokeWidth="2.6" strokeLinecap="round" />}
        </g>
      );
    case 'hammer':
      return (
        <g>
          <rect x="29.5" y="24" width="5.5" height="19" rx="2.5" fill={fill} transform="rotate(-32 32 33)" />
          <rect x="20" y="16" width="21" height="10" rx="3" fill={acc} transform="rotate(-32 30 21)" />
        </g>
      );
    case 'medal':
      return (
        <g>
          <path d="M24 15 L29 27 H35 L40 15 Z" fill={acc} />
          <circle cx="32" cy="33" r="10" fill={fill} />
          {!locked && <circle cx="32" cy="33" r="5" fill={acc} />}
        </g>
      );
    case 'laurel':
      return (
        <g>
          <path d="M23 38 C18 33 18 24 23 19" fill="none" stroke={acc} strokeWidth="3.2" strokeLinecap="round" />
          <path d="M41 38 C46 33 46 24 41 19" fill="none" stroke={acc} strokeWidth="3.2" strokeLinecap="round" />
          <path
            d="M32 19 L34.6 25 L41 25.5 L36.1 29.8 L37.6 36 L32 32.6 L26.4 36 L27.9 29.8 L23 25.5 L29.4 25 Z"
            fill={fill}
          />
        </g>
      );
    case 'sunrise':
      return (
        <g>
          <circle cx="32" cy="28" r="8.5" fill={acc} />
          <path d="M18 36 H46" stroke={fill} strokeWidth="3.2" strokeLinecap="round" />
          <path d="M23 41 H41" stroke={fill} strokeWidth="2.8" strokeLinecap="round" />
          {!locked && (
            <path d="M32 14 V17 M21 20 L23.2 22.2 M43 20 L40.8 22.2" stroke={acc} strokeWidth="2.5" strokeLinecap="round" />
          )}
        </g>
      );
    case 'planet':
      return (
        <g>
          <circle cx="32" cy="29" r="9.5" fill={fill} />
          <ellipse cx="32" cy="29" rx="16.5" ry="5" fill="none" stroke={acc} strokeWidth="3" transform="rotate(-18 32 29)" />
        </g>
      );
    case 'owl':
      return (
        <g>
          <path d="M21 22 C21 16 26 15 32 15 C38 15 43 16 43 22 V35 C43 40.5 38.2 44 32 44 C25.8 44 21 40.5 21 35 Z" fill={fill} />
          {!locked && (
            <>
              <circle cx="27.5" cy="26.5" r="4" fill={acc} />
              <circle cx="36.5" cy="26.5" r="4" fill={acc} />
              <circle cx="27.5" cy="26.5" r="1.8" fill="#1C1C1E" />
              <circle cx="36.5" cy="26.5" r="1.8" fill="#1C1C1E" />
              <path d="M30 31 L32 34 L34 31 Z" fill="#FF9F0A" />
            </>
          )}
        </g>
      );
    case 'award_rank':
    default:
      return (
        <g>
          <path
            d="M32 15 L36 24 L45.5 24.8 L38.3 31.1 L40.4 40.5 L32 35.5 L23.6 40.5 L25.7 31.1 L18.5 24.8 L28 24 Z"
            fill={fill}
          />
          {!locked && <circle cx="32" cy="29" r="4.2" fill={acc} />}
        </g>
      );
  }
}

export interface AchievementShieldBadgeProps {
  id: string;
  size?: number;
  label?: string;
  locked?: boolean;
  className?: string;
}

/**
 * Custom flat-vector iOS shield/crest badge illustration with an overlapping
 * bold white-filled, stroke-outlined milestone number matching native reward aesthetics.
 */
export const AchievementShieldBadge: React.FC<AchievementShieldBadgeProps> = ({
  id,
  size = 64,
  label,
  locked = false,
  className = '',
}) => {
  const theme = getAchievementBadgeTheme(id);
  const paths = getShapePath(theme.shape);

  const labelLen = label ? label.length : 0;
  const fontSize = labelLen >= 4 ? 14 : labelLen === 3 ? 16 : 18;
  const lockedFontSize = labelLen >= 4 ? 11.5 : labelLen === 3 ? 12.5 : 13.5;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 68"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 select-none ${className}`}
    >
      {/* Shield base */}
      <path
        d={paths.outer}
        className={locked ? 'fill-[#E5E5EA] dark:fill-[#2C2C2E]' : undefined}
        fill={locked ? undefined : theme.outer}
      />

      {/* Inner recessed shield */}
      <path
        d={paths.inner}
        className={locked ? 'fill-[#EFEFF4] dark:fill-[#3A3A3C]' : undefined}
        fill={locked ? undefined : theme.inner}
      />

      {/* Top curved sheen for unlocked vibrancy */}
      {!locked && (
        <path
          d="M17 16 Q32 10 47 16 Q42 22 32 22 Q22 22 17 16 Z"
          fill={theme.highlight}
          opacity="0.48"
        />
      )}

      {/* Subtle silhouette motif */}
      <g
        className={locked ? 'text-[#D1D1D6] dark:text-[#48484A] opacity-80' : undefined}
        transform="translate(0, -1)"
      >
        {renderMotif(theme.motif, theme.emblem, theme.accent, locked)}
      </g>

      {/* Overlapping bold milestone number */}
      {label && (
        <text
          x="32"
          y={locked ? '55' : '58'}
          textAnchor="middle"
          fontSize={locked ? lockedFontSize : fontSize}
          fontWeight={800}
          letterSpacing="-0.03em"
          fontFamily='-apple-system, BlinkMacSystemFont, "SF Pro Rounded", "SF Pro Display", system-ui, sans-serif'
          className={locked ? 'fill-[#8E8E93] dark:fill-[#98989D]' : undefined}
          fill={locked ? undefined : '#FFFFFF'}
          stroke={locked ? undefined : theme.stroke}
          strokeWidth={locked ? undefined : 4.5}
          strokeLinejoin={locked ? undefined : 'round'}
          strokeLinecap={locked ? undefined : 'round'}
          style={locked ? undefined : { paintOrder: 'stroke fill' }}
        >
          {label}
        </text>
      )}
    </svg>
  );
};
