import fs from 'fs';
import path from 'path';
import { SUPPORTED_LANGUAGES, RTL_LANGUAGE_CODES } from '../src/utils/languages';
import { UI_TRANSLATIONS, loadLanguageCatalog } from '../src/utils/i18n';
import { TRANSLATIONS } from '../src/utils/translations';
import { EXTENDED_TRANSLATIONS } from '../src/utils/translationsExtended';
import {
  NEW_LANGUAGE_TRANSLATIONS,
  SUPPLEMENTAL_CORE_KEYS,
} from '../src/utils/translationsNewLangs';
import { GAP_FILL_TRANSLATIONS } from '../src/utils/translationsGapFill';
import { ACTION_AUDIT_TRANSLATIONS } from '../src/utils/translationsActions';
import { MESSAGES_AUDIT_TRANSLATIONS } from '../src/utils/translationsMessages';
import { COMPLETE_TRANSLATIONS_PART1 } from '../src/utils/translationsCompletePart1';
import { COMPLETE_TRANSLATIONS_PART2 } from '../src/utils/translationsCompletePart2';
import { COMPLETE_TRANSLATIONS_GAME } from '../src/utils/translationsCompleteGame';
import { ADDITIONAL_COMPLETE_TRANSLATIONS } from '../src/utils/translationsAdditionalComplete';
import { UPGRADE_COMPLETE_TRANSLATIONS_PART1 } from '../src/utils/translationsUpgradePart1';
import { UPGRADE_COMPLETE_TRANSLATIONS_PART2 } from '../src/utils/translationsUpgradePart2';
import { STUDIO_COMPLETE_TRANSLATIONS_PART1 } from '../src/utils/translationsStudioPart1';
import { STUDIO_COMPLETE_TRANSLATIONS_PART2 } from '../src/utils/translationsStudioPart2';
import { REDESIGN_COMPLETE_TRANSLATIONS } from '../src/utils/translationsRedesignComplete';

const PLACEHOLDER_RE = /\{\{?([a-zA-Z0-9_]+)\}?\}/g;
function extractPlaceholders(str: string): string {
  return Array.from(str.matchAll(PLACEHOLDER_RE))
    .map((m) => m[1])
    .sort()
    .join(',');
}

function expandKeyFirst(
  cat: Record<string, Record<string, string>>,
  code: string
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, m] of Object.entries(cat)) {
    if (m && typeof m[code] === 'string') out[k] = m[code];
  }
  return out;
}

function collectSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'dist', '.git', 'data'].includes(entry.name)) continue;
      collectSourceFiles(full, out);
    } else if (/\.(tsx|ts)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

// 1. Catalog duplicate key detection across files (and within raw sources)
const rawCatalogFiles = [
  { name: 'src/utils/translations.ts', data: TRANSLATIONS as Record<string, Record<string, string>> },
  {
    name: 'src/utils/translationsExtended.ts',
    data: EXTENDED_TRANSLATIONS as Record<string, Record<string, string>>,
  },
  {
    name: 'src/utils/translationsNewLangs.ts:NEW',
    data: NEW_LANGUAGE_TRANSLATIONS as Record<string, Record<string, string>>,
  },
  {
    name: 'src/utils/translationsNewLangs.ts:SUPP',
    data: SUPPLEMENTAL_CORE_KEYS as Record<string, Record<string, string>>,
  },
  {
    name: 'src/utils/translationsGapFill.ts',
    data: GAP_FILL_TRANSLATIONS as Record<string, Record<string, string>>,
  },
  {
    name: 'src/utils/translationsActions.ts',
    data: { en: expandKeyFirst(ACTION_AUDIT_TRANSLATIONS, 'en') } as Record<string, Record<string, string>>,
  },
  {
    name: 'src/utils/translationsMessages.ts',
    data: { en: expandKeyFirst(MESSAGES_AUDIT_TRANSLATIONS, 'en') } as Record<string, Record<string, string>>,
  },
  {
    name: 'src/utils/translationsCompletePart1.ts',
    data: { en: expandKeyFirst(COMPLETE_TRANSLATIONS_PART1, 'en') } as Record<string, Record<string, string>>,
  },
  {
    name: 'src/utils/translationsCompletePart2.ts',
    data: { en: expandKeyFirst(COMPLETE_TRANSLATIONS_PART2, 'en') } as Record<string, Record<string, string>>,
  },
  {
    name: 'src/utils/translationsCompleteGame.ts',
    data: { en: expandKeyFirst(COMPLETE_TRANSLATIONS_GAME, 'en') } as Record<string, Record<string, string>>,
  },
  {
    name: 'src/utils/translationsAdditionalComplete.ts',
    data: { en: expandKeyFirst(ADDITIONAL_COMPLETE_TRANSLATIONS, 'en') } as Record<string, Record<string, string>>,
  },
  {
    name: 'src/utils/translationsUpgradePart1.ts',
    data: { en: expandKeyFirst(UPGRADE_COMPLETE_TRANSLATIONS_PART1, 'en') } as Record<string, Record<string, string>>,
  },
  {
    name: 'src/utils/translationsUpgradePart2.ts',
    data: { en: expandKeyFirst(UPGRADE_COMPLETE_TRANSLATIONS_PART2, 'en') } as Record<string, Record<string, string>>,
  },
  {
    name: 'src/utils/translationsStudioPart1.ts',
    data: { en: expandKeyFirst(STUDIO_COMPLETE_TRANSLATIONS_PART1, 'en') } as Record<string, Record<string, string>>,
  },
  {
    name: 'src/utils/translationsStudioPart2.ts',
    data: { en: expandKeyFirst(STUDIO_COMPLETE_TRANSLATIONS_PART2, 'en') } as Record<string, Record<string, string>>,
  },
  {
    name: 'src/utils/translationsRedesignComplete.ts',
    data: { en: expandKeyFirst(REDESIGN_COMPLETE_TRANSLATIONS, 'en') } as Record<string, Record<string, string>>,
  },
];

// Dynamically check source files for intra-file duplicates
const auditFilePaths = [
  'src/utils/i18n.tsx',
  'src/utils/translations.ts',
  'src/utils/translationsExtended.ts',
  'src/utils/translationsNewLangs.ts',
  'src/utils/translationsGapFill.ts',
  'src/utils/translationsActions.ts',
  'src/utils/translationsMessages.ts',
  'src/utils/translationsCompletePart1.ts',
  'src/utils/translationsCompletePart2.ts',
  'src/utils/translationsCompleteGame.ts',
  'src/utils/translationsAdditionalComplete.ts',
  'src/utils/translationsUpgradePart1.ts',
  'src/utils/translationsUpgradePart2.ts',
  'src/utils/translationsStudioPart1.ts',
  'src/utils/translationsStudioPart2.ts',
  'src/utils/translationsRedesignComplete.ts',
].filter((p) => fs.existsSync(p));

// Parse ADDITIONAL_UI_TRANSLATIONS from src/utils/i18n.tsx so it is audited directly too
function parseAdditionalUiTranslations(): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  const i18nSrc = fs.readFileSync('src/utils/i18n.tsx', 'utf8');
  const startIdx = i18nSrc.indexOf('const ADDITIONAL_UI_TRANSLATIONS');
  const endIdx = i18nSrc.indexOf('export const UI_TRANSLATIONS');
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) return out;
  const block = i18nSrc.slice(startIdx, endIdx);
  let currentLang = '';
  for (const line of block.split('\n')) {
    const langMatch = line.match(/^\s{2}([a-z]{2,3}):\s*\{/);
    if (langMatch) {
      currentLang = langMatch[1];
      out[currentLang] = out[currentLang] || {};
      continue;
    }
    if (/^\s{2}\},/.test(line)) {
      currentLang = '';
      continue;
    }
    if (!currentLang) continue;
    const kvMatch = line.match(/^\s{4}([a-zA-Z0-9_]+):\s*(['"])((?:\\.|(?!\2).)*)\2/);
    if (kvMatch) {
      out[currentLang][kvMatch[1]] = kvMatch[3].replace(/\\'/g, "'").replace(/\\"/g, '"');
    }
  }
  return out;
}
const additionalUiRaw = parseAdditionalUiTranslations();

const intraFileDupes: string[] = [];
for (const fp of auditFilePaths) {
  const src = fs.readFileSync(fp, 'utf8');
  // Detect duplicate keys inside each top-level language block heuristically
  let currentLang = '';
  let seen = new Set<string>();
  const lines = src.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const langMatch = lines[i].match(/^\s{2}([a-z]{2,3}):\s*\{/);
    if (langMatch) {
      currentLang = langMatch[1];
      seen = new Set();
      continue;
    }
    if (/^\s{2}\},/.test(lines[i])) {
      currentLang = '';
      seen = new Set();
      continue;
    }
    if (!currentLang) continue;
    const keyMatch = lines[i].match(/^\s{4}([a-zA-Z0-9_]+):\s*(?:'|")/);
    if (keyMatch) {
      const k = keyMatch[1];
      if (seen.has(k)) {
        intraFileDupes.push(`${fp}:${i + 1} (${currentLang}.${k})`);
      }
      seen.add(k);
    }
  }
}

const enKeySources = new Map<string, string[]>();
for (const cat of rawCatalogFiles) {
  const enObj = cat.data.en || {};
  for (const k of Object.keys(enObj)) {
    const list = enKeySources.get(k) || [];
    list.push(cat.name);
    enKeySources.set(k, list);
  }
}
const crossFileDupes = Array.from(enKeySources.entries()).filter(([, v]) => v.length > 1);

async function runAudit(): Promise<void> {
await Promise.all(SUPPORTED_LANGUAGES.map((l) => loadLanguageCatalog(l.code)));

// 2. Check every language catalog against EN (missing, empty, placeholder mismatch)
const enDict = UI_TRANSLATIONS.en || {};
const enKeys = Object.keys(enDict);
const missingByLang: Record<string, string[]> = {};
const emptyByLang: Record<string, string[]> = {};
const placeholderMismatches: string[] = [];

for (const lang of SUPPORTED_LANGUAGES) {
  const dict = UI_TRANSLATIONS[lang.code] || {};
  const missing: string[] = [];
  const empty: string[] = [];
  for (const k of enKeys) {
    const val = dict[k];
    if (val === undefined) missing.push(k);
    else if (typeof val !== 'string' || !val.trim()) empty.push(k);
    else {
      const enPh = extractPlaceholders(enDict[k]);
      const langPh = extractPlaceholders(val);
      if (enPh !== langPh) {
        placeholderMismatches.push(`${lang.code}.${k}: expected {${enPh}} got {${langPh}}`);
      }
    }
  }
  if (missing.length) missingByLang[lang.code] = missing;
  if (empty.length) emptyByLang[lang.code] = empty;
}

// 2b. Verify raw presence (BEFORE baseEnglish fallback spread) across ALL catalog sources
const rawMissingEntries: string[] = [];
const rawEmptyEntries: string[] = [];
const keyFirstCatalogs: Array<Record<string, Record<string, string>>> = [
  ACTION_AUDIT_TRANSLATIONS,
  MESSAGES_AUDIT_TRANSLATIONS,
  COMPLETE_TRANSLATIONS_PART1,
  COMPLETE_TRANSLATIONS_PART2,
  COMPLETE_TRANSLATIONS_GAME,
  ADDITIONAL_COMPLETE_TRANSLATIONS,
  UPGRADE_COMPLETE_TRANSLATIONS_PART1,
  UPGRADE_COMPLETE_TRANSLATIONS_PART2,
  STUDIO_COMPLETE_TRANSLATIONS_PART1,
  STUDIO_COMPLETE_TRANSLATIONS_PART2,
  REDESIGN_COMPLETE_TRANSLATIONS,
];
const langFirstCatalogs: Array<Record<string, Record<string, string>>> = [
  TRANSLATIONS as Record<string, Record<string, string>>,
  additionalUiRaw,
  EXTENDED_TRANSLATIONS as Record<string, Record<string, string>>,
  NEW_LANGUAGE_TRANSLATIONS as Record<string, Record<string, string>>,
  SUPPLEMENTAL_CORE_KEYS as Record<string, Record<string, string>>,
  GAP_FILL_TRANSLATIONS as Record<string, Record<string, string>>,
];
for (const lang of SUPPORTED_LANGUAGES) {
  if (lang.code === 'en') continue;
  for (const k of enKeys) {
    let foundValue: string | undefined;
    for (const cat of langFirstCatalogs) {
      if (cat[lang.code] && typeof cat[lang.code][k] === 'string') {
        foundValue = cat[lang.code][k];
      }
    }
    for (const cat of keyFirstCatalogs) {
      if (cat[k] && typeof cat[k][lang.code] === 'string') {
        foundValue = cat[k][lang.code];
      }
    }
    if (foundValue === undefined) {
      rawMissingEntries.push(`${lang.code}.${k}`);
    } else if (!foundValue.trim()) {
      rawEmptyEntries.push(`${lang.code}.${k}`);
    }
  }
}

// 2c. Accidental English fallback detection (strict for non-Latin scripts outside narrow brand/universal allowlist)
const NON_LATIN_LANGS = new Set(['am', 'ar', 'bn', 'fa', 'hi', 'ja', 'ko', 'my', 'ru', 'th', 'ti', 'uk', 'ur', 'zh']);
const UNIVERSAL_OR_BRAND_KEYS = new Set([
  'email_placeholder_example', // universal placeholder format: name@example.com
  'enmmoe_premium',            // product brand name
  'pulse',                     // enmmoe feature/tab brand name
  'webtoons',                  // genre/product term
  'top_n',                     // loanword "Top {count}"
  'delete_keyword',            // exact confirmation literal: DELETE
  'studio_slug_placeholder',   // URL slug format example: echoes-of-dawn
]);
const accidentalNonLatinEnFallbacks: string[] = [];
const latinIdenticalToEnKeys = new Map<string, string[]>();
for (const k of enKeys) {
  const enVal = enDict[k];
  for (const lang of SUPPORTED_LANGUAGES) {
    if (lang.code === 'en') continue;
    const val = UI_TRANSLATIONS[lang.code]?.[k];
    if (val === enVal) {
      if (NON_LATIN_LANGS.has(lang.code)) {
        if (!UNIVERSAL_OR_BRAND_KEYS.has(k)) {
          accidentalNonLatinEnFallbacks.push(`${lang.code}.${k}: ${JSON.stringify(val)}`);
        }
      } else if (!UNIVERSAL_OR_BRAND_KEYS.has(k)) {
        if (!latinIdenticalToEnKeys.has(k)) latinIdenticalToEnKeys.set(k, []);
        latinIdenticalToEnKeys.get(k)!.push(lang.code);
      }
    }
  }
}

// 3. Scan frontend files for t('key', fallback) calls missing from EN catalog
const srcFiles = collectSourceFiles('src').filter(
  (f) => !f.includes('translations') && !f.endsWith('i18n.tsx') && !f.endsWith('languages.ts')
);

const missingUsedKeys = new Map<string, { fallback: string; refs: string[] }>();
for (const f of srcFiles) {
  const content = fs.readFileSync(f, 'utf8');
  const lines = content.split('\n');
  lines.forEach((line, idx) => {
    for (const m of line.matchAll(
      /\bt\(\s*['"]([a-zA-Z0-9_]+)['"](?:\s*,\s*(['"`])((?:\\.|(?!\2).)*)\2)?/g
    )) {
      const key = m[1];
      const fb = m[3] || '';
      if (enDict[key] === undefined) {
        if (!missingUsedKeys.has(key)) missingUsedKeys.set(key, { fallback: fb, refs: [] });
        missingUsedKeys.get(key)!.refs.push(`${f}:${idx + 1}`);
        if (!missingUsedKeys.get(key)!.fallback && fb) missingUsedKeys.get(key)!.fallback = fb;
      }
    }
  });
}

// 4. Scan JSX files for hardcoded user-facing strings (text nodes + aria-label/placeholder/title)
const HARDCODED_ATTR_RE =
  /\b(aria-label|placeholder|title)\s*=\s*"([^"]*?[A-Za-z]{2,}[^"]*?)"/g;
const JSX_TEXT_RE = />\s*([A-Z][^<>{}\n"'`]{1,80}?)\s*</g;

const IGNORE_TEXT = new Set([
  'enmmoe',
  'Telegram',
  'WhatsApp',
  'X',
  'OK',
  'XL',
  'SMS',
  'ID',
  'URL',
  'PDF',
  'HD',
  'SVG',
  'PNG',
  'JPG',
  'MP3',
  'MP4',
  'v2.0',
  'UI',
]);

const hardcodedAttrs: Array<{ file: string; line: number; attr: string; text: string }> = [];
const hardcodedTexts: Array<{ file: string; line: number; text: string }> = [];

for (const f of srcFiles) {
  if (!f.endsWith('.tsx')) continue;
  const lines = fs.readFileSync(f, 'utf8').split('\n');
  let inComment = false;
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('/*')) inComment = true;
    if (inComment) {
      if (trimmed.includes('*/')) inComment = false;
      return;
    }
    if (trimmed.startsWith('//') || trimmed.startsWith('import ') || trimmed.startsWith('export type')) {
      return;
    }
    for (const m of line.matchAll(HARDCODED_ATTR_RE)) {
      const val = m[2].trim();
      if (IGNORE_TEXT.has(val) || val.startsWith('http') || /^#[0-9a-f]{3,8}$/i.test(val)) continue;
      hardcodedAttrs.push({ file: f, line: idx + 1, attr: m[1], text: val });
    }
    for (const m of line.matchAll(JSX_TEXT_RE)) {
      const val = m[1].trim();
      const matchStart = m.index ?? 0;
      const beforeMatch = line.slice(Math.max(0, matchStart - 16), matchStart + 1);
      // Skip TypeScript generic return types like `=> Promise<void>` or `Array<string>`
      if (/\b(?:Promise|Array|Record|Map|Set|Partial|Readonly|React\.ReactNode)$/.test(val) && /=>\s*$|:\s*$/.test(beforeMatch)) {
        continue;
      }
      // Skip numeric comparison expressions like `=> Math.abs(e.xPercent - playerX) < 12`
      if (val.startsWith('Math.abs(') && line.slice(matchStart + m[0].length - 1).trimStart().startsWith('<')) {
        continue;
      }
      if (
        IGNORE_TEXT.has(val) ||
        val.includes('className') ||
        val.includes('=>') ||
        /^[A-Z0-9_]+$/.test(val) ||
        /^\d+$/.test(val)
      ) {
        continue;
      }
      hardcodedTexts.push({ file: f, line: idx + 1, text: val });
    }
  });
}

// 5. Check language registry uniqueness & RTL set
const langCodes = SUPPORTED_LANGUAGES.map((l) => l.code);
const duplicateLangCodes = langCodes.filter((c, i) => langCodes.indexOf(c) !== i);
const expectedRtl = 'ar,fa,ur';
const actualRtl = Array.from(RTL_LANGUAGE_CODES).sort().join(',');
const rtlMismatch = actualRtl !== expectedRtl;

// Output summary
console.log('=== ENMMOE I18N AUDIT REPORT ===');
console.log(`Languages registered: ${SUPPORTED_LANGUAGES.length} (duplicates: ${duplicateLangCodes.length})`);
console.log(`RTL languages: ${actualRtl} (expected: ${expectedRtl}, ok: ${!rtlMismatch})`);
console.log(`ADDITIONAL_UI_TRANSLATIONS raw blocks parsed: ${Object.keys(additionalUiRaw).length} langs (${Object.keys(additionalUiRaw.en || {}).length} en keys)`);
console.log(`Total EN catalog keys: ${enKeys.length}`);
console.log(`Cross-file duplicate EN keys: ${crossFileDupes.length}`);
if (crossFileDupes.length) {
  for (const [k, s] of crossFileDupes) console.log(`  DUP: ${k} (${s.join(', ')})`);
}
console.log(`Intra-file duplicate keys: ${intraFileDupes.length}`);
for (const d of intraFileDupes.slice(0, 20)) console.log(`  INTRA: ${d}`);
console.log(`Missing keys in merged UI_TRANSLATIONS: ${Object.values(missingByLang).reduce((a, b) => a + b.length, 0)}`);
console.log(`Empty values in merged UI_TRANSLATIONS: ${Object.values(emptyByLang).reduce((a, b) => a + b.length, 0)}`);
console.log(`Raw missing non-EN entries (before EN fallback): ${rawMissingEntries.length}`);
for (const m of rawMissingEntries.slice(0, 20)) console.log(`  RAW_MISS: ${m}`);
console.log(`Raw empty non-EN entries: ${rawEmptyEntries.length}`);
for (const m of rawEmptyEntries.slice(0, 20)) console.log(`  RAW_EMPTY: ${m}`);
console.log(`Accidental non-Latin EN fallbacks (excl. brand/universal allowlist): ${accidentalNonLatinEnFallbacks.length}`);
for (const m of accidentalNonLatinEnFallbacks.slice(0, 20)) console.log(`  EN_FALLBACK: ${m}`);
console.log(`Latin-script keys identical to EN (informational cognates/loanwords, excl. allowlist): ${latinIdenticalToEnKeys.size}`);
console.log(`Placeholder mismatches: ${placeholderMismatches.length}`);
for (const p of placeholderMismatches.slice(0, 20)) console.log(`  PH: ${p}`);
console.log(`\nMissing t() keys referenced in code but absent from EN catalog: ${missingUsedKeys.size}`);
for (const [k, info] of missingUsedKeys.entries()) {
  console.log(`  ${k} | fallback=${JSON.stringify(info.fallback)} | refs=${info.refs.slice(0, 2).join(', ')}`);
}
console.log(`\nHardcoded attributes (aria-label/placeholder/title): ${hardcodedAttrs.length}`);
console.log(`Hardcoded JSX text nodes: ${hardcodedTexts.length}`);

// Group hardcoded counts by file
const byFile = new Map<string, number>();
for (const h of hardcodedAttrs) byFile.set(h.file, (byFile.get(h.file) || 0) + 1);
for (const h of hardcodedTexts) byFile.set(h.file, (byFile.get(h.file) || 0) + 1);
const topFiles = Array.from(byFile.entries()).sort((a, b) => b[1] - a[1]);
if (topFiles.length) {
  console.log('\nTop files with hardcoded strings:');
  for (const [f, count] of topFiles.slice(0, 25)) {
    console.log(`  ${String(count).padStart(4)}  ${f}`);
  }
}

const strictFail =
  process.argv.includes('--strict') &&
  (duplicateLangCodes.length > 0 ||
    rtlMismatch ||
    crossFileDupes.length > 0 ||
    intraFileDupes.length > 0 ||
    Object.keys(missingByLang).length > 0 ||
    Object.keys(emptyByLang).length > 0 ||
    rawMissingEntries.length > 0 ||
    rawEmptyEntries.length > 0 ||
    accidentalNonLatinEnFallbacks.length > 0 ||
    placeholderMismatches.length > 0 ||
    missingUsedKeys.size > 0 ||
    hardcodedAttrs.length > 0 ||
    hardcodedTexts.length > 0);
if (strictFail) process.exit(1);
}

runAudit().catch((err) => {
  console.error('i18n-audit failed:', err);
  process.exit(1);
});
