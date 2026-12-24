import { describe, expect, it } from 'vitest';

import {
  isLate,
  laterUntil,
  nextMoment,
  reachesAt,
  ringingMoment,
  toAnswerNow,
  type HerDay,
  type WaitingQuestion,
} from '../rounds';
import { underClosed } from '../subject';

// Invented moments: 11:00 and 17:00 in Paris, one hour ahead of UTC in winter.
const her: HerDay = { timeZone: 'Europe/Paris', moments: [660, 1020] };
const none: HerDay = { ...her, moments: [] };
const at = (iso: string): Date => new Date(`2026-12-${iso}:00Z`);
const question = (id: string, createdAt: Date, fans = 1, later: Date | null = null): WaitingQuestion => ({
  id,
  createdAt,
  fans,
  laterUntil: later,
});

describe('when a question reaches her', () => {
  it('waits for her next moment, today or tomorrow', () => {
    expect(nextMoment(her, at('01T09:00'))).toEqual(at('01T10:00'));
    expect(nextMoment(her, at('01T10:00'))).toEqual(at('01T16:00'));
    expect(nextMoment(her, at('01T16:30'))).toEqual(at('02T10:00'));
  });

  it('is there at once when she has chosen no moment', () => {
    expect(nextMoment(none, at('01T09:00'))).toBeNull();
    expect(reachesAt(none, question('a', at('01T09:00')))).toEqual(at('01T09:00'));
  });

  it('comes back at her next moment once put aside, or tomorrow without one', () => {
    expect(laterUntil(her, at('01T10:05'))).toEqual(at('01T16:00'));
    expect(laterUntil(none, at('01T10:05'))).toEqual(at('01T23:00'));
  });
});

describe('what she is asked now', () => {
  const now = at('01T10:05');
  const waiting = [
    question('old', at('01T06:00')),
    question('wanted', at('01T08:00'), 3),
    question('after', at('01T10:01'), 9),
    question('aside', at('01T06:00'), 5, at('01T16:00')),
  ];
  const day = { dailyMax: 5, settledToday: 0, away: false };

  it('shows what reached her, the most wanted first', () => {
    expect(toAnswerNow(her, waiting, day, now).map((q) => q.id)).toEqual(['wanted', 'old']);
  });

  it('never goes past her day, asks nothing while she is away nor while no maximum is typed', () => {
    expect(toAnswerNow(her, waiting, { ...day, settledToday: 4 }, now).map((q) => q.id)).toEqual(['wanted']);
    expect(toAnswerNow(her, waiting, { ...day, settledToday: 7 }, now)).toEqual([]);
    expect(toAnswerNow(her, waiting, { ...day, away: true }, now)).toEqual([]);
    expect(toAnswerNow(her, waiting, { ...day, dailyMax: null }, now)).toEqual([]);
  });
});

describe('what rings', () => {
  it('names the moment that has just passed, once by its day and minute', () => {
    expect(ringingMoment(her, at('01T09:59'))).toBeNull();
    expect(ringingMoment(her, at('01T10:00'))).toBe('2026-12-01:660');
    expect(ringingMoment(her, at('01T10:25'))).toBe('2026-12-01:660');
    expect(ringingMoment(her, at('01T10:30'))).toBeNull();
  });

  it('counts the delay from the moment she could read it, never from when it was asked', () => {
    const asked = question('a', at('01T07:00'));
    expect(isLate(her, asked, 2, at('01T11:59'))).toBe(false);
    expect(isLate(her, asked, 2, at('01T12:00'))).toBe(true);
    expect(isLate(her, asked, null, at('05T12:00'))).toBe(false);
  });
});

describe('a subject she closed', () => {
  it('covers any question that holds all its words', () => {
    expect(underClosed('Ta sœur a quel âge ?', ['Ta sœur'])).toBe(true);
    expect(underClosed('Tu fais quoi comme études ?', ['Mes études'])).toBe(true);
    expect(underClosed('Tu as un chat ?', ['Ta sœur'])).toBe(false);
    expect(underClosed('Tu as un chat ?', [])).toBe(false);
  });
});
