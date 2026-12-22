import React from 'react';

export interface IosSettingIconProps {
  icon: React.ComponentType<{ className?: string }>;
  bg: string;
}

/**
 * Shared Apple Settings-style rounded-square icon badge used across Profile
 * Settings and the individual chat Details menu.
 */
export const IosSettingIcon: React.FC<IosSettingIconProps> = ({ icon: Icon, bg }) => (
  <div
    className="w-[30px] h-[30px] rounded-[7px] flex items-center justify-center shrink-0 text-white"
    style={{ backgroundColor: bg }}
    aria-hidden="true"
  >
    <Icon className="w-[17px] h-[17px] stroke-[2]" />
  </div>
);
