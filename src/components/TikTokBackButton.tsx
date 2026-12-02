import React from 'react';
import { BackButton, BackButtonProps } from './BackButton';

interface TikTokBackButtonProps extends BackButtonProps {
  label?: string | null;
}

export const TikTokBackButton: React.FC<TikTokBackButtonProps> = ({
  onClick,
  isLight,
  className = '',
  ariaLabel,
  title,
  id,
  dataTestId,
  tone,
}) => {
  return (
    <BackButton
      id={id}
      dataTestId={dataTestId}
      onClick={onClick}
      isLight={isLight}
      tone={tone}
      className={className}
      ariaLabel={ariaLabel}
      title={title}
    />
  );
};
