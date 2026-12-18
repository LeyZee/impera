import { describe, expect, it } from 'vitest';

import { benchmarkRows, costText, dayText, delayText, periodText, targetText } from './format';

import { BENCHMARKS } from '@/test/period-review';

describe('the words of « Mon bilan »', () => {
  it('says a delay as a person would', () => {
    expect(delayText(20)).toBe('1 min');
    expect(delayText(720)).toBe('12 min');
    expect(delayText(6000)).toBe('1 h 40');
    expect(delayText(7200)).toBe('2 h');
  });

  it('says a day and a period', () => {
    expect(dayText('2026-12-17')).toBe('jeudi 17/12');
    expect(periodText('2026-12-07', '2026-12-13')).toBe('du 7 au 13 décembre');
    expect(periodText('2026-11-30', '2026-12-06')).toBe('du 30 novembre au 6 décembre');
  });

  it('says a target to lower as a ceiling', () => {
    const base = { label: 'Inventé', from: 11, now: null, target: 4 };
    expect(targetText({ ...base, unit: 'count', aim: 'less' })).toBe('4 au plus');
    expect(targetText({ ...base, unit: 'count', aim: 'more' })).toBe('4');
    expect(targetText({ ...base, unit: 'seconds', aim: 'less', target: 1800 })).toBe('30 min');
  });
});

describe('the rows of « Mes repères »', () => {
  it('leaves out a band he never answered in, and says « before » only when there was a period before', () => {
    const rows = benchmarkRows(BENCHMARKS, null);
    expect(rows.map((r) => r.key)).not.toContain('delay-night');
    expect(rows.find((r) => r.key === 'delay-morning')).toEqual({
      key: 'delay-morning',
      label: 'Délai médian, matin',
      now: '1 h 40',
      before: null,
    });
    expect(rows.every((r) => r.before === null)).toBe(true);
  });

  it('gives one « not counted » line for the delays of a partial period, never zero', () => {
    const rows = benchmarkRows({ ...BENCHMARKS, delays: null, solicited: null }, BENCHMARKS);
    expect(rows.find((r) => r.key === 'delays')?.now).toBeNull();
    expect(rows.find((r) => r.key === 'solicited')).toMatchObject({ now: null, before: '18 sur 40' });
  });
});

describe('what an axis cost', () => {
  it('says an estimated range, in whole euros when it can', () => {
    expect(costText({ lowMinor: 3000, highMinor: 7000, currency: 'EUR' })).toBe('≈ 30 à 70 € (estimé)');
    expect(costText({ lowMinor: 3050, highMinor: 7000, currency: 'EUR' })).toBe('≈ 30,50 à 70,00 € (estimé)');
  });
});
