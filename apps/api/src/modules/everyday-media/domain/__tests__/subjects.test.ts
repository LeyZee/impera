import { describe, expect, it } from 'vitest';

import { inHerOrder, labelKeyOf, mayOpen, OPENED_BY_FAN_MAX, WAITING_MAX } from '../subjects';

describe('an everyday subject (ADR 0203)', () => {
  it('is the same said another way: case, accents, small words before', () => {
    expect(labelKeyOf('Toi en train de dessiner')).toBe('dessiner');
    expect(labelKeyOf('en train de Dessiner !')).toBe('dessiner');
    expect(labelKeyOf('Au théâtre')).toBe(labelKeyOf('le theatre'));
    expect(labelKeyOf('avec ton chien')).toBe(labelKeyOf('le chien'));
  });

  it('keeps a name made of small words only, and two different subjects apart', () => {
    expect(labelKeyOf('toi')).toBe('toi');
    expect(labelKeyOf('le chien')).not.toBe(labelKeyOf('le chat'));
  });

  it('opens a few a fan, and none more once too many wait for her', () => {
    expect(mayOpen({ byFan: OPENED_BY_FAN_MAX - 1, waiting: WAITING_MAX - 1 })).toBe(true);
    expect(mayOpen({ byFan: OPENED_BY_FAN_MAX, waiting: 0 })).toBe(false);
    expect(mayOpen({ byFan: 0, waiting: WAITING_MAX })).toBe(false);
  });

  it('lists what waits for her first, her noes last, the latest first', () => {
    const at = (day: number) => `2026-12-0${String(day)}T10:00:00.000Z`;
    const rows = [
      { id: 'no', state: 'declined' as const, lastMentionAt: at(9) },
      { id: 'old', state: 'asked' as const, lastMentionAt: at(1) },
      { id: 'yes', state: 'accepted' as const, lastMentionAt: at(8) },
      { id: 'new', state: 'asked' as const, lastMentionAt: at(2) },
    ];
    expect(inHerOrder(rows).map((row) => row.id)).toEqual(['new', 'old', 'yes', 'no']);
  });
});
