import React, { useId } from 'react';

interface EnmmoeFlameProps {
  status?: 'active' | 'at_risk' | 'inactive' | 'expired' | 'none';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP: Record<NonNullable<EnmmoeFlameProps['size']>, string> = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-7 h-7',
  lg: 'w-9 h-9',
};

/**
 * Original custom orange flame vector artwork for enmmoe Friendship Streaks.
 */
export const EnmmoeFlame: React.FC<EnmmoeFlameProps> = ({
  status = 'active',
  size = 'sm',
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const isActive = status === 'active';
  const isAtRisk = status === 'at_risk';

  const outerGradId = `flame-outer-${uid}`;
  const innerGradId = `flame-inner-${uid}`;

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`${SIZE_MAP[size]} shrink-0 ${isActive ? 'enmmoe-flame-active' : ''} ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={outerGradId} x1="12" y1="2.5" x2="12" y2="21.5" gradientUnits="userSpaceOnUse">
          {isActive ? (
            <>
              <stop offset="0%" stopColor="#FFB340" />
              <stop offset="52%" stopColor="#FF7A00" />
              <stop offset="100%" stopColor="#FF4500" />
            </>
          ) : isAtRisk ? (
            <>
              <stop offset="0%" stopColor="#FFB340" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#8E8E93" stopOpacity="0.7" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#AEAEB2" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#636366" stopOpacity="0.75" />
            </>
          )}
        </linearGradient>
        <linearGradient id={innerGradId} x1="12" y1="10" x2="12" y2="20" gradientUnits="userSpaceOnUse">
          {isActive ? (
            <>
              <stop offset="0%" stopColor="#FFF5B8" />
              <stop offset="100%" stopColor="#FFCC00" />
            </>
          ) : isAtRisk ? (
            <>
              <stop offset="0%" stopColor="#FFE082" stopOpacity="0.6" />
              <stop offset="100%" stopColor="#FF9500" stopOpacity="0.4" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#D1D1D6" stopOpacity="0.6" />
              <stop offset="100%" stopColor="#8E8E93" stopOpacity="0.45" />
            </>
          )}
        </linearGradient>
      </defs>

      {/* Subtle spark ember when active */}
      {isActive && (
        <circle cx="17.8" cy="5.1" r="1.15" fill="#FF9500" opacity="0.9" />
      )}

      {/* Outer sculpted flame silhouette */}
      <path
        d="M12.65 2.45C12.2 2.05 11.48 2.38 11.55 2.98C11.86 5.62 10.12 7.25 8.58 8.75C6.78 10.5 5.2 12.28 5.2 15.18C5.2 19.06 8.24 21.75 12.05 21.75C15.96 21.75 18.9 18.98 18.9 14.96C18.9 12.62 17.86 10.56 16.58 9.08C16.22 8.66 15.54 8.95 15.58 9.5C15.66 10.52 15.16 11.35 14.52 11.68C14.78 9.26 14.54 4.14 12.65 2.45Z"
        fill={`url(#${outerGradId})`}
      />

      {/* Luminous inner core */}
      <path
        d="M12.1 11.15C11.85 10.92 11.44 11.12 11.46 11.46C11.53 12.68 10.48 13.66 9.86 14.48C9.3 15.22 9.02 15.98 9.02 16.82C9.02 18.58 10.38 19.86 12.04 19.86C13.72 19.86 15.04 18.56 15.04 16.72C15.04 14.72 13.56 12.46 12.1 11.15Z"
        fill={`url(#${innerGradId})`}
      />
    </svg>
  );
};
