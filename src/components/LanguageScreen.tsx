import React, { useState, useMemo, useRef } from 'react';
import { Check, Search } from 'lucide-react';
import { BackButton } from './BackButton';
import {
  useLanguage,
  SUPPORTED_LANGUAGES,
  LanguageCode,
  SupportedLanguage,
} from '../utils/i18n';
import {
  AppIcon,
  EdgeSwipeBack,
  EmptyState,
  InsetGroupedSection,
  IosLargeTitle,
  IosNavHeader,
  SearchBar,
  useNearestScrollScrolled,
} from './ui';

interface LanguageScreenProps {
  onBack: () => void;
  theme?: 'light' | 'dark';
}

export const LanguageScreen: React.FC<LanguageScreenProps> = ({ onBack }) => {
  const { language, setLanguage, t, isRtl } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const isScrolled = useNearestScrollScrolled(rootRef, 12);

  const allSortedLanguages = useMemo(() => {
    const uniqueByCode = new Map<LanguageCode, SupportedLanguage>();
    for (const lang of SUPPORTED_LANGUAGES) {
      if (!uniqueByCode.has(lang.code)) {
        uniqueByCode.set(lang.code, lang);
      }
    }
    return Array.from(uniqueByCode.values()).sort((a, b) =>
      a.nativeName.localeCompare(b.nativeName, 'en', { sensitivity: 'base' })
    );
  }, []);

  const filteredLanguages = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return allSortedLanguages;
    return allSortedLanguages.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q)
    );
  }, [searchQuery, allSortedLanguages]);

  const handleSelectLanguage = (code: LanguageCode) => {
    setLanguage(code);
  };

  return (
    <EdgeSwipeBack onBack={onBack}>
      <div
        ref={rootRef}
        id="ios-language-screen"
        dir={isRtl ? 'rtl' : 'ltr'}
        className="min-h-full w-full overflow-x-hidden flex flex-col bg-[#FFFFFF] dark:bg-[#000000] text-black dark:text-white select-none"
      >
        <IosNavHeader
          title={t('settings_language', 'Language')}
          largeTitle={t('settings_language', 'Language')}
          scrolled={isScrolled}
          left={<BackButton id="btn-language-back" onClick={onBack} />}
          unscrolledBgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
          scrolledBgClassName="bg-[#FFFFFF] dark:bg-[#000000]"
          subContent={
            <SearchBar
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder={t('search_language', 'Search languages')}
              showCancelOnFocus
              cancelLabel={t('cancel', 'Cancel')}
            />
          }
        />

        <main className="flex-1 w-full max-w-2xl mx-auto pb-[max(3rem,env(safe-area-inset-bottom,12px))] space-y-3 pt-1">
          <IosLargeTitle
            title={t('settings_language', 'Language')}
            collapsed={isScrolled}
          />

          {searchQuery.trim() && filteredLanguages.length === 0 ? (
            <EmptyState
              icon={<AppIcon icon={Search} size="lg" />}
              title={t('search_language', 'Search languages')}
              description={`"${searchQuery}"`}
              actionLabel={t('clear_search', 'Clear Search')}
              onAction={() => setSearchQuery('')}
            />
          ) : (
            <InsetGroupedSection variant="plain" insetDivider="text">
              {filteredLanguages.map((lang) => {
                const isSelected = language === lang.code;
                return (
                  <button
                    key={lang.code}
                    id={`lang-row-${lang.code}`}
                    type="button"
                    onClick={() => handleSelectLanguage(lang.code)}
                    aria-pressed={isSelected}
                    className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between text-start cursor-pointer hover:bg-black/[0.02] dark:hover:bg-white/[0.04] transition-colors"
                  >
                    <div className="min-w-0 pe-3">
                      <p className="text-[16px] font-normal text-black dark:text-white leading-snug truncate">
                        {lang.nativeName}
                      </p>
                      {lang.name !== lang.nativeName && (
                        <p className="text-[13px] text-[#636366] dark:text-[#98989D] truncate">{lang.name}</p>
                      )}
                    </div>

                    {isSelected && (
                      <AppIcon icon={Check} size="xl" weight="emphasis" className="text-[#0A84FF]" />
                    )}
                  </button>
                );
              })}
            </InsetGroupedSection>
          )}
        </main>
      </div>
    </EdgeSwipeBack>
  );
};
