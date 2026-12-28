import React, { useState } from 'react';
import {
  Bell,
  CheckCheck,
  Heart,
  MessageCircle,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { SocialNotification } from '../types';
import { formatLocalizedTime, useLanguage } from '../utils/i18n';
import { EmojiText } from './AppleEmoji';
import {
  AppIcon,
  Avatar,
  EmptyState,
  FullScreenScreen,
  InsetGroupedSection,
  SegmentedControl,
} from './ui';

interface NotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: SocialNotification[];
  onMarkAllAsRead: () => void;
  onNotificationClick: (notif: SocialNotification) => void;
  onOpenUserProfile?: (user: {
    id: string;
    name: string;
    username: string;
    avatar: string;
  }) => void;
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  isOpen,
  onClose,
  notifications,
  onMarkAllAsRead,
  onNotificationClick,
  onOpenUserProfile,
}) => {
  const { t, language } = useLanguage();
  const [activeFilter, setActiveFilter] = useState<'all' | 'mentions'>('all');

  const filteredNotifs = notifications.filter((n) => {
    if (activeFilter === 'mentions') {
      return (
        n.type === 'comment' ||
        n.type === 'reply' ||
        n.type === 'mention' ||
        n.type === 'tag'
      );
    }
    return true;
  });

  const getNotifIcon = (type: SocialNotification['type']) => {
    switch (type) {
      case 'like':
      case 'reaction':
        return (
          <span className="w-5 h-5 rounded-full bg-[#FF2D55] text-white ring-[1.5px] ring-white dark:ring-[#1C1C1E] flex items-center justify-center">
            <AppIcon icon={Heart} size="xs" weight="emphasis" className="fill-current" />
          </span>
        );
      case 'comment':
      case 'reply':
        return (
          <span className="w-5 h-5 rounded-full bg-[#0A84FF] text-white ring-[1.5px] ring-white dark:ring-[#1C1C1E] flex items-center justify-center">
            <AppIcon icon={MessageCircle} size="xs" weight="emphasis" />
          </span>
        );
      case 'follow':
      case 'follow_request':
        return (
          <span className="w-5 h-5 rounded-full bg-[#5856D6] text-white ring-[1.5px] ring-white dark:ring-[#1C1C1E] flex items-center justify-center">
            <AppIcon icon={UserPlus} size="xs" weight="emphasis" />
          </span>
        );
      case 'achievement':
      case 'streak':
        return (
          <span className="w-5 h-5 rounded-full bg-[#FF9500] text-white ring-[1.5px] ring-white dark:ring-[#1C1C1E] flex items-center justify-center">
            <AppIcon icon={Sparkles} size="xs" weight="emphasis" />
          </span>
        );
      default:
        return (
          <span className="w-5 h-5 rounded-full bg-[#0A84FF] text-white ring-[1.5px] ring-white dark:ring-[#1C1C1E] flex items-center justify-center">
            <AppIcon icon={Bell} size="xs" weight="emphasis" />
          </span>
        );
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <FullScreenScreen
      isOpen={isOpen}
      onClose={onClose}
      leftAction="close"
      title={t('activity', 'Activity')}
      largeTitle={t('activity', 'Activity')}
      bgClassName="bg-[#F2F2F7] dark:bg-black"
      headerBgClassName="bg-[#F2F2F7]/85 dark:bg-black/85 backdrop-blur-xl"
      headerRight={
        <button
          type="button"
          onClick={onMarkAllAsRead}
          disabled={unreadCount === 0}
          className="min-h-[44px] text-[14px] font-medium text-[#0A84FF] disabled:text-[#636366] dark:text-[#98989D] disabled:opacity-55 inline-flex items-center gap-1 px-3.5 rounded-full cursor-pointer disabled:cursor-default ios-press"
        >
          <AppIcon icon={CheckCheck} size="sm" />
          <span>{t('read_all', 'Read all')}</span>
        </button>
      }
    >
      <div className="py-3 space-y-4">
        <div className="px-4">
          <SegmentedControl<'all' | 'mentions'>
            layoutId="notifications-filter-pill"
            value={activeFilter}
            onChange={setActiveFilter}
            ariaLabel={t('activity', 'Activity')}
            options={[
              { id: 'all', label: t('all_notifs', 'All') },
              { id: 'mentions', label: t('mentions_notifs', 'Mentions') },
            ]}
          />
        </div>

        {filteredNotifs.length === 0 ? (
          <div className="px-4">
            <EmptyState
              icon={<AppIcon icon={Bell} size="lg" />}
              title={t('no_notifications', 'No Notifications')}
              description={t(
                'no_notifications_desc',
                'Likes, comments, and new subscribers will appear here.'
              )}
            />
          </div>
        ) : (
          <InsetGroupedSection insetDivider="icon">
            {filteredNotifs.map((notif) => (
              <div
                key={notif.id}
                role="button"
                tabIndex={0}
                onClick={() => onNotificationClick(notif)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onNotificationClick(notif);
                  }
                }}
                className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors ios-press"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      if (
                        onOpenUserProfile &&
                        notif.actorId &&
                        notif.actorId !== 'system' &&
                        notif.type !== 'system'
                      ) {
                        e.stopPropagation();
                        onOpenUserProfile({
                          id: notif.actorId,
                          name: notif.actorName,
                          username:
                            notif.actorUsername ||
                            notif.actorName.toLowerCase().replace(/\s+/g, '_'),
                          avatar: notif.actorAvatar,
                        });
                      }
                    }}
                    aria-label={notif.actorName}
                    className="relative shrink-0 cursor-pointer min-w-[44px] min-h-[44px] flex items-center justify-center"
                  >
                    <Avatar src={notif.actorAvatar} name={notif.actorName} size="md" />
                    <span className="absolute bottom-0 -end-0.5 flex items-center justify-center">
                      {getNotifIcon(notif.type)}
                    </span>
                  </button>

                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] leading-snug">
                      {notif.actorId &&
                      notif.actorId !== 'system' &&
                      notif.type !== 'system' &&
                      onOpenUserProfile ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenUserProfile({
                              id: notif.actorId,
                              name: notif.actorName,
                              username:
                                notif.actorUsername ||
                                notif.actorName.toLowerCase().replace(/\s+/g, '_'),
                              avatar: notif.actorAvatar,
                            });
                          }}
                          className="font-semibold hover:underline cursor-pointer bg-transparent border-0 p-0 text-start inline"
                        >
                          {notif.actorName}
                        </button>
                      ) : (
                        <span className="font-semibold">{notif.actorName}</span>
                      )}{' '}
                      <span className="text-[#636366] dark:text-[#98989D]">
                        <EmojiText text={notif.text} emojiSize={14} />
                      </span>
                    </p>
                    <p className="text-[12px] text-[#636366] dark:text-[#98989D] mt-0.5 tabular-nums">
                      {formatLocalizedTime(notif.createdAt, language)}
                    </p>
                  </div>
                </div>

                {!notif.isRead && (
                  <span
                    role="status"
                    aria-label={t('unread_label', 'Unread')}
                    className="inline-flex items-center gap-1 shrink-0"
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-[#0A84FF]" />
                  </span>
                )}
              </div>
            ))}
          </InsetGroupedSection>
        )}
      </div>
    </FullScreenScreen>
  );
};
