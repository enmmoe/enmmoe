import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { safeStorage } from './storage';
import { apiFetch } from './socialSync';
import {
  LanguageCode,
  SupportedLanguage,
  SUPPORTED_LANGUAGES,
  POPULAR_LANGUAGE_CODES,
  RTL_LANGUAGE_CODES,
} from './languages';
import { ENGLISH_TRANSLATIONS } from './translationsEnglish';

export type { LanguageCode, SupportedLanguage };
export { SUPPORTED_LANGUAGES, POPULAR_LANGUAGE_CODES, RTL_LANGUAGE_CODES };

export const UI_TRANSLATIONS: Record<LanguageCode, Record<string, string>> = {} as Record<
  LanguageCode,
  Record<string, string>
>;

// Seed English synchronously for zero initial-render flicker; non-English
// catalogs fall back to English until their lazy packs finish loading.
SUPPORTED_LANGUAGES.forEach(({ code }) => {
  UI_TRANSLATIONS[code] = code === 'en' ? ENGLISH_TRANSLATIONS : ENGLISH_TRANSLATIONS;
});

interface LoadedTranslationPacks {
  getBaseLanguageEntries: (code: LanguageCode) => Record<string, string>;
  getAuditLanguageEntries: (code: LanguageCode) => Record<string, string>;
  getGameAndExtraLanguageEntries: (code: LanguageCode) => Record<string, string>;
}

const loadedLanguages = new Set<LanguageCode>(['en']);
let loadedPacksPromise: Promise<LoadedTranslationPacks> | null = null;

function ensureTranslationPacks(): Promise<LoadedTranslationPacks> {
  if (!loadedPacksPromise) {
    loadedPacksPromise = Promise.all([
      import('./translationsBasePack'),
      import('./translationsAuditPack'),
      import('./translationsGameAndExtraPack'),
    ])
      .then(([basePack, auditPack, gameExtraPack]) => ({
        getBaseLanguageEntries: basePack.getBaseLanguageEntries,
        getAuditLanguageEntries: auditPack.getAuditLanguageEntries,
        getGameAndExtraLanguageEntries: gameExtraPack.getGameAndExtraLanguageEntries,
      }))
      .catch((err) => {
        // Clear failed promise so subsequent attempts can retry
        loadedPacksPromise = null;
        throw err;
      });
  }
  return loadedPacksPromise;
}

export async function loadLanguageCatalog(code: LanguageCode): Promise<void> {
  if (code === 'en' || loadedLanguages.has(code)) return;
  const packs = await ensureTranslationPacks();
  UI_TRANSLATIONS[code] = {
    ...ENGLISH_TRANSLATIONS,
    ...packs.getBaseLanguageEntries(code),
    ...packs.getAuditLanguageEntries(code),
    ...packs.getGameAndExtraLanguageEntries(code),
  };
  loadedLanguages.add(code);
}

const LOCALE_MAP: Partial<Record<LanguageCode, string>> = {
  fil: 'tl-PH',
  zh: 'zh-CN',
  my: 'my-MM',
  am: 'am-ET',
  ti: 'ti-ER',
  om: 'om-ET',
  so: 'so-SO',
  fa: 'fa-IR',
  ur: 'ur-PK',
  bn: 'bn-BD',
  sw: 'sw-KE',
};

export function getIntlLocale(lang: LanguageCode): string {
  return LOCALE_MAP[lang] || lang || 'en';
}

export function formatLocalizedTime(
  value: string | number | Date,
  lang: LanguageCode,
  options?: Intl.DateTimeFormatOptions
): string {
  try {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return String(value ?? '');
    return new Intl.DateTimeFormat(getIntlLocale(lang), {
      hour: '2-digit',
      minute: '2-digit',
      ...options,
    }).format(date);
  } catch {
    return String(value ?? '');
  }
}

export function formatLocalizedDate(
  value: string | number | Date,
  lang: LanguageCode,
  options?: Intl.DateTimeFormatOptions
): string {
  try {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return String(value ?? '');
    return new Intl.DateTimeFormat(getIntlLocale(lang), {
      month: 'short',
      day: 'numeric',
      ...options,
    }).format(date);
  } catch {
    return String(value ?? '');
  }
}

export function formatLocalizedCompactTime(
  value: string | number | Date,
  lang: LanguageCode,
  justNowLabel: string
): string {
  try {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const now = new Date();
    const diffSec = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 1000));
    if (diffSec < 60) return justNowLabel;
    const locale = getIntlLocale(lang);
    const fmtUnit = (amount: number, unit: 'minute' | 'hour' | 'day' | 'week') => {
      try {
        return new Intl.NumberFormat(locale, {
          style: 'unit',
          unit,
          unitDisplay: 'narrow',
        }).format(amount);
      } catch {
        return formatLocalizedDate(date, lang);
      }
    };
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return fmtUnit(diffMin, 'minute');
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return fmtUnit(diffHr, 'hour');
    const diffDays = Math.floor(diffHr / 24);
    if (diffDays < 7) return fmtUnit(diffDays, 'day');
    if (diffDays < 30) return fmtUnit(Math.floor(diffDays / 7), 'week');
    return formatLocalizedDate(
      date,
      lang,
      date.getFullYear() === now.getFullYear()
        ? { month: 'short', day: 'numeric' }
        : { month: 'short', day: 'numeric', year: 'numeric' }
    );
  } catch {
    return '';
  }
}

