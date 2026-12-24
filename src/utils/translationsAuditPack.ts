import type { LanguageCode } from './languages';
import { ACTION_AUDIT_TRANSLATIONS } from './translationsActions';
import { MESSAGES_AUDIT_TRANSLATIONS } from './translationsMessages';
import { COMPLETE_TRANSLATIONS_PART1 } from './translationsCompletePart1';
import { COMPLETE_TRANSLATIONS_PART2 } from './translationsCompletePart2';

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

export function getAuditLanguageEntries(code: LanguageCode): Record<string, string> {
  return {
    ...expand(ACTION_AUDIT_TRANSLATIONS, code),
    ...expand(MESSAGES_AUDIT_TRANSLATIONS, code),
    ...expand(COMPLETE_TRANSLATIONS_PART1, code),
    ...expand(COMPLETE_TRANSLATIONS_PART2, code),
  };
}
