import { describe, expect, it } from 'vitest';

import { leftWords, upcomingOf } from './week';

import { agendaOf } from '@/screens/agenda/fixtures';
import { weekDaysOf } from '@/screens/agenda/her-week-list';

describe('« Ta semaine » on her Aujourd’hui', () => {
  it('says how much is left in words', () => {
    expect([leftWords(0), leftWords(1), leftWords(3), leftWords(14)]).toEqual([
      'Tout est fait',
      'Encore une chose',
      'Encore trois choses',
      'Encore 14 choses',
    ]);
  });

  it('names two things after today at most, never a proposal nor what today already holds', () => {
    const agenda = agendaOf();
    const days = weekDaysOf({
      monday: '2026-11-02',
      today: agenda.today,
      agenda,
      week: undefined,
      previous: undefined,
      day: undefined,
      requests: [],
    });
    const upcoming = upcomingOf(days, agenda.today);
    expect(upcoming.length).toBeLessThanOrEqual(2);
    for (const one of upcoming) {
      expect(one.day > agenda.today).toBe(true);
      expect(agenda.suggestions.map((suggestion) => suggestion.title)).not.toContain(one.title);
      expect(one.when).toMatch(/^[A-Z]/u);
    }
    expect(upcomingOf(days, '2026-11-08')).toEqual([]);
  });
});
