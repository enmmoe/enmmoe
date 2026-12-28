import React, { useEffect, useRef, useState } from 'react';
import { Bell, Check, Clock, Lock, Pencil, Sparkles } from 'lucide-react';
import { ChatPetAccessoryId, SocialConversation, User } from '../types';
import {
  getChatStreakStatus,
  getEffectiveChatPetMood,
  getPetProgressSummary,
  normalizeChatPetState,
  PET_ACCESSORY_DEFS,
} from '../utils/streaks';
import { AppIcon, BottomSheet, Toggle } from './ui';
import { useLanguage } from '../utils/i18n';
import { EnmmoeFlame } from './EnmmoeFlame';
import { EmberFlameSpriteSvg } from './StreakPetCompanion';

interface ChatStreakDetailSheetProps {
  isOpen: boolean;
  onClose: () => void;
  conversation: SocialConversation | null;
  currentUser: User;
  onToggleChatStreakNotifs?: (enabled: boolean) => void;
  onToggleShowStreakBadges?: (enabled: boolean) => void;
  onPetInteract?: (payload: {
    conversationId: string;
    action: 'pet' | 'equip' | 'rename';
    accessoryId?: ChatPetAccessoryId;
    name?: string;
  }) => Promise<void> | void;
}

export const ChatStreakDetailSheet: React.FC<ChatStreakDetailSheetProps> = ({
  isOpen,
  onClose,
  conversation,
  currentUser,
  onToggleChatStreakNotifs,
  onToggleShowStreakBadges,
  onPetInteract,
}) => {
  const { t } = useLanguage();
  const [tapBurst, setTapBurst] = useState(false);
  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const tapBurstTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const longestStreak = Math.max(
    conversation?.chatStreak?.longestStreak || 0,
    conversation?.chatStreak?.currentStreak || 0
  );
  const pet = normalizeChatPetState(conversation?.petState, longestStreak);

  useEffect(() => {
    setDraftName(pet.name);
    setIsEditingName(false);
  }, [conversation?.id, isOpen, pet.name]);

  useEffect(() => {
    return () => {
      if (tapBurstTimerRef.current) {
        clearTimeout(tapBurstTimerRef.current);
      }
    };
  }, []);

  if (!conversation) return null;

  const partner = conversation.participants[0];
  const partnerName =
    conversation.type === 'group'
      ? conversation.title || t('groups', 'Groups')
      : partner?.name || 'Creator';

  const info = getChatStreakStatus(
    conversation.chatStreak,
    currentUser.id,
    partner?.id
  );
  const mood = getEffectiveChatPetMood(pet, info.status);
  const progress = getPetProgressSummary(pet.xp);

  const isActive = info.status === 'active';
  const isAtRisk = info.status === 'at_risk';
  const isExpired = info.status === 'expired';

  const headlineCount = isExpired ? info.lastCount : info.displayCount;

  const stageLabelMap = {
    kitten: t('pet_stage_kitten', 'Kitten'),
    curious: t('pet_stage_curious', 'Curious Kitty'),
    playful: t('pet_stage_playful', 'Playful Cat'),
    companion: t('pet_stage_companion', 'Wise Companion'),
    guardian: t('pet_stage_guardian', 'Royal Guardian'),
  };

  const accessoryLabelMap: Record<ChatPetAccessoryId, string> = {
    none: t('pet_acc_none', 'Classic'),
    blue_collar: t('pet_acc_blue_collar', 'Blue Collar'),
    star_tag: t('pet_acc_star_tag', 'Star Tag'),
    tiny_glasses: t('pet_acc_tiny_glasses', 'Glasses'),
    cozy_scarf: t('pet_acc_cozy_scarf', 'Cozy Scarf'),
    royal_crown: t('pet_acc_royal_crown', 'Crown'),
  };

  const moodLabelMap = {
    excited: t('pet_mood_excited', 'Excited'),
    happy: t('pet_mood_happy', 'Happy'),
    at_risk: t('pet_mood_at_risk', 'Needs a reply'),
    sleepy: t('pet_mood_sleepy', 'Sleepy'),
    cozy: t('pet_mood_cozy', 'Cozy'),
  };

  const statusTitle = isActive
    ? t('streak_active_today', 'Streak active today')
    : isAtRisk
    ? t('reply_within_hours', 'Reply within {hours}h to keep it going', {
        hours: info.hoursUntilReset,
      })
    : isExpired
    ? t('streak_ended', 'Streak ended')
    : t('start_chat_streak', 'Start a Chat Streak');

  const spanXp = Math.max(1, progress.nextLevelXp - progress.currentLevelFloorXp);

  const notifsEnabled = currentUser.chatStreakNotifs !== false;
  const badgesVisible = currentUser.showStreakBadges !== false;

  const handlePetTap = async () => {
    setTapBurst(true);
    if (tapBurstTimerRef.current) {
      clearTimeout(tapBurstTimerRef.current);
    }
    tapBurstTimerRef.current = setTimeout(() => {
      setTapBurst(false);
      tapBurstTimerRef.current = null;
    }, 1100);
    if (onPetInteract) {
      await onPetInteract({ conversationId: conversation.id, action: 'pet' });
    }
  };

  const handleSaveName = async () => {
    const clean = draftName.trim().slice(0, 24);
    if (!clean || !onPetInteract || isSaving) {
      setIsEditingName(false);
      return;
    }
    setIsSaving(true);
    try {
      await onPetInteract({
        conversationId: conversation.id,
        action: 'rename',
        name: clean,
      });
      setIsEditingName(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleEquip = async (accessoryId: ChatPetAccessoryId) => {
    if (!onPetInteract || isSaving) return;
    if (!pet.unlockedAccessories.includes(accessoryId)) return;
    if (pet.equippedAccessory === accessoryId) return;
    setIsSaving(true);
    try {
      await onPetInteract({
        conversationId: conversation.id,
        action: 'equip',
        accessoryId,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={t('shared_pet_and_streak', 'Shared Pet & Streak')}
    >
      <div className="p-4 pb-6 space-y-5" data-testid="chat-streak-detail-sheet">
        {/* Hero Shared Cat Pet + Friendship Streak */}
        <div className="p-5 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] flex flex-col items-center text-center">
          <button
            type="button"
            data-testid="pet-mascot-tap-btn"
            onClick={handlePetTap}
            aria-label={t('tap_to_pet', 'Tap to pet')}
            className="relative flex flex-col items-center justify-center rounded-2xl p-2 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] active:scale-[0.97] transition-transform cursor-pointer"
          >
            <EmberFlameSpriteSvg
              streakDays={headlineCount}
              status={isActive ? 'active' : isAtRisk ? 'at_risk' : 'inactive'}
              stage={progress.stage}
              mood={mood}
              accessory={pet.equippedAccessory}
              size={104}
              isReacting={tapBurst}
              showBaseBadge={headlineCount > 0}
            />
            <span className="mt-0.5 text-[11px] font-medium text-[#636366] dark:text-[#98989D] flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-[#0A84FF] shrink-0" />
              <span>{t('tap_to_pet', 'Tap to pet')}</span>
            </span>
          </button>

          {/* Pet Identity & Level */}
          <div className="mt-2 w-full">
            {isEditingName ? (
              <div className="flex items-center justify-center gap-2 max-w-[260px] mx-auto">
                <input
                  type="text"
                  value={draftName}
                  maxLength={24}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveName();
                    if (e.key === 'Escape') setIsEditingName(false);
                  }}
                  aria-label={t('pet_name_label', 'Pet name')}
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-white dark:bg-[#1C1C1E] text-[15px] text-black dark:text-white outline-none border border-[#0A84FF]/50"
                />
                <button
                  type="button"
                  disabled={isSaving || !draftName.trim()}
                  onClick={handleSaveName}
                  className="px-3.5 py-1.5 rounded-full bg-[#0A84FF] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-40"
                >
                  {t('save_label', 'Save')}
                </button>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5">
                <h3
                  data-testid="pet-name-heading"
                  className="text-[20px] font-bold text-black dark:text-white tracking-tight"
                >
                  {pet.name}
                </h3>
                {onPetInteract && (
                  <button
                    type="button"
                    data-testid="pet-rename-btn"
                    aria-label={t('pet_name_label', 'Pet name')}
                    onClick={() => {
                      setDraftName(pet.name);
                      setIsEditingName(true);
                    }}
                    className="p-1 text-[#636366] dark:text-[#98989D] hover:text-[#0A84FF] cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            <p className="text-[13px] font-medium text-[#636366] dark:text-[#98989D] mt-0.5">
              {t('pet_level_short', 'Lv. {level}', { level: progress.level })} ·{' '}
              {stageLabelMap[progress.stage]} · {moodLabelMap[mood]}
            </p>
          </div>

          {/* Concise XP Progress Bar */}
          <div className="w-full mt-3 space-y-1.5">
            <div className="flex items-center justify-between text-[12px] tabular-nums">
              <span className="font-medium text-[#0A84FF]">
                {progress.xp} XP
              </span>
              <span className="text-[#636366] dark:text-[#98989D]">
                {progress.xpIntoLevel}/{spanXp} XP
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-black/[0.08] dark:bg-white/[0.12] overflow-hidden">
              <div
                data-testid="pet-xp-progress-bar"
                className="h-full rounded-full bg-[#0A84FF] transition-[width] duration-300"
                style={{ width: `${Math.max(4, progress.progressPercent)}%` }}
              />
            </div>
          </div>

          {/* Friendship Streak Summary Row */}
          <div className="mt-4 pt-3.5 border-t border-black/[0.06] dark:border-white/[0.08] w-full flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0 text-start">
              <EnmmoeFlame
                status={
                  isActive ? 'active' : isAtRisk ? 'at_risk' : 'inactive'
                }
                size="md"
              />
              <div className="min-w-0">
                <div className="flex items-baseline gap-1.5 tabular-nums">
                  <span
                    data-testid="sheet-streak-count"
                    className="text-[22px] font-bold leading-none text-black dark:text-white"
                  >
                    {headlineCount}
                  </span>
                  <span className="text-[13px] font-medium text-[#636366] dark:text-[#98989D]">
                    {headlineCount === 1
                      ? t('day_singular', 'day')
                      : t('days_plural', 'days')}
                  </span>
                </div>
                <p
                  className={`text-[12px] font-medium mt-0.5 flex items-center gap-1 truncate ${
                    isActive
                      ? 'text-[#0A84FF]'
                      : isAtRisk
                      ? 'text-[#FF9500]'
                      : 'text-[#636366] dark:text-[#98989D]'
                  }`}
                >
                  {isAtRisk && <Clock className="w-3.5 h-3.5 text-[#FF9500] shrink-0" />}
                  <span className="truncate">{statusTitle}</span>
                </p>
              </div>
            </div>
            <div className="text-end shrink-0 tabular-nums">
              <p className="text-[11px] text-[#636366] dark:text-[#98989D]">
                {t('longest_streak', 'Longest streak')}
              </p>
              <p className="text-[15px] font-semibold text-black dark:text-white">
                {info.longestStreak}d
              </p>
            </div>
          </div>
        </div>

        {/* Today's Mutual Reply Checklist */}
        {conversation.type !== 'group' && (
          <div className="space-y-2">
            <p className="text-[13px] font-medium text-[#636366] dark:text-[#98989D] px-1">
              {t('todays_activity', "Today's activity")}
            </p>
            <div className="bg-[#F2F2F7] dark:bg-[#2C2C2E] rounded-2xl divide-y divide-black/[0.06] dark:divide-white/[0.08]">
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[15px] font-medium text-black dark:text-white">
                  {t('you_label', 'You')}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 text-[14px] font-medium ${
                    info.mySentToday ? 'text-[#0A84FF]' : 'text-[#636366] dark:text-[#98989D]'
                  }`}
                >
                  {info.mySentToday ? (
                    <>
                      <AppIcon icon={Check} size="sm" weight="emphasis" />
                      <span>{t('sent_today', 'Sent today')}</span>
                    </>
                  ) : (
                    <span>{t('waiting_label', 'Waiting')}</span>
                  )}
                </span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[15px] font-medium text-black dark:text-white truncate">
                  {partnerName}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 text-[14px] font-medium shrink-0 ${
                    info.partnerSentToday ? 'text-[#0A84FF]' : 'text-[#636366] dark:text-[#98989D]'
                  }`}
                >
                  {info.partnerSentToday ? (
                    <>
                      <AppIcon icon={Check} size="sm" weight="emphasis" />
                      <span>{t('replied_today', 'Replied today')}</span>
                    </>
                  ) : (
                    <span>{t('waiting_label', 'Waiting')}</span>
                  )}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Shared Rewards & Accessories */}
        <div className="space-y-2">
          <p className="text-[13px] font-medium text-[#636366] dark:text-[#98989D] px-1">
            {t('shared_accessories', 'Pet rewards & accessories')}
          </p>
          <div className="grid grid-cols-3 gap-2">
            {PET_ACCESSORY_DEFS.map((acc) => {
              const unlocked = pet.unlockedAccessories.includes(acc.id);
              const equipped = pet.equippedAccessory === acc.id;
              return (
                <button
                  key={acc.id}
                  type="button"
                  data-testid={`pet-acc-${acc.id}`}
                  disabled={!unlocked || isSaving}
                  onClick={() => handleEquip(acc.id)}
                  className={`p-2.5 rounded-2xl flex flex-col items-center gap-1 text-center transition-colors cursor-pointer disabled:cursor-default ${
                    equipped
                      ? 'bg-[#0A84FF]/14 ring-1.5 ring-[#0A84FF] text-[#0A84FF]'
                      : unlocked
                      ? 'bg-[#F2F2F7] dark:bg-[#2C2C2E] text-black dark:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.1]'
                      : 'bg-[#F2F2F7]/65 dark:bg-[#2C2C2E]/55 text-[#636366] dark:text-[#98989D] opacity-70'
                  }`}
                >
                  <EmberFlameSpriteSvg
                    status="active"
                    stage={progress.stage}
                    mood="cozy"
                    accessory={acc.id}
                    size={36}
                    compact
                  />
                  <span className="text-[12px] font-medium leading-tight truncate max-w-full">
                    {accessoryLabelMap[acc.id]}
                  </span>
                  {!unlocked && (
                    <span className="text-[10px] text-[#636366] dark:text-[#98989D] inline-flex items-center gap-0.5 tabular-nums">
                      <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                      <span>
                        {t('pet_unlock_level', 'Lv. {level}', {
                          level: acc.unlockLevel,
                        })}
                      </span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="text-[12px] text-[#636366] dark:text-[#98989D] px-1 leading-snug">
            {t(
              'pet_growth_rules',
              'Mutual messages, shared media, and daily streaks grow your shared cat together.'
            )}
          </p>
        </div>

        {/* Streak Preferences */}
        <div className="space-y-2">
          <p className="text-[13px] font-medium text-[#636366] dark:text-[#98989D] px-1">
            {t('streak_preferences', 'Streak preferences')}
          </p>
          <div className="bg-[#F2F2F7] dark:bg-[#2C2C2E] rounded-2xl divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            {onToggleChatStreakNotifs && (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Bell className="w-4 h-4 text-[#0A84FF] shrink-0" />
                  <span className="text-[15px] text-black dark:text-white truncate">
                    {t('chat_streak_alerts', 'Chat Streak Alerts')}
                  </span>
                </div>
                <Toggle
                  checked={notifsEnabled}
                  onChange={onToggleChatStreakNotifs}
                  ariaLabel={t('chat_streak_alerts', 'Chat Streak Alerts')}
                />
              </div>
            )}
            {onToggleShowStreakBadges && (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <EnmmoeFlame status="active" size="sm" />
                  <span className="text-[15px] text-black dark:text-white truncate">
                    {t('show_streak_badges', 'Show Streak Badges')}
                  </span>
                </div>
                <Toggle
                  checked={badgesVisible}
                  onChange={onToggleShowStreakBadges}
                  ariaLabel={t('show_streak_badges', 'Show Streak Badges')}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </BottomSheet>
  );
};
