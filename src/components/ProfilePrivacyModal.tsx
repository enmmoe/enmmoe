import React, { useState, useEffect } from 'react';
import {
  Archive,
  BookOpen,
  CheckCheck,
  Eye,
  Footprints,
  MessageCircle,
  Radio,
  Sparkles,
  Trophy,
  UserCheck,
} from 'lucide-react';
import { StoryAudience, StoryReplyPermission, User } from '../types';
import { Button, FullScreenScreen, Toggle } from './ui';
import { useLanguage } from '../utils/i18n';

interface ProfilePrivacyModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User;
  onUpdatePrivacy: (settings: Partial<User>) => void;
}

export const ProfilePrivacyModal: React.FC<ProfilePrivacyModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onUpdatePrivacy,
}) => {
  const { t } = useLanguage();

  const [allowFollow, setAllowFollow] = useState<'everyone' | 'request_only'>(
    currentUser.allowFollowFrom || 'everyone'
  );
  const [allowMessages, setAllowMessages] = useState<'everyone' | 'following' | 'nobody'>(
    currentUser.allowMessagesFrom || 'everyone'
  );
  const [showActivityStatus, setShowActivityStatus] = useState<boolean>(
    currentUser.showActivityStatus !== false
  );
  const [readReceiptsEnabled, setReadReceiptsEnabled] = useState<boolean>(
    currentUser.readReceiptsEnabled !== false
  );
  const [typingIndicatorsEnabled, setTypingIndicatorsEnabled] = useState<boolean>(
    currentUser.typingIndicatorsEnabled !== false
  );
  const [storyDefaultAudience, setStoryDefaultAudience] = useState<StoryAudience>(
    currentUser.storyDefaultAudience || 'everyone'
  );
  const [storyReplyPermission, setStoryReplyPermission] = useState<StoryReplyPermission>(
    currentUser.storyReplyPermission || 'everyone'
  );
  const [saveStoriesToArchive, setSaveStoriesToArchive] = useState<boolean>(
    currentUser.saveStoriesToArchive !== false
  );
  const [publicReading, setPublicReading] = useState<boolean>(
    currentUser.isReadingActivityPublic !== false
  );
  const [showCurrentlyReading, setShowCurrentlyReading] = useState<boolean>(
    currentUser.isCurrentlyReadingVisible !== false
  );
  const [showAchievements, setShowAchievements] = useState<boolean>(
    currentUser.isAchievementsPublic !== false
  );
  const [profileViewsEnabled, setProfileViewsEnabled] = useState<boolean>(
    currentUser.profileViewsEnabled !== false
  );

  useEffect(() => {
    if (isOpen) {
      setAllowFollow(currentUser.allowFollowFrom || 'everyone');
      setAllowMessages(currentUser.allowMessagesFrom || 'everyone');
      setShowActivityStatus(currentUser.showActivityStatus !== false);
      setReadReceiptsEnabled(currentUser.readReceiptsEnabled !== false);
      setTypingIndicatorsEnabled(currentUser.typingIndicatorsEnabled !== false);
      setStoryDefaultAudience(currentUser.storyDefaultAudience || 'everyone');
      setStoryReplyPermission(currentUser.storyReplyPermission || 'everyone');
      setSaveStoriesToArchive(currentUser.saveStoriesToArchive !== false);
      setPublicReading(currentUser.isReadingActivityPublic !== false);
      setShowCurrentlyReading(currentUser.isCurrentlyReadingVisible !== false);
      setShowAchievements(currentUser.isAchievementsPublic !== false);
      setProfileViewsEnabled(currentUser.profileViewsEnabled !== false);
    }
  }, [isOpen, currentUser]);

  const handleSave = () => {
    onUpdatePrivacy({
      allowFollowFrom: allowFollow,
      allowMessagesFrom: allowMessages,
      showActivityStatus,
      readReceiptsEnabled,
      typingIndicatorsEnabled,
      storyDefaultAudience,
      storyReplyPermission,
      saveStoriesToArchive,
      isReadingActivityPublic: publicReading,
      isCurrentlyReadingVisible: showCurrentlyReading,
      isAchievementsPublic: showAchievements,
      profileViewsEnabled,
    });
    onClose();
  };

  return (
    <FullScreenScreen
      isOpen={isOpen}
      onClose={onClose}
      leftAction="back"
      headerAlign="start"
      hideHeaderBorder
      title={t('privacy_safety', 'Privacy & Controls')}
      bgClassName="bg-white dark:bg-[#000000]"
      headerBgClassName="bg-white/95 dark:bg-[#000000]/95 backdrop-blur-xl"
      footerClassName="border-t-[0.5px] border-black/[0.08] dark:border-white/[0.12] bg-white/95 dark:bg-[#000000]/95 backdrop-blur-xl"
      footer={
        <Button variant="primary" size="lg" fullWidth onClick={handleSave}>
          {t('save_changes', 'Save Preferences')}
        </Button>
      }
    >
      <div className="py-2 pb-6 space-y-6">
        {/* Who can subscribe */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-3.5 text-[12px] font-medium text-[#000000] dark:text-[#FFFFFF] uppercase tracking-wide px-4 text-start">
            <UserCheck className="w-6 h-6 text-[#000000] dark:text-[#FFFFFF] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{t('who_can_subscribe', 'Who Can Subscribe to You')}</span>
          </div>
          <div className="px-4">
            <div className="grid grid-cols-2 p-1 rounded-full bg-black/[0.06] dark:bg-[#1C1C1E] gap-1">
              {[
                { id: 'everyone', label: 'Everyone' },
                { id: 'request_only', label: 'Approval Only' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAllowFollow(opt.id as 'everyone' | 'request_only')}
                  className={`py-2 px-3 rounded-full text-[14px] font-semibold transition-all cursor-pointer ${
                    allowFollow === opt.id
                      ? 'bg-white dark:bg-[#2C2C2E] text-black dark:text-white shadow-xs'
                      : 'text-[#8E8E93] dark:text-[#98989D]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Who can message */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-3.5 text-[12px] font-medium text-[#000000] dark:text-[#FFFFFF] uppercase tracking-wide px-4 text-start">
            <MessageCircle className="w-6 h-6 text-[#000000] dark:text-[#FFFFFF] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{t('who_can_message_you', 'Who Can Message You')}</span>
          </div>
          <div className="px-4">
            <div className="grid grid-cols-3 p-1 rounded-full bg-black/[0.06] dark:bg-[#1C1C1E] gap-1">
              {[
                { id: 'everyone', label: 'Everyone' },
                { id: 'following', label: 'Subscribers' },
                { id: 'nobody', label: 'Nobody' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAllowMessages(opt.id as 'everyone' | 'following' | 'nobody')}
                  className={`py-2 px-2.5 rounded-full text-[14px] font-semibold transition-all cursor-pointer ${
                    allowMessages === opt.id
                      ? 'bg-white dark:bg-[#2C2C2E] text-black dark:text-white shadow-xs'
                      : 'text-[#8E8E93] dark:text-[#98989D]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Messaging Presence & Receipts */}
        <div>
          <p className="text-[12px] font-medium text-[#000000] dark:text-[#FFFFFF] uppercase tracking-wide px-4 mb-1 text-start">
            Messaging Controls
          </p>
          <div className="bg-white dark:bg-[#000000]">
            <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <Radio className="w-6 h-6 text-[#000000] dark:text-[#FFFFFF] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <div className="min-w-0 text-start">
                  <p className="text-[16px] font-normal text-[#000000] dark:text-[#FFFFFF] leading-snug">{t('show_activity_status', 'Show Activity Status')}</p>
                  <p className="text-[13px] text-[#8E8E93] dark:text-[#98989D] leading-snug">
                    Let people see when you&apos;re online in Messages
                  </p>
                </div>
              </div>
              <Toggle checked={showActivityStatus} onChange={setShowActivityStatus} ariaLabel="Show activity status" />
            </div>

            <div aria-hidden="true" className="h-[0.5px] bg-black/[0.06] dark:bg-white/[0.08] ms-[54px]" />

            <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <CheckCheck className="w-6 h-6 text-[#000000] dark:text-[#FFFFFF] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <div className="min-w-0 text-start">
                  <p className="text-[16px] font-normal text-[#000000] dark:text-[#FFFFFF] leading-snug">{t('read_receipts', 'Read Receipts')}</p>
                  <p className="text-[13px] text-[#8E8E93] dark:text-[#98989D] leading-snug">
                    Show Seen status when messages are read
                  </p>
                </div>
              </div>
              <Toggle checked={readReceiptsEnabled} onChange={setReadReceiptsEnabled} ariaLabel={t('read_receipts', 'Read receipts')} />
            </div>

            <div aria-hidden="true" className="h-[0.5px] bg-black/[0.06] dark:bg-white/[0.08] ms-[54px]" />

            <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <MessageCircle className="w-6 h-6 text-[#000000] dark:text-[#FFFFFF] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <div className="min-w-0 text-start">
                  <p className="text-[16px] font-normal text-[#000000] dark:text-[#FFFFFF] leading-snug">{t('typing_indicators', 'Typing Indicators')}</p>
                  <p className="text-[13px] text-[#8E8E93] dark:text-[#98989D] leading-snug">
                    Show when you&apos;re actively typing in a chat
                  </p>
                </div>
              </div>
              <Toggle checked={typingIndicatorsEnabled} onChange={setTypingIndicatorsEnabled} ariaLabel={t('typing_indicators', 'Typing indicators')} />
            </div>
          </div>
        </div>

        {/* Stories Controls */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-3.5 text-[12px] font-medium text-[#000000] dark:text-[#FFFFFF] uppercase tracking-wide px-4 text-start">
            <Sparkles className="w-6 h-6 text-[#000000] dark:text-[#FFFFFF] shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{t('stories_controls', 'Stories Controls')}</span>
          </div>

          <div className="px-4">
            <div className="grid grid-cols-3 p-1 rounded-full bg-black/[0.06] dark:bg-[#1C1C1E] gap-1">
              {[
                { id: 'everyone', label: 'Everyone' },
                { id: 'subscribers', label: 'Subscribers' },
                { id: 'close_friends', label: 'Close Friends' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStoryDefaultAudience(opt.id as StoryAudience)}
                  className={`py-2 px-2.5 rounded-full text-[13px] font-semibold transition-all cursor-pointer ${
                    storyDefaultAudience === opt.id
                      ? 'bg-white dark:bg-[#2C2C2E] text-black dark:text-white shadow-xs'
                      : 'text-[#8E8E93] dark:text-[#98989D]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="px-4">
            <div className="grid grid-cols-3 p-1 rounded-full bg-black/[0.06] dark:bg-[#1C1C1E] gap-1">
              {[
                { id: 'everyone', label: t('replies_all', 'Replies: All') },
                { id: 'subscribers', label: t('replies_subs', 'Replies: Subs') },
                { id: 'off', label: t('replies_off_short', 'Replies: Off') },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStoryReplyPermission(opt.id as StoryReplyPermission)}
                  className={`py-2 px-2.5 rounded-full text-[12px] font-semibold transition-all cursor-pointer ${
                    storyReplyPermission === opt.id
                      ? 'bg-white dark:bg-[#2C2C2E] text-black dark:text-white shadow-xs'
                      : 'text-[#8E8E93] dark:text-[#98989D]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-[#000000] min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <Archive className="w-6 h-6 text-[#000000] dark:text-[#FFFFFF] shrink-0" strokeWidth={1.8} aria-hidden="true" />
              <div className="min-w-0 text-start">
                <p className="text-[16px] font-normal text-[#000000] dark:text-[#FFFFFF] leading-snug">{t('save_to_archive', 'Save Stories to Archive')}</p>
                <p className="text-[13px] text-[#8E8E93] dark:text-[#98989D] leading-snug">
                  Keep expired stories privately for Highlights
                </p>
              </div>
            </div>
            <Toggle checked={saveStoriesToArchive} onChange={setSaveStoriesToArchive} ariaLabel="Save stories to archive" />
          </div>
        </div>

        {/* Reading Visibility Toggles */}
        <div>
          <p className="text-[12px] font-medium text-[#000000] dark:text-[#FFFFFF] uppercase tracking-wide px-4 mb-1 text-start">
            Reading Visibility
          </p>

          <div className="bg-white dark:bg-[#000000]">
            <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <BookOpen className="w-6 h-6 text-[#000000] dark:text-[#FFFFFF] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <div className="min-w-0 text-start">
                  <p className="text-[16px] font-normal text-[#000000] dark:text-[#FFFFFF] leading-snug">{t('public_reading_activity', 'Public Reading Activity')}</p>
                  <p className="text-[13px] text-[#8E8E93] dark:text-[#98989D] leading-snug">
                    Show stories read & completed series
                  </p>
                </div>
              </div>
              <Toggle checked={publicReading} onChange={setPublicReading} ariaLabel="Public reading activity" />
            </div>

            <div aria-hidden="true" className="h-[0.5px] bg-black/[0.06] dark:bg-white/[0.08] ms-[54px]" />

            <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <Eye className="w-6 h-6 text-[#000000] dark:text-[#FFFFFF] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <div className="min-w-0 text-start">
                  <p className="text-[16px] font-normal text-[#000000] dark:text-[#FFFFFF] leading-snug">{t('currently_reading', 'Currently Reading')}</p>
                  <p className="text-[13px] text-[#8E8E93] dark:text-[#98989D] leading-snug">
                    Display series currently in progress
                  </p>
                </div>
              </div>
              <Toggle checked={showCurrentlyReading} onChange={setShowCurrentlyReading} ariaLabel="Show currently reading" />
            </div>

            <div aria-hidden="true" className="h-[0.5px] bg-black/[0.06] dark:bg-white/[0.08] ms-[54px]" />

            <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <Trophy className="w-6 h-6 text-[#000000] dark:text-[#FFFFFF] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <div className="min-w-0 text-start">
                  <p className="text-[16px] font-normal text-[#000000] dark:text-[#FFFFFF] leading-snug">{t('showcase_achievements', 'Showcase Achievements')}</p>
                  <p className="text-[13px] text-[#8E8E93] dark:text-[#98989D] leading-snug">
                    Show unlocked badges on your profile
                  </p>
                </div>
              </div>
              <Toggle checked={showAchievements} onChange={setShowAchievements} ariaLabel="Showcase achievements" />
            </div>

            <div aria-hidden="true" className="h-[0.5px] bg-black/[0.06] dark:bg-white/[0.08] ms-[54px]" />

            <div className="min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <Footprints className="w-6 h-6 text-[#000000] dark:text-[#FFFFFF] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                <div className="min-w-0 text-start">
                  <p className="text-[16px] font-normal text-[#000000] dark:text-[#FFFFFF] leading-snug">{t('profile_views_history', 'Profile Views History')}</p>
                  <p className="text-[13px] text-[#8E8E93] dark:text-[#98989D] leading-snug">
                    {t('profile_views_history_desc', 'See who viewed your profile and let others see when you viewed theirs')}
                  </p>
                </div>
              </div>
              <Toggle
                checked={profileViewsEnabled}
                onChange={setProfileViewsEnabled}
                ariaLabel={t('profile_views_history', 'Profile Views History')}
              />
            </div>
          </div>
        </div>
      </div>
    </FullScreenScreen>
  );
};
