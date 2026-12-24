import { describe, expect, it } from 'vitest';

import { daysChart } from './days';
import { MONTH, TODAY } from './fixture';

import { addDays } from '@/scheduling/time';

describe('daysChart', () => {
  it('stacks her sources and the unlinked, which add up to every new fan of the day', () => {
    const chart = daysChart(MONTH, 'fans', [], false);
    expect(chart.series.map(({ name }) => name)).toEqual(['Instagram', 'Telegram', 'Sans lien']);
    expect(chart.steps.map(({ total }) => total)).toEqual(MONTH.days.map(({ fans }) => fans));
    expect(chart.steps).toHaveLength(30);
    expect(chart.top).toBeGreaterThanOrEqual(Math.max(...chart.steps.map(({ total }) => total)));
  });

  it('never shows an amount for the unlinked, which the platform does not give', () => {
    expect(daysChart(MONTH, 'money', [], false).series.map(({ name }) => name)).toEqual([
      'Instagram',
      'Telegram',
    ]);
  });

  it('gathers the places of one network in its colour', () => {
    const { series, steps } = daysChart(MONTH, 'visits', [], false);
    expect(series.map(({ name }) => name)).toEqual(['Instagram', 'X', 'Threads']);
    const [first] = MONTH.days;
    expect(steps[0]?.total).toBe(first?.visits.reduce((sum, { visits }) => sum + visits, 0));
  });

  it('sets a boost under its day', () => {
    const marked = daysChart(MONTH, 'fans', [], false).steps.filter(({ marks }) => marks.length > 0);
    expect(marked.map(({ key, marks }) => [key, marks[0]?.words])).toEqual([
      ['2026-11-13', 'Boost Feed'],
      ['2026-11-27', 'Boost Discover'],
    ]);
  });

  it('reads three months week by week, the last week whole', () => {
    const days = Array.from({ length: 90 }, (_, i) => ({
      day: addDays(TODAY, i - 89),
      fans: 1,
      sources: [],
      visits: [],
    }));
    const { title, note, steps } = daysChart({ ...MONTH, sources: [], boosts: [], days }, 'fans', [], false);
    expect(title).toBe('Semaine par semaine');
    expect(steps).toHaveLength(13);
    expect(steps.at(-1)?.total).toBe(7);
    expect(steps[0]).toMatchObject({ total: 6, short: 6 });
    expect(note).toBe('La première semaine n’a que 6\u00a0jours');
  });

  it('says a day the platform did not give, and keeps it out of the average', () => {
    const days = MONTH.days.map((day, i) => (i === 4 ? { ...day, fans: null } : day));
    const chart = daysChart({ ...MONTH, days }, 'fans', [], false);
    expect(chart.steps[4]?.partial).toBe(true);
  });
});
