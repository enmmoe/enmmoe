import React from 'react';
import { useLanguage } from '../utils/i18n';

export interface HamburgerButtonProps {
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  id?: string;
  dataTestId?: string;
  ariaLabel?: string;
  title?: string;
  ariaExpanded?: boolean;
  ariaHaspopup?: React.AriaAttributes['aria-haspopup'];
  className?: string;
  /** Optional explicit light/dark override for modals that manage theme via prop. */
  isLight?: boolean;
}

export const HamburgerButton: React.FC<HamburgerButtonProps> = ({
  onClick,
  id,
  dataTestId,
  ariaLabel,
  title,
  ariaExpanded,
  ariaHaspopup,
  className = '',
  isLight,
}) => {
  const { t } = useLanguage();
  const resolvedAriaLabel = ariaLabel || t('more_options', 'More options');

  const colorClass =
    isLight === true
      ? 'text-[#000000]'
      : isLight === false
      ? 'text-[#FFFFFF]'
      : 'text-[#000000] dark:text-[#FFFFFF]';

  return (
    <button
      id={id}
      data-testid={dataTestId}
      type="button"
      onClick={onClick}
      aria-label={resolvedAriaLabel}
      title={title || resolvedAriaLabel}
      aria-expanded={ariaExpanded}
      aria-haspopup={ariaHaspopup}
      className={`w-[48px] h-[48px] min-w-[48px] min-h-[48px] -mr-3 inline-flex items-center justify-center p-0 bg-transparent border-0 shadow-none rounded-none ${colorClass} hover:opacity-70 transition-opacity cursor-pointer ios-press select-none shrink-0 focus-visible:outline-none ${className}`}
    >
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="w-[24px] h-[24px] shrink-0"
        aria-hidden="true"
      >
        <line x1="4" y1="6" x2="20" y2="6" />
        <line x1="4" y1="12" x2="20" y2="12" />
        <line x1="4" y1="18" x2="20" y2="18" />
      </svg>
    </button>
  );
};
