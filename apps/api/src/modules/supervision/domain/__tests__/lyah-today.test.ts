import { LYAH_PILLARS, LyahTodaySchema } from '@impera/contracts';
import { startOfLocalDay } from '@impera/llm';
import { describe, expect, it } from 'vitest';

import { budgetStateOf } from '../../application/lyah-today';
import { lyahNight, lyahToday, type LyahCreatorFacts } from '../lyah-today';

const zone = 'Europe/Paris';
/** Intl writes its spaces unbreakable: the sentence is compared with plain ones. */
const plain = (text: string): string => text.replace(/[\u00a0\u202f]/gu, ' ');
const now = new Date('2026-12-06T22:30:00Z');
const window = { from: new Date('2026-12-06T17:00:00Z'), to: now };
// Invented figures (CLAUDE.md § 8 bis).
const quiet: LyahCreatorFacts = {
  conversations: 12,
  salesEurMinor: 15_000,
  salesUsdMinor: 0,
  sales: 3,
  fansWaiting: 0,
  aiCostMicroUsd: 5_500_000,
};

function card(over: Partial<Parameters<typeof lyahToday>[0]> = {}) {
  return lyahToday({
    now,
    window,
    creators: [quiet],
    usdRate: null,
    usdPerEur: 1.1,
    budgetState: 'ok',
    ...over,
  });
}

describe('lyahNight', () => {
  it('starts at 18:00 in her zone, the same evening once it has begun', () => {
    // 23:30 in Paris (UTC+1): the night began at 18:00 the same day.
    expect(lyahNight(now, zone, startOfLocalDay).from.toISOString()).toBe('2026-12-06T17:00:00.000Z');
  });

  it('keeps the night that began yesterday until the next one starts', () => {
    const afternoon = new Date('2026-12-07T13:00:00Z');
    const night = lyahNight(afternoon, zone, startOfLocalDay);
    expect(night.from.toISOString()).toBe('2026-12-06T17:00:00.000Z');
    expect(night.to).toBe(afternoon);
  });

  it('follows a change of the clocks (summer time)', () => {
    expect(lyahNight(new Date('2026-07-01T20:00:00Z'), zone, startOfLocalDay).from.toISOString()).toBe(
      '2026-07-01T16:00:00.000Z',
    );
  });
});

describe('lyahToday', () => {
  it('sums the creators, counts the AI at the budget rate and says she is fine', () => {
    const answer = card({ creators: [quiet, { ...quiet, salesEurMinor: 5_000, conversations: 3 }] });
    expect(LyahTodaySchema.parse(answer)).toEqual(answer);
    expect(answer.conversations).toBe(15);
    expect(answer.salesMinor).toBe(20_000);
    // 11 000 000 µ$ = 1 100 cents of a dollar = 1 000 cents of a euro at 1.1.
    expect(answer.aiCostMinor).toBe(1_000);
    expect(answer.salesPerAiEuro).toBe(20);
    expect(answer.state).toBe('ok');
    expect(plain(answer.headline)).toBe('Lyah va bien : 200 € vendus cette nuit pour 10 € d’IA.');
    expect(answer.pillars.map((one) => one.key)).toEqual([...LYAH_PILLARS]);
  });

  it('writes a small AI cost in cents, never « 0 € »', () => {
    expect(plain(card({ creators: [{ ...quiet, aiCostMicroUsd: 330_000 }] }).headline)).toBe(
      'Lyah va bien : 150 € vendus cette nuit pour 0,30 € d’IA.',
    );
  });

  it('converts her dollars at the last rate known, and leaves them out without one', () => {
    const dollars = { ...quiet, salesEurMinor: 0, salesUsdMinor: 1_000 };
    expect(
      card({ creators: [dollars], usdRate: { day: '2026-12-05', rateMicros: 900_000 } }).salesMinor,
    ).toBe(900);
    expect(card({ creators: [dollars] }).salesMinor).toBe(0);
  });

  it('gives no ratio before any spend', () => {
    const answer = card({ creators: [{ ...quiet, aiCostMicroUsd: 0 }] });
    expect(answer.salesPerAiEuro).toBeNull();
    expect(answer.pillars.find((one) => one.key === 'profitable')).toEqual({
      key: 'profitable',
      available: false,
    });
    expect(
      card({ creators: [{ ...quiet, aiCostMicroUsd: 0 }], budgetState: 'alert' }).pillars.find(
        (one) => one.key === 'profitable',
      ),
    ).toEqual({ key: 'profitable', available: true, state: 'warn', value: null });
  });

  it('warns when fans wait, and names them in the sentence', () => {
    const answer = card({ creators: [{ ...quiet, fansWaiting: 2 }] });
    expect(answer.state).toBe('warn');
    expect(answer.headline).toBe('2 fans attendent une réponse de Lyah depuis plus de 30 minutes.');
    expect(card({ creators: [{ ...quiet, fansWaiting: 1 }] }).headline).toBe(
      '1 fan attend une réponse de Lyah depuis plus de 30 minutes.',
    );
  });

  it('takes the cap: an alert warns, a cap reached is the gravest', () => {
    expect(card({ budgetState: 'alert' }).state).toBe('warn');
    const cut = card({ budgetState: 'reached', creators: [{ ...quiet, fansWaiting: 3 }] });
    expect(cut.state).toBe('bad');
    expect(cut.headline).toBe(
      'Lyah est coupée : le plafond IA du jour est atteint, les chatteurs prennent le relais.',
    );
  });

  it('says so when she wrote to nobody, and never invents the lights it cannot read', () => {
    const answer = card({ creators: [] });
    expect(answer.headline).toBe('Lyah n’a encore écrit à personne cette nuit.');
    // Nothing written, nothing sold, nothing spent: green would mean « measured and good », so these say nothing.
    expect(answer.pillars.filter((one) => !one.available).map((one) => one.key)).toEqual([
      'pleases',
      'sells',
      'profitable',
      'safe',
    ]);
  });
});

describe('budgetStateOf', () => {
  it('reads the cap as the gateway does', () => {
    expect(budgetStateOf({ spentEur: 5, capEur: 25, alertAtEur: 20 })).toBe('ok');
    expect(budgetStateOf({ spentEur: 20, capEur: 25, alertAtEur: 20 })).toBe('alert');
    expect(budgetStateOf({ spentEur: 25, capEur: 25, alertAtEur: 20 })).toBe('reached');
  });
});
