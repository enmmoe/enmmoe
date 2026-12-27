import type { LanguageCode } from './languages';
import { COMPLETE_TRANSLATIONS_GAME } from './translationsCompleteGame';
import { ADDITIONAL_COMPLETE_TRANSLATIONS } from './translationsAdditionalComplete';
import { UPGRADE_COMPLETE_TRANSLATIONS_PART1 } from './translationsUpgradePart1';
import { UPGRADE_COMPLETE_TRANSLATIONS_PART2 } from './translationsUpgradePart2';
import { STUDIO_COMPLETE_TRANSLATIONS_PART1 } from './translationsStudioPart1';
import { STUDIO_COMPLETE_TRANSLATIONS_PART2 } from './translationsStudioPart2';
import { REDESIGN_COMPLETE_TRANSLATIONS } from './translationsRedesignComplete';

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
    ...expand(UPGRADE_COMPLETE_TRANSLATIONS_PART1, code),
    ...expand(UPGRADE_COMPLETE_TRANSLATIONS_PART2, code),
    ...expand(STUDIO_COMPLETE_TRANSLATIONS_PART1, code),
    ...expand(STUDIO_COMPLETE_TRANSLATIONS_PART2, code),
    ...expand(REDESIGN_COMPLETE_TRANSLATIONS, code),
  };
}
