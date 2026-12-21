export type LanguageCode =
  | 'en'
  | 'es'
  | 'fr'
  | 'de'
  | 'pt'
  | 'it'
  | 'ru'
  | 'ja'
  | 'ko'
  | 'zh'
  | 'id'
  | 'th'
  | 'vi'
  | 'tr'
  | 'ar'
  | 'hi'
  | 'fil'
  | 'pl'
  | 'nl'
  | 'uk'
  | 'my'
  | 'am'
  | 'ti'
  | 'om'
  | 'so'
  | 'fa'
  | 'ur'
  | 'bn'
  | 'sw';

export interface SupportedLanguage {
  code: LanguageCode;
  name: string;
  nativeName: string;
  flag?: string; // Optional for backward compatibility, unused
  isRtl?: boolean;
  /** True for lower-resource languages where automated/community phrasing may be refined. */
  experimental?: boolean;
}

// Global language registry for enmmoe (29 unique languages, zero duplicates).
// NO flag icons (clean native typography). RTL enabled for ar, fa, ur.
export const SUPPORTED_LANGUAGES: SupportedLanguage[] = [
  { code: 'am', name: 'Amharic', nativeName: 'አማርኛ' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', isRtl: true },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা' },
  { code: 'de', name: 'German', nativeName: 'Deutsch' },
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'es', name: 'Spanish', nativeName: 'Español' },
  { code: 'fa', name: 'Persian', nativeName: 'فارسی', isRtl: true },
  { code: 'fil', name: 'Filipino', nativeName: 'Tagalog' },
  { code: 'fr', name: 'French', nativeName: 'Français' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語' },
  { code: 'ko', name: 'Korean', nativeName: '한국어' },
  { code: 'my', name: 'Burmese', nativeName: 'မြန်မာ' },
  { code: 'nl', name: 'Dutch', nativeName: 'Nederlands' },
  { code: 'om', name: 'Oromo', nativeName: 'Afaan Oromoo', experimental: true },
  { code: 'pl', name: 'Polish', nativeName: 'Polski' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português (Brasil)' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский' },
  { code: 'so', name: 'Somali', nativeName: 'Soomaali', experimental: true },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili' },
  { code: 'th', name: 'Thai', nativeName: 'ไทย' },
  { code: 'ti', name: 'Tigrinya', nativeName: 'ትግርኛ', experimental: true },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe' },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو', isRtl: true },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt' },
  { code: 'zh', name: 'Chinese (Simplified)', nativeName: '简体中文' },
];

export const RTL_LANGUAGE_CODES: ReadonlySet<LanguageCode> = new Set(
  SUPPORTED_LANGUAGES.filter((l) => l.isRtl).map((l) => l.code)
);

export const POPULAR_LANGUAGE_CODES: LanguageCode[] = [
  'en',
  'es',
  'fr',
  'ja',
  'ko',
  'zh',
  'de',
  'pt',
  'ar',
];
