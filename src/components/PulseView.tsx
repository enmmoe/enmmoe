import React, { useState, useEffect, useRef, Suspense } from 'react';
import {
  Bookmark,
  ExternalLink,
  Gamepad2,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  Plus,
  Repeat2,
  X,
} from 'lucide-react';
import { ReactionType, SocialPost, Story, User } from '../types';
import { ALL_WEBTOONS } from '../data/webtoonData';
import { useLanguage } from '../utils/i18n';
import { triggerHaptic } from '../utils/telegram';
import { EmojiText } from './AppleEmoji';
import { EnmmoeLogo, EnmmoeInlineLoader } from './EnmmoeLogo';
import { Avatar, SmartImage, VerifiedBadge, useToast } from './ui';
import { StoriesBar } from './StoriesBar';
import { StoryAuthorGroup } from '../utils/storyMedia';

const WebtoonGameModal = React.lazy(() =>
  import('../game/WebtoonGameModal').then((m) => ({
    default: m.WebtoonGameModal,
  }))
);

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

export const PulseView: React.FC<PulseViewProps> = ({
  currentUser,
  stories,
  posts,
  onUpdateUser,
  onPublishStory,
  onPublishPost,
  onOpenStory,
  onOpenAuthorStory,
  onOpenCreate,
  onOpenCreateStory,
  onOpenNotifications,
  onReactPost,
  onOpenComments,
  onToggleSave,
  onToggleRepost,
  onVotePoll,
  onOpenUserProfile,
}) => {
  const { t } = useLanguage();
  const { showToast } = useToast();

  // X/TikTok-style feed control
  const [feedScope, setFeedScope] = useState<'for_you' | 'following'>('for_you');

  // X-style inline post composer state
  const [composerText, setComposerText] = useState('');
  const [composerMediaUrl, setComposerMediaUrl] = useState('');
  const [showMediaTray, setShowMediaTray] = useState<'none' | 'artwork'>('none');

  // Dedicated Game modal state
  const [gameOpen, setGameOpen] = useState(false);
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

  const handleOpenGame = () => {
    setGameOpen(true);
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

  const formatRelativeTime = (ts: number) => {
    const mins = Math.max(1, Math.floor((Date.now() - ts) / 60000));
    if (mins < 60) return `${mins}m`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h`;
    return `${Math.floor(hours / 24)}d`;
  };

  const quickArtworkPool = ALL_WEBTOONS.slice(0, 6).map((w) => w.coverImage);

  return (
    <div
      id="enmmoe-pulse-view"
      className="w-full bg-white dark:bg-black text-black dark:text-white pb-12 select-none"
    >
      {/* Shared Borderless App Header (Left enmmoe Logo — Right Game & Notifications) */}
      <header
        id="enmmoe-plus-top-bar"
        className="sticky top-0 z-30 bg-white dark:bg-black pt-safe"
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

          {/* Far Right: Game Entry & Clean Outline Heart */}
          <div className="flex items-center justify-end gap-1 shrink-0 -mr-2.5">
            <button
              id="enmmoe-plus-game-btn"
              type="button"
              onClick={handleOpenGame}
              aria-label={t('open_game', 'Open Game')}
              title={t('webtoon_life_game', 'Webtoon Life Game')}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center text-black dark:text-white bg-transparent border-0 p-0 cursor-pointer active:opacity-50 transition-opacity focus-visible:outline-none"
            >
              <Gamepad2 className="w-[22px] h-[22px] stroke-[1.8]" aria-hidden="true" />
            </button>

            <button
              id="enmmoe-plus-activity-btn"
              type="button"
              onClick={onOpenNotifications}
              aria-label={t('notifications_title', 'Activity & Notifications')}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center text-black dark:text-white bg-transparent border-0 p-0 cursor-pointer active:opacity-50 transition-opacity focus-visible:outline-none"
            >
              <Heart className="w-[22px] h-[22px] stroke-[1.8]" aria-hidden="true" />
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
          className="px-4 py-3.5 border-t border-b border-black/[0.06] dark:border-white/[0.08]"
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
                className="w-full bg-transparent border-0 text-[16px] leading-snug text-black dark:text-white placeholder:text-[#8E8E93] resize-none outline-none select-text"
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
                    className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {showMediaTray === 'artwork' && (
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
                <div className="flex items-center gap-1 -ml-2">
                  <button
                    type="button"
                    onClick={() =>
                      setShowMediaTray((prev) => (prev === 'artwork' ? 'none' : 'artwork'))
                    }
                    aria-label={t('attach_photo', 'Attach photo')}
                    className={`min-w-[38px] min-h-[38px] flex items-center justify-center rounded-full cursor-pointer transition-colors ${
                      showMediaTray === 'artwork'
                        ? 'text-[#0A84FF]'
                        : 'text-[#8E8E93] hover:text-[#0A84FF]'
                    }`}
                  >
                    <ImageIcon className="w-[19px] h-[19px] stroke-[1.85]" />
                  </button>

                  {onOpenCreate && (
                    <button
                      id="pulse-create-btn"
                      type="button"
                      onClick={onOpenCreate}
                      aria-label={t('more_post_options', 'More post options')}
                      title={t('poll_link_or_story', 'Poll, Link or Story')}
                      className="min-w-[38px] min-h-[38px] flex items-center justify-center text-[#8E8E93] hover:text-[#0A84FF] cursor-pointer"
                    >
                      <Plus className="w-[19px] h-[19px] stroke-[1.85]" />
                    </button>
                  )}
                </div>

                <button
                  id="enmmoe-plus-post-submit"
                  type="submit"
                  disabled={!composerText.trim() && !composerMediaUrl}
                  className="h-8 px-4 rounded-full bg-[#0A84FF] text-white text-[14px] font-semibold cursor-pointer ios-press disabled:opacity-40"
                >
                  {t('post', 'Post')}
                </button>
              </div>
            </div>
          </div>
        </form>

        {/* 3. Unified Clean Vertical Feed with X/TikTok-style For You / Following Switcher */}
        <div
          role="tablist"
          aria-label={t('feed_view', 'Feed view')}
          className="grid grid-cols-2 border-b border-black/[0.06] dark:border-white/[0.08]"
        >
          {(
            [
              { id: 'for_you' as const, label: t('feed_for_you', 'For You') },
              { id: 'following' as const, label: t('following', 'Following') },
            ] as const
          ).map((tab) => {
            const isActive = feedScope === tab.id;
            return (
              <button
                key={tab.id}
                id={`pulse-feed-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setFeedScope(tab.id)}
                className={`relative min-h-[44px] text-[15px] font-semibold transition-colors cursor-pointer bg-transparent border-0 ${
                  isActive
                    ? 'text-black dark:text-white'
                    : 'text-[#8E8E93] hover:text-black dark:hover:text-white'
                }`}
              >
                <span>{tab.label}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-1/2 -translate-x-1/2 w-14 h-[2.5px] rounded-full bg-[#0A84FF]"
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
                    No posts from people you follow yet
                  </p>
                  <p className="text-[14px] text-[#8E8E93]">
                    Switch to For You or subscribe to creators in Search to fill your feed.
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
                    <Heart className="w-12 h-12 text-[#FF3B30] fill-[#FF3B30] drop-shadow-sm animate-ios-heart-pop" />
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
                    className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-left cursor-pointer"
                  >
                    <span className="text-[15px] font-semibold text-black dark:text-white truncate">
                      {post.authorName}
                    </span>
                    {post.authorVerified && <VerifiedBadge size={14} />}
                    <span className="text-[14px] text-[#8E8E93] truncate">
                      @{post.authorUsername}
                    </span>
                    <span className="text-[14px] text-[#8E8E93]">
                      · {formatRelativeTime(post.createdAt)}
                    </span>
                    {post.location && (
                      <span className="text-[13px] text-[#8E8E93] truncate">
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
                        <p className="text-[12px] text-[#8E8E93] flex items-center gap-1">
                          <span>{post.linkPreview.siteName || 'enmmoe'}</span>
                          <ExternalLink className="w-3 h-3" />
                        </p>
                        <p className="text-[15px] font-semibold text-black dark:text-white line-clamp-1">
                          {post.linkPreview.title}
                        </p>
                        {post.linkPreview.description && (
                          <p className="text-[13px] text-[#8E8E93] line-clamp-2">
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
                              <span className="tabular-nums text-[#8E8E93] ml-2">{pct}%</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Post Action Row */}
                  <div className="flex items-center justify-between pt-1 -ml-1.5">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => onReactPost?.(post.id, 'love')}
                        aria-label={t('like_post', 'Like post')}
                        className={`min-h-[44px] px-2 inline-flex items-center gap-1.5 text-[13px] font-medium cursor-pointer ios-press ${
                          isLiked ? 'text-[#0A84FF]' : 'text-[#8E8E93]'
                        }`}
                      >
                        <Heart
                          className={`w-[18px] h-[18px] stroke-[1.85] ${
                            isLiked ? 'fill-current' : ''
                          }`}
                        />
                        <span className="tabular-nums">{post.likesCount}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenComments?.(post.id)}
                        aria-label={t('comments', 'Comments')}
                        className="min-h-[44px] px-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#8E8E93] hover:text-black dark:hover:text-white cursor-pointer ios-press"
                      >
                        <MessageCircle className="w-[18px] h-[18px] stroke-[1.85]" />
                        <span className="tabular-nums">{post.commentsCount}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleRepost?.(post.id)}
                        aria-label={post.isReposted ? t('remove_repost', 'Remove repost') : t('repost', 'Repost')}
                        className={`min-h-[44px] px-2 inline-flex items-center gap-1.5 text-[13px] font-medium cursor-pointer ios-press ${
                          post.isReposted ? 'text-[#0A84FF]' : 'text-[#8E8E93]'
                        }`}
                      >
                        <Repeat2 className="w-[18px] h-[18px] stroke-[1.85]" />
                        <span className="tabular-nums">{post.sharesCount}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleSave?.(post.id)}
                      aria-label={post.isSaved ? t('remove_bookmark', 'Remove bookmark') : t('save_post', 'Save post')}
                      className={`min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer ios-press ${
                        post.isSaved ? 'text-[#0A84FF]' : 'text-[#8E8E93]'
                      }`}
                    >
                      <Bookmark
                        className={`w-[18px] h-[18px] stroke-[1.85] ${
                          post.isSaved ? 'fill-current' : ''
                        }`}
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

      {/* Dedicated Webtoon Life Game Section */}
      {gameOpen && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-[70] bg-white dark:bg-black flex items-center justify-center">
              <EnmmoeInlineLoader label="Opening game..." />
            </div>
          }
        >
          <WebtoonGameModal
            isOpen={gameOpen}
            initialMode="explore"
            playerDefaultName={currentUser.name}
            onClose={() => setGameOpen(false)}
            onSelectAvatar={(avatarUrl) => {
              onUpdateUser({ avatar: avatarUrl });
            }}
            onPublishStory={
              onPublishStory
                ? (storyData) => {
                    onPublishStory(storyData);
                    setGameOpen(false);
                  }
                : undefined
            }
            onPublishPost={
              onPublishPost
                ? (postData) => {
                    onPublishPost(postData);
                    setGameOpen(false);
                  }
                : undefined
            }
          />
        </Suspense>
      )}
    </div>
  );
};
