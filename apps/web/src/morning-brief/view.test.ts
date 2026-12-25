import {
  CreatorIdSchema,
  FanWaitingPageSchema,
  type FanWaitingPage,
  type MorningBriefCreator,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  againstUsual,
  agentSince,
  gestureOf,
  linesOf,
  paceText,
  readingText,
  waitsOf,
  yesterdayText,
} from './view';

/* Invented creators and figures (ADR 0010). */
const LINA = CreatorIdSchema.parse('00000000-0000-4000-8000-00000000a001');
const MAYA = CreatorIdSchema.parse('00000000-0000-4000-8000-00000000a002');
const TALK = '00000000-0000-4000-8000-00000000c001';
const NOW = new Date('2026-12-21T09:00:00Z');
/** The narrow and the plain no-break spaces, as plain ones. */
const plain = (text: string | null): string | null => text?.replace(/[\u00a0\u202f]/gu, ' ') ?? null;

const creator = (over: Partial<MorningBriefCreator> & { name: string }): MorningBriefCreator => ({
  creatorId: LINA,
  revenueMinor: 1000,
  sales: 1,
  agentSales: 0,
  days: [],
  silent: false,
  ...over,
});
const lina = creator({ name: 'Lina Test' });
const maya = creator({ creatorId: MAYA, name: 'Maya Démo', silent: true, sales: 0, revenueMinor: 0 });
const READ = { complete: true, stopped: false, lastReadAt: '2026-12-21T08:00:00.000Z' };

const page = (lines: readonly (readonly [string, number, string | null])[]): FanWaitingPage =>
  FanWaitingPageSchema.parse({
    items: lines.flatMap(([creatorId, , since], i) =>
      since === null
        ? []
        : [
            {
              fanId: `00000000-0000-4000-8000-00000000f00${String(i)}`,
              displayName: `Fan ${String(i)}`,
              firstSeenAt: since,
              lastMessageAt: since,
              lastPaidAt: null,
              paidPeriod: { eurMinor: 0, usdMinor: 0 },
              paidEver: { eurMinor: 0, usdMinor: 0 },
              holder: 'agent',
              holderName: null,
              conversationId: TALK,
              unanswered: true,
              waitingSince: since,
              lastPurchase: null,
              hold: null,
              scripts: { played: 0, bought: 0 },
              touched: false,
              states: [],
              creatorId,
            },
          ],
    ),
    counts: { unanswered: lines.reduce((sum, [, n]) => sum + n, 0), noAi: 0, touched: 0 },
    perCreator: lines.map(([creatorId, unanswered]) => ({ creatorId, unanswered, noAi: 0, touched: 0 })),
  });

describe('yesterday, said', () => {
  it('names the day, and compares it with its own weekday', () => {
    expect(yesterdayText('2026-12-20')).toBe('Hier, dimanche 20 décembre');
    expect(yesterdayText('2026-12-01')).toBe('Hier, mardi 1er décembre');
    const against = (totalMinor: number, averageMinor: number, weeks: number): string | null =>
      plain(againstUsual({ day: '2026-12-20', totalMinor, usual: { averageMinor, weeks } }));
    expect(against(8900, 10_400, 4)).toBe('15 € de moins qu’un dimanche moyen');
    expect(against(10_400, 8900, 1)).toBe('15 € de plus que dimanche dernier');
    expect(against(8900, 8920, 3)).toBe('Autant qu’un dimanche moyen');
    expect(against(8900, 8900, 1)).toBe('Autant que dimanche dernier');
    expect(againstUsual({ day: '2026-12-20', totalMinor: 100, usual: null })).toBeNull();
  });

  it('says what each day must bring, to the euro above', () => {
    expect(plain(paceText({ month: '2026-12-01', perDayMinor: 7_901 }))).toBe(
      'Il faut 80 € par jour pour l’objectif de décembre',
    );
    expect(plain(paceText({ month: '2026-10-01', perDayMinor: 100 }))).toContain('d’octobre');
    expect(paceText({ month: '2026-12-01', perDayMinor: 0 })).toBe('Objectif atteint');
    expect(paceText(null)).toBeNull();
  });

  it('says how far the sales were read, in their own zone', () => {
    const say = (
      reading: typeof READ | { complete: boolean; stopped: boolean; lastReadAt: null },
    ): string | null => plain(readingText({ day: '2026-12-20', timeZone: 'Europe/Paris', reading }));
    expect(say(READ)).toBeNull();
    const late = { complete: false, stopped: false, lastReadAt: '2026-12-20T20:40:00.000Z' };
    expect(say(late)).toBe('Ventes lues jusqu’à 21 h 40. La lecture suivante complète le total.');
    expect(say({ ...late, lastReadAt: '2026-12-18T20:40:00.000Z' })).toContain(
      'jusqu’au 18 décembre, 21 h 40',
    );
    expect(say({ ...late, stopped: true })).toBe('Les ventes ne remontent plus depuis hier, 21 h 40.');
    expect(say({ ...READ, stopped: true })).toBe('Les ventes ne remontent plus depuis aujourd’hui, 9 h 00.');
    expect(say({ complete: false, stopped: false, lastReadAt: null })).toBe(
      'Les ventes n’ont pas encore été lues.',
    );
  });
});

