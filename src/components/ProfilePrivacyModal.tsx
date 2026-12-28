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
      title={t('privacy_safety', 'Privacy & Controls')}
      bgClassName="bg-[#F2F2F7] dark:bg-black"
      headerBgClassName="bg-[#F2F2F7]/85 dark:bg-black/85 backdrop-blur-xl"
      footer={
        <Button variant="primary" size="lg" fullWidth onClick={handleSave}>
          {t('save_changes', 'Save Preferences')}
        </Button>
      }
    >
      <div className="p-4 space-y-5">
        {/* Who can subscribe */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-[13px] font-medium text-[#636366] dark:text-[#98989D] uppercase tracking-wider px-1">
            <UserCheck className="w-4 h-4 text-[#0A84FF] shrink-0" />
            <span>{t('who_can_subscribe', 'Who Can Subscribe to You')}</span>
          </div>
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
                    ? 'bg-white dark:bg-[#1C1C1E] text-black dark:text-white shadow-xs'
                    : 'text-[#636366] dark:text-[#98989D]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Who can message */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-[13px] font-medium text-[#636366] dark:text-[#98989D] uppercase tracking-wider px-1">
            <MessageCircle className="w-4 h-4 text-[#0A84FF] shrink-0" />
            <span>{t('who_can_message_you', 'Who Can Message You')}</span>
          </div>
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
                    : 'text-[#636366] dark:text-[#98989D]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Messaging Presence & Receipts */}
        <div className="space-y-2">
          <p className="text-[13px] font-medium text-[#636366] dark:text-[#98989D] uppercase tracking-wider px-1">
            Messaging Controls
          </p>
          <div className="bg-white dark:bg-[#1C1C1E] rounded-2xl divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
            <div className="p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Radio className="w-5 h-5 text-[#636366] dark:text-[#98989D] shrink-0 mt-0.5" />
                <div>
                  <p className="text-[15px] font-semibold">{t('show_activity_status', 'Show Activity Status')}</p>
                  <p className="text-[13px] text-[#636366] dark:text-[#98989D]">
                    Let people see when you&apos;re online in Messages.
                  </p>
                </div>
              </div>
              <Toggle checked={showActivityStatus} onChange={setShowActivityStatus} ariaLabel="Show activity status" />
            </div>

            <div className="p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <CheckCheck className="w-5 h-5 text-[#636366] dark:text-[#98989D] shrink-0 mt-0.5" />
                <div>
                  <p className="text-[15px] font-semibold">{t('read_receipts', 'Read Receipts')}</p>
                  <p className="text-[13px] text-[#636366] dark:text-[#98989D]">
                    Show Seen status when messages are read.
                  </p>
                </div>
              </div>
              <Toggle checked={readReceiptsEnabled} onChange={setReadReceiptsEnabled} ariaLabel={t('read_receipts', 'Read receipts')} />
            </div>

            <div className="p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <MessageCircle className="w-5 h-5 text-[#636366] dark:text-[#98989D] shrink-0 mt-0.5" />
                <div>
                  <p className="text-[15px] font-semibold">{t('typing_indicators', 'Typing Indicators')}</p>
                  <p className="text-[13px] text-[#636366] dark:text-[#98989D]">
                    Show when you&apos;re actively typing in a chat.
                  </p>
                </div>
              </div>
              <Toggle checked={typingIndicatorsEnabled} onChange={setTypingIndicatorsEnabled} ariaLabel={t('typing_indicators', 'Typing indicators')} />
            </div>
          </div>
        </div>

        {/* Stories Controls */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-[13px] font-medium text-[#636366] dark:text-[#98989D] uppercase tracking-wider px-1">
            <Sparkles className="w-4 h-4 text-[#0A84FF] shrink-0" />
            <span>{t('stories_controls', 'Stories Controls')}</span>
          </div>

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
                    : 'text-[#636366] dark:text-[#98989D]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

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
                    : 'text-[#636366] dark:text-[#98989D]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="bg-white dark:bg-[#1C1C1E] rounded-2xl p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Archive className="w-5 h-5 text-[#636366] dark:text-[#98989D] shrink-0 mt-0.5" />
              <div>
                <p className="text-[15px] font-semibold">{t('save_to_archive', 'Save Stories to Archive')}</p>
                <p className="text-[13px] text-[#636366] dark:text-[#98989D]">
                  Keep expired stories privately for Highlights.
                </p>
              </div>
            </div>
            <Toggle checked={saveStoriesToArchive} onChange={setSaveStoriesToArchive} ariaLabel="Save stories to archive" />
          </div>
        </div>

        {/* Reading Visibility Toggles */}
        <div className="space-y-2">
          <p className="text-[13px] font-medium text-[#636366] dark:text-[#98989D] uppercase tracking-wider px-1">
            Reading Visibility
          </p>

          <div className="bg-white dark:bg-[#1C1C1E] rounded-2xl divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
            <div className="p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <BookOpen className="w-5 h-5 text-[#636366] dark:text-[#98989D] shrink-0 mt-0.5" />
                <div>
                  <p className="text-[15px] font-semibold">{t('public_reading_activity', 'Public Reading Activity')}</p>
                  <p className="text-[13px] text-[#636366] dark:text-[#98989D]">
                    Show stories read & completed series.
                  </p>
                </div>
              </div>
              <Toggle checked={publicReading} onChange={setPublicReading} ariaLabel="Public reading activity" />
            </div>

            <div className="p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Eye className="w-5 h-5 text-[#636366] dark:text-[#98989D] shrink-0 mt-0.5" />
                <div>
                  <p className="text-[15px] font-semibold">{t('currently_reading', 'Currently Reading')}</p>
                  <p className="text-[13px] text-[#636366] dark:text-[#98989D]">
                    Display series currently in progress.
                  </p>
                </div>
              </div>
              <Toggle checked={showCurrentlyReading} onChange={setShowCurrentlyReading} ariaLabel="Show currently reading" />
            </div>

            <div className="p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Trophy className="w-5 h-5 text-[#636366] dark:text-[#98989D] shrink-0 mt-0.5" />
                <div>
                  <p className="text-[15px] font-semibold">{t('showcase_achievements', 'Showcase Achievements')}</p>
                  <p className="text-[13px] text-[#636366] dark:text-[#98989D]">
                    Show unlocked badges on your profile.
                  </p>
                </div>
              </div>
              <Toggle checked={showAchievements} onChange={setShowAchievements} ariaLabel="Showcase achievements" />
            </div>

            <div className="p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Footprints className="w-5 h-5 text-[#636366] dark:text-[#98989D] shrink-0 mt-0.5" />
                <div>
                  <p className="text-[15px] font-semibold">{t('profile_views_history', 'Profile Views History')}</p>
                  <p className="text-[13px] text-[#636366] dark:text-[#98989D]">
                    {t('profile_views_history_desc', 'See who viewed your profile and let others see when you viewed theirs.')}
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
