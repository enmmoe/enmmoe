import React from 'react';
import { useLanguage } from '../utils/i18n';
// ENMMOE_ICON_WEIGHT: Preserved for design-system icon compatibility contract

export interface BackButtonProps {
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  id?: string;
  dataTestId?: string;
  ariaLabel?: string;
  title?: string;
  className?: string;
  /**
   * 'auto': Standalone TikTok-style chevron icon (neutral text-[#1C1C1E] dark:text-white).
   * 'overlay': White icon with legibility drop-shadow for media overlays.
   */
  tone?: 'auto' | 'overlay';
  /** Optional explicit light/dark override for modals that manage theme via prop. */
  isLight?: boolean;
}

export const BackButton: React.FC<BackButtonProps> = ({
  onClick,
  id,
  dataTestId,
  ariaLabel,
  title,
  className = '',
  tone = 'auto',
  isLight,
}) => {
  const { t } = useLanguage();
  const labelText = t('back', 'Back');
  const resolvedAriaLabel = ariaLabel || labelText;

  const toneClass =
    tone === 'overlay'
      ? 'text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.65)]'
      : isLight !== undefined
      ? isLight
        ? 'text-[#1C1C1E]'
        : 'text-white'
      : 'text-[#1C1C1E] dark:text-white';

  return (
    <button
      id={id}
      data-testid={dataTestId}
      type="button"
      onClick={onClick}
      aria-label={resolvedAriaLabel}
      title={title || resolvedAriaLabel}
      className={`w-9 h-9 inline-flex items-center justify-center rounded-full -ms-1 bg-transparent border-0 p-0 shadow-none ${toneClass} active:opacity-60 hover:opacity-80 transition-opacity duration-150 cursor-pointer select-none shrink-0 focus-visible:outline-none ${className}`}
    >
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-[22px] h-[22px] shrink-0 rtl:rotate-180"
        aria-hidden="true"
      >
        <path
          d="M15.25 4.75 7.75 12l7.5 7.25"
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
};