describe('the one gesture', () => {
  const gesture = (fans: FanWaitingPage | undefined, creators = [maya, lina], reading = READ) =>
    gestureOf({ reading, creators }, fans, NOW);

  it('puts the key first, then her fans who sold nothing, then all of them', () => {
    const both = page([
      [LINA, 3, '2026-12-21T07:00:00.000Z'],
      [MAYA, 10, '2026-12-20T05:00:00.000Z'],
    ]);
    expect(gesture(both, [maya, lina], { ...READ, stopped: true })).toEqual({
      kind: 'key',
      label: 'Remettre la clé',
    });
    expect(gesture(both)).toEqual({
      kind: 'fans',
      label: 'Répondre aux fans de Maya',
      // Lina's three wait too: « À toi » keeps saying them.
      all: false,
      fan: { creatorId: MAYA, conversationId: TALK },
    });
    const calm = gesture(both, [lina, { ...maya, silent: false }]);
    expect(plain(calm?.label ?? null)).toBe('Répondre à 13 fans');
    expect(calm).toMatchObject({ fan: null, all: true });
  });

  it('names her when every fan who waits is hers, and never when she is alone', () => {
    const hers = page([[LINA, 1, '2026-12-21T07:00:00.000Z']]);
    expect(gesture(hers, [lina, { ...maya, silent: false }])).toMatchObject({
      label: 'Répondre aux fans de Lina',
      all: true,
    });
    expect(plain(gesture(hers, [lina])?.label ?? null)).toBe('Répondre à 1 fan');
  });

  it('puts nothing forward when nobody waits, or when it is not known', () => {
    expect(gesture(page([[LINA, 0, null]]))).toBeNull();
    expect(gesture(undefined)).toBeNull();
  });
});

describe('who waits', () => {
  it('says how long the oldest of hers has waited', () => {
    const fans = page([
      [LINA, 2, '2026-12-21T07:00:00.000Z'],
      [MAYA, 10, '2026-12-20T05:00:00.000Z'],
    ]);
    expect(waitsOf(fans, MAYA, NOW)).toMatchObject({ count: 10, conversationId: TALK });
    expect(plain(waitsOf(fans, MAYA, NOW)?.longest ?? null)).toBe('28 h');
    expect(waitsOf(page([[MAYA, 0, null]]), MAYA, NOW)).toEqual({
      count: 0,
      longest: null,
      conversationId: null,
    });
    expect(waitsOf(undefined, MAYA, NOW)).toBeNull();
  });
});

describe('the creators, folded', () => {
  const named = (names: readonly string[], silent = 0): MorningBriefCreator[] =>
    names.map((name, i) => creator({ name, revenueMinor: 1000, silent: i < silent }));

  it('keeps three lines and folds the others with what they made', () => {
    const { shown, rest } = linesOf(named(['A B', 'C', 'D', 'Sofia X', 'Jade Y', 'Inès Z']));
    expect(shown).toHaveLength(3);
    expect(rest).toEqual({ names: 'Sofia, Jade et Inès', revenueMinor: 3000 });
    expect(
      plain(linesOf(named(['A', 'B', 'C', 'Sofia', 'Jade', 'I', 'K', 'L', 'M'])).rest?.names ?? null),
    ).toBe('Sofia, Jade et 4 autres');
  });

  it('never folds a creator without a sale, nor a single one', () => {
    expect(linesOf(named(['A', 'B', 'C', 'D', 'E', 'F', 'G'], 5)).shown).toHaveLength(5);
    expect(linesOf(named(['A', 'B', 'C', 'D']))).toMatchObject({ rest: null });
  });
});

describe('since midnight', () => {
  const say = (
    agent: { conversations: number; sales: number; creatorIds: (typeof LINA)[] },
    creators = [maya, lina],
  ) => plain(agentSince({ since: { revenueMinor: 3800, agent }, creators }));

  it('says whose fans she answered and what she sold', () => {
    expect(say({ conversations: 14, sales: 2, creatorIds: [LINA] })).toBe(
      'a répondu à 14 fans de Lina et fait 2 ventes.',
    );
    expect(say({ conversations: 31, sales: 0, creatorIds: [LINA, MAYA] })).toBe(
      'a répondu à 31 fans de 2 créatrices.',
    );
    expect(say({ conversations: 1, sales: 1, creatorIds: [LINA] }, [lina])).toBe(
      'a répondu à 1 fan et fait 1 vente.',
    );
    expect(say({ conversations: 0, sales: 1, creatorIds: [] })).toBe('a fait 1 vente.');
    expect(say({ conversations: 0, sales: 0, creatorIds: [] })).toBeNull();
    expect(agentSince({ since: null, creators: [lina] })).toBeNull();
  });
});