export function getLocalCalendarDateKey(value: string | number | Date): string {
  try {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  } catch {
    return '';
  }
}

export function getLocalCalendarDayDiff(
  value: string | number | Date,
  now: Date = new Date()
): number | null {
  try {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    return Math.round((startOfToday.getTime() - startOfDate.getTime()) / 86_400_000);
  } catch {
    return null;
  }
}

export function formatLocalizedChatDateSeparator(
  value: string | number | Date,
  lang: LanguageCode,
  yesterdayLabel: string,
  now: Date = new Date()
): string {
  try {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const dayDiff = getLocalCalendarDayDiff(date, now);
    const locale = getIntlLocale(lang);
    const timeStr = formatLocalizedTime(date, lang, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });

    if (dayDiff === 0) {
      return timeStr;
    }
    if (dayDiff === 1) {
      return `${yesterdayLabel} ${timeStr}`;
    }
    if (dayDiff !== null && dayDiff >= 2 && dayDiff < 7) {
      const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' })
        .format(date)
        .toLocaleUpperCase(locale);
      return `${weekday} ${timeStr}`;
    }

    return formatLocalizedDate(
      date,
      lang,
      date.getFullYear() === now.getFullYear()
        ? { month: 'short', day: 'numeric' }
        : { month: 'short', day: 'numeric', year: 'numeric' }
    );
  } catch {
    return '';
  }
}

export function formatLocalizedNumber(value: number, lang: LanguageCode): string {
  try {
    return new Intl.NumberFormat(getIntlLocale(lang)).format(value);
  } catch {
    return String(value);
  }
}

export type TranslationVars = Record<string, string | number>;

function interpolate(template: string, vars?: TranslationVars): string {
  if (!vars) return template;
  return template.replace(/\{\{\s*(\w+)\s*\}\}|\{(\w+)\}/g, (_match, k1, k2) => {
    const key = k1 || k2;
    if (Object.prototype.hasOwnProperty.call(vars, key)) {
      return String(vars[key]);
    }
    return _match;
  });
}

export interface TranslationProviderStatus {
  provider: 'google_cloud_translate';
  configured: boolean;
  missingEnv: string[];
  supportedCount: number;
  cachedEntries: number;
}

export async function fetchTranslationProviderStatus(): Promise<TranslationProviderStatus | null> {
  try {
    const res = await apiFetch('/api/i18n/status', { suppressSessionExpired: true });
    if (!res.ok) return null;
    const data = await res.json();
    if (data && typeof data.configured === 'boolean') {
      return data as TranslationProviderStatus;
    }
    return null;
  } catch {
    return null;
  }
}

export async function requestUiTranslationBatch(params: {
  targetLanguage: LanguageCode;
  items: Array<{ key: string; text: string }>;
  authToken?: string | null;
}): Promise<
  | { ok: true; translations: Record<string, string>; cachedCount: number }
  | { ok: false; configured: boolean; status: number; error: string }
> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (params.authToken) {
      headers.Authorization = `Bearer ${params.authToken}`;
    }
    const res = await apiFetch('/api/i18n/translate-batch', {
      method: 'POST',
      headers,
      suppressSessionExpired: true,
      body: JSON.stringify({
        targetLanguage: params.targetLanguage,
        sourceLanguage: 'en',
        items: params.items,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        configured: data?.configured !== false,
        status: res.status,
        error: data?.error || `Translation service error (${res.status})`,
      };
    }
    return {
      ok: true,
      translations: data.translations || {},
      cachedCount: Number(data.cachedCount || 0),
    };
  } catch {
    return {
      ok: false,
      configured: true,
      status: 0,
      error: 'Translation service unreachable. Using bundled translations.',
    };
  }
}

interface LanguageContextType {
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  t: (key: string, defaultVal?: string, vars?: TranslationVars) => string;
  tPlural: (
    keyBase: string,
    count: number,
    singularFallback: string,
    pluralFallback?: string
  ) => string;
  isRtl: boolean;
}

const LanguageContext = createContext<LanguageContextType>({
  language: 'en',
  setLanguage: () => {},
  t: (key: string, defaultVal?: string, vars?: TranslationVars) =>
    interpolate(defaultVal || key, vars),
  tPlural: (_keyBase: string, count: number, singularFallback: string, pluralFallback?: string) =>
    `${count} ${count === 1 ? singularFallback : pluralFallback || `${singularFallback}s`}`,
  isRtl: false,
});

