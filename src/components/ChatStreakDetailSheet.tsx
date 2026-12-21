import React from 'react';
import { Bell, Check, Clock, Flame, Info } from 'lucide-react';
import { SocialConversation, User } from '../types';
import { getChatStreakStatus } from '../utils/streaks';
import { BottomSheet, Toggle } from './ui';
import { useLanguage } from '../utils/i18n';

interface ChatStreakDetailSheetProps {
  isOpen: boolean;
  onClose: () => void;
  conversation: SocialConversation | null;
  currentUser: User;
  onToggleChatStreakNotifs?: (enabled: boolean) => void;
  onToggleShowStreakBadges?: (enabled: boolean) => void;
}

export const ChatStreakDetailSheet: React.FC<ChatStreakDetailSheetProps> = ({
  isOpen,
  onClose,
  conversation,
  currentUser,
  onToggleChatStreakNotifs,
  onToggleShowStreakBadges,
}) => {
  const { t } = useLanguage();
  if (!conversation) return null;

  const partner = conversation.participants[0];
  const partnerName =
    conversation.type === 'group'
      ? conversation.title || 'Group Chat'
      : partner?.name || 'Creator';

  const info = getChatStreakStatus(
    conversation.chatStreak,
    currentUser.id,
    partner?.id
  );

  const isActive = info.status === 'active';
  const isAtRisk = info.status === 'at_risk';
  const isExpired = info.status === 'expired';

  const headlineCount = isExpired ? info.lastCount : info.displayCount;

  const statusTitle = isActive
    ? t('streak_active_today', 'Streak active today')
    : isAtRisk
    ? t('reply_within_hours', 'Reply within {hours}h to keep it going', { hours: info.hoursUntilReset })
    : isExpired
    ? t('streak_ended', 'Streak ended')
    : t('start_chat_streak', 'Start a Chat Streak');

  const statusSubtitle = isActive
    ? `Both you and ${partnerName.split(' ')[0]} exchanged a message today.`
    : isAtRisk
    ? `Both members need to send a message before midnight to extend your streak.`
    : isExpired
    ? `More than one calendar day passed without a mutual reply. Send a message together to start fresh.`
    : `Send a real message and get a reply on the same day to start your streak.`;

  const notifsEnabled = currentUser.chatStreakNotifs !== false;
  const badgesVisible = currentUser.showStreakBadges !== false;

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={t('chat_streak', 'Chat Streak')}
    >
      <div className="p-4 pb-6 space-y-5" data-testid="chat-streak-detail-sheet">
        {/* Hero Stat */}
        <div className="p-5 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] flex flex-col items-center text-center">
          <div
            className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-3 ${
              isActive
                ? 'bg-[#FF9500]/15 text-[#FF9500]'
                : isAtRisk
                ? 'bg-[#8E8E93]/18 text-[#8E8E93]'
                : 'bg-black/[0.06] dark:bg-white/[0.08] text-[#8E8E93]'
            }`}
          >
            <Flame
              className={`w-7 h-7 ${isActive ? 'fill-[#FF9500]/25' : ''}`}
              strokeWidth={2}
            />
          </div>

          <div className="flex items-baseline gap-1.5 tabular-nums">
            <span className="text-[36px] font-bold leading-none text-black dark:text-white">
              {headlineCount}
            </span>
            <span className="text-[16px] font-medium text-[#8E8E93]">
              {headlineCount === 1 ? 'day' : 'days'}
            </span>
          </div>

          <p
            className={`text-[15px] font-semibold mt-2 flex items-center justify-center gap-1.5 ${
              isActive
                ? 'text-[#0A84FF]'
                : isAtRisk
                ? 'text-black dark:text-white'
                : 'text-[#8E8E93]'
            }`}
          >
            {isAtRisk && <Clock className="w-4 h-4 text-[#8E8E93] shrink-0" />}
            <span>{statusTitle}</span>
          </p>

          <p className="text-[14px] text-[#8E8E93] mt-1 max-w-[300px] leading-snug">
            {statusSubtitle}
          </p>

          <div className="mt-4 pt-3 border-t border-black/[0.06] dark:border-white/[0.08] w-full flex items-center justify-between text-[14px]">
            <span className="text-[#8E8E93]">{t('longest_streak', 'Longest streak')}</span>
            <span className="font-semibold text-black dark:text-white tabular-nums">
              {info.longestStreak} {info.longestStreak === 1 ? 'day' : 'days'}
            </span>
          </div>
        </div>

        {/* Today's Mutual Reply Checklist */}
        {conversation.type !== 'group' && (
          <div className="space-y-2">
            <p className="text-[13px] font-medium text-[#8E8E93] px-1">
              Today&apos;s activity
            </p>
            <div className="bg-[#F2F2F7] dark:bg-[#2C2C2E] rounded-2xl divide-y divide-black/[0.06] dark:divide-white/[0.08]">
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <span className="text-[15px] font-medium text-black dark:text-white">
                  You
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 text-[14px] font-medium ${
                    info.mySentToday ? 'text-[#0A84FF]' : 'text-[#8E8E93]'
                  }`}
                >
                  {info.mySentToday ? (
                    <>
                      <Check className="w-4 h-4 stroke-[2.4]" />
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
                    info.partnerSentToday ? 'text-[#0A84FF]' : 'text-[#8E8E93]'
                  }`}
                >
                  {info.partnerSentToday ? (
                    <>
                      <Check className="w-4 h-4 stroke-[2.4]" />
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

        {/* Honest Policy & Restore Info */}
        <div className="p-3.5 rounded-2xl bg-[#F2F2F7] dark:bg-[#2C2C2E] flex items-start gap-2.5 text-[13px] text-[#8E8E93] leading-relaxed">
          <Info className="w-4 h-4 text-[#0A84FF] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p>
              Chat Streaks follow a calm mutual-reply rule: both people send at least one message on the same calendar day. Separate from your Reading Streak.
            </p>
            <p className="text-black/70 dark:text-white/70">
              Restore availability: Not yet enabled on the server. Missed streaks restart from Day 1 on your next mutual reply.
            </p>
          </div>
        </div>

        {/* Streak Preferences */}
        <div className="space-y-2">
          <p className="text-[13px] font-medium text-[#8E8E93] px-1">
            Streak preferences
          </p>
          <div className="bg-[#F2F2F7] dark:bg-[#2C2C2E] rounded-2xl divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            {onToggleChatStreakNotifs && (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Bell className="w-4 h-4 text-[#0A84FF] shrink-0" />
                  <span className="text-[15px] text-black dark:text-white truncate">
                    Chat Streak Alerts
                  </span>
                </div>
                <Toggle
                  checked={notifsEnabled}
                  onChange={onToggleChatStreakNotifs}
                  ariaLabel="Chat Streak Alerts"
                />
              </div>
            )}
            {onToggleShowStreakBadges && (
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Flame className="w-4 h-4 text-[#8E8E93] shrink-0" />
                  <span className="text-[15px] text-black dark:text-white truncate">
                    Show Streak Badges
                  </span>
                </div>
                <Toggle
                  checked={badgesVisible}
                  onChange={onToggleShowStreakBadges}
                  ariaLabel="Show Streak Badges"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </BottomSheet>
  );
};
