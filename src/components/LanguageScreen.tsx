import React, { useState, useMemo } from 'react';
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
  SearchBar,
} from './ui';

interface LanguageScreenProps {
  onBack: () => void;
  theme?: 'light' | 'dark';
}

export const LanguageScreen: React.FC<LanguageScreenProps> = ({ onBack }) => {
  const { language, setLanguage, t, isRtl } = useLanguage();
  const [searchQuery, setSearchQuery] = useState('');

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
        id="ios-language-screen"
        dir={isRtl ? 'rtl' : 'ltr'}
        className="min-h-full w-full overflow-x-hidden flex flex-col bg-white dark:bg-[#000000] text-black dark:text-white select-none"
      >
        <header className="sticky top-0 z-30 pt-safe bg-white/95 dark:bg-[#000000]/95 backdrop-blur-xl border-0">
          <div className="max-w-2xl mx-auto flex items-center gap-2.5 px-3 min-h-[52px]">
            <BackButton id="btn-language-back" onClick={onBack} />
            <h1 className="text-[17px] font-semibold tracking-tight text-black dark:text-white text-start truncate">
              {t('settings_language', 'Language')}
            </h1>
          </div>
          <div className="max-w-2xl mx-auto px-4 pb-2.5 pt-0.5">
            <SearchBar
              value={searchQuery}
              onChange={setSearchQuery}
              placeholder={t('search_language', 'Search languages')}
              showCancelOnFocus
              cancelLabel={t('cancel', 'Cancel')}
            />
          </div>
        </header>

        <main className="flex-1 w-full max-w-2xl mx-auto pb-[max(3rem,env(safe-area-inset-bottom,12px))] space-y-3 pt-1">
          {searchQuery.trim() && filteredLanguages.length === 0 ? (
            <EmptyState
              icon={<AppIcon icon={Search} size="lg" />}
              title={t('search_language', 'Search languages')}
              description={`"${searchQuery}"`}
              actionLabel={t('clear_search', 'Clear Search')}
              onAction={() => setSearchQuery('')}
            />
          ) : (
            <InsetGroupedSection
              variant="plain"
              className="[&>div]:border-0"
              cardClassName="bg-[#FFFFFF] dark:bg-[#000000]"
              insetDivider="text"
            >
              {filteredLanguages.map((lang) => {
                const isSelected = language === lang.code;
                return (
                  <button
                    key={lang.code}
                    id={`lang-row-${lang.code}`}
                    type="button"
                    onClick={() => handleSelectLanguage(lang.code)}
                    aria-pressed={isSelected}
                    className="w-full min-h-[52px] px-4 py-3.5 flex items-center justify-between gap-3.5 text-start cursor-pointer transition-opacity active:opacity-70"
                  >
                    <div className="min-w-0">
                      <p className="text-[16px] font-normal text-[#000000] dark:text-[#FFFFFF] leading-snug truncate">
                        {lang.nativeName}
                      </p>
                      {lang.name !== lang.nativeName && (
                        <p className="text-[13px] text-[#8E8E93] dark:text-[#98989D] truncate">{lang.name}</p>
                      )}
                    </div>

                    {isSelected && (
                      <Check
                        className="w-5 h-5 text-[#0A84FF] shrink-0"
                        strokeWidth={2}
                        aria-hidden="true"
                      />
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
