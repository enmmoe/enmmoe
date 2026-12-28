import React from 'react';
import { Lock, Pin } from 'lucide-react';
import { AchievementItem } from '../types';
import { AppIcon, BottomSheet, Button, ProgressBar } from './ui';
import { AchievementShieldBadge, getAchievementBadgeNumber } from './AchievementShieldBadge';
import { formatLocalizedNumber, useLanguage } from '../utils/i18n';

export interface AchievementDetailSheetProps {
  achievement: AchievementItem | null;
  onClose: () => void;
  isPublicPreview?: boolean;
  isPinned?: boolean;
  onTogglePin?: (achievementId: string) => void;
}

export const AchievementDetailSheet: React.FC<AchievementDetailSheetProps> = ({
  achievement,
  onClose,
  isPublicPreview = false,
  isPinned = false,
  onTogglePin,
}) => {
  const { t, language } = useLanguage();
  const isLocked = !isPublicPreview && Boolean(achievement && !achievement.isUnlocked);
  const progress = achievement?.progress;

  return (
    <BottomSheet
      isOpen={Boolean(achievement)}
      onClose={onClose}
      title={achievement?.name}
    >
      {achievement && (
        <div className="px-6 pt-2 pb-8 flex flex-col items-center text-center space-y-5">
          <AchievementShieldBadge
            id={achievement.id}
            size={104}
            label={getAchievementBadgeNumber(achievement)}
            locked={isLocked}
          />

          <div className="space-y-1.5 max-w-xs">
            <h3 className="text-[20px] font-bold tracking-tight text-[#1C1C1E] dark:text-white">
              {achievement.name}
            </h3>
            <p className="text-[15px] leading-relaxed text-[#636366] dark:text-[#98989D]">
              {achievement.shortDescription}
            </p>
          </div>

          {!isPublicPreview && progress && progress.max > 0 && (
            <div className="w-full max-w-xs space-y-2">
              <ProgressBar
                value={Math.min(progress.current, progress.max)}
                max={progress.max}
                heightClass="h-2"
              />
              <div className="flex items-center justify-between text-[13px] text-[#636366] dark:text-[#98989D] tabular-nums">
                <span>{t('progress', 'Progress')}</span>
                <span className="font-semibold text-[#1C1C1E] dark:text-white">
                  {t('award_progress_of', '{current} of {max}', {
                    current: formatLocalizedNumber(progress.current, language),
                    max: formatLocalizedNumber(progress.max, language),
                  })}
                </span>
              </div>
            </div>
          )}

          {!isPublicPreview && achievement.isUnlocked && achievement.unlockedDate && (
            <p className="text-[13px] font-medium text-[#0A84FF] tabular-nums">
              {t('unlocked_on', 'Unlocked {date}', {
                date: achievement.unlockedDate,
              })}
            </p>
          )}

          {isLocked && (
            <div className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#636366] dark:text-[#98989D]">
              <AppIcon icon={Lock} size="xs" />
              <span>{t('locked', 'Locked')}</span>
            </div>
          )}

          {!isPublicPreview && achievement.isUnlocked && onTogglePin && (
            <div className="w-full max-w-xs pt-1">
              <Button
                variant={isPinned ? 'secondary' : 'primary'}
                fullWidth
                onClick={() => onTogglePin(achievement.id)}
              >
                <AppIcon icon={Pin} size="sm" />
                <span>
                  {isPinned
                    ? t('unpin_achievement', 'Unpin achievement')
                    : t('pin_achievement', 'Pin achievement')}
                </span>
              </Button>
            </div>
          )}
        </div>
      )}
    </BottomSheet>
  );
};
