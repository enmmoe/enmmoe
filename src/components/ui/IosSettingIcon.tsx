import React from 'react';
import { ENMMOE_ICON_WEIGHT } from './Icon';

export interface IosSettingIconProps {
  icon: React.ComponentType<{
    className?: string;
    strokeWidth?: number | string;
    strokeLinecap?: 'butt' | 'round' | 'square' | 'inherit';
    strokeLinejoin?: 'miter' | 'round' | 'bevel' | 'inherit';
  }>;
  bg: string;
}

/**
 * Shared Apple Settings-style solid rounded-square icon badge (32x32, rounded-[8px])
 * with centered 24x24px uniform-stroke glyph matching BottomNav.tsx.
 */
export const IosSettingIcon: React.FC<IosSettingIconProps> = ({ icon: Icon, bg }) => (
  <span
    aria-hidden="true"
    className="w-8 h-8 rounded-[8px] flex items-center justify-center shrink-0 text-white"
    style={{ backgroundColor: bg }}
  >
    <Icon
      className="w-6 h-6 shrink-0"
      strokeWidth={ENMMOE_ICON_WEIGHT.regular}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </span>
);
