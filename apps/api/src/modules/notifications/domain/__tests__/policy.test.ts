import { describe, expect, it } from 'vitest';

import {
  DEFAULT_DAILY_CAP,
  DEFAULT_QUIET_HOURS,
  decideNotification,
  inQuietHours,
  isCapped,
  localClock,
  quietHoursEnd,
  type NotificationContext,
} from '../policy';

const PARIS = 'Europe/Paris';

const base: NotificationContext = {
  kind: 'reminder',
  // 15:00 in Paris (winter, UTC+1).
  at: new Date('2026-11-10T14:00:00Z'),
  timeZone: PARIS,
  quiet: DEFAULT_QUIET_HOURS,
  dailyCap: DEFAULT_DAILY_CAP,
  cappedRungToday: 0,
  salesInBurstWindow: 0,
  saleRungToday: false,
  saleRing: 'first',
  bigSale: false,
  paused: false,
};

describe('quiet hours', () => {
  it('cross midnight by default, start included and end excluded', () => {
    expect(inQuietHours(22 * 60, DEFAULT_QUIET_HOURS)).toBe(true);
    expect(inQuietHours(3 * 60, DEFAULT_QUIET_HOURS)).toBe(true);
    expect(inQuietHours(8 * 60, DEFAULT_QUIET_HOURS)).toBe(false);
    expect(inQuietHours(21 * 60 + 59, DEFAULT_QUIET_HOURS)).toBe(false);
  });

  it('can sit inside a day, or be turned off', () => {
    const nap = { startMinute: 13 * 60, endMinute: 15 * 60 };
    expect(inQuietHours(14 * 60, nap)).toBe(true);
    expect(inQuietHours(16 * 60, nap)).toBe(false);
    expect(inQuietHours(3 * 60, { startMinute: 0, endMinute: 0 })).toBe(false);
  });

  it('are read in the account’s own zone', () => {
    // 23:30 UTC is 00:30 in Paris (quiet) and 18:30 in New York (not quiet).
    const at = new Date('2026-11-10T23:30:00Z');
    expect(quietHoursEnd(at, PARIS, DEFAULT_QUIET_HOURS)?.toISOString()).toBe('2026-11-11T07:00:00.000Z');
    expect(quietHoursEnd(at, 'America/New_York', DEFAULT_QUIET_HOURS)).toBeNull();
    expect(localClock(at, PARIS)).toEqual({ day: '2026-11-11', minute: 30 });
  });

  it('end at 8:00 on the wall clock across the change to summer time', () => {
    // The night of 28 to 29 March 2026: Paris goes from UTC+1 to UTC+2 at 02:00.
    const end = quietHoursEnd(new Date('2026-03-28T23:00:00Z'), PARIS, DEFAULT_QUIET_HOURS);
    expect(end?.toISOString()).toBe('2026-03-29T06:00:00.000Z');
  });
});

