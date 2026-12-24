import React, { useState, useRef, useMemo, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  Search,
  X,
  ChevronRight,
  Clock,
  TrendingUp,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { User, SocialPost, ShortVideo } from '../types';
import {
  UNIQUE_WEBTOONS,
  WebtoonItem,
  getCanonicalWebtoonId,
  resolveWebtoonById,
} from '../data/webtoonData';
import { formatLocalizedNumber, useLanguage } from '../utils/i18n';
import { WebtoonReaderModal } from './WebtoonReaderModal';
import { BackButton } from './BackButton';
import { EnmmoeLogo } from './EnmmoeLogo';
import { useBackLayer } from '../navigation/NavigationContext';
import { safeStorage } from '../utils/storage';
import { isWebtoonLiked, isWebtoonSubscribed } from '../utils/webtoonInteractions';
import { ApiError, socialApi } from '../utils/socialSync';
import {
  Avatar,
  BookCover,
  Button,
  EmptyState,
  SearchBar,
  SmartImage,
  VerifiedBadge,
} from './ui';

interface DiscoverViewProps {
  currentUser?: User;
  creators?: User[];
  posts?: SocialPost[];
  reels?: ShortVideo[];
  onToggleFollow?: (userId: string) => void;
  onOpenReel?: (reelIndex: number) => void;
  onSelectHashtag?: (tag: string) => void;
  onOpenWebtoon?: (webtoon: WebtoonItem) => void;
  onOpenUserProfile?: (user: { id: string; name: string; username: string; avatar: string; isVerified?: boolean }) => void;
  subscribedWebtoons?: Record<string, boolean>;
  onToggleSubscribe?: (webtoonId: string) => void;
  likedWebtoons?: Record<string, boolean>;
  onToggleLike?: (webtoonId: string) => void;
  externalSearchTrigger?: { query: string; nonce: number } | null;
  onBackFromExternalTag?: () => void;
}

type CategoryTab = 'all' | 'trending' | 'creators' | 'genres';

const RECENT_SEARCHES_KEY = 'enmmoe_recent_searches_v1';
const DEFAULT_RECENT = [
  'Solo Leveling',
  'Lore Olympus',
  'Tower of God',
  'Fantasy',
];

const SUGGESTIONS = ['Action', 'Romance', 'Omniscient Reader', 'Cyberpunk', 'Comedy'];

export const DiscoverView: React.FC<DiscoverViewProps> = ({
  currentUser,
  creators = [],
  onToggleFollow,
  onOpenWebtoon,
  onOpenUserProfile,
  subscribedWebtoons,
  onToggleSubscribe,
  likedWebtoons,
  onToggleLike,
  externalSearchTrigger,
  onBackFromExternalTag,
}) => {
  const { language, t } = useLanguage();
  const rootRef = useRef<HTMLDivElement>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [activeCategory, setActiveCategory] = useState<CategoryTab>('all');
  const [selectedGenre, setSelectedGenre] = useState<string | null>(null);
  const [isCreatorsSubpage, setIsCreatorsSubpage] = useState(false);
  const [cameFromExternalTag, setCameFromExternalTag] = useState(false);
  const prevCategoryBeforeSubpageRef = useRef<CategoryTab>('all');
  const savedRootScrollRef = useRef<number>(0);

  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    safeStorage.getJSON<string[]>(RECENT_SEARCHES_KEY, DEFAULT_RECENT)
  );

  const [activeReadingWebtoon, setActiveReadingWebtoon] = useState<{
    webtoon: WebtoonItem;
    episode: number;
  } | null>(null);

  useBackLayer(
    Boolean(activeReadingWebtoon),
    () => setActiveReadingWebtoon(null),
    'discover-inline-reader'
  );

  useEffect(() => {
    safeStorage.setJSON(RECENT_SEARCHES_KEY, recentSearches);
  }, [recentSearches]);

  useEffect(() => {
    if (externalSearchTrigger?.query) {
      setActiveCategory('all');
      setSelectedGenre(null);
      setIsCreatorsSubpage(false);
      setCameFromExternalTag(true);
      setSearchQuery(externalSearchTrigger.query);
    }
  }, [externalSearchTrigger?.nonce, externalSearchTrigger?.query]);

  const getScrollParent = (): HTMLElement | null => {
    let el: HTMLElement | null = rootRef.current?.parentElement || null;
    while (el) {
      const style = window.getComputedStyle(el);
      if (style.overflowY === 'auto' || style.overflowY === 'scroll') return el;
      el = el.parentElement;
    }
    return null;
  };

  const captureScrollBeforeSubpage = () => {
    const scroller = getScrollParent();
    if (scroller) {
      savedRootScrollRef.current = scroller.scrollTop;
    }
  };

  const isInSearchSubpage = Boolean(
    searchQuery.trim() || selectedGenre !== null || isCreatorsSubpage
  );

  const handleDiscoverBack = () => {
    if (cameFromExternalTag && onBackFromExternalTag) {
      setCameFromExternalTag(false);
      setSearchQuery('');
      setSelectedGenre(null);
      setIsCreatorsSubpage(false);
      setIsSearchFocused(false);
      searchInputRef.current?.blur();
      onBackFromExternalTag();
      return;
    }

    setCameFromExternalTag(false);
    setSearchQuery('');
    setSelectedGenre(null);
    if (isCreatorsSubpage) {
      setIsCreatorsSubpage(false);
      setActiveCategory(prevCategoryBeforeSubpageRef.current);
    }
    setIsSearchFocused(false);
    searchInputRef.current?.blur();

    requestAnimationFrame(() => {
      const scroller = getScrollParent();
      if (scroller) {
        scroller.scrollTop = savedRootScrollRef.current;
      }
    });
  };

  useBackLayer(
    isInSearchSubpage && !cameFromExternalTag,
    handleDiscoverBack,
    'discover-search-subpage'
  );

  const categories: { id: CategoryTab; label: string }[] = [
    { id: 'all', label: t('all_notifs', 'All') },
    { id: 'trending', label: t('feed_trending', 'Trending') },
    { id: 'creators', label: t('people', 'Creators') },
    { id: 'genres', label: t('topics', 'Genres') },
  ];

  const availableGenres = useMemo(() => {
    const genresSet = new Set<string>();
    UNIQUE_WEBTOONS.forEach((w) => {
      if (w.genre) genresSet.add(w.genre);
      w.subGenres?.forEach((sg) => genresSet.add(sg));
    });
    return Array.from(genresSet).slice(0, 14);
  }, []);

  const filteredWebtoons = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return UNIQUE_WEBTOONS.filter((w) => {
      if (q) {
        const matchesTitle = w.title.toLowerCase().includes(q);
        const matchesAuthor = w.author.toLowerCase().includes(q);
        const matchesGenre = w.genre.toLowerCase().includes(q);
        const matchesSubGenres = w.subGenres?.some((sg) => sg.toLowerCase().includes(q));
        const matchesSummary = w.summary?.toLowerCase().includes(q);
        if (!matchesTitle && !matchesAuthor && !matchesGenre && !matchesSubGenres && !matchesSummary) {
          return false;
        }
      }

      if (activeCategory === 'genres' && selectedGenre) {
        const matchesActiveGenre =
          w.genre.toLowerCase() === selectedGenre.toLowerCase() ||
          w.subGenres?.some((sg) => sg.toLowerCase() === selectedGenre.toLowerCase());
        if (!matchesActiveGenre) return false;
      }

      return true;
    });
  }, [searchQuery, activeCategory, selectedGenre]);

  const [searchedUsers, setSearchedUsers] = useState<Array<{
    id: string;
    name: string;
    username: string;
    avatar: string;
    bio?: string;
    isVerified: boolean;
    isPremium: boolean;
    followersCount: number;
  }>>([]);
  const [isSearchingUsers, setIsSearchingUsers] = useState<boolean>(false);
  const [userSearchError, setUserSearchError] = useState<string | null>(null);
  const [userSearchRetryNonce, setUserSearchRetryNonce] = useState<number>(0);
  const skipNextDebounceRef = useRef<boolean>(false);

  const handleRetryUserSearch = () => {
    skipNextDebounceRef.current = true;
    setUserSearchRetryNonce((n) => n + 1);
  };

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      skipNextDebounceRef.current = false;
      setSearchedUsers([]);
      setIsSearchingUsers(false);
      setUserSearchError(null);
      return;
    }

    let cancelled = false;
    const delayMs = skipNextDebounceRef.current ? 0 : 300;
    skipNextDebounceRef.current = false;
    setIsSearchingUsers(true);
    setUserSearchError(null);

    const timer = setTimeout(async () => {
      try {
        const results = await socialApi.searchUsers(q, 25);
        if (cancelled) return;
        setSearchedUsers(results);
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof ApiError && err.status === 401
            ? 'Please sign in to search users.'
            : err instanceof ApiError && err.status === 429
            ? 'Too many searches. Please wait a moment and try again.'
            : 'Could not load user search results.';
        setUserSearchError(message);
        setSearchedUsers([]);
      } finally {
        if (!cancelled) {
          setIsSearchingUsers(false);
        }
      }
    }, delayMs);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, userSearchRetryNonce]);

  const hasTrimmedSearch = Boolean(searchQuery.trim());

  const displayCreators = useMemo(() => {
    if (!hasTrimmedSearch) return creators || [];
    return searchedUsers;
  }, [hasTrimmedSearch, creators, searchedUsers]);

  const filteredCreators = displayCreators;

  const trendingSeries = useMemo(() => {
    return [...UNIQUE_WEBTOONS]
      .sort((a, b) => (b.matchScore || 90) - (a.matchScore || 90))
      .slice(0, 8);
  }, []);

  const saveSearchTerm = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setRecentSearches((prev) =>
      [clean, ...prev.filter((r) => r.toLowerCase() !== clean.toLowerCase())].slice(0, 8)
    );
  };

  const handleOpenSeries = (webtoon: WebtoonItem) => {
    const canonical = resolveWebtoonById(webtoon.id) || webtoon;
    if (searchQuery.trim()) {
      saveSearchTerm(canonical.title);
    }
    if (onOpenWebtoon) {
      onOpenWebtoon(canonical);
    } else {
      setActiveReadingWebtoon({ webtoon: canonical, episode: 1 });
    }
  };

  return (
    <div
      ref={rootRef}
      id="ios-search-screen"
      className="w-full min-h-full bg-white dark:bg-black text-black dark:text-white pb-8 select-none"
    >
      {/* Brand Header Bar (Root Search View — matches Messages / Home / enmmoe+ scale) */}
      {!isInSearchSubpage && (
        <div
          id="search-top-bar"
          className="px-4 pt-safe pt-2.5 pb-0.5 flex items-center justify-between gap-3 bg-white dark:bg-black"
        >
          <h1
            aria-label="enmmoe"
            className="shrink-0 min-h-[44px] flex items-center select-none pointer-events-none"
          >
            <EnmmoeLogo
              height={29}
              className="h-[27px] sm:h-[30px] w-auto"
              ariaLabel="enmmoe"
            />
          </h1>
        </div>
      )}

      {/* Compact Sticky Top Navigation (keeps mobile sticky height <= 15%) */}
      <header className="sticky top-0 z-30 bg-white/92 dark:bg-black/92 backdrop-blur-2xl pt-safe">
        {isInSearchSubpage && (
          <div className="h-11 px-4 flex items-center justify-between gap-2">
            <div className="min-w-[76px] shrink-0 flex items-center justify-start">
              <BackButton id="discover-back-btn" onClick={handleDiscoverBack} />
            </div>

            <h1 className="text-[17px] font-semibold tracking-tight truncate text-center">
              {selectedGenre
                ? selectedGenre
                : isCreatorsSubpage && !searchQuery.trim()
                ? t('people', 'Creators')
                : t('search_results', 'Search Results')}
            </h1>

            <div className="min-w-[76px] shrink-0" />
          </div>
        )}

        <div className={`px-4 ${isInSearchSubpage ? 'pt-0.5' : 'pt-0'} pb-2`}>
          <SearchBar
            ref={searchInputRef}
            value={searchQuery}
            onChange={(val) => {
              if (!searchQuery.trim() && val.trim()) {
                captureScrollBeforeSubpage();
              }
              if (!val.trim()) {
                setCameFromExternalTag(false);
              }
              setSearchQuery(val);
            }}
            onFocusChange={setIsSearchFocused}
            onCancel={() => {
              setCameFromExternalTag(false);
              setSearchQuery('');
              setIsSearchFocused(false);
              searchInputRef.current?.blur();
            }}
            showCancelOnFocus
            cancelLabel={t('cancel', 'Cancel')}
            placeholder={t('search_series_placeholder', 'Series, creators, genres...')}
          />
        </div>
      </header>

      <div className="px-4 pt-2 space-y-5 max-w-5xl mx-auto">
        {/* Scrollable Large Title & Category Control (iOS App Store / Books rhythm) */}
        <div className="space-y-3">
          {!isInSearchSubpage && !isSearchFocused && !searchQuery && (
            <h2 className="text-[34px] font-bold tracking-tight leading-none text-black dark:text-white pt-1">
              {t('search', 'Search')}
            </h2>
          )}

          {/* iOS Segmented Category Control */}
          <div className="grid grid-cols-4 p-1 rounded-xl bg-[#F2F2F7] dark:bg-[#1C1C1E]">
            {categories.map((cat) => {
              const isActive = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setActiveCategory(cat.id);
                    if (cat.id !== 'creators') setIsCreatorsSubpage(false);
                    if (cat.id !== 'genres') setSelectedGenre(null);
                  }}
                  className={`relative min-h-[38px] py-1.5 text-[13px] font-semibold rounded-lg transition-colors cursor-pointer z-10 whitespace-nowrap ${
                    isActive
                      ? 'text-black dark:text-white'
                      : 'text-[#8E8E93] hover:text-black dark:hover:text-white'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="discover-category-pill"
                      transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                      className="absolute inset-0 bg-white dark:bg-[#2C2C2E] rounded-lg shadow-[0_1px_3px_rgba(0,0,0,0.08)] -z-10"
                    />
                  )}
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* Genre Filter Row */}
          {activeCategory === 'genres' && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-0.5">
              <button
                type="button"
                onClick={() => setSelectedGenre(null)}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-full text-[13px] font-medium shrink-0 cursor-pointer transition-colors ${
                  selectedGenre === null
                    ? 'bg-[#0A84FF] text-white'
                    : 'bg-[#F2F2F7] dark:bg-[#1C1C1E] text-[#8E8E93]'
                }`}
              >
                All Genres
              </button>
              {availableGenres.map((g) => {
                const isSelected = selectedGenre?.toLowerCase() === g.toLowerCase();
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => {
                      if (!isSelected) captureScrollBeforeSubpage();
                      setSelectedGenre(isSelected ? null : g);
                    }}
                    className={`min-h-[36px] px-3.5 py-1.5 rounded-full text-[13px] font-medium shrink-0 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#0A84FF] text-white'
                        : 'bg-[#F2F2F7] dark:bg-[#1C1C1E] text-[#8E8E93] hover:text-black dark:hover:text-white'
                    }`}
                  >
                    {g}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent & Suggested Searches */}
        {!searchQuery && activeCategory === 'all' && (
          <div className="space-y-4">
            {recentSearches.length > 0 && (
              <section aria-label={t('recent_searches_label', 'Recent Searches')}>
                <div className="flex items-center justify-between mb-1.5">
                  <h2 className="text-[15px] font-semibold text-[#8E8E93]">
                    {t('recent_searches', 'Recent Searches')}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setRecentSearches([])}
                    className="min-h-[44px] px-2 -mr-2 inline-flex items-center text-[14px] font-medium text-[#0A84FF] cursor-pointer"
                  >
                    {t('clear_all', 'Clear')}
                  </button>
                </div>

                <div className="bg-[#F2F2F7] dark:bg-[#1C1C1E] rounded-2xl divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
                  {recentSearches.map((term) => (
                    <div
                      key={term}
                      className="flex items-center justify-between pl-3.5 pr-1 min-h-[48px] hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          captureScrollBeforeSubpage();
                          setSearchQuery(term);
                        }}
                        className="flex-1 min-h-[44px] flex items-center gap-2.5 text-left text-[16px] text-black dark:text-white cursor-pointer"
                      >
                        <Clock className="w-4 h-4 text-[#8E8E93] shrink-0" />
                        <span className="truncate">{term}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${term}`}
                        onClick={() =>
                          setRecentSearches((prev) => prev.filter((item) => item !== term))
                        }
                        className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[#8E8E93] hover:text-black dark:hover:text-white cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Quick Suggestions */}
            <section aria-label={t('suggestions_label', 'Suggestions')}>
              <div className="flex items-center gap-1.5 mb-2">
                <TrendingUp className="w-4 h-4 text-[#0A84FF]" />
                <h2 className="text-[15px] font-semibold text-[#8E8E93]">{t('suggested_label', 'Suggested')}</h2>
              </div>
              <div className="flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      captureScrollBeforeSubpage();
                      saveSearchTerm(s);
                      setSearchQuery(s);
                    }}
                    className="min-h-[40px] px-4 py-1.5 rounded-full bg-[#F2F2F7] dark:bg-[#1C1C1E] hover:bg-[#E5E5EA] dark:hover:bg-[#2C2C2E] text-[14px] font-medium text-black dark:text-white ios-press cursor-pointer"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}

        <>
          {/* Creators Directory (shown in Creators tab, All tab, or during any active Search) */}
            {(hasTrimmedSearch ||
              (filteredCreators.length > 0 &&
                (activeCategory === 'creators' || activeCategory === 'all'))) && (
                <section aria-label={t('creators_label', 'Creators')}>
                  <div className="flex items-center justify-between mb-2.5">
                    <h2 className="text-[22px] font-semibold tracking-tight text-black dark:text-white">
                      {hasTrimmedSearch
                        ? isSearchingUsers || userSearchError
                          ? t('people', 'Creators')
                          : `Creators (${filteredCreators.length})`
                        : 'Creators to Subscribe'}
                    </h2>
                    {activeCategory !== 'creators' && creators.length > 3 && !hasTrimmedSearch && (
                      <button
                        id="discover-see-all-creators-btn"
                        type="button"
                        onClick={() => {
                          captureScrollBeforeSubpage();
                          prevCategoryBeforeSubpageRef.current = activeCategory;
                          setIsCreatorsSubpage(true);
                          setActiveCategory('creators');
                        }}
                        className="text-[14px] font-medium text-[#0A84FF] cursor-pointer"
                      >
                        See All
                      </button>
                    )}
                  </div>

                  {hasTrimmedSearch && isSearchingUsers ? (
                    <div
                      role="status"
                      aria-live="polite"
                      className="bg-[#F2F2F7] dark:bg-[#1C1C1E] rounded-2xl px-4 py-5 flex items-center justify-center gap-2.5 text-[15px] text-[#8E8E93]"
                    >
                      <Loader2 className="w-4 h-4 animate-spin text-[#0A84FF] shrink-0" />
                      <span>Searching users...</span>
                    </div>
                  ) : hasTrimmedSearch && userSearchError ? (
                    <div
                      role="alert"
                      className="bg-[#F2F2F7] dark:bg-[#1C1C1E] rounded-2xl px-4 py-4 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AlertCircle className="w-5 h-5 text-[#FF3B30] dark:text-[#FF453A] shrink-0" />
                        <p className="text-[14px] text-black dark:text-white leading-snug">
                          {userSearchError}
                        </p>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={handleRetryUserSearch}
                        className="bg-white dark:bg-[#2C2C2E] shrink-0"
                      >
                        Retry
                      </Button>
                    </div>
                  ) : hasTrimmedSearch && filteredCreators.length === 0 ? (
                    activeCategory === 'creators' ? (
                      <EmptyState
                        icon={<Search className="w-6 h-6" />}
                        title={`No users found for "${searchQuery.trim()}"`}
                        description="Check the spelling or try searching without @."
                        actionLabel={t('clear_search', 'Clear Search')}
                        onAction={() => {
                          setSearchQuery('');
                          searchInputRef.current?.focus();
                        }}
                      />
                    ) : (
                      <div className="bg-[#F2F2F7] dark:bg-[#1C1C1E] rounded-2xl px-4 py-4 text-[14px] text-[#8E8E93]">
                        No users found for &ldquo;{searchQuery.trim()}&rdquo;.
                      </div>
                    )
                  ) : (
                    <div className="bg-[#F2F2F7] dark:bg-[#1C1C1E] rounded-2xl divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
                      {(activeCategory === 'creators' || hasTrimmedSearch
                        ? filteredCreators
                        : filteredCreators.slice(0, 4)
                      ).map((creator) => {
                        const isSubscribed = (currentUser?.followingIds || []).includes(creator.id);
                        return (
                          <div
                            key={creator.id}
                            className="flex items-center gap-3 px-3.5 py-3 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                onOpenUserProfile?.({
                                  id: creator.id,
                                  name: creator.name,
                                  username: creator.username,
                                  avatar: creator.avatar,
                                  isVerified: creator.isVerified,
                                })
                              }
                              className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                            >
                              <Avatar src={creator.avatar} name={creator.name} size="md" />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1">
                                  <span className="text-[16px] font-semibold truncate">
                                    {creator.name}
                                  </span>
                                  {creator.isVerified && <VerifiedBadge size={14} />}
                                </div>
                                <p className="text-[13px] text-[#8E8E93] truncate">
                                  @{creator.username} · {formatLocalizedNumber(creator.followersCount, language)} {t('subscribers', 'subscribers')}
                                </p>
                              </div>
                            </button>

                            {onToggleFollow && (
                              <Button
                                variant={isSubscribed ? 'secondary' : 'primary'}
                                size="sm"
                                aria-label={isSubscribed ? `Unsubscribe from ${creator.name}` : `Subscribe to ${creator.name}`}
                                title={isSubscribed ? t('unsubscribe', 'Unsubscribe') : t('subscribe', 'Subscribe')}
                                onClick={() => onToggleFollow(creator.id)}
                                className={isSubscribed ? 'bg-white dark:bg-[#2C2C2E]' : ''}
                              >
                                {isSubscribed ? t('subscribed', 'Subscribed') : t('subscribe', 'Subscribe')}
                              </Button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

            {/* Trending List */}
            {!searchQuery && (activeCategory === 'all' || activeCategory === 'trending') && (
              <section aria-label={t('top_trending', 'Top Trending')}>
                <div className="flex items-center justify-between mb-2">
                  <h2 className="text-[22px] font-semibold tracking-tight text-black dark:text-white">
                    Top Charts
                  </h2>
                  <span className="text-[13px] font-medium text-[#8E8E93]">{t('top_n', 'Top {count}', { count: 8 })}</span>
                </div>

                <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                  {trendingSeries.map((series, idx) => (
                    <button
                      key={series.id}
                      type="button"
                      onClick={() => handleOpenSeries(series)}
                      className="w-full py-2.5 flex items-center gap-3.5 text-left hover:bg-[#F2F2F7]/70 dark:hover:bg-[#1C1C1E]/70 px-1.5 -mx-1.5 rounded-xl transition-colors ios-press cursor-pointer"
                    >
                      <span
                        className={`w-6 text-center text-[17px] font-bold tabular-nums shrink-0 ${
                          idx < 3 ? 'text-[#0A84FF]' : 'text-[#8E8E93]'
                        }`}
                      >
                        {idx + 1}
                      </span>

                      <div className="w-12 h-16 rounded-xl overflow-hidden shrink-0 bg-[#F2F2F7] dark:bg-[#1C1C1E]">
                        <SmartImage
                          src={series.coverImage}
                          alt={series.title}
                          aspectClassName="w-full h-full"
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-[17px] font-semibold text-black dark:text-white truncate leading-snug">
                          {series.title}
                        </p>
                        <p className="text-[14px] text-[#8E8E93] truncate mt-0.5 tabular-nums">
                          {series.genre} · {series.viewsCount} {t('reads', 'reads')}
                        </p>
                      </div>

                      <ChevronRight className="w-5 h-5 text-[#C7C7CC] dark:text-[#636366] shrink-0" />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Catalog / Search Results */}
            {activeCategory !== 'creators' && (
              <section aria-label={t('results_label', 'Results')}>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-[22px] font-semibold tracking-tight text-black dark:text-white">
                    {searchQuery
                      ? `Series (${filteredWebtoons.length})`
                      : activeCategory === 'genres'
                      ? selectedGenre
                        ? `${selectedGenre} (${filteredWebtoons.length})`
                        : 'Browse Genres'
                      : 'Explore Originals'}
                  </h2>
                  <span className="text-[13px] font-medium text-[#8E8E93] tabular-nums">
                    {filteredWebtoons.length} titles
                  </span>
                </div>

                {filteredWebtoons.length === 0 &&
                 filteredCreators.length === 0 &&
                 !isSearchingUsers &&
                 !userSearchError ? (
                  <EmptyState
                    icon={<Search className="w-6 h-6" />}
                    title={`No results for "${searchQuery}"`}
                    description="Try searching a different title, creator, or genre."
                    actionLabel={t('clear_search', 'Clear Search')}
                    onAction={() => {
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    }}
                  />
                ) : filteredWebtoons.length > 0 ? (
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3.5">
                    {filteredWebtoons.map((webtoon) => (
                      <BookCover
                        key={webtoon.id}
                        title={webtoon.title}
                        subtitle={`${webtoon.author} · ★ ${webtoon.rating.toFixed(1)}`}
                        coverImage={webtoon.coverImage}
                        badgeText={webtoon.topBadgeText}
                        onClick={() => handleOpenSeries(webtoon)}
                      />
                    ))}
                  </div>
                ) : null}
              </section>
            )}
          </>
      </div>

      {activeReadingWebtoon && (
        <WebtoonReaderModal
          webtoon={activeReadingWebtoon.webtoon}
          initialEpisodeNumber={activeReadingWebtoon.episode}
          onClose={() => setActiveReadingWebtoon(null)}
          isSubscribed={isWebtoonSubscribed(
            subscribedWebtoons,
            activeReadingWebtoon.webtoon.id,
            Boolean(activeReadingWebtoon.webtoon.isSubscribed)
          )}
          isLiked={isWebtoonLiked(likedWebtoons, activeReadingWebtoon.webtoon.id)}
          onToggleSubscribe={onToggleSubscribe}
          onToggleLike={onToggleLike}
          onSelectTag={(tag) => {
            setActiveReadingWebtoon(null);
            setActiveCategory('all');
            setSelectedGenre(null);
            setSearchQuery(tag);
          }}
        />
      )}
    </div>
  );
};
