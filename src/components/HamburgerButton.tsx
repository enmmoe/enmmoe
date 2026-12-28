import React from 'react';
import { useLanguage } from '../utils/i18n';
import { Menu } from 'lucide-react';
import { AppIcon } from './ui/Icon';

export interface HamburgerButtonProps {
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onPointerEnter?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onTouchStart?: (e: React.TouchEvent<HTMLButtonElement>) => void;
  onFocus?: (e: React.FocusEvent<HTMLButtonElement>) => void;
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
  onPointerEnter,
  onTouchStart,
  onFocus,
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
      onPointerEnter={onPointerEnter}
      onTouchStart={onTouchStart}
      onFocus={onFocus}
      aria-label={resolvedAriaLabel}
      title={title || resolvedAriaLabel}
      aria-expanded={ariaExpanded}
      aria-haspopup={ariaHaspopup}
      className={`min-w-[44px] min-h-[44px] -me-[7px] rounded-full inline-flex items-center justify-center p-0 bg-transparent border-0 shadow-none text-[#0A84FF] hover:opacity-75 transition-opacity duration-150 cursor-pointer select-none shrink-0 focus-visible:outline-none ${className}`}
    >
      <AppIcon icon={Menu} size="lg" weight="medium" />
    </button>
  );
};
