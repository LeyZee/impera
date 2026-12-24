import { describe, expect, it } from 'vitest';

import { arrivalsByHour, hasJoined } from '../arrivals';

describe('who came into a channel (ADR 0206 § 9)', () => {
  it.each([
    ['left', 'member', true],
    ['kicked', 'member', true],
    ['left', 'administrator', true],
    // A right given, taken back, or a departure brings nobody.
    ['member', 'administrator', false],
    ['administrator', 'member', false],
    ['member', 'left', false],
    ['left', 'kicked', false],
  ])('%s, then %s: %s', (before, after, joined) => {
    expect(hasJoined({ status: before }, { status: after })).toBe(joined);
  });

  it('reads a restricted person as in or out, as Telegram says', () => {
    expect(hasJoined({ status: 'left' }, { status: 'restricted', is_member: true })).toBe(true);
    expect(hasJoined({ status: 'restricted', is_member: false }, { status: 'member' })).toBe(true);
    expect(hasJoined({ status: 'restricted', is_member: true }, { status: 'member' })).toBe(false);
    expect(hasJoined({ status: 'left' }, { status: 'restricted' })).toBe(false);
  });

  it('adds them up by invitation and hour', () => {
    const at = (time: string): Date => new Date(`2030-06-28T${time}Z`);
    expect(
      arrivalsByHour([
        { invite: 'a', at: at('10:00:00') },
        { invite: 'a', at: at('10:59:59') },
        { invite: 'b', at: at('10:30:00') },
        { invite: 'a', at: at('11:00:00') },
      ]),
    ).toEqual([
      { invite: 'a', hour: at('10:00:00'), joined: 2 },
      { invite: 'b', hour: at('10:00:00'), joined: 1 },
      { invite: 'a', hour: at('11:00:00'), joined: 1 },
    ]);
    expect(arrivalsByHour([])).toEqual([]);
  });
});
