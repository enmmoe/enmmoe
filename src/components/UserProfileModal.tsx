import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ReactionType, SocialPost, User } from '../types';
import { CURRENT_USER } from '../data/socialMockData';
import { ProfileView } from './ProfileView';
import { EdgeSwipeBack } from './ui';
import { useLanguage } from '../utils/i18n';
import { IOS_TRANSITION_ROUTE, getRoutePushExit, getRoutePushInitial } from '../utils/motion';

export interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: (Partial<User> & { id: string; name: string; username: string; avatar: string; isVerified?: boolean }) | null;
  currentUser?: User;
  creators?: User[];
  posts?: SocialPost[];
  isMyProfile?: boolean;
  isFollowing?: boolean;
  onToggleFollow?: (userId: string) => void;
  onSendMessage?: (userId: string) => void;
  onReactPost?: (postId: string, reaction: ReactionType) => void;
  onOpenComments?: (postId: string) => void;
  onToggleSave?: (postId: string) => void;
  onToggleRepost?: (postId: string) => void;
  onVotePoll?: (postId: string, optionId: string) => void;
  onOpenEditProfile?: () => void;
  onOpenBadgeInfo?: () => void;
  onOpenStoryReader?: (storyId: string, initialEpisodeNumber?: number) => void;
  onOpenUserProfile?: (user: {
    id: string;
    name: string;
    username: string;
    avatar: string;
    isVerified?: boolean;
  }) => void;
  subscribedWebtoons?: Record<string, boolean>;
  onToggleSubscribe?: (webtoonId: string) => void;
  likedWebtoons?: Record<string, boolean>;
  onToggleLikeWebtoon?: (webtoonId: string) => void;
  onUpdateUser?: (updatedFields: Partial<User>) => void;
  onToggleBlockUser?: (targetUserId: string, block: boolean) => void;
  onOpenReportModal?: (targetId: string) => void;
  onReportAccount?: (targetUserId: string, reason: string) => void;
  isLight?: boolean;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  isOpen,
  onClose,
  user,
  currentUser,
  creators,
  posts,
  isFollowing = false,
  onToggleFollow,
  onSendMessage,
  onReactPost,
  onOpenComments,
  onToggleSave,
  onToggleRepost,
  onVotePoll,
  onOpenEditProfile,
  onOpenStoryReader,
  onOpenUserProfile,
  subscribedWebtoons,
  onToggleSubscribe,
  likedWebtoons,
  onToggleLikeWebtoon,
  onUpdateUser,
  onToggleBlockUser,
  onOpenReportModal,
  onReportAccount,
}) => {
  const { isRtl } = useLanguage();
  const effectiveCurrentUser: User = currentUser || CURRENT_USER;

  return (
    <AnimatePresence>
      {isOpen && user && (
        <motion.div
          key="user-profile-screen"
          initial={getRoutePushInitial(isRtl)}
          animate={{ x: 0, opacity: 1 }}
          exit={getRoutePushExit(isRtl)}
          transition={IOS_TRANSITION_ROUTE}
          className="fixed inset-0 z-50 overflow-y-auto overflow-x-hidden bg-white dark:bg-black text-black dark:text-white"
        >
          <EdgeSwipeBack onBack={onClose}>
            <div className="max-w-3xl mx-auto min-h-full">
              <ProfileView
                currentUser={effectiveCurrentUser}
                creators={creators}
                profileUser={user}
                posts={posts}
                isFollowing={isFollowing}
                showBackButton={true}
                onBack={onClose}
                onToggleFollow={onToggleFollow}
                onSendMessage={onSendMessage}
                onReactPost={onReactPost}
                onOpenComments={onOpenComments}
                onToggleSave={onToggleSave}
                onToggleRepost={onToggleRepost}
                onVotePoll={onVotePoll}
                onOpenEditProfile={onOpenEditProfile}
                onOpenBook={onOpenStoryReader}
                onOpenUserProfile={onOpenUserProfile}
                subscribedWebtoons={subscribedWebtoons}
                onToggleSubscribe={onToggleSubscribe}
                likedWebtoons={likedWebtoons}
                onToggleLikeWebtoon={onToggleLikeWebtoon}
                onUpdateUser={onUpdateUser}
                onToggleBlockUser={onToggleBlockUser}
                onOpenReportModal={onOpenReportModal}
                onReportAccount={onReportAccount}
              />
            </div>
          </EdgeSwipeBack>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export const UserProfileScreen = UserProfileModal;
export type UserProfileScreenProps = UserProfileModalProps;