describe('decideNotification', () => {
  it('rings a reminder in the day, under the cap', () => {
    expect(decideNotification(base)).toEqual({ action: 'ring' });
  });

  it('keeps a sort she turned off silent, day or night, a sale too (ADR 0150 § 16 ter)', () => {
    expect(decideNotification({ ...base, turnedOff: true })).toEqual({ action: 'silent' });
    expect(decideNotification({ ...base, kind: 'sale', turnedOff: true })).toEqual({ action: 'silent' });
    const night = new Date('2026-11-10T23:00:00Z');
    expect(decideNotification({ ...base, at: night, turnedOff: true })).toEqual({ action: 'silent' });
  });

  it('holds everything for the recap in the quiet hours, sales too', () => {
    const night = new Date('2026-11-10T23:00:00Z');
    const until = new Date('2026-11-11T07:00:00Z');
    expect(decideNotification({ ...base, at: night })).toEqual({ action: 'hold', until });
    expect(decideNotification({ ...base, kind: 'sale', at: night })).toEqual({ action: 'hold', until });
  });

  it('always rings the start of one’s own shift, night or cap', () => {
    const night = new Date('2026-11-10T23:00:00Z');
    expect(decideNotification({ ...base, kind: 'own_shift_start', at: night, cappedRungToday: 99 })).toEqual({
      action: 'ring',
    });
  });

  it('rings the first reminder of one’s own report at night and past the cap, as the start of the shift (ADR 0077)', () => {
    // A night shift that ends at 5:00 in Paris: its first reminder at 5:15, in the quiet hours.
    const dawn = new Date('2026-11-11T04:15:00Z');
    expect(decideNotification({ ...base, kind: 'own_shift_end', at: dawn, cappedRungToday: 99 })).toEqual({
      action: 'ring',
    });
    expect(isCapped('own_shift_end')).toBe(false);
    expect(isCapped('own_shift_start')).toBe(false);
  });

  it('rings a change among the owners at night and past the cap: the notice only helps an owner who hears of it (ADR 0096 § 2)', () => {
    const night = new Date('2026-11-10T23:00:00Z');
    expect(decideNotification({ ...base, kind: 'owner_change', at: night })).toEqual({ action: 'ring' });
    expect(decideNotification({ ...base, kind: 'owner_change', cappedRungToday: DEFAULT_DAILY_CAP })).toEqual(
      {
        action: 'ring',
      },
    );
    expect(isCapped('owner_change')).toBe(false);
  });

  it('rings a safety relay of a creator at night, past the cap, under any quiet hours, and never counts it (ADR 0150 § 6)', () => {
    const night = new Date('2026-11-10T23:00:00Z');
    expect(decideNotification({ ...base, kind: 'safety_alert', at: night })).toEqual({ action: 'ring' });
    expect(decideNotification({ ...base, kind: 'safety_alert', cappedRungToday: DEFAULT_DAILY_CAP })).toEqual(
      { action: 'ring' },
    );
    // Quiet hours of his own, 13:00 – 17:00: 15:00 in Paris is in them.
    const own = { startMinute: 13 * 60, endMinute: 17 * 60 };
    expect(decideNotification({ ...base, kind: 'safety_alert', quiet: own })).toEqual({ action: 'ring' });
    expect(isCapped('safety_alert')).toBe(false);
    // Lyah stopped with nobody on the conversation rings at night too: a fan waits (ADR 0195 § 1).
    expect(decideNotification({ ...base, kind: 'agent_stopped', at: night })).toEqual({ action: 'ring' });
    expect(isCapped('agent_stopped')).toBe(false);
    // Any other alert of her tab waits for the recap at night, and rings all day past the cap (Charles, 19/11).
    expect(decideNotification({ ...base, kind: 'creator_alert', at: night }).action).toBe('hold');
    expect(
      decideNotification({ ...base, kind: 'creator_alert', cappedRungToday: DEFAULT_DAILY_CAP }),
    ).toEqual({ action: 'ring' });
    expect(isCapped('creator_alert')).toBe(false);
  });

  it('holds the second reminder, a plain reminder, for the recap, and counts it in the cap', () => {
    const dawn = new Date('2026-11-11T04:15:00Z');
    expect(decideNotification({ ...base, at: dawn })).toEqual({
      action: 'hold',
      until: new Date('2026-11-11T07:00:00Z'),
    });
    expect(isCapped('reminder')).toBe(true);
  });

  it('keeps the rest silent past the daily cap, never a sale', () => {
    expect(decideNotification({ ...base, cappedRungToday: DEFAULT_DAILY_CAP })).toEqual({ action: 'silent' });
    expect(decideNotification({ ...base, kind: 'streak', cappedRungToday: DEFAULT_DAILY_CAP - 1 })).toEqual({
      action: 'ring',
    });
    expect(decideNotification({ ...base, kind: 'sale', cappedRungToday: 99 })).toEqual({ action: 'ring' });
  });

  it('rings the first sale of the day, and the others update its banner', () => {
    const sale = { ...base, kind: 'sale' } as const;
    expect(decideNotification(sale)).toEqual({ action: 'ring' });
    expect(decideNotification({ ...sale, saleRungToday: true })).toEqual({ action: 'group' });
  });

  it('rings each sale for who asked for all of them, a burst apart', () => {
    const all = { ...base, kind: 'sale', saleRing: 'all', saleRungToday: true } as const;
    expect(decideNotification({ ...all, salesInBurstWindow: 2 })).toEqual({ action: 'ring' });
    expect(decideNotification({ ...all, salesInBurstWindow: 3 })).toEqual({ action: 'group' });
  });

  it('rings a big one after the first, never at night nor when she wants none', () => {
    const big = { ...base, kind: 'sale', bigSale: true, saleRungToday: true, salesInBurstWindow: 9 } as const;
    expect(decideNotification(big)).toEqual({ action: 'ring' });
    expect(decideNotification({ ...big, saleRing: 'none' })).toEqual({ action: 'silent' });
    expect(decideNotification({ ...big, at: new Date('2026-11-10T23:00:00Z') }).action).toBe('hold');
  });

  it('lets only her appointments and what protects her through a pause', () => {
    const paused = { ...base, paused: true };
    const night = new Date('2026-11-10T23:00:00Z');
    expect(decideNotification(paused)).toEqual({ action: 'silent' });
    expect(decideNotification({ ...paused, at: night })).toEqual({ action: 'silent' });
    expect(decideNotification({ ...paused, kind: 'sale', bigSale: true })).toEqual({ action: 'silent' });
    expect(decideNotification({ ...paused, kind: 'creator_morning' })).toEqual({ action: 'silent' });
    for (const kind of [
      'own_cam_start',
      'own_cam_change',
      'safety_alert',
      'payout_change',
      'owner_change',
    ] as const)
      expect(decideNotification({ ...paused, kind })).toEqual({ action: 'ring' });
  });

  it('rings « Ton moment » at her hour, this evening’s at night, and holds the rest until morning', () => {
    const night = { ...base, at: new Date('2026-11-10T23:00:00Z'), cappedRungToday: 99 };
    expect(decideNotification({ ...night, kind: 'creator_moment' })).toEqual({ action: 'ring' });
    expect(decideNotification({ ...night, kind: 'creator_tonight' })).toEqual({ action: 'ring' });
    expect(decideNotification({ ...night, kind: 'creator_now' }).action).toBe('hold');
    expect(decideNotification({ ...base, kind: 'creator_now', cappedRungToday: 99 })).toEqual({
      action: 'ring',
    });
    for (const kind of ['creator_moment', 'creator_tonight', 'creator_now'] as const)
      expect(decideNotification({ ...base, kind, paused: true })).toEqual({ action: 'silent' });
  });

  it('rings her morning at the hour she chose, whatever her quiet hours and the cap', () => {
    const early = { ...base, kind: 'creator_morning', at: new Date('2026-11-11T06:02:00Z') } as const;
    expect(decideNotification({ ...early, cappedRungToday: 99 })).toEqual({ action: 'ring' });
    expect(isCapped('creator_morning')).toBe(false);
  });
});
