import React, { useState, useEffect, useRef } from 'react';
import {
  Bookmark,
  ExternalLink,
  Gamepad2,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  Plus,
  Repeat2,
  Search,
  X,
} from 'lucide-react';
import { ReactionType, SocialPost, Story, User } from '../types';
import { useCachedCatalogSnapshot } from '../utils/useWebtoonCatalog';
import { formatLocalizedTime, useLanguage } from '../utils/i18n';
import { triggerHaptic } from '../utils/telegram';
import { EmojiText } from './AppleEmoji';
import { EnmmoeLogo } from './EnmmoeLogo';
import {
  AppIcon,
  Avatar,
  SegmentedControl,
  SmartImage,
  VerifiedBadge,
  useNearestScrollScrolled,
  useToast,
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
  onPublishPost,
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
  const { showToast } = useToast();
  const cachedCatalog = useCachedCatalogSnapshot();

  const rootRef = useRef<HTMLDivElement>(null);
  const isScrolled = useNearestScrollScrolled(rootRef, 10);

  // X/TikTok-style feed control
  const [feedScope, setFeedScope] = useState<'for_you' | 'following'>('for_you');

  // X-style inline post composer state
  const [composerText, setComposerText] = useState('');
  const [composerMediaUrl, setComposerMediaUrl] = useState('');
  const [showMediaTray, setShowMediaTray] = useState<'none' | 'artwork'>('none');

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

  const handlePublishInlinePost = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = composerText.trim();
    if (!trimmed && !composerMediaUrl) return;
    onPublishPost?.({
      content: trimmed,
      mediaType: composerMediaUrl ? 'photo' : 'text',
      mediaUrls: composerMediaUrl ? [composerMediaUrl] : [],
      tags: ['enmmoe'],
    });
    setComposerText('');
    setComposerMediaUrl('');
    setShowMediaTray('none');
    showToast(t('status_updated', 'Posted to enmmoe+'), { type: 'success', durationMs: 1800 });
  };

  const formatRelativeTime = (ts: number) => formatLocalizedTime(ts, language);

  const quickArtworkPool = cachedCatalog
    .map((s) => s.coverUrl)
    .filter((u) => typeof u === 'string' && u.trim().length > 0)
    .slice(0, 6);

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

          {/* Far Right: Game, Search Entry & Notifications Heart */}
          <div className="flex items-center justify-end gap-0.5 shrink-0 -me-2.5">
            {onOpenGame && (
              <button
                id="enmmoe-plus-game-btn"
                type="button"
                onClick={onOpenGame}
                aria-label={t('nav_game', 'Play Game')}
                title={t('nav_game', 'Play Game')}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-black dark:text-white bg-transparent border-0 p-0 cursor-pointer active:opacity-50 transition-opacity focus-visible:outline-none"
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
          className="pt-0.5 pb-2"
        />

        {/* 2. X-Style Text & Media Post Composer */}
        <form
          id="enmmoe-plus-composer"
          onSubmit={handlePublishInlinePost}
          className="px-4 py-3.5 border-t-[0.5px] border-b-[0.5px] border-black/[0.08] dark:border-white/[0.12]"
        >
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => onOpenUserProfile?.(currentUser)}
              aria-label={currentUser.name}
              className="shrink-0 cursor-pointer ios-press bg-transparent border-0 p-0"
            >
              <Avatar src={currentUser.avatar} name={currentUser.name} size="sm" />
            </button>

            <div className="flex-1 min-w-0">
              <textarea
                id="enmmoe-plus-composer-input"
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                placeholder={t('whats_on_your_mind', "What's happening?")}
                rows={2}
                className="w-full bg-transparent border-0 text-[16px] leading-snug text-black dark:text-white placeholder:text-[#636366] dark:placeholder:text-[#98989D] resize-none outline-none select-text"
              />

              {composerMediaUrl && (
                <div className="relative mt-2 mb-3 rounded-2xl overflow-hidden bg-[#F2F2F7] dark:bg-[#1C1C1E] max-h-64">
                  <img
                    src={composerMediaUrl}
                    alt="Attachment preview"
                    loading="lazy"
                    decoding="async"
                    className="w-full max-h-64 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setComposerMediaUrl('')}
                    aria-label={t('remove_image', 'Remove image')}
                    className="absolute top-1.5 end-1.5 min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
                  >
                    <span className="w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center">
                      <AppIcon icon={X} size="sm" />
                    </span>
                  </button>
                </div>
              )}

              {showMediaTray === 'artwork' && quickArtworkPool.length > 0 && (
                <div
                  style={{ touchAction: 'pan-x pan-y', overscrollBehaviorX: 'contain' }}
                  className="flex items-center gap-2 overflow-x-auto no-scrollbar py-2"
                >
                  {quickArtworkPool.map((url, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setComposerMediaUrl(url);
                        setShowMediaTray('none');
                      }}
                      className="w-14 h-14 rounded-xl overflow-hidden shrink-0 cursor-pointer ios-press"
                    >
                      <SmartImage src={url} alt={`Media ${idx + 1}`} aspectClassName="w-full h-full" />
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <div className="flex items-center gap-1 -ms-2">
                  {quickArtworkPool.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setShowMediaTray((prev) => (prev === 'artwork' ? 'none' : 'artwork'))
                      }
                      aria-label={t('attach_photo', 'Attach photo')}
                      className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full cursor-pointer transition-colors ${
                        showMediaTray === 'artwork'
                          ? 'text-[#0A84FF]'
                          : 'text-[#636366] dark:text-[#98989D] hover:text-[#0A84FF]'
                      }`}
                    >
                      <AppIcon icon={ImageIcon} size="md" />
                    </button>
                  )}

                  {onOpenCreate && (
                    <button
                      id="pulse-create-btn"
                      type="button"
                      onClick={onOpenCreate}
                      aria-label={t('more_post_options', 'More post options')}
                      title={t('poll_link_or_story', 'Poll, Link or Story')}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#636366] dark:text-[#98989D] hover:text-[#0A84FF] cursor-pointer"
                    >
                      <AppIcon icon={Plus} size="md" />
                    </button>
                  )}
                </div>

                <button
                  id="enmmoe-plus-post-submit"
                  type="submit"
                  disabled={!composerText.trim() && !composerMediaUrl}
                  className="min-h-[44px] px-5 rounded-[14px] bg-[#0A84FF] hover:bg-[#0070E0] text-white text-[14px] font-semibold cursor-pointer active:scale-[0.98] transition-[transform,background-color] disabled:opacity-40"
                >
                  {t('post', 'Post')}
                </button>
              </div>
            </div>
          </div>
        </form>

        {/* 3. Native iOS SegmentedControl For You / Following Switcher */}
        <div className="px-4 py-2 border-b-[0.5px] border-black/[0.08] dark:border-white/[0.12]">
          <SegmentedControl<'for_you' | 'following'>
            layoutId="pulse-feed-scope"
            ariaLabel={t('feed_view', 'Feed view')}
            value={feedScope}
            onChange={setFeedScope}
            options={[
              {
                id: 'for_you',
                label: t('feed_for_you', 'For You'),
                buttonId: 'pulse-feed-tab-for_you',
              },
              {
                id: 'following',
                label: t('following', 'Following'),
                buttonId: 'pulse-feed-tab-following',
              },
            ]}
          />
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
                              className={`w-full px-3.5 py-2.5 rounded-xl text-[14px] font-medium flex items-center justify-between cursor-pointer ios-press ${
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
