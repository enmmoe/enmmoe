import React from 'react';
import { Check, Lock, Trophy } from 'lucide-react';
import { AchievementItem } from '../types';
import { BottomSheet, ProgressBar, SmartImage } from './ui';
import { useLanguage } from '../utils/i18n';

interface AchievementShowcaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  achievements: AchievementItem[];
  pinnedAchievementIds?: string[];
  onTogglePinAchievement?: (achievementId: string) => void;
  theme?: 'light' | 'dark';
}

export const AchievementShowcaseModal: React.FC<AchievementShowcaseModalProps> = ({
  isOpen,
  onClose,
  achievements,
  pinnedAchievementIds = [],
  onTogglePinAchievement,
}) => {
  const { t } = useLanguage();
  const totalMax = Math.max(1, achievements.length);
  const earnedCount = achievements.filter((a) => a.isUnlocked).length;

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={t('achievements', 'Achievements')}
      maxHeightClass="max-h-[90vh]"
    >
      <div className="px-4 py-3 space-y-5">
        {/* Progress Summary */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[15px] font-semibold">{t('overall_progress', 'Overall Progress')}</span>
            <span className="text-[15px] font-semibold text-[#0A84FF] tabular-nums">
              {earnedCount} / {totalMax}
            </span>
          </div>
          <ProgressBar value={earnedCount} max={totalMax} heightClass="h-1.5" />
        </div>

        {/* Clean Unboxed Achievements List */}
        <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
          {achievements.map((ach) => {
            const isPinned = pinnedAchievementIds.includes(ach.id);
            return (
              <div
                key={ach.id}
                className={`py-3 flex items-center justify-between gap-3.5 ${
                  !ach.isUnlocked ? 'opacity-65' : ''
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  {ach.imageUrl ? (
                    <div className="w-12 h-12 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] overflow-hidden shrink-0 flex items-center justify-center p-1.5">
                      <SmartImage
                        src={ach.imageUrl}
                        alt={ach.name}
                        aspectClassName="w-full h-full"
                        className={`object-contain ${!ach.isUnlocked ? 'grayscale opacity-60' : ''}`}
                      />
                    </div>
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-[#F2F2F7] dark:bg-[#2C2C2E] flex items-center justify-center text-[#636366] dark:text-[#98989D] shrink-0"><Trophy className="w-6 h-6" /></div>
                  )}

                  <div className="min-w-0 flex-1">
                    <h3 className="text-[16px] font-semibold truncate text-black dark:text-white">
                      {ach.name}
                    </h3>
                    <p className="text-[13px] text-[#636366] dark:text-[#98989D] mt-0.5 line-clamp-2 leading-snug">
                      {ach.shortDescription}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-2.5">
                  {ach.isUnlocked && onTogglePinAchievement && (
                    <button
                      type="button"
                      onClick={() => onTogglePinAchievement(ach.id)}
                      aria-label={isPinned ? t('unpin_achievement', 'Unpin achievement') : t('pin_achievement', 'Pin achievement')}
                      className={`min-h-[44px] min-w-[44px] px-2.5 inline-flex items-center justify-center text-[13px] font-semibold cursor-pointer ios-press ${
                        isPinned ? 'text-[#0A84FF]' : 'text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white'
                      }`}
                    >
                      {isPinned ? t('pinned', 'Pinned') : t('pin', 'Pin')}
                    </button>
                  )}

                  {ach.isUnlocked ? (
                    <span className="w-6 h-6 rounded-full bg-[#0A84FF] flex items-center justify-center text-white shrink-0">
                      <Check className="w-3.5 h-3.5 stroke-[2.8]" />
                    </span>
                  ) : (
                    <Lock className="w-4 h-4 text-[#636366] dark:text-[#98989D] shrink-0" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </BottomSheet>
  );
};
