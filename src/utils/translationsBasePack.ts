import type { LanguageCode } from './languages';
import { TRANSLATIONS } from './translations';
import { ADDITIONAL_UI_TRANSLATIONS_NON_EN } from './translationsAdditionalCore';
import { EXTENDED_TRANSLATIONS } from './translationsExtended';
import {
  NEW_LANGUAGE_TRANSLATIONS,
  SUPPLEMENTAL_CORE_KEYS,
} from './translationsNewLangs';
import { GAP_FILL_TRANSLATIONS } from './translationsGapFill';

export function getBaseLanguageEntries(code: LanguageCode): Record<string, string> {
  return {
    ...(TRANSLATIONS[code] || {}),
    ...(ADDITIONAL_UI_TRANSLATIONS_NON_EN[code] || {}),
    ...(EXTENDED_TRANSLATIONS[code] || {}),
    ...(NEW_LANGUAGE_TRANSLATIONS[code] || {}),
    ...(SUPPLEMENTAL_CORE_KEYS[code] || {}),
    ...(GAP_FILL_TRANSLATIONS[code] || {}),
  };
}
