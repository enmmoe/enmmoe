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
 * Shared Apple Settings-style solid rounded-square icon badge (28x28, rounded-[7px]).
 */
export const IosSettingIcon: React.FC<IosSettingIconProps> = ({ icon: Icon, bg }) => (
  <span
    aria-hidden="true"
    className="w-7 h-7 rounded-[7px] flex items-center justify-center shrink-0 text-white"
    style={{ backgroundColor: bg }}
  >
    <Icon
      className="w-[17px] h-[17px]"
      strokeWidth={ENMMOE_ICON_WEIGHT.regular}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </span>
);
