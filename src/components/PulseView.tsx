import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import {
  Bookmark,
  ExternalLink,
  Gamepad2,
  Heart,
  MessageCircle,
  Repeat2,
  Search,
  SquarePen,
} from 'lucide-react';
import { ReactionType, SocialPost, Story, User } from '../types';
import { formatLocalizedTime, useLanguage } from '../utils/i18n';
import { IOS_SPRING_SNAP, getEffectiveTransition } from '../utils/motion';
import { triggerHaptic } from '../utils/telegram';
import { EmojiText } from './AppleEmoji';
import { EnmmoeLogo } from './EnmmoeLogo';
import {
  AppIcon,
  Avatar,
  SmartImage,
  VerifiedBadge,
  useNearestScrollScrolled,
} from './ui';
import { StoriesBar } from './StoriesBar';
import { StoryAuthorGroup } from '../utils/storyMedia';

export interface PulseViewProps {
  currentUser: User;
  stories: Story[];
  posts: SocialPost[];
  onUpdateUser: (updatedFields: Partial<User>) => void;
  onPublishStory?: (storyData: Partial<Story>) => void;
  onPublishPost?: (postData: Partial<SocialPost>) => void;
  onOpenStory?: (storyIndex: number) => void;
  onOpenAuthorStory?: (authorId: string, group?: StoryAuthorGroup) => void;
  onOpenCreate?: () => void;
  onOpenCreateStory?: () => void;
  onOpenNotifications?: () => void;
  onOpenSearch?: () => void;
  onOpenGame?: () => void;
  unreadNotificationsCount?: number;
  onReactPost?: (postId: string, reaction: ReactionType) => void;
  onOpenComments?: (postId: string) => void;
  onToggleSave?: (postId: string) => void;
  onToggleRepost?: (postId: string) => void;
  onVotePoll?: (postId: string, optionId: string) => void;
  onOpenUserProfile?: (user: {
    id: string;
    name: string;
    username: string;
    avatar: string;
    isVerified?: boolean;
  }) => void;
}

