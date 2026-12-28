import React, { useMemo, useState } from 'react';
import { AchievementItem } from '../types';
import { FullScreenScreen } from './ui';
import { AchievementDetailSheet } from './AchievementDetailSheet';
import {
  AchievementShieldBadge,
  PersonalRecordCardData,
  getAchievementBadgeNumber,
} from './AchievementShieldBadge';
import { formatLocalizedNumber, useLanguage } from '../utils/i18n';

interface AchievementShowcaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  achievements: AchievementItem[];
  pinnedAchievementIds?: string[];
  onTogglePinAchievement?: (achievementId: string) => void;
  personalRecords?: PersonalRecordCardData[];
  theme?: 'light' | 'dark';
}

export const AchievementShowcaseModal: React.FC<AchievementShowcaseModalProps> = ({
  isOpen,
  onClose,
  achievements,
  pinnedAchievementIds = [],
  onTogglePinAchievement,
  personalRecords,
}) => {
  const { t, language } = useLanguage();
  const [selectedAchievement, setSelectedAchievement] = useState<AchievementItem | null>(null);

  const totalMax = Math.max(1, achievements.length);
  const earnedCount = achievements.filter((a) => a.isUnlocked).length;

  const resolvedRecords = useMemo<PersonalRecordCardData[]>(() => {
    if (personalRecords && personalRecords.length > 0) {
      return personalRecords;
    }

    const devoted = achievements.find((a) => a.id === 'devoted');
    const episodesAch =
      achievements.find((a) => a.id === 'bookworm') ||
      achievements.find((a) => a.id === 'reading_champion') ||
      achievements.find((a) => a.id === 'dedicated_reader');
    const hoursAch =
      achievements.find((a) => a.id === 'marathon_hundred') ||
      achievements.find((a) => a.id === 'story_master');

    const streakVal = devoted?.progress?.current ?? 0;
    const episodesVal = episodesAch?.progress?.current ?? 0;
    const hoursVal = hoursAch?.progress?.current ?? 0;
    const streakSubtitle = devoted?.unlockedDate || t('days_plural', 'days');
    const episodesSubtitle = episodesAch?.unlockedDate || t('episodes', 'Episodes');
    const hoursSubtitle = hoursAch?.unlockedDate || t('reading_time', 'Reading Time');

    return [
      {
        id: 'awards',
        badgeId: 'record_awards',
        value: formatLocalizedNumber(earnedCount, language),
        label: t('awards_unlocked', 'Awards Unlocked'),
        subtitle: t('award_progress_of', '{current} of {max}', {
          current: formatLocalizedNumber(earnedCount, language),
          max: formatLocalizedNumber(totalMax, language),
        }),
      },
      {
        id: 'streak',
        badgeId: 'record_streak',
        value: formatLocalizedNumber(streakVal, language),
        label: t('longest_streak', 'Longest streak'),
        subtitle: streakSubtitle,
      },
      {
        id: 'episodes',
        badgeId: 'record_episodes',
        value: formatLocalizedNumber(episodesVal, language),
        label: t('episodes_read_label', 'Episodes Read'),
        subtitle: episodesSubtitle,
      },
      {
        id: 'hours',
        badgeId: 'record_hours',
        value: formatLocalizedNumber(hoursVal, language),
        label: t('reading_hours_label', 'Hours Read'),
        subtitle: hoursSubtitle,
      },
    ];
  }, [personalRecords, achievements, earnedCount, totalMax, language, t]);

  const handleCloseScreen = () => {
    setSelectedAchievement(null);
    onClose();
  };

  const selectedIsPinned = selectedAchievement
    ? pinnedAchievementIds.includes(selectedAchievement.id)
    : false;

  return (
    <>
      <FullScreenScreen
        isOpen={isOpen}
        onClose={handleCloseScreen}
        leftAction="back"
        title={t('achievements', 'Achievements')}
        bgClassName="bg-white dark:bg-black"
        headerBgClassName="bg-white/85 dark:bg-black/85 backdrop-blur-xl"
      >
        <div className="px-4 pt-5 pb-10 space-y-8">
          {/* Section 1 — Personal Records */}
          <section className="space-y-3.5">
            <h2 className="text-[20px] font-bold tracking-tight text-[#1C1C1E] dark:text-white">
              {t('personal_records', 'Personal Records')}
            </h2>

            <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 sm:grid sm:grid-cols-4 sm:overflow-visible">
              {resolvedRecords.map((rec) => (
                <div
                  key={rec.id}
                  className="shrink-0 w-[108px] sm:w-auto rounded-[16px] border border-[#E5E5EA] dark:border-[#2C2C2E] bg-white dark:bg-[#1C1C1E] p-3 flex flex-col items-center text-center"
                >
                  <AchievementShieldBadge id={rec.badgeId} size={56} label={rec.value} />
                  <p className="text-[13px] font-bold leading-tight text-[#1C1C1E] dark:text-white mt-2.5 line-clamp-2">
                    {rec.label}
                  </p>
                  <p className="text-[11px] leading-snug text-[#636366] dark:text-[#98989D] mt-0.5 tabular-nums line-clamp-1">
                    {rec.subtitle}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Section 2 — Awards Grid */}
          <section className="space-y-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-[20px] font-bold tracking-tight text-[#1C1C1E] dark:text-white">
                {t('awards', 'Awards')}
              </h2>
              <span className="text-[13px] font-semibold text-[#636366] dark:text-[#98989D] tabular-nums">
                {t('award_progress_of', '{current} of {max}', {
                  current: formatLocalizedNumber(earnedCount, language),
                  max: formatLocalizedNumber(totalMax, language),
                })}
              </span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-x-3 gap-y-6">
              {achievements.map((ach) => {
                const isPinned = pinnedAchievementIds.includes(ach.id);
                const badgeNum = getAchievementBadgeNumber(ach);
                const hasMultiProgress = Boolean(ach.progress && ach.progress.max > 1);
                const showProgressText =
                  hasMultiProgress &&
                  (ach.isUnlocked || (ach.progress && ach.progress.current > 0));

                return (
                  <button
                    key={ach.id}
                    type="button"
                    onClick={() => setSelectedAchievement(ach)}
                    className="flex flex-col items-center text-center bg-transparent border-0 p-1 rounded-[16px] cursor-pointer ios-press focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF]"
                  >
                    <div className="relative inline-flex items-center justify-center">
                      <AchievementShieldBadge
                        id={ach.id}
                        size={64}
                        label={badgeNum}
                        locked={!ach.isUnlocked}
                      />
                      {ach.isUnlocked && isPinned && (
                        <span
                          className="w-2.5 h-2.5 rounded-full bg-[#0A84FF] ring-2 ring-white dark:ring-black absolute top-0.5 end-0.5"
                          aria-hidden="true"
                        />
                      )}
                    </div>

                    <span
                      className={`text-[13px] leading-tight mt-2 line-clamp-2 ${
                        ach.isUnlocked
                          ? 'font-semibold text-[#1C1C1E] dark:text-white'
                          : 'font-medium text-[#636366] dark:text-[#98989D]'
                      }`}
                    >
                      {ach.name}
                    </span>

                    {showProgressText && ach.progress && (
                      <span className="text-[11px] leading-snug text-[#636366] dark:text-[#98989D] mt-0.5 tabular-nums">
                        {t('award_progress_of', '{current} of {max}', {
                          current: formatLocalizedNumber(ach.progress.current, language),
                          max: formatLocalizedNumber(ach.progress.max, language),
                        })}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </FullScreenScreen>

      {/* Award Detail Sheet */}
      <AchievementDetailSheet
        achievement={selectedAchievement}
        onClose={() => setSelectedAchievement(null)}
        isPinned={selectedIsPinned}
        onTogglePin={onTogglePinAchievement}
      />
    </>
  );
};
