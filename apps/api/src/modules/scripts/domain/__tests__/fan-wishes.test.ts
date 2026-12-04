import { FAN_WISHES_SETTING_OFF, type FanWishesSetting } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { countsForWishes, wishBoard, wishesReady, type WishFan, type WishReading } from '../fan-wishes';

// Invented values only (rule 8 bis): none is a setting of the agency.
const NOW = new Date('2026-12-04T12:00:00.000Z');
const SETTING: FanWishesSetting = { enabled: true, windowDays: 10, fromTier: 'payer', minFans: 2 };

interface Script {
  readonly ref: string;
  readonly words: readonly string[];
}

// A plain reading for the test: words in any order, an item met when all its words are the script's.
const words = (item: string): string[] =>
  item
    .toLowerCase()
    .split(/\s+/u)
    .filter((word) => word.length >= 3)
    .map((word) => word.replace(/s$/u, ''));
const reading: WishReading<Script> = {
  keyOf: (item) => [...new Set(words(item))].sort().join(' '),
  meets: (script, item) => words(item).every((word) => script.words.includes(word)),
};

const fan = (overrides: Partial<WishFan>): WishFan => ({
  tier: 'payer',
  spentMinor: 1000,
  notedAt: new Date('2026-12-02T12:00:00.000Z'),
  outfits: [],
  desires: [],
  received: new Set(),
  ...overrides,
});

const board = (
  fans: readonly WishFan[],
  scripts: readonly Script[] = [],
  setting: FanWishesSetting = SETTING,
  refuses: (item: string) => boolean = () => false,
) => wishBoard({ setting, fans, scripts, refuses, reading, now: NOW });

describe('wishesReady', () => {
  it('is off until the owner turns it on and types every number', () => {
    expect(wishesReady(FAN_WISHES_SETTING_OFF)).toBe(false);
    expect(wishesReady({ ...SETTING, minFans: null })).toBe(false);
    expect(wishesReady({ ...SETTING, enabled: false })).toBe(false);
    expect(wishesReady(SETTING)).toBe(true);
  });
});

describe('countsForWishes', () => {
  it('counts a fan from the setting’s tier up, his card written within the window', () => {
    const setting = { windowDays: 10, fromTier: 'good' as const };
    expect(countsForWishes(fan({ tier: 'whale' }), setting, NOW)).toBe(true);
    expect(countsForWishes(fan({ tier: 'good' }), setting, NOW)).toBe(true);
    expect(countsForWishes(fan({ tier: 'payer' }), setting, NOW)).toBe(false);
    expect(countsForWishes(fan({ tier: null }), setting, NOW)).toBe(false);
    expect(countsForWishes(fan({ tier: 'new' }), { ...setting, fromTier: 'payer' }, NOW)).toBe(false);
    const old = fan({ tier: 'whale', notedAt: new Date('2026-11-20T12:00:00.000Z') });
    expect(countsForWishes(old, setting, NOW)).toBe(false);
  });
});

describe('wishBoard', () => {
  it('proposes nothing while the setting is off', () => {
    expect(board([fan({ outfits: ['bas noirs'] })], [], FAN_WISHES_SETTING_OFF)).toEqual({
      fans: 0,
      whales: 0,
      wishes: [],
      ideas: [],
      refused: [],
    });
  });

  it('groups an envie said in other words, each fan once, the most said wording as its label', () => {
    const result = board([
      fan({ outfits: ['bas noirs', 'noirs bas'] }),
      fan({ outfits: ['bas noirs'] }),
      fan({ outfits: ['noirs bas'], tier: 'whale', spentMinor: 5000 }),
    ]);
    expect(result.wishes).toEqual([
      {
        key: 'ba noir',
        label: 'bas noirs',
        kind: 'outfit',
        fans: 3,
        whales: 1,
        spentMinor: 7000,
        scripts: 0,
        unserved: 3,
        coverage: 'missing',
      },
    ]);
    expect(result).toMatchObject({ fans: 3, whales: 1, ideas: ['ba noir'] });
  });

  it('tells a covered envie from one whose scripts its fans already received', () => {
    const scripts = [{ ref: 's1', words: ['robe', 'rouge'] }];
    const covered = board([fan({ outfits: ['robe rouge'] }), fan({ outfits: ['robe rouge'] })], scripts);
    expect(covered.wishes[0]).toMatchObject({ scripts: 1, unserved: 0, coverage: 'covered' });
    expect(covered.ideas).toEqual([]);
    const seen = board(
      [
        fan({ outfits: ['robe rouge'], received: new Set(['s1']) }),
        fan({ outfits: ['robe rouge'], received: new Set(['s1']) }),
        fan({ outfits: ['robe rouge'] }),
      ],
      scripts,
    );
    expect(seen.wishes[0]).toMatchObject({ fans: 3, scripts: 1, unserved: 2, coverage: 'seen' });
    expect(seen.ideas).toEqual(['robe rouge']);
  });

  it('proposes an envie from the owner’s number of unserved fans, the most unserved, then whales, first', () => {
    const result = board([
      fan({ outfits: ['robe rouge', 'talons'] }),
      fan({ outfits: ['robe rouge'], desires: ['plage'] }),
      fan({ outfits: ['talons'], desires: ['plage'], tier: 'whale' }),
      fan({ desires: ['plage'] }),
      fan({ desires: ['chemise'] }),
    ]);
    expect(result.ideas).toEqual(['plage', 'talon', 'robe rouge']);
    expect(result.wishes.find((wish) => wish.key === 'plage')).toMatchObject({ kind: 'desire', fans: 3 });
    const twice = [fan({ desires: ['chemise'] }), fan({ desires: ['chemise'] })];
    expect(board(twice, [], { ...SETTING, minFans: 1 }).ideas).toEqual(['chemise']);
  });

  it('never shows nor proposes an envie of one fan alone, whatever the setting', () => {
    const result = board(
      [fan({ outfits: ['robe rouge', 'latex'] }), fan({ outfits: ['robe rouge'] })],
      [],
      { ...SETTING, minFans: 1 },
      (item) => item.includes('latex'),
    );
    expect(result.wishes.map((wish) => wish.key)).toEqual(['robe rouge']);
    expect(result.refused).toEqual([]);
    expect(result.fans).toBe(2);
  });

  it('counts apart what her persona refuses and never proposes it', () => {
    const result = board(
      [fan({ outfits: ['latex', 'robe rouge'] }), fan({ outfits: ['latex', 'robe rouge'] })],
      [],
      SETTING,
      (item) => item.includes('latex'),
    );
    expect(result.refused).toEqual([{ label: 'latex', fans: 2 }]);
    expect(result.wishes.map((wish) => wish.key)).toEqual(['robe rouge']);
    expect(result.ideas).toEqual(['robe rouge']);
  });

  it('leaves out fans outside the window or below the tier, and envies of no word', () => {
    const result = board([
      fan({ outfits: ['robe rouge'], notedAt: new Date('2026-11-01T00:00:00.000Z') }),
      fan({ outfits: ['robe rouge'], tier: null }),
      fan({ outfits: ['  ', 'a'] }),
    ]);
    expect(result).toMatchObject({ fans: 1, wishes: [] });
  });
});
