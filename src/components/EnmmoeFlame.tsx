import React, { useId } from 'react';
import { Hourglass, Snowflake } from 'lucide-react';
import { AppIcon } from './ui';

export type StreakFlameStatus = 'active' | 'at_risk' | 'inactive' | 'expired' | 'none';

interface EnmmoeFlameProps {
  status?: StreakFlameStatus;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP: Record<NonNullable<EnmmoeFlameProps['size']>, string> = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-7 h-7',
  lg: 'w-9 h-9',
};

const PIXEL_SIZE_MAP: Record<NonNullable<EnmmoeFlameProps['size']>, number> = {
  xs: 14,
  sm: 16,
  md: 28,
  lg: 36,
};

/**
 * Glossy Apple SF-Symbol-inspired Flame SVG with multi-stop orange-to-coral
 * gradient (#FF9500 -> #FF3B30), luminous core, icy frost tint when expired,
 * and specular highlight.
 */
export const EnmmoeFlame: React.FC<EnmmoeFlameProps> = ({
  status = 'active',
  size = 'sm',
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const isActive = status === 'active';
  const isAtRisk = status === 'at_risk';
  const isExpired = status === 'expired';

  const outerGradId = `flame-outer-${uid}`;
  const innerGradId = `flame-inner-${uid}`;
  const glossGradId = `flame-gloss-${uid}`;

  return (
    <svg
      width={PIXEL_SIZE_MAP[size]}
      height={PIXEL_SIZE_MAP[size]}
      viewBox="0 0 24 24"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      xmlns="http://www.w3.org/2000/svg"
      className={`${SIZE_MAP[size]} shrink-0 ${isActive ? 'enmmoe-flame-active' : ''} ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={outerGradId} x1="12" y1="2.2" x2="12" y2="21.8" gradientUnits="userSpaceOnUse">
          {isActive ? (
            <>
              <stop offset="0%" stopColor="#FF9500" />
              <stop offset="52%" stopColor="#FF5E3A" />
              <stop offset="100%" stopColor="#FF3B30" />
            </>
          ) : isAtRisk ? (
            <>
              <stop offset="0%" stopColor="#FFD60A" />
              <stop offset="55%" stopColor="#FF9F0A" />
              <stop offset="100%" stopColor="#FF7A00" />
            </>
          ) : isExpired ? (
            <>
              <stop offset="0%" stopColor="#A5C4DE" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#6D8CA8" stopOpacity="0.88" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#AEAEB2" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#8E8E93" stopOpacity="0.8" />
            </>
          )}
        </linearGradient>
        <linearGradient id={innerGradId} x1="12" y1="10.2" x2="12" y2="20" gradientUnits="userSpaceOnUse">
          {isActive ? (
            <>
              <stop offset="0%" stopColor="#FFF7C8" />
              <stop offset="100%" stopColor="#FFB340" />
            </>
          ) : isAtRisk ? (
            <>
              <stop offset="0%" stopColor="#FFFBE0" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#FFD60A" stopOpacity="0.85" />
            </>
          ) : isExpired ? (
            <>
              <stop offset="0%" stopColor="#F0F8FF" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#B8D4EB" stopOpacity="0.72" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#E5E5EA" stopOpacity="0.75" />
              <stop offset="100%" stopColor="#AEAEB2" stopOpacity="0.6" />
            </>
          )}
        </linearGradient>
        <linearGradient id={glossGradId} x1="9" y1="4" x2="14" y2="14" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity={isActive ? '0.42' : '0.24'} />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Subtle spark ember when active */}
      {isActive && (
        <circle cx="17.8" cy="4.9" r="1.1" fill="#FF9500" opacity="0.92" />
      )}

      {/* Outer sculpted flame silhouette */}
      <path
        d="M12.65 2.45C12.2 2.05 11.48 2.38 11.55 2.98C11.86 5.62 10.12 7.25 8.58 8.75C6.78 10.5 5.2 12.28 5.2 15.18C5.2 19.06 8.24 21.75 12.05 21.75C15.96 21.75 18.9 18.98 18.9 14.96C18.9 12.62 17.86 10.56 16.58 9.08C16.22 8.66 15.54 8.95 15.58 9.5C15.66 10.52 15.16 11.35 14.52 11.68C14.78 9.26 14.54 4.14 12.65 2.45Z"
        fill={`url(#${outerGradId})`}
      />

      {/* Glossy SF-Symbol top-left rim sheen */}
      <path
        d="M12.4 3.55C12.35 5.85 10.95 7.42 9.45 8.9C7.95 10.38 6.45 12.05 6.45 14.5C6.45 15.55 6.72 16.45 7.15 17.15C6.95 15.9 7.28 14.2 8.55 12.75C9.85 11.25 11.8 9.55 12.4 3.55Z"
        fill={`url(#${glossGradId})`}
      />

      {/* Luminous inner core */}
      <path
        d="M12.1 11.15C11.85 10.92 11.44 11.12 11.46 11.46C11.53 12.68 10.48 13.66 9.86 14.48C9.3 15.22 9.02 15.98 9.02 16.82C9.02 18.58 10.38 19.86 12.04 19.86C13.72 19.86 15.04 18.56 15.04 16.72C15.04 14.72 13.56 12.46 12.1 11.15Z"
        fill={`url(#${innerGradId})`}
      />
    </svg>
  );
};

interface StreakFlamePillProps {
  status: StreakFlameStatus;
  streakDays: number;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  ariaLabel?: string;
  title?: string;
  testId?: string;
  className?: string;
}

/**
 * Compact iOS capsule pill for Inbox rows & Active Chat Header:
 * - Active (>= 1d): orange-coral glossy Flame + high-contrast WCAG text (#C93400 / dark #FF9F0A)
 * - Expiring soon (at_risk): amber tint + pulsing hourglass + WCAG text (#8F5200 / dark #FFD60A)
 * - Expired / Frozen: frosted ice flame + 0d readout
 * - Inactive (0d / none): muted gray flame pill
 * Uses a 44×44px accessible touch target when interactive without bloating row height.
 */
export const StreakFlamePill: React.FC<StreakFlamePillProps> = ({
  status,
  streakDays,
  onClick,
  ariaLabel,
  title,
  testId,
  className = '',
}) => {
  const isActive = status === 'active' && streakDays >= 1;
  const isAtRisk = status === 'at_risk' && streakDays >= 1;
  const isExpired = status === 'expired';

  const pillClasses = isActive
    ? 'bg-orange-500/12 dark:bg-orange-400/15 text-[#C93400] dark:text-[#FF9F0A] group-hover:bg-orange-500/18 dark:group-hover:bg-orange-400/22'
    : isAtRisk
    ? 'bg-amber-500/15 dark:bg-amber-400/18 text-[#8F5200] dark:text-[#FFD60A] group-hover:bg-amber-500/22 dark:group-hover:bg-amber-400/25'
    : isExpired
    ? 'bg-sky-500/12 dark:bg-sky-400/15 text-[#3B6487] dark:text-[#93C5FD] group-hover:bg-sky-500/18 dark:group-hover:bg-sky-400/22'
    : 'bg-[#8E8E93]/12 dark:bg-white/[0.1] text-[#636366] dark:text-[#98989D] group-hover:bg-black/[0.08] dark:group-hover:bg-white/[0.15]';

  const flameStatus: StreakFlameStatus = isActive
    ? 'active'
    : isAtRisk
    ? 'at_risk'
    : isExpired
    ? 'expired'
    : 'inactive';

  const countToShow = isActive || isAtRisk ? streakDays : 0;

  const visualPill = (
    <span
      className={`px-2 py-0.5 rounded-full inline-flex items-center gap-1 text-[12px] font-semibold tabular-nums leading-none transition-colors ${pillClasses}`}
    >
      <EnmmoeFlame status={flameStatus} size="xs" />
      {isAtRisk && (
        <span className="animate-pulse motion-reduce:animate-none inline-flex items-center">
          <AppIcon icon={Hourglass} size={11} />
        </span>
      )}
      {isExpired && <AppIcon icon={Snowflake} size={11} />}
      <span>{countToShow}</span>
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        data-testid={testId}
        onClick={onClick}
        aria-label={ariaLabel}
        title={title}
        className={`group min-w-[44px] min-h-[44px] -my-2 px-1 inline-flex items-center justify-center shrink-0 cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9500]/50 ${className}`}
      >
        {visualPill}
      </button>
    );
  }

  return (
    <span
      data-testid={testId}
      aria-label={ariaLabel}
      title={title}
      className={`inline-flex items-center shrink-0 ${className}`}
    >
      {visualPill}
    </span>
  );
};
