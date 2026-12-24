import type { LanguageCode } from './languages';
import { COMPLETE_TRANSLATIONS_GAME } from './translationsCompleteGame';
import { ADDITIONAL_COMPLETE_TRANSLATIONS } from './translationsAdditionalComplete';

const expand = (
  catalog: Record<string, Record<LanguageCode, string>>,
  code: LanguageCode
): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [key, map] of Object.entries(catalog)) {
    if (map && typeof map[code] === 'string') {
      out[key] = map[code];
    }
  }
  return out;
};

export function getGameAndExtraLanguageEntries(code: LanguageCode): Record<string, string> {
  return {
    ...expand(COMPLETE_TRANSLATIONS_GAME, code),
    ...expand(ADDITIONAL_COMPLETE_TRANSLATIONS, code),
  };
}
