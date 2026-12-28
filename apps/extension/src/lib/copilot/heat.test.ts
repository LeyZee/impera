import { CopilotAssistSchema, type CopilotAssist } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { HEAT_MARK, heatOf, type HeatInput } from './heat';
import { standingOf } from './standing';

/* Invented data (ADR 0010). */
const assist = (patch: Partial<CopilotAssist> = {}): CopilotAssist =>
  CopilotAssistSchema.parse({
    nextMove: null,
    reasons: [],
    sale: null,
    signals: { desireTrend: null, followUpDue: false },
    cuts: [],
    buttons: [],
    clicksLeftToday: 30,
    ...patch,
  });

const input = (patch: Partial<HeatInput> = {}): HeatInput => ({
  standing: standingOf({}, 'hot'),
  assist: assist(),
  cut: null,
  ...patch,
});

const good = assist({
  nextMove: { kind: 'offer_step', label: 'Proposer l’étape 3', priceMinor: 1_500, block: null },
  saleMoment: { verdict: 'good', conditions: [{ code: 'fan_asks_for_paid', met: true }] },
});

describe('his desire on a track (« ok maquette » du 24/12)', () => {
  it('places each band under the line and says it in the glossary’s words', () => {
    for (const [band, word] of [
      ['neutral', 'neutre'],
      ['playful', 'joueur'],
      ['hot', 'chaud'],
    ] as const) {
      const heat = heatOf(input({ standing: standingOf({}, band) }));
      expect(heat?.word).toBe(band === 'hot' ? word : `${word}, trop tôt pour vendre`);
      expect(heat?.level).toBeLessThan(HEAT_MARK);
    }
  });

  it('warms from cold to hot as the band rises', () => {
    const levels = (['neutral', 'playful', 'hot'] as const).map(
      (band) => heatOf(input({ standing: standingOf({}, band) }))?.level ?? 0,
    );
    expect(levels).toEqual([...levels].sort((a, b) => a - b));
  });

  it('crosses the line only when the code says it is the moment to sell', () => {
    const heat = heatOf(input({ assist: good }));
    expect(heat).toMatchObject({ rest: false, word: 'chaud, tu peux vendre' });
    expect(heat?.level).toBeGreaterThan(HEAT_MARK);
  });

  it('names what is missing next to his band, never a figure', () => {
    const heat = heatOf(
      input({
        assist: assist({
          saleMoment: {
            verdict: 'soon',
            conditions: [
              { code: 'availability_unconfirmed', met: false },
              { code: 'desire_below_threshold', met: true },
            ],
          },
        }),
      }),
    );
    expect(heat?.word).toBe('chaud, il manque sa dispo');
    expect(heat?.label).not.toMatch(/\d/u);
  });

  it('nudges with his direction without ever crossing the line', () => {
    const flat = heatOf(input())?.level ?? 0;
    const up = heatOf(input({ assist: assist({ signals: { desireTrend: 'up', followUpDue: false } }) }));
    const down = heatOf(input({ assist: assist({ signals: { desireTrend: 'down', followUpDue: false } }) }));
    expect(up?.level).toBeGreaterThan(flat);
    expect(up?.level).toBeLessThan(HEAT_MARK);
    expect(down?.level).toBeLessThan(flat);
    expect(up?.label).toContain('en hausse');
  });

  it('rests only for the server’s after-purchase block', () => {
    const paused = assist({
      nextMove: { kind: 'no_sale', label: 'Ne rien vendre', priceMinor: null, block: 'after_purchase' },
    });
    expect(heatOf(input({ assist: paused }))).toMatchObject({ rest: true, word: 'en pause' });
    expect(heatOf(input({ assist: paused, cut: 'sales_frozen' }))).toBeNull();
    expect(heatOf(input({ assist: null }))?.rest).toBe(false);
    expect(heatOf(input({ assist: good }))?.rest).toBe(false);
    const other = assist({
      nextMove: { kind: 'no_sale', label: 'Ne rien vendre', priceMinor: null, block: 'low_desire' },
    });
    expect(heatOf(input({ assist: other }))?.rest).toBe(false);
  });

  it('says nothing of his desire under a cut, a contested age, or before his band is known', () => {
    expect(heatOf(input({ cut: 'sales_frozen' }))).toBeNull();
    expect(heatOf(input({ standing: { ...standingOf({}, 'hot'), ageDisputed: true } }))).toBeNull();
    expect(heatOf(input({ standing: standingOf({}, null) }))).toBeNull();
    expect(heatOf(input({ standing: null }))).toBeNull();
  });
});