export const PulseView: React.FC<PulseViewProps> = React.memo(({
  currentUser,
  stories,
  posts,
  onOpenStory,
  onOpenAuthorStory,
  onOpenCreate,
  onOpenCreateStory,
  onOpenNotifications,
  onOpenSearch,
  onOpenGame,
  unreadNotificationsCount = 0,
  onReactPost,
  onOpenComments,
  onToggleSave,
  onToggleRepost,
  onVotePoll,
  onOpenUserProfile,
}) => {
  const { language, t } = useLanguage();

  const rootRef = useRef<HTMLDivElement>(null);
  const isScrolled = useNearestScrollScrolled(rootRef, 10);

  // X/TikTok-style feed control
  const [feedScope, setFeedScope] = useState<'for_you' | 'following'>('for_you');

  const [heartPopPostId, setHeartPopPostId] = useState<string | null>(null);
  const lastPostTapRef = useRef<{ postId: string; ts: number; x: number; y: number } | null>(null);
  const heartPopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (heartPopTimerRef.current) clearTimeout(heartPopTimerRef.current);
    };
  }, []);

  const handleFeedPostTap = (e: React.MouseEvent<HTMLElement>, postId: string) => {
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('button, a, input, textarea, select, audio, video')) return;

    const now = Date.now();
    const prev = lastPostTapRef.current;
    if (
      prev &&
      prev.postId === postId &&
      now - prev.ts <= 280 &&
      Math.hypot(e.clientX - prev.x, e.clientY - prev.y) <= 24
    ) {
      lastPostTapRef.current = null;
      triggerHaptic('light');
      onReactPost?.(postId, 'love');
      setHeartPopPostId(postId);
      if (heartPopTimerRef.current) clearTimeout(heartPopTimerRef.current);
      heartPopTimerRef.current = setTimeout(() => setHeartPopPostId(null), 650);
    } else {
      lastPostTapRef.current = { postId, ts: now, x: e.clientX, y: e.clientY };
    }
  };

  const formatRelativeTime = (ts: number) => formatLocalizedTime(ts, language);

  return (
    <div
      ref={rootRef}
      id="enmmoe-pulse-view"
      className="w-full bg-white dark:bg-black text-black dark:text-white pb-12 select-none"
    >
      {/* Shared Frosted App Header (Left enmmoe Logo — Right Search & Notifications) */}
      <header
        id="enmmoe-plus-top-bar"
        className={`sticky top-0 z-30 pt-safe transition-colors duration-200 ${
          isScrolled
            ? 'bg-white/80 dark:bg-[#1C1C1E]/80 backdrop-blur-xl border-b-[0.5px] border-black/[0.12] dark:border-white/[0.14]'
            : 'bg-white/80 dark:bg-black/80 backdrop-blur-xl border-b-[0.5px] border-transparent'
        }`}
      >
        <div className="h-[48px] px-4 flex items-center justify-between gap-3">
          {/* Far Left: Official Logo (Identical to Home / enmmoe+) */}
          <h1
            aria-label="enmmoe"
            className="shrink-0 flex items-center select-none pointer-events-none"
          >
            <EnmmoeLogo
              height={29}
              className="h-[27px] sm:h-[30px] w-auto"
              ariaLabel="enmmoe"
            />
          </h1>

          {/* Far Right: Compose, Game, Search Entry & Notifications Heart */}
          <div className="flex items-center justify-end gap-0.5 shrink-0 -me-2.5">
            {onOpenCreate && (
              <button
                id="pulse-create-btn"
                type="button"
                onClick={onOpenCreate}
                aria-label={t('create_post', 'Create Post')}
                title={t('create_post', 'Create Post')}
                className="w-[44px] h-[44px] rounded-full flex items-center justify-center text-black dark:text-white bg-transparent border-0 p-0 cursor-pointer active:opacity-50 transition-opacity focus-visible:outline-none"
              >
                <AppIcon icon={SquarePen} size="lg" weight="regular" />
              </button>
            )}

            {onOpenGame && (
              <button
                id="enmmoe-plus-game-btn"
                type="button"
                onClick={onOpenGame}
                aria-label={t('nav_game', 'Play Game')}
                title={t('nav_game', 'Play Game')}
                className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-black dark:text-white bg-transparent border-0 p-0 cursor-pointer active:opacity-50 transition-opacity focus-visible:outline-none"
              >
                <AppIcon icon={Gamepad2} size="lg" />
              </button>
            )}

            <button
              id="enmmoe-plus-search-btn"
              type="button"
              onClick={onOpenSearch}
              aria-label={t('search', 'Search')}
              title={t('search', 'Search')}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center text-black dark:text-white bg-transparent border-0 p-0 cursor-pointer active:opacity-50 transition-opacity focus-visible:outline-none"
            >
              <AppIcon icon={Search} size="lg" />
            </button>

            <button
              id="enmmoe-plus-activity-btn"
              type="button"
              onClick={onOpenNotifications}
              aria-label={t('notifications_title', 'Activity & Notifications')}
              className="relative min-w-[44px] min-h-[44px] flex items-center justify-center text-black dark:text-white bg-transparent border-0 p-0 cursor-pointer active:opacity-50 transition-opacity focus-visible:outline-none"
            >
              <AppIcon icon={Heart} size="lg" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute top-1.5 end-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#FF3B30] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-2xl mx-auto">
        {/* 1. Stories Row (Moved from Home, full story creation/view/privacy preserved) */}
        <StoriesBar
          currentUser={currentUser}
          stories={stories}
          onOpenAuthorStory={(authorId, group) => {
            if (onOpenAuthorStory) {
              onOpenAuthorStory(authorId, group);
            } else if (onOpenStory && group.stories[0]) {
              const idx = stories.findIndex((s) => s.id === group.stories[0].id);
              if (idx >= 0) onOpenStory(idx);
            }
          }}
          onOpenCreateStory={() => {
            if (onOpenCreateStory) onOpenCreateStory();
            else if (onOpenCreate) onOpenCreate();
          }}
          className="pt-0.5 pb-1.5"
        />

        {/* 2. Borderless Minimalist For You / Subscribed Feed Switcher */}
        <div
          role="tablist"
          aria-label={t('feed_view', 'Feed view')}
          className="px-4 flex items-center justify-center gap-8 border-b-[0.5px] border-black/[0.08] dark:border-white/[0.12]"
        >
          {(
            [
              {
                id: 'for_you' as const,
                label: t('feed_for_you', 'For You'),
                buttonId: 'pulse-feed-tab-for_you',
              },
              {
                id: 'following' as const,
                label: t('following', 'Subscribed'),
                buttonId: 'pulse-feed-tab-following',
              },
            ] as const
          ).map((tab) => {
            const isActive = feedScope === tab.id;
            return (
              <button
                key={tab.id}
                id={tab.buttonId}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setFeedScope(tab.id)}
                className="relative min-h-[40px] px-2 flex items-center justify-center bg-transparent border-0 cursor-pointer active:opacity-70 transition-opacity focus-visible:outline-none"
              >
                <span
                  className={`text-[15px] tracking-tight whitespace-nowrap transition-colors ${
                    isActive
                      ? 'font-semibold text-[#000000] dark:text-[#FFFFFF]'
                      : 'font-medium text-[#636366] dark:text-[#98989D]'
                  }`}
                >
                  {tab.label}
                </span>
                {isActive && (
                  <motion.span
                    layoutId="pulse-feed-scope"
                    transition={getEffectiveTransition(IOS_SPRING_SNAP)}
                    aria-hidden="true"
                    className="absolute bottom-0 inset-x-0 mx-auto w-6 h-[2px] rounded-full bg-[#0A84FF]"
                  />
                )}
              </button>
            );
          })}
        </div>

        <section aria-label={t('enmmoe_plus_feed', 'enmmoe+ Feed')} className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
          {(() => {
            const followingSet = new Set(currentUser.followingIds || []);
            const visiblePosts =
              feedScope === 'following'
                ? posts.filter(
                    (p) => p.authorId === currentUser.id || followingSet.has(p.authorId)
                  )
                : posts;

            if (visiblePosts.length === 0) {
              return (
                <div className="px-6 py-12 text-center space-y-2">
                  <p className="text-[16px] font-semibold text-black dark:text-white">
                    {t('no_following_posts_title', 'No posts from people you follow yet')}
                  </p>
                  <p className="text-[14px] text-[#636366] dark:text-[#98989D]">
                    {t(
                      'no_following_posts_desc',
                      'Switch to For You or subscribe to creators in Search to fill your feed.'
                    )}
                  </p>
                </div>
              );
            }

            return visiblePosts.map((post) => {
              const isLiked = Boolean(post.userReaction);
              const mediaList = post.mediaUrls || [];
              return (
                <article
                  key={post.id}
                  onClick={(e) => handleFeedPostTap(e, post.id)}
                  className="relative px-4 py-4 flex items-start gap-3"
                >
                {heartPopPostId === post.id && (
                  <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                    <AppIcon
                      icon={Heart}
                      size={48}
                      active
                      filledWhenActive
                      className="text-[#FF3B30] drop-shadow-sm animate-ios-heart-pop"
                    />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() =>
                    onOpenUserProfile?.({
                      id: post.authorId,
                      name: post.authorName,
                      username: post.authorUsername,
                      avatar: post.authorAvatar,
                      isVerified: post.authorVerified,
                    })
                  }
                  aria-label={post.authorName}
                  className="shrink-0 cursor-pointer ios-press"
                >
                  <Avatar src={post.authorAvatar} name={post.authorName} size="sm" />
                </button>

                <div className="flex-1 min-w-0 space-y-2.5">
                  {/* Author Header Line */}
                  <button
                    type="button"
                    onClick={() =>
                      onOpenUserProfile?.({
                        id: post.authorId,
                        name: post.authorName,
                        username: post.authorUsername,
                        avatar: post.authorAvatar,
                        isVerified: post.authorVerified,
                      })
                    }
                    className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-start cursor-pointer"
                  >
                    <span className="text-[15px] font-semibold text-black dark:text-white truncate">
                      {post.authorName}
                    </span>
                    {post.authorVerified && <VerifiedBadge size={14} />}
                    <span className="text-[14px] text-[#636366] dark:text-[#98989D] truncate">
                      @{post.authorUsername}
                    </span>
                    <span className="text-[14px] text-[#636366] dark:text-[#98989D]">
                      · {formatRelativeTime(post.createdAt)}
                    </span>
                    {post.location && (
                      <span className="text-[13px] text-[#636366] dark:text-[#98989D] truncate">
                        · {post.location}
                      </span>
                    )}
                  </button>

                  {/* Text Content */}
                  {post.content && (
                    <p className="text-[15px] leading-[1.45] text-black dark:text-white break-words">
                      <EmojiText text={post.content} />
                    </p>
                  )}

                  {/* Photo / Game Capture Media */}
                  {mediaList.length > 0 && (
                    <div
                      className={`grid gap-1.5 ${
                        mediaList.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
                      }`}
                    >
                      {mediaList.slice(0, 2).map((url, mIdx) => (
                        <div
                          key={mIdx}
                          className="rounded-2xl overflow-hidden bg-[#F2F2F7] dark:bg-[#1C1C1E]"
                        >
                          <SmartImage
                            src={url}
                            alt={post.authorName}
                            aspectClassName={
                              mediaList.length > 1 ? 'aspect-square w-full' : 'aspect-[16/10] w-full'
                            }
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Link Preview */}
                  {post.linkPreview && (
                    <a
                      href={post.linkPreview.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block rounded-2xl overflow-hidden bg-[#F2F2F7] dark:bg-[#1C1C1E] transition-opacity hover:opacity-90"
                    >
                      {post.linkPreview.image && (
                        <SmartImage
                          src={post.linkPreview.image}
                          alt={post.linkPreview.title}
                          aspectClassName="aspect-[16/9] w-full"
                        />
                      )}
                      <div className="p-3 space-y-0.5">
                        <p className="text-[12px] text-[#636366] dark:text-[#98989D] flex items-center gap-1">
                          <span>{post.linkPreview.siteName || 'enmmoe'}</span>
                          <AppIcon icon={ExternalLink} size={12} />
                        </p>
                        <p className="text-[15px] font-semibold text-black dark:text-white line-clamp-1">
                          {post.linkPreview.title}
                        </p>
                        {post.linkPreview.description && (
                          <p className="text-[13px] text-[#636366] dark:text-[#98989D] line-clamp-2">
                            {post.linkPreview.description}
                          </p>
                        )}
                      </div>
                    </a>
                  )}

                  {/* Poll */}
                  {post.poll && (
                    <div className="space-y-2 pt-0.5">
                      <p className="text-[14px] font-semibold">{post.poll.question}</p>
                      <div className="space-y-1.5">
                        {post.poll.options.map((opt) => {
                          const voted = post.poll?.userVotedOptionId === opt.id;
                          const pct = post.poll?.totalVotes
                            ? Math.round((opt.votes / post.poll.totalVotes) * 100)
                            : 0;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => onVotePoll?.(post.id, opt.id)}
                              className={`w-full px-4 py-2.5 rounded-full text-[14px] font-medium flex items-center justify-between cursor-pointer ios-press ${
                                voted
                                  ? 'bg-[#0A84FF]/12 text-[#0A84FF] font-semibold'
                                  : 'bg-[#F2F2F7] dark:bg-[#1C1C1E] text-black dark:text-white'
                              }`}
                            >
                              <span className="truncate">{opt.text}</span>
                              <span className="tabular-nums text-[#636366] dark:text-[#98989D] ms-2">{pct}%</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Post Action Row */}
                  <div className="flex items-center justify-between pt-1 -ms-1.5">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onReactPost?.(post.id, 'love')}
                        aria-label={t('like_post', 'Like post')}
                        className={`min-h-[44px] px-2 inline-flex items-center gap-1.5 text-[13px] font-medium cursor-pointer ios-press ${
                          isLiked ? 'text-[#0A84FF]' : 'text-[#636366] dark:text-[#98989D]'
                        }`}
                      >
                        <AppIcon
                          icon={Heart}
                          size={18}
                          active={isLiked}
                          filledWhenActive={isLiked}
                          className={isLiked ? 'text-[#FF3B30]' : ''}
                        />
                        <span className="tabular-nums">{post.likesCount}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenComments?.(post.id)}
                        aria-label={t('comments', 'Comments')}
                        className="min-h-[44px] px-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white cursor-pointer ios-press"
                      >
                        <AppIcon icon={MessageCircle} size={18} />
                        <span className="tabular-nums">{post.commentsCount}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleRepost?.(post.id)}
                        aria-label={post.isReposted ? t('remove_repost', 'Remove repost') : t('repost', 'Repost')}
                        className={`min-h-[44px] px-2 inline-flex items-center gap-1.5 text-[13px] font-medium cursor-pointer ios-press ${
                          post.isReposted ? 'text-[#0A84FF]' : 'text-[#636366] dark:text-[#98989D]'
                        }`}
                      >
                        <AppIcon icon={Repeat2} size={18} active={post.isReposted} />
                        <span className="tabular-nums">{post.sharesCount}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleSave?.(post.id)}
                      aria-label={post.isSaved ? t('remove_bookmark', 'Remove bookmark') : t('save_post', 'Save post')}
                      className={`min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer ios-press ${
                        post.isSaved ? 'text-[#0A84FF]' : 'text-[#636366] dark:text-[#98989D]'
                      }`}
                    >
                      <AppIcon
                        icon={Bookmark}
                        size={18}
                        active={Boolean(post.isSaved)}
                        filledWhenActive={Boolean(post.isSaved)}
                      />
                    </button>
                  </div>
                </div>
              </article>
            );
          });
          })()}
        </section>
      </div>
    </div>
  );
});
