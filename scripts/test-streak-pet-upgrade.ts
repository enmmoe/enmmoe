import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SocialConversation } from '../src/types';
import {
  PET_STAGE_THRESHOLDS,
  getCanonicalPetStage,
  getChatStreakStatus,
  getLocalDateKey,
  loadStoredCompanionPosition,
  normalizeClothingId,
  normalizePetSpecies,
  resolveConversationCompanion,
  saveStoredCompanionPosition,
} from '../src/utils/streaks';
import { StreakFlamePill, EnmmoeFlame } from '../src/components/EnmmoeFlame';
import { StreakPetSpriteSvg } from '../src/components/StreakPetCompanion';
import { LanguageProvider } from '../src/utils/i18n';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
}

function makeConversation(overrides: Partial<SocialConversation> = {}): SocialConversation {
  return {
    id: 'conv-test-1',
    type: 'direct',
    title: 'Mina',
    participants: [
      {
        id: 'u-partner',
        name: 'Mina',
        username: 'mina',
        avatar: '',
        isOnline: false,
      },
    ],
    unreadCount: 0,
    messages: [],
    ...overrides,
  };
}

async function run(): Promise<void> {
  const now = new Date('2026-06-15T14:00:00Z');
  const todayKey = getLocalDateKey(now);
  const yesterdayDate = new Date(now.getTime() - 24 * 3600 * 1000);
  const yesterdayKey = getLocalDateKey(yesterdayDate);
  const threeDaysAgoKey = getLocalDateKey(new Date(now.getTime() - 3 * 24 * 3600 * 1000));

  await test('Canonical model unifies petState and legacy companionPet cleanly', () => {
    const conv = makeConversation({
      chatStreak: {
        currentStreak: 4,
        longestStreak: 5,
        lastCompletedDate: todayKey,
        lastSentDateByUser: { 'u-me': todayKey, 'u-partner': todayKey },
      },
      petState: {
        name: 'Mochi',
        xp: 120,
        level: 2,
        stage: 'kitten',
        equippedAccessory: 'blue_collar',
        unlockedAccessories: ['none', 'blue_collar'],
        totalMessagesCount: 12,
        totalMediaSharedCount: 2,
        totalMutualDays: 4,
        dailyXpByDate: {},
        updatedAt: now.getTime(),
      },
      companionPet: {
        name: 'Snowball',
        species: 'maltese_pup',
        stage: 'sprout',
        happiness: 90,
        energy: 80,
        xp: 340,
        level: 4,
        equippedAccessory: 'star_glasses',
        unlockedAccessories: ['none', 'star_glasses'],
        thoughtTopic: 'chat',
        totalInteractionsCount: 5,
        totalPatsCount: 2,
        totalFeedsCount: 2,
        totalPlaysCount: 1,
        moodOverride: 'joyful',
        recentActivities: [],
        updatedAt: now.getTime(),
      },
    });

    const companion = resolveConversationCompanion(conv, 'u-me', { now });
    assert.equal(companion.id, 'pet:conv-test-1');
    // Preserves legacy custom name when petState still held default 'Mochi'
    assert.equal(companion.name, 'Snowball');
    assert.equal(companion.species, 'maltese_pup');
    // Uses highest XP (340) -> Stage 2 bandana_pup
    assert.equal(companion.xp, 340);
    assert.equal(companion.stage, 'bandana_pup');
    assert.equal(companion.equippedClothing, 'bandana');
    assert.equal(companion.streakDays, 4);
    assert.equal(companion.isHatched, true);
    assert.equal(companion.isFrozen, false);
    assert.equal(companion.status, 'active');
  });

  await test('4-stage XP thresholds and 3-day hatch milestone work deterministically', () => {
    assert.equal(getCanonicalPetStage(0), 'egg');
    assert.equal(getCanonicalPetStage(99), 'egg');
    assert.equal(getCanonicalPetStage(PET_STAGE_THRESHOLDS.pup), 'pup');
    assert.equal(getCanonicalPetStage(PET_STAGE_THRESHOLDS.bandana_pup), 'bandana_pup');
    assert.equal(getCanonicalPetStage(PET_STAGE_THRESHOLDS.vip_pup), 'vip_pup');
    // 3-day longest streak forces hatch to Maltese Pup even if XP < 100
    assert.equal(getCanonicalPetStage(50, 3), 'pup');

    const day2Conv = makeConversation({
      chatStreak: {
        currentStreak: 2,
        longestStreak: 2,
        lastCompletedDate: todayKey,
        lastSentDateByUser: { 'u-me': todayKey, 'u-partner': todayKey },
      },
      petState: {
        name: 'Bori',
        xp: 50,
        level: 1,
        stage: 'egg',
        equippedAccessory: 'none',
        unlockedAccessories: ['none'],
        totalMessagesCount: 4,
        totalMediaSharedCount: 0,
        totalMutualDays: 2,
        dailyXpByDate: {},
        updatedAt: now.getTime(),
      },
    });
    const unhatched = resolveConversationCompanion(day2Conv, 'u-me', { now });
    assert.equal(unhatched.isHatched, false);
    assert.equal(unhatched.stage, 'egg');
    assert.equal(unhatched.daysUntilHatch, 1);

    const day3Conv = makeConversation({
      chatStreak: {
        currentStreak: 3,
        longestStreak: 3,
        lastCompletedDate: todayKey,
        lastSentDateByUser: { 'u-me': todayKey, 'u-partner': todayKey },
      },
      petState: {
        name: 'Bori',
        xp: 100,
        level: 2,
        stage: 'pup',
        equippedAccessory: 'none',
        unlockedAccessories: ['none', 'bandana'],
        totalMessagesCount: 6,
        totalMediaSharedCount: 0,
        totalMutualDays: 3,
        dailyXpByDate: {},
        updatedAt: now.getTime(),
      },
    });
    const hatched = resolveConversationCompanion(day3Conv, 'u-me', { now });
    assert.equal(hatched.isHatched, true);
    assert.equal(hatched.stage, 'pup');
    assert.equal(hatched.daysUntilHatch, 0);
    assert.ok(hatched.unlockedClothing.includes('bandana'));
  });

  await test('6 clothing items & legacy IDs normalize cleanly and species defaults to maltese_pup', () => {
    assert.equal(normalizeClothingId(undefined), 'none');
    assert.equal(normalizeClothingId('blue_collar'), 'bandana');
    assert.equal(normalizeClothingId('cozy_scarf'), 'scarf');
    assert.equal(normalizeClothingId('tiny_glasses'), 'shades');
    assert.equal(normalizeClothingId('beanie'), 'hoodie');
    assert.equal(normalizeClothingId('royal_crown'), 'crown');
    assert.equal(normalizePetSpecies(undefined), 'maltese_pup');
    assert.equal(normalizePetSpecies('ember_fox'), 'ember_fox');
  });

  await test('Expired streak preserves lastCount, shows 0d streakDays, freezes XP mood, and allows restore', () => {
    const expiredConv = makeConversation({
      chatStreak: {
        currentStreak: 9,
        longestStreak: 12,
        lastCompletedDate: threeDaysAgoKey,
        lastSentDateByUser: { 'u-me': threeDaysAgoKey, 'u-partner': threeDaysAgoKey },
      },
    });
    const comp = resolveConversationCompanion(expiredConv, 'u-me', { now });
    assert.equal(comp.status, 'expired');
    assert.equal(comp.mood, 'frozen');
    assert.equal(comp.isFrozen, true);
    assert.equal(comp.streakDays, 0);
    assert.equal(comp.lastCount, 9);
    assert.equal(comp.canRestoreStreak, true);
  });

  await test('At-risk waiting state distinguishes Waiting on partner vs Reply needed', () => {
    const waitingConv = makeConversation({
      chatStreak: {
        currentStreak: 5,
        longestStreak: 5,
        lastCompletedDate: yesterdayKey,
        lastSentDateByUser: { 'u-me': todayKey, 'u-partner': yesterdayKey },
      },
    });
    const waitingComp = resolveConversationCompanion(waitingConv, 'u-me', { now });
    assert.equal(waitingComp.status, 'at_risk');
    assert.equal(waitingComp.mySentToday, true);
    assert.equal(waitingComp.partnerSentToday, false);
    assert.ok(waitingComp.hoursRemaining >= 1 && waitingComp.hoursRemaining <= 24);
  });

  await test('Group streak counts 2+ active members today', () => {
    const info = getChatStreakStatus(
      {
        currentStreak: 6,
        longestStreak: 8,
        lastCompletedDate: todayKey,
        lastSentDateByUser: { 'u-me': todayKey, 'u-2': todayKey, 'u-3': yesterdayKey },
      },
      'u-me',
      'u-2',
      now,
      ['u-me', 'u-2', 'u-3']
    );
    assert.equal(info.status, 'active');
    assert.equal(info.activeMembersToday, 2);
    assert.equal(info.displayCount, 6);
  });

  await test('Position storage helper safely persists and loads offsets', () => {
    saveStoredCompanionPosition('conv-pos-test', { x: 42.6, y: -24.2 });
    const loaded = loadStoredCompanionPosition('conv-pos-test');
    assert.deepEqual(loaded, { x: 43, y: -24 });
  });

  await test('SSR renders StreakFlamePill and StreakPetSpriteSvg with valid SVG xmlns & states', () => {
    const markup = renderToStaticMarkup(
      React.createElement(
        LanguageProvider,
        null,
        React.createElement(
          'div',
          null,
          React.createElement(EnmmoeFlame, { status: 'active' }),
          React.createElement(StreakFlamePill, {
            status: 'expired',
            streakDays: 0,
            ariaLabel: 'Expired',
            onClick: () => {},
          }),
          React.createElement(StreakPetSpriteSvg, {
            species: 'maltese_pup',
            stage: 'pup',
            accessory: 'bandana',
            streakDays: 5,
            status: 'active',
          }),
          React.createElement(StreakPetSpriteSvg, {
            species: 'maltese_pup',
            stage: 'egg',
            streakDays: 1,
            status: 'inactive',
          }),
          React.createElement(StreakPetSpriteSvg, {
            species: 'maltese_pup',
            stage: 'vip_pup',
            accessory: 'shades',
            streakDays: 8,
            status: 'expired',
            isFrozen: true,
          })
        )
      )
    );
    assert.ok(markup.includes('xmlns="http://www.w3.org/2000/svg"'));
    assert.ok(markup.includes('min-w-[44px] min-h-[44px]'));
    assert.ok(markup.includes('pup-ice-'));
    assert.ok(markup.includes('url(#pup-ice-'));
  });

  await test('UI & server files meet accessibility, ergonomics, contrast, and single-source contracts', () => {
    const flameSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/EnmmoeFlame.tsx'), 'utf8');
    const petSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/StreakPetCompanion.tsx'), 'utf8');
    const sheetSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/ChatStreakDetailSheet.tsx'), 'utf8');
    const compSheetSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/ConversationCompanionSheet.tsx'),
      'utf8'
    );
    const messagesSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/MessagesHubView.tsx'), 'utf8');
    const cssSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');

    // Contrast tokens & AppIcon usage
    assert.ok(flameSrc.includes('#C93400'));
    assert.ok(flameSrc.includes('#8F5200'));
    assert.ok(flameSrc.includes('AppIcon'));
    assert.equal(flameSrc.includes('<Hourglass '), false);

    // Unused prop removed & zero raw Lucide icons in detail/companion sheets
    assert.equal(compSheetSrc.includes('externalReactionType'), false);
    assert.ok(compSheetSrc.includes('resolveConversationCompanion'));
    assert.equal(/<\s*(Flame|Sparkles|Heart|Pencil|Check|Snowflake|RotateCcw)\b/.test(sheetSrc), false);
    assert.equal(/<\s*(Sparkles|Heart|Utensils|Gamepad2|Moon|Pencil|Check)\b/.test(compSheetSrc), false);

    // Zero cat/kitten visible copy in UI components (excluding backward-compat stage==='kitten' literal)
    for (const src of [petSrc, sheetSrc, compSheetSrc]) {
      const stripped = src.replace(/stage\s*===\s*'kitten'/g, '');
      assert.equal(/\b(kitten|kitty|black cat|cat)\b/i.test(stripped), false);
    }

    // Ergonomics, RTL, keyboard, dialog, reduced motion, diagonal-striped XP bar
    assert.ok(petSrc.includes('role="dialog"'));
    assert.ok(petSrc.includes("ev.key === 'Escape'"));
    assert.ok(petSrc.includes("e.key === 'Enter' || e.key === ' '"));
    assert.ok(petSrc.includes('getComputedStyle(rootRef.current).direction'));
    assert.ok(petSrc.includes('Math.min(2, Math.max(-56, Math.round(raw.y)))'));
    assert.ok(petSrc.includes('max-w-[calc(100vw-24px)]'));
    assert.ok(petSrc.includes('useReducedMotion()'));

    assert.ok(sheetSrc.includes('enmmoe-xp-striped'));
    assert.ok(sheetSrc.includes('frozen-streak-guidance'));
    assert.ok(sheetSrc.includes('streak-restore-btn'));
    assert.ok(sheetSrc.includes('onTouchStart'));

    assert.ok(messagesSrc.includes('pb-[72px]'));
    assert.ok(messagesSrc.includes('ComposerStreakPetCompanion'));

    assert.ok(cssSrc.includes('enmmoe-ear-wiggle-l'));
    assert.ok(cssSrc.includes('enmmoe-puppy-nod'));
    assert.ok(cssSrc.includes('enmmoe-xp-striped'));
    assert.ok(cssSrc.includes('enmmoe-xp-float'));

    // Server interactions
    assert.ok(serverSrc.includes("action === 'feed'"));
    assert.ok(serverSrc.includes("action === 'restore'"));
    assert.ok(serverSrc.includes("action === 'species'"));
    assert.ok(serverSrc.includes('PET_FEED_COOLDOWN_MS'));
  });

  console.log(`\nStreak & Maltese Pet Upgrade tests: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
