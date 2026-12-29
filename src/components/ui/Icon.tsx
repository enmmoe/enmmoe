import React from 'react';

/**
 * Standardized optical sizes for enmmoe's SF-Symbol-inspired icon system.
 * Matches iOS point metrics while keeping clean stroke geometry across DPRs.
 */
export const ENMMOE_ICON_SIZE = {
  xs: 14,
  sm: 16,
  md: 20,
  lg: 22,
  xl: 24,
  hero: 28,
} as const;

export type EnmmoeIconSize = keyof typeof ENMMOE_ICON_SIZE;

/**
 * Unified stroke weights inspired by SF Symbols rendering weights:
 * - regular: standard resting toolbar / list / inline icons (1.8)
 * - medium: high-legibility chrome controls such as menu or send (1.9)
 * - active: selected tab bar / navigation back chevrons (2.15)
 * - emphasis: compact badges and small checkmarks / plus glyphs (2.25)
 */
export const ENMMOE_ICON_WEIGHT = {
  regular: 1.8,
  medium: 1.9,
  active: 2.15,
  emphasis: 2.25,
} as const;

export type EnmmoeIconWeight = keyof typeof ENMMOE_ICON_WEIGHT;

export interface AppIconProps {
  icon: React.ComponentType<{
    size?: number | string;
    className?: string;
    strokeWidth?: number | string;
    strokeLinecap?: 'butt' | 'round' | 'square' | 'inherit';
    strokeLinejoin?: 'miter' | 'round' | 'bevel' | 'inherit';
    fill?: string;
    'aria-hidden'?: boolean | 'true' | 'false';
    'aria-label'?: string;
    role?: string;
  }>;
  size?: EnmmoeIconSize | number;
  weight?: EnmmoeIconWeight;
  active?: boolean;
  /** Mirror horizontally in RTL layouts (use for directional arrows/chevrons). */
  rtlFlip?: boolean;
  /** Provide only when the icon communicates standalone meaning without visible text. */
  label?: string;
  filledWhenActive?: boolean;
  className?: string;
}

/**
 * Shared accessible icon wrapper ensuring uniform SF-Symbol stroke weight,
 * rounded caps/joins, sizing, RTL mirroring, and VoiceOver hygiene across all enmmoe screens.
 */
export const AppIcon: React.FC<AppIconProps> = ({
  icon: IconComponent,
  size = 'md',
  weight,
  active = false,
  rtlFlip = false,
  label,
  filledWhenActive = false,
  className = '',
}) => {
  const px = typeof size === 'number' ? size : ENMMOE_ICON_SIZE[size];
  const resolvedWeight =
    weight !== undefined
      ? ENMMOE_ICON_WEIGHT[weight]
      : active
      ? ENMMOE_ICON_WEIGHT.active
      : ENMMOE_ICON_WEIGHT.regular;

  const isDecorative = !label;

  return (
    <IconComponent
      size={px}
      strokeWidth={resolvedWeight}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill={active && filledWhenActive ? 'currentColor' : 'none'}
      aria-hidden={isDecorative ? true : undefined}
      aria-label={label}
      role={isDecorative ? undefined : 'img'}
      className={`shrink-0 ${rtlFlip ? 'rtl:rotate-180' : ''} ${className}`}
    />
  );
};
