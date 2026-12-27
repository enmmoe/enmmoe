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
  BookOpen,
} from 'lucide-react';
import { User, SocialPost, ShortVideo } from '../types';
import { WebtoonItem } from '../data/webtoonData';
import {
  type CatalogSeries,
  CatalogApiError,
  fetchCatalogSeriesList,
  sortCatalogSeries,
  toLegacyWebtoonItem,
} from '../utils/webtoonCatalogApi';
import { useWebtoonCatalog } from '../utils/useWebtoonCatalog';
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
  ErrorState,
  SearchBar,
  SearchSkeleton,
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

export const DiscoverView: React.FC<DiscoverViewProps> = React.memo(({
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
    safeStorage.getJSON<string[]>(RECENT_SEARCHES_KEY, [])
  );

  const [activeReadingWebtoon, setActiveReadingWebtoon] = useState<WebtoonItem | null>(null);

  const {
    data: catalogSeries,
    isLoading: isCatalogLoading,
    error: catalogError,
    retry: retryCatalog,
  } = useWebtoonCatalog({ limit: 100 });

  // Live server-backed search state (with stale-response guard)
  const [remoteSearchSeries, setRemoteSearchSeries] = useState<CatalogSeries[]>([]);
  const [isSearchingSeries, setIsSearchingSeries] = useState(false);
  const [seriesSearchError, setSeriesSearchError] = useState<CatalogApiError | null>(null);
  const [seriesSearchRetryNonce, setSeriesSearchRetryNonce] = useState(0);
  const seriesSearchSeqRef = useRef(0);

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

  // Debounced live catalog search for non-empty query
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      seriesSearchSeqRef.current += 1;
      setRemoteSearchSeries([]);
      setIsSearchingSeries(false);
      setSeriesSearchError(null);
      return;
    }

    const seq = ++seriesSearchSeqRef.current;
    setIsSearchingSeries(true);
    setSeriesSearchError(null);

    const timer = setTimeout(() => {
      fetchCatalogSeriesList({
        q,
        limit: 50,
        forceRefresh: seriesSearchRetryNonce > 0,
      })
        .then((items) => {
          if (seriesSearchSeqRef.current !== seq) return;
          setRemoteSearchSeries(items);
          setIsSearchingSeries(false);
        })
        .catch((err) => {
          if (seriesSearchSeqRef.current !== seq) return;
          setSeriesSearchError(
            err instanceof CatalogApiError
              ? err
              : new CatalogApiError(
                  err instanceof Error ? err.message : 'Unable to search series.',
                  0,
                  true
                )
          );
          setRemoteSearchSeries([]);
          setIsSearchingSeries(false);
        });
    }, seriesSearchRetryNonce > 0 ? 0 : 250);

    return () => {
      clearTimeout(timer);
      if (seriesSearchSeqRef.current === seq) {
        seriesSearchSeqRef.current += 1;
      }
    };
  }, [searchQuery, seriesSearchRetryNonce]);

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
    catalogSeries.forEach((w) => {
      if (w.genre) genresSet.add(w.genre);
      w.subGenres?.forEach((sg) => genresSet.add(sg));
    });
    return Array.from(genresSet).slice(0, 14);
  }, [catalogSeries]);

  const dynamicSuggestions = useMemo(() => {
    return availableGenres.slice(0, 6);
  }, [availableGenres]);

  const filteredSeries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    let source: CatalogSeries[];
    if (q) {
      // Combine authoritative server results (title/author/genre) with cached sub-genre/summary matches
      const merged = new Map<string, CatalogSeries>();
      remoteSearchSeries.forEach((s) => merged.set(s.id, s));
      catalogSeries.forEach((w) => {
        if (merged.has(w.id)) return;
        const matchesSubGenres = w.subGenres?.some((sg) => sg.toLowerCase().includes(q));
        const matchesSummary = w.summary?.toLowerCase().includes(q);
        if (matchesSubGenres || matchesSummary) {
          merged.set(w.id, w);
        }
      });
      source = Array.from(merged.values());
    } else {
      source = catalogSeries;
    }

    return source.filter((w) => {
      if (activeCategory === 'genres' && selectedGenre) {
        const lower = selectedGenre.toLowerCase();
        const matchesActiveGenre =
          w.genre.toLowerCase() === lower ||
          w.subGenres?.some((sg) => sg.toLowerCase() === lower);
        if (!matchesActiveGenre) return false;
      }
      return true;
    });
  }, [searchQuery, remoteSearchSeries, catalogSeries, activeCategory, selectedGenre]);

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
    const isRetry = skipNextDebounceRef.current;
    skipNextDebounceRef.current = false;
    const cached = isRetry ? null : socialApi.getCachedUserSearch(q, 25);
    const delayMs = isRetry ? 0 : cached ? 120 : 250;

    if (cached) {
      setSearchedUsers(cached);
      setIsSearchingUsers(false);
    } else {
      setIsSearchingUsers(true);
    }
    setUserSearchError(null);

    const timer = setTimeout(async () => {
      try {
        const results = await socialApi.searchUsers(q, 25);
        if (cancelled) return;
        setSearchedUsers(results);
      } catch (err) {
        if (cancelled) return;
        if (!cached || (err instanceof ApiError && (err.status === 401 || err.status === 429))) {
          const message =
            err instanceof ApiError && err.status === 401
              ? t('sign_in_search_users', 'Please sign in to search users.')
              : err instanceof ApiError && err.status === 429
              ? t('search_rate_limited', 'Too many searches. Please wait a moment and try again.')
              : t('search_users_error', 'Could not load user search results.');
          setUserSearchError(message);
          if (!cached) {
            setSearchedUsers([]);
          }
        }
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
  }, [searchQuery, userSearchRetryNonce, t]);

  const hasTrimmedSearch = Boolean(searchQuery.trim());

  const displayCreators = useMemo(() => {
    if (!hasTrimmedSearch) return creators || [];
    return searchedUsers;
  }, [hasTrimmedSearch, creators, searchedUsers]);

  const filteredCreators = displayCreators;

  const trendingSeries = useMemo(() => {
    const trending = catalogSeries.filter((s) => s.placement === 'trending');
    const source = trending.length > 0 ? trending : catalogSeries;
    return sortCatalogSeries(source).slice(0, 8);
  }, [catalogSeries]);

  const saveSearchTerm = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setRecentSearches((prev) =>
      [clean, ...prev.filter((r) => r.toLowerCase() !== clean.toLowerCase())].slice(0, 8)
    );
  };

  const handleOpenSeries = (series: CatalogSeries) => {
    if (searchQuery.trim()) {
      saveSearchTerm(series.title);
    }
    const adapted = toLegacyWebtoonItem(series);
    if (onOpenWebtoon) {
      onOpenWebtoon(adapted);
    } else {
      setActiveReadingWebtoon(adapted);
    }
  };

  const formatSeriesSubtitle = (series: CatalogSeries) => {
    const epPart =
      series.publishedEpisodeCount === 0
        ? t('coming_soon', 'Coming Soon')
        : t('episodes_short_count', '{count} eps', {
            count: formatLocalizedNumber(series.publishedEpisodeCount, language),
          });
    return series.authorName ? `${series.authorName} · ${epPart}` : epPart;
  };

  return (
    <div
      ref={rootRef}
      id="ios-search-screen"
      className="w-full min-h-full bg-white dark:bg-black text-black dark:text-white pb-8 select-none"
    >
      {/* Brand Header Bar */}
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

      {/* Compact Sticky Top Navigation */}
      <header className="sticky top-0 z-30 bg-white/92 dark:bg-black/92 backdrop-blur-md pt-safe">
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
              setSeriesSearchRetryNonce(0);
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
        <div className="space-y-3">
          {!isInSearchSubpage && !isSearchFocused && !searchQuery && (
            <h2 className="text-[34px] font-bold tracking-tight leading-none text-black dark:text-white pt-1">
              {t('search', 'Search')}
            </h2>
          )}

          {/* iOS Segmented Category Control */}
          <div className="grid grid-cols-4 p-1 rounded-xl bg-[#F2F2F7] dark:bg-[#1C1C1E]">
            {categories.map((cat) => {
              const isTabActive = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setActiveCategory(cat.id);
                    if (cat.id !== 'creators') setIsCreatorsSubpage(false);
                    if (cat.id !== 'genres') setSelectedGenre(null);
                  }}
                  className={`relative min-h-[44px] py-1.5 text-[13px] font-semibold rounded-lg transition-colors cursor-pointer z-10 whitespace-nowrap ${
                    isTabActive
                      ? 'text-black dark:text-white'
                      : 'text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white'
                  }`}
                >
                  {isTabActive && (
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
          {activeCategory === 'genres' && availableGenres.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-0.5">
              <button
                type="button"
                onClick={() => setSelectedGenre(null)}
                className={`min-h-[44px] px-3.5 py-1.5 rounded-full text-[13px] font-medium shrink-0 cursor-pointer transition-colors ${
                  selectedGenre === null
                    ? 'bg-[#0A84FF] text-white'
                    : 'bg-[#F2F2F7] dark:bg-[#1C1C1E] text-[#636366] dark:text-[#98989D]'
                }`}
              >
                {t('all_genres', 'All Genres')}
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
                    className={`min-h-[44px] px-3.5 py-1.5 rounded-full text-[13px] font-medium shrink-0 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#0A84FF] text-white'
                        : 'bg-[#F2F2F7] dark:bg-[#1C1C1E] text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white'
                    }`}
                  >
                    {g}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent & Dynamic Suggested Searches */}
        {!searchQuery && activeCategory === 'all' && (
          <div className="space-y-4">
            {recentSearches.length > 0 && (
              <section aria-label={t('recent_searches_label', 'Recent Searches')}>
                <div className="flex items-center justify-between mb-1.5">
                  <h2 className="text-[15px] font-semibold text-[#636366] dark:text-[#98989D]">
                    {t('recent_searches', 'Recent Searches')}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setRecentSearches([])}
                    className="min-h-[44px] px-2 -me-2 inline-flex items-center text-[14px] font-medium text-[#0A84FF] cursor-pointer"
                  >
                    {t('clear_all', 'Clear')}
                  </button>
                </div>

                <div className="bg-[#F2F2F7] dark:bg-[#1C1C1E] rounded-2xl divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
                  {recentSearches.map((term) => (
                    <div
                      key={term}
                      className="flex items-center justify-between ps-3.5 pe-1 min-h-[48px] hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          captureScrollBeforeSubpage();
                          setSearchQuery(term);
                        }}
                        className="flex-1 min-h-[44px] flex items-center gap-2.5 text-start text-[16px] text-black dark:text-white cursor-pointer"
                      >
                        <Clock className="w-4 h-4 text-[#636366] dark:text-[#98989D] shrink-0" />
                        <span className="truncate">{term}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={t('remove_recent_search', 'Remove {term}', { term })}
                        onClick={() =>
                          setRecentSearches((prev) => prev.filter((item) => item !== term))
                        }
                        className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[#636366] dark:text-[#98989D] hover:text-black dark:hover:text-white cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {dynamicSuggestions.length > 0 && (
              <section aria-label={t('suggestions_label', 'Suggestions')}>
                <div className="flex items-center gap-1.5 mb-2">
                  <TrendingUp className="w-4 h-4 text-[#636366] dark:text-[#98989D] shrink-0" />
                  <h2 className="text-[15px] font-semibold text-[#636366] dark:text-[#98989D]">
                    {t('suggested_label', 'Suggested')}
                  </h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  {dynamicSuggestions.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        captureScrollBeforeSubpage();
                        saveSearchTerm(s);
                        setSearchQuery(s);
                      }}
                      className="min-h-[44px] px-4 py-1.5 rounded-full bg-[#F2F2F7] dark:bg-[#1C1C1E] hover:bg-[#E5E5EA] dark:hover:bg-[#2C2C2E] text-[14px] font-medium text-black dark:text-white ios-press cursor-pointer"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        <>
          {/* Creators Directory (preserved intact) */}
          {(hasTrimmedSearch ||
            (filteredCreators.length > 0 &&
              (activeCategory === 'creators' || activeCategory === 'all'))) && (
            <section aria-label={t('creators_label', 'Creators')}>
              <div className="flex items-center justify-between mb-2.5">
                <h2 className="text-[22px] font-semibold tracking-tight text-black dark:text-white">
                  {hasTrimmedSearch
                    ? isSearchingUsers || userSearchError
                      ? t('people', 'Creators')
                      : `${t('people', 'Creators')} (${formatLocalizedNumber(filteredCreators.length, language)})`
                    : t('creators_to_subscribe', 'Creators to Subscribe')}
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
                    className="min-h-[44px] px-2 -me-2 inline-flex items-center text-[14px] font-medium text-[#0A84FF] cursor-pointer"
                  >
                    {t('see_all', 'See All')}
                  </button>
                )}
              </div>

              {hasTrimmedSearch && isSearchingUsers ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="bg-[#F2F2F7] dark:bg-[#1C1C1E] rounded-2xl px-4 py-5 flex items-center justify-center gap-2.5 text-[15px] text-[#636366] dark:text-[#98989D]"
                >
                  <Loader2 className="w-4 h-4 animate-spin text-[#0A84FF] shrink-0" />
                  <span>{t('searching_users', 'Searching users...')}</span>
                </div>
              ) : hasTrimmedSearch && userSearchError ? (
                <div
                  role="alert"
                  className="bg-[#F2F2F7] dark:bg-[#1C1C1E] rounded-2xl px-4 py-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AlertCircle className="w-5 h-5 text-[#FF3B30] shrink-0" />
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
                    {t('retry', 'Retry')}
                  </Button>
                </div>
              ) : hasTrimmedSearch && filteredCreators.length === 0 ? (
                activeCategory === 'creators' ? (
                  <EmptyState
                    icon={<Search className="w-7 h-7" />}
                    title={t('no_users_found', 'No users found for "{query}"', {
                      query: searchQuery.trim(),
                    })}
                    description={t(
                      'no_users_found_hint',
                      'Check the spelling or try searching without @.'
                    )}
                    actionLabel={t('clear_search', 'Clear Search')}
                    onAction={() => {
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    }}
                  />
                ) : (
                  <div className="bg-[#F2F2F7] dark:bg-[#1C1C1E] rounded-2xl px-4 py-4 text-[14px] text-[#636366] dark:text-[#98989D]">
                    {t('no_users_found', 'No users found for "{query}"', {
                      query: searchQuery.trim(),
                    })}
                  </div>
                )
              ) : (
                <div className="bg-[#F2F2F7] dark:bg-[#1C1C1E] rounded-2xl divide-y divide-black/[0.06] dark:divide-white/[0.08] overflow-hidden">
                  {(activeCategory === 'creators' || hasTrimmedSearch
                    ? filteredCreators
                    : filteredCreators.slice(0, 4)
                  ).map((creator) => {
                    const isFollowingCreator = (currentUser?.followingIds || []).includes(creator.id);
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
                          className="flex items-center gap-3 flex-1 min-w-0 text-start cursor-pointer"
                        >
                          <Avatar src={creator.avatar} name={creator.name} size="md" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1">
                              <span className="text-[16px] font-semibold truncate">
                                {creator.name}
                              </span>
                              {creator.isVerified && <VerifiedBadge size={14} />}
                            </div>
                            <p className="text-[13px] text-[#636366] dark:text-[#98989D] truncate">
                              @{creator.username} ·{' '}
                              {formatLocalizedNumber(creator.followersCount, language)}{' '}
                              {t('subscribers', 'subscribers')}
                            </p>
                          </div>
                        </button>

                        {onToggleFollow && (
                          <Button
                            variant={isFollowingCreator ? 'secondary' : 'primary'}
                            size="sm"
                            aria-label={
                              isFollowingCreator
                                ? t('unsubscribe_from', 'Unsubscribe from {name}', { name: creator.name })
                                : t('subscribe_to_creator', 'Subscribe to {name}', { name: creator.name })
                            }
                            title={
                              isFollowingCreator
                                ? t('unsubscribe', 'Unsubscribe')
                                : t('subscribe', 'Subscribe')
                            }
                            onClick={() => onToggleFollow(creator.id)}
                            className={isFollowingCreator ? 'bg-white dark:bg-[#2C2C2E]' : ''}
                          >
                            {isFollowingCreator
                              ? t('subscribed', 'Subscribed')
                              : t('subscribe', 'Subscribe')}
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Live Top Charts */}
          {!searchQuery &&
            !isCatalogLoading &&
            trendingSeries.length > 0 &&
            (activeCategory === 'all' || activeCategory === 'trending') && (
              <section aria-label={t('top_trending', 'Top Trending')}>
                <div className="flex items-center justify-between mb-2">
                  <h2 className="text-[22px] font-semibold tracking-tight text-black dark:text-white">
                    {t('top_charts', 'Top Charts')}
                  </h2>
                  <span className="text-[13px] font-medium text-[#636366] dark:text-[#98989D]">
                    {t('top_n', 'Top {count}', {
                      count: formatLocalizedNumber(trendingSeries.length, language),
                    })}
                  </span>
                </div>

                <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                  {trendingSeries.map((series, idx) => (
                    <button
                      key={series.id}
                      type="button"
                      onClick={() => handleOpenSeries(series)}
                      className="w-full py-2.5 flex items-center gap-3.5 text-start hover:bg-[#F2F2F7]/70 dark:hover:bg-[#1C1C1E]/70 px-1.5 -mx-1.5 rounded-xl transition-colors ios-press cursor-pointer"
                    >
                      <span
                        className={`w-6 text-center text-[17px] font-bold tabular-nums shrink-0 ${
                          idx < 3 ? 'text-[#0A84FF]' : 'text-[#636366] dark:text-[#98989D]'
                        }`}
                      >
                        {formatLocalizedNumber(series.rankOrder ?? idx + 1, language)}
                      </span>

                      <div className="w-12 h-16 rounded-xl overflow-hidden shrink-0 bg-[#F2F2F7] dark:bg-[#1C1C1E]">
                        <SmartImage
                          src={series.coverUrl}
                          alt={series.title}
                          imageVariant="cover"
                          aspectClassName="w-full h-full"
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-[17px] font-semibold text-black dark:text-white truncate leading-snug">
                          {series.title}
                        </p>
                        <p className="text-[14px] text-[#636366] dark:text-[#98989D] truncate mt-0.5 tabular-nums">
                          {series.genre} ·{' '}
                          {series.publishedEpisodeCount === 0
                            ? t('coming_soon', 'Coming Soon')
                            : t('episodes_short_count', '{count} eps', {
                                count: formatLocalizedNumber(series.publishedEpisodeCount, language),
                              })}
                        </p>
                      </div>

                      <ChevronRight className="w-5 h-5 text-[#C7C7CC] dark:text-[#636366] shrink-0 rtl:rotate-180" />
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
                  {hasTrimmedSearch
                    ? `${t('series_label', 'Series')} (${formatLocalizedNumber(filteredSeries.length, language)})`
                    : activeCategory === 'genres'
                    ? selectedGenre
                      ? `${selectedGenre} (${formatLocalizedNumber(filteredSeries.length, language)})`
                      : t('browse_genres', 'Browse Genres')
                    : t('explore_originals', 'Explore Originals')}
                </h2>
                {!isCatalogLoading && !catalogError && (
                  <span className="text-[13px] font-medium text-[#636366] dark:text-[#98989D] tabular-nums">
                    {t('titles_count', '{count} titles', {
                      count: formatLocalizedNumber(filteredSeries.length, language),
                    })}
                  </span>
                )}
              </div>

              {(hasTrimmedSearch ? isSearchingSeries : isCatalogLoading && catalogSeries.length === 0) ? (
                <SearchSkeleton />
              ) : hasTrimmedSearch && seriesSearchError ? (
                <ErrorState
                  title={t('search_series_error_title', 'Unable to search series')}
                  description={t(
                    'catalog_load_error',
                    'Unable to load webtoons right now. Check your connection and try again.'
                  )}
                  onRetry={() => setSeriesSearchRetryNonce((n) => n + 1)}
                  retryLabel={t('retry', 'Retry')}
                />
              ) : !hasTrimmedSearch && catalogError && catalogSeries.length === 0 ? (
                <ErrorState
                  title={t('catalog_unavailable_title', 'Catalog unavailable')}
                  description={
                    catalogError.status === 503
                      ? t(
                          'catalog_service_pending',
                          'The webtoon catalog is temporarily unavailable. Please try again shortly.'
                        )
                      : t(
                          'catalog_load_error',
                          'Unable to load webtoons right now. Check your connection and try again.'
                        )
                  }
                  onRetry={retryCatalog}
                  retryLabel={t('retry', 'Retry')}
                />
              ) : filteredSeries.length === 0 ? (
                hasTrimmedSearch ? (
                  filteredCreators.length === 0 && !isSearchingUsers && !userSearchError ? (
                    <EmptyState
                      icon={<Search className="w-7 h-7" />}
                      title={t('no_results_for_query', 'No results for "{query}"', {
                        query: searchQuery.trim(),
                      })}
                      description={t(
                        'no_results_hint',
                        'Try searching a different title, creator, or genre.'
                      )}
                      actionLabel={t('clear_search', 'Clear Search')}
                      onAction={() => {
                        setSearchQuery('');
                        searchInputRef.current?.focus();
                      }}
                    />
                  ) : (
                    <div className="bg-[#F2F2F7] dark:bg-[#1C1C1E] rounded-2xl px-4 py-4 text-[14px] text-[#636366] dark:text-[#98989D]">
                      {t('no_series_match', 'No published series matched "{query}".', {
                        query: searchQuery.trim(),
                      })}
                    </div>
                  )
                ) : (
                  <EmptyState
                    icon={<BookOpen className="w-7 h-7" />}
                    title={t('catalog_empty_title', 'No webtoons published yet')}
                    description={t(
                      'catalog_empty_desc',
                      'New original stories will appear here as soon as they are published.'
                    )}
                    actionLabel={t('refresh', 'Refresh')}
                    onAction={retryCatalog}
                  />
                )
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-3.5">
                  {filteredSeries.map((series) => (
                    <BookCover
                      key={series.id}
                      title={series.title}
                      subtitle={formatSeriesSubtitle(series)}
                      coverImage={series.coverUrl}
                      onClick={() => handleOpenSeries(series)}
                    />
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      </div>

      {activeReadingWebtoon && (
        <WebtoonReaderModal
          webtoon={activeReadingWebtoon}
          onClose={() => setActiveReadingWebtoon(null)}
          currentUser={currentUser}
          isSubscribed={isWebtoonSubscribed(
            subscribedWebtoons,
            activeReadingWebtoon.id,
            false
          )}
          isLiked={isWebtoonLiked(likedWebtoons, activeReadingWebtoon.id)}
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
});
