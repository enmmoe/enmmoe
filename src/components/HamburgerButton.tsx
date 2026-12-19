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
  /** Optional prop preserved for caller compatibility; icon uses iPhone blue (#0A84FF) in all themes. */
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
}) => {
  const { t } = useLanguage();
  const resolvedAriaLabel = ariaLabel || t('more_options', 'More options');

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
      className={`min-w-[44px] min-h-[44px] -mr-[10px] inline-flex items-center justify-center p-0 bg-transparent border-0 shadow-none text-[#0A84FF] cursor-pointer select-none shrink-0 focus-visible:outline-none ${className}`}
    >
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        className="w-[24px] h-[24px] shrink-0"
        aria-hidden="true"
      >
        <line x1="3.5" y1="6.5" x2="20.5" y2="6.5" />
        <line x1="3.5" y1="12" x2="20.5" y2="12" />
        <line x1="3.5" y1="17.5" x2="20.5" y2="17.5" />
      </svg>
    </button>
  );
};
