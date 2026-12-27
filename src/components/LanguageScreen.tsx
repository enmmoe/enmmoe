import React, { useState, useMemo } from 'react';
import { Check, Search } from 'lucide-react';
import { BackButton } from './BackButton';
import {
  useLanguage,
  SUPPORTED_LANGUAGES,
  LanguageCode,
  SupportedLanguage,
} from '../utils/i18n';
import { AppIcon, EmptyState, SearchBar } from './ui';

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

  const renderRow = (lang: SupportedLanguage) => {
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
          <AppIcon icon={Check} size="md" weight="emphasis" className="text-[#0A84FF]" />
        )}
      </button>
    );
  };

  return (
    <div
      id="ios-language-screen"
      dir={isRtl ? 'rtl' : 'ltr'}
      className="min-h-full w-full overflow-x-hidden flex flex-col bg-[#F2F2F7] dark:bg-black text-black dark:text-white select-none"
    >
      <header className="sticky top-0 z-30 bg-white/92 dark:bg-[#1C1C1E]/92 backdrop-blur-md pt-safe border-b border-black/[0.06] dark:border-white/[0.08]">
        <div className="max-w-2xl mx-auto h-12 px-4 flex items-center justify-between gap-2">
          <div className="min-w-[76px] shrink-0 flex items-center justify-start">
            <BackButton id="btn-language-back" onClick={onBack} />
          </div>

          <h1 className="text-[17px] font-semibold tracking-tight truncate text-center">
            {t('settings_language', 'Language')}
          </h1>

          <div className="min-w-[76px] shrink-0" />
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

      <div className="flex-1 overflow-y-auto w-full max-w-2xl mx-auto pb-12">
        {searchQuery.trim() && filteredLanguages.length === 0 ? (
          <EmptyState
            icon={<Search className="w-7 h-7" />}
            title={t('search_language', 'Search languages')}
            description={`"${searchQuery}"`}
            actionLabel={t('clear_search', 'Clear Search')}
            onAction={() => setSearchQuery('')}
          />
        ) : (
          <div className="w-full bg-white dark:bg-[#1C1C1E] divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            {filteredLanguages.map(renderRow)}
          </div>
        )}
      </div>
    </div>
  );
};