const syncDocumentLanguage = (lang: LanguageCode) => {
  if (typeof document === 'undefined') return;
  const langObj = SUPPORTED_LANGUAGES.find((l) => l.code === lang);
  document.documentElement.setAttribute('lang', getIntlLocale(lang));
  document.documentElement.setAttribute('dir', langObj?.isRtl ? 'rtl' : 'ltr');
};

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    try {
      const saved = (safeStorage.getItem('enmmoe_language') ||
        safeStorage.getItem('flirthubx_language')) as LanguageCode;
      return saved && SUPPORTED_LANGUAGES.some((l) => l.code === saved) ? saved : 'en';
    } catch {
      return 'en';
    }
  });
  const [catalogVersion, setCatalogVersion] = useState(0);
  const loadSeqRef = useRef(0);
  const languageRef = useRef<LanguageCode>(language);
  languageRef.current = language;

  const setLanguage = useCallback((lang: LanguageCode) => {
    const validLang = SUPPORTED_LANGUAGES.some((l) => l.code === lang) ? lang : 'en';
    setLanguageState(validLang);
    try {
      safeStorage.setItem('enmmoe_language', validLang);
    } catch {
      // ignore
    }
    syncDocumentLanguage(validLang);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('enmmoe:language-changed', { detail: { language: validLang } }));
    }
  }, []);

  useEffect(() => {
    syncDocumentLanguage(language);
    if (language === 'en' || loadedLanguages.has(language)) {
      return;
    }

    let cancelled = false;
    const seq = ++loadSeqRef.current;

    void loadLanguageCatalog(language)
      .then(() => {
        if (!cancelled && loadSeqRef.current === seq) {
          setCatalogVersion((v) => v + 1);
        }
      })
      .catch(() => {
        // Keep English fallback safely if offline or chunk load fails
      });

    return () => {
      cancelled = true;
    };
  }, [language]);

  const t = useCallback((key: string, defaultVal?: string, vars?: TranslationVars): string => {
    const activeLanguage = languageRef.current;
    if (!key) return interpolate(defaultVal || '', vars);
    const currentMap = UI_TRANSLATIONS[activeLanguage] || UI_TRANSLATIONS.en;

    // 1. Direct exact key match
    if (currentMap && currentMap[key]) {
      return interpolate(currentMap[key], vars);
    }

    // 2. Normalized key match (e.g. "Continue Reading" -> "continue_reading")
    const normalizedKey = key.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
    if (currentMap && currentMap[normalizedKey]) {
      return interpolate(currentMap[normalizedKey], vars);
    }

    // 3. Fallback to English value reverse lookup if key was English label
    if (activeLanguage !== 'en' && loadedLanguages.has(activeLanguage) && currentMap && UI_TRANSLATIONS.en) {
      const searchTarget = (defaultVal || key).trim().toLowerCase();
      const matchedKey = Object.keys(UI_TRANSLATIONS.en).find(
        (k) => UI_TRANSLATIONS.en[k]?.toLowerCase() === searchTarget
      );
      if (matchedKey && currentMap[matchedKey]) {
        return interpolate(currentMap[matchedKey], vars);
      }
    }

    // 4. Fallback to English dictionary
    if (UI_TRANSLATIONS.en && UI_TRANSLATIONS.en[key]) {
      return interpolate(UI_TRANSLATIONS.en[key], vars);
    }
    if (UI_TRANSLATIONS.en && UI_TRANSLATIONS.en[normalizedKey]) {
      return interpolate(UI_TRANSLATIONS.en[normalizedKey], vars);
    }

    return interpolate(defaultVal || key, vars);
  }, []);

  const tPlural = useCallback(
    (
      keyBase: string,
      count: number,
      singularFallback: string,
      pluralFallback?: string
    ): string => {
      const activeLanguage = languageRef.current;
      let category: Intl.LDMLPluralRule = count === 1 ? 'one' : 'other';
      try {
        category = new Intl.PluralRules(getIntlLocale(activeLanguage)).select(count);
      } catch {
        category = count === 1 ? 'one' : 'other';
      }
      const formattedCount = formatLocalizedNumber(count, activeLanguage);
      const candidateKey = `${keyBase}_${category}`;
      const currentMap = UI_TRANSLATIONS[activeLanguage] || UI_TRANSLATIONS.en;
      const raw =
        currentMap?.[candidateKey] ||
        currentMap?.[`${keyBase}_${category === 'one' ? 'one' : 'other'}`] ||
        (category === 'one' ? singularFallback : pluralFallback || `${singularFallback}s`);
      if (raw.includes('{count}') || raw.includes('{{count}}')) {
        return interpolate(raw, { count: formattedCount });
      }
      return `${formattedCount} ${raw}`;
    },
    []
  );

  const isRtl = RTL_LANGUAGE_CODES.has(language);

  const contextValue = useMemo(
    () => ({ language, setLanguage, t, tPlural, isRtl }),
    // catalogVersion forces consumers to re-render when a lazy dictionary pack loads
    // while keeping t/tPlural/setLanguage function identities stable.
    [language, catalogVersion, setLanguage, t, tPlural, isRtl]
  );

  return (
    <LanguageContext.Provider value={contextValue}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);
