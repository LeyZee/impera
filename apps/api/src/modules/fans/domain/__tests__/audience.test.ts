import type { FanEntrustment } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  believable,
  entrustmentOf,
  newcomersOf,
  NOBODY,
  previewOf,
  recognised,
  startersOf,
  type Audience,
  type AudienceFan,
} from '../audience';

const fan = (key: string, over: Partial<AudienceFan> = {}): AudienceFan => ({
  key,
  listIds: [],
  listsRead: true,
  excluded: false,
  starter: false,
  lastWroteAt: null,
  ...over,
});
const audience = (over: Partial<Audience> = {}): Audience => ({ ...NOBODY, ...over });
const at = (hour: number) => new Date(Date.UTC(2026, 11, 24, hour));

describe('who the agent answers (ADR 0209)', () => {
  it('answers nobody until something is chosen', () => {
    expect(entrustmentOf(fan('a'), NOBODY).entrusted).toBe(false);
    expect(entrustmentOf(fan('a', { listIds: ['l1'] }), NOBODY).entrusted).toBe(false);
  });

  it.each<[string, Partial<AudienceFan>, Partial<Audience>, boolean, FanEntrustment['why'], string | null]>([
    ['one ticked list is enough', { listIds: ['l1', 'l2'] }, { listIds: ['l2'] }, true, 'list', 'l2'],
    ['no ticked list', { listIds: ['l1'] }, { listIds: ['l2'], noList: true }, false, 'list_unticked', 'l1'],
    ['no list, ticked', {}, { noList: true }, true, 'no_list', null],
    [
      'no list, but the lists are not read',
      { listsRead: false },
      { noList: true },
      false,
      'lists_unread',
      null,
    ],
    ['no list, not ticked', {}, { listIds: ['l1'] }, false, 'no_list_unticked', null],
    ['everyone', { listIds: ['l1'] }, { everyone: true }, true, 'everyone', 'l1'],
    ['excluded wins over everyone', { excluded: true }, { everyone: true }, false, 'excluded', null],
    [
      'a small start leaves him out',
      { listIds: ['l1'] },
      { listIds: ['l1'], startersOnly: true },
      false,
      'not_started',
      'l1',
    ],
    [
      'a small start has him',
      { listIds: ['l1'], starter: true },
      { listIds: ['l1'], startersOnly: true },
      true,
      'list',
      'l1',
    ],
    [
      'a starter whose list is unticked goes',
      { listIds: ['l1'], starter: true },
      { startersOnly: true },
      false,
      'list_unticked',
      'l1',
    ],
  ])('%s', (_name, his, hers, entrusted, why, listId) => {
    expect(entrustmentOf(fan('a', his), audience(hers))).toEqual({ entrusted, why, listId });
  });

  const fans = [
    fan('both', { listIds: ['l1', 'l2'] }),
    fan('one', { listIds: ['l1'], lastWroteAt: at(3) }),
    fan('two', { listIds: ['l2'], lastWroteAt: at(9) }),
    fan('new', { lastWroteAt: at(5) }),
    fan('never', { listIds: ['l2'], excluded: true }),
  ];

  it('counts who comes in and who goes out apart, a fan of two lists once', () => {
    const now = audience({ listIds: ['l1'] });
    expect(previewOf(fans, now, { everyone: false, listIds: ['l2'], noList: true })).toEqual({
      held: 3,
      total: 5,
      in: 2,
      out: 1,
    });
  });

  it('starts with those who wrote last, and keeps those she already has', () => {
    const now = audience({ listIds: ['l1'] });
    const choice = { everyone: true, listIds: [], noList: false };
    expect(newcomersOf(fans, now, choice).map((f) => f.key)).toEqual(['two', 'new']);
    expect(startersOf(fans, now, choice, 1).map((f) => f.key)).toEqual(['both', 'one', 'two']);
  });

  it('counts the rest of a small start as coming in', () => {
    const started = fans.map((f) => ({ ...f, starter: f.key === 'two' }));
    const now = audience({ everyone: true, startersOnly: true });
    expect(previewOf(started, now, { everyone: true, listIds: [], noList: false })).toMatchObject({
      in: 3,
      out: 0,
    });
  });

  it('does not believe that every list went at once', () => {
    expect([believable(0, 3), believable(0, 0), believable(2, 3)]).toEqual([false, true, true]);
  });
});

describe('whether the fans of her lists are the ones known here (ADR 0209)', () => {
  it.each<[string, string[], string[], boolean]>([
    ['one of them is enough', ['a', 'x'], ['a', 'b'], true],
    ['none of them: another id', ['x', 'y'], ['a', 'b'], false],
    ['lists that hold nobody', [], ['a'], true],
    ['nobody known yet', ['x'], [], true],
  ])('%s', (_, members, known, expected) => {
    expect(recognised(new Set(members), known)).toBe(expected);
  });
});
