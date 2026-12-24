import { newId, ReleaseIdSchema, type ReleasePartState } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  herReviewOf,
  reviewOf,
  reviewState,
  windowsOf,
  windowsToRead,
  type Purchase,
  type Reaction,
  type ReviewedRelease,
  type ReviewReading,
  type ReviewWindow,
} from '../review';

/* Invented releases, fans, delays and amounts (ADR 0010). */
const on = (day: number, hour: number): Date => new Date(Date.UTC(2027, 2, day, hour));
const DAYS = 4;
const QUIET = 20;
const LIVE = { lastReadAt: on(30, 0), live: true };
const OF = { days: DAYS, quietDays: QUIET, messages: LIVE };
const NOW = on(30, 1);

function release(day: number, states: Partial<Record<'story' | 'post' | 'mass_dm', ReleasePartState>> = {}) {
  const parts = (['story', 'post', 'mass_dm'] as const).map((kind, index) => {
    const state = states[kind] ?? 'online';
    return { kind, state, at: on(day, 10 + index * 2), wasOnline: false };
  });
  const one: ReviewedRelease = {
    id: newId(ReleaseIdSchema),
    title: `sortie ${String(day)}`,
    day: on(day, 0).toISOString().slice(0, 10),
    audience: 'fans',
    parts,
  };
  return one;
}
const only = (one: ReviewedRelease): ReviewWindow => {
  const [window] = windowsOf([one], DAYS);
  if (window === undefined) throw new Error('no window');
  return window;
};
const fan = (name: string, extra: Partial<Reaction> = {}): Reaction => ({
  fan: name,
  storyAt: null,
  massDmAt: null,
  lastBefore: null,
  ...extra,
});
const bought = (name: string, at: Date, netMinor: number, refundedMinor = 0): Purchase => ({
  fan: name,
  at,
  netMinor,
  refundedMinor,
});
const reading = (extra: Partial<ReviewReading> = {}): ReviewReading => ({
  window: only(release(20)),
  reactions: [],
  purchases: [],
  unsubscribed: null,
  ...extra,
});
const sold = (day: number, netMinor: number, unsubscribed: number | null = 1): ReviewReading =>
  reading({
    window: only(release(day)),
    reactions: [fan('a', { massDmAt: on(day, 15) })],
    purchases: [bought('a', on(day, 16), netMinor)],
    unsubscribed,
  });

describe('the time a release is given', () => {
  it('starts with the first part said online, and ends with its days or the next release', () => {
    const windows = windowsOf([release(12), release(10), release(20, { story: 'set_aside' })], DAYS);
    expect(windows.map((one) => [one.from, one.to])).toEqual([
      [on(10, 10), on(12, 10)],
      [on(12, 10), on(16, 10)],
      [on(20, 14), on(24, 14)],
    ]);
  });

  it('counts nothing for a release nobody said online, and keeps one deleted after it went out', () => {
    expect(windowsOf([release(10, { story: 'scheduled', mass_dm: 'not_online' })], DAYS)).toEqual([]);
    const gone = release(10, { story: 'set_aside' });
    const parts = gone.parts.map((part) =>
      part.kind === 'mass_dm' ? { ...part, state: 'removed' as const, wasOnline: true } : part,
    );
    expect(windowsOf([{ ...gone, parts }], DAYS)).toHaveLength(1);
  });

  it('is read for the last release for her fans, recent, with those its chart compares it with', () => {
    const windows = windowsOf(
      [4, 6, 8, 10, 12, 14, 16].map((day) => release(day)),
      DAYS,
    );
    expect(windowsToRead(windows, on(17, 0)).map((one) => one.release.title)).toEqual(
      [6, 8, 10, 12, 14, 16].map((day) => `sortie ${String(day)}`),
    );
    expect(windowsToRead(windows, new Date(Date.UTC(2027, 5, 1)))).toEqual([]);
    expect(windowsToRead(windows, on(1, 0))).toEqual([]);
    const trial = { ...release(18), audience: 'everyone' as const };
    expect(windowsToRead(windowsOf([release(16), trial], DAYS), on(19, 0))).toEqual([]);
  });
});

describe('the review of a release', () => {
  it('counts each fan once, and his purchases after he reacted, refunds taken off', () => {
    const review = reviewOf(
      [
        reading({
          reactions: [
            fan('story', { storyAt: on(20, 11), lastBefore: on(19, 0) }),
            fan('both', { storyAt: on(20, 11), massDmAt: on(20, 15), lastBefore: new Date(0) }),
            fan('late', { massDmAt: on(21, 9) }),
          ],
          purchases: [
            bought('story', on(20, 12), 1000),
            bought('story', on(20, 13), 500, 500),
            bought('both', on(20, 16), 2000),
            // Before he wrote, or of someone who did not react.
            bought('late', on(20, 20), 9900),
            bought('stranger', on(20, 20), 9900),
          ],
        }),
      ],
      OF,
      NOW,
    );
    expect(review).toMatchObject({
      state: 'done',
      wrote: 3,
      both: 1,
      parts: [
        { kind: 'story', state: 'counted', wrote: 2, quiet: 1, bought: 1 },
        { kind: 'mass_dm', state: 'counted', wrote: 2, quiet: 1, bought: 1 },
      ],
      money: { buyers: 2, netMinor: 3000, refundedMinor: 500 },
      unsubscribed: null,
      history: null,
    });
  });

  it('gives a buyer to the last part he had reacted to when he bought', () => {
    const review = reviewOf(
      [
        reading({
          reactions: [fan('both', { storyAt: on(20, 11), massDmAt: on(20, 18) })],
          purchases: [bought('both', on(20, 12), 700), bought('both', on(20, 19), 700)],
        }),
      ],
      OF,
      NOW,
    );
    expect(review?.parts.map((part) => part.bought)).toEqual([1, 0]);
    expect(review?.money?.buyers).toBe(1);
  });

  it('says why a part counts nothing, and no quiet fan when the owner typed no delay', () => {
    const window = only(release(20, { mass_dm: 'set_aside' }));
    const reactions = [fan('a', { storyAt: on(20, 11), lastBefore: new Date(0) })];
    const review = reviewOf([reading({ window, reactions })], { ...OF, quietDays: null }, NOW);
    expect(review?.parts.map((part) => [part.state, part.quiet])).toEqual([
      ['counted', null],
      ['set_aside', null],
    ]);
    const unsure = only(release(20, { mass_dm: 'scheduled' }));
    expect(reviewOf([reading({ window: unsure })], OF, NOW)?.parts[1]?.state).toBe('unconfirmed');
  });

  it('gives no amount while its days run, or while her sales are not read to their end', () => {
    const early = reviewOf(
      [sold(20, 1000)],
      { ...OF, messages: { ...LIVE, lastReadAt: on(21, 0) } },
      on(21, 0),
    );
    expect(early).toMatchObject({ state: 'running', wrote: 1, money: null, history: null });
    const unread = reviewOf([{ ...sold(20, 1000), purchases: null }], OF, NOW);
    expect(unread).toMatchObject({ state: 'done', money: null });
    expect(unread?.parts[1]?.bought).toBeNull();
  });

  it('says what is usual only with enough releases before it, by the middle one', () => {
    const few = [sold(5, 100), sold(9, 900), sold(20, 400)];
    expect(reviewOf(few, OF, NOW)).toMatchObject({ history: null, unsubscribed: null });
    const enough = [sold(1, 100, 9), sold(5, 700, 2), sold(9, 300, 4), sold(13, 0, null), sold(20, 400, 5)];
    expect(reviewOf(enough, OF, NOW)).toMatchObject({
      history: { usualNetMinor: 200, releases: { length: 5, 4: { title: 'sortie 20', netMinor: 400 } } },
      unsubscribed: { count: 5, usual: 4 },
    });
  });

  it('waits for the messages: running while they come, stopped once Impera cannot read them', () => {
    const late = { lastReadAt: on(22, 0), live: false };
    expect(reviewState(on(24, 0), late, on(23, 0))).toBe('running');
    expect(reviewState(on(24, 0), { ...late, live: true }, on(24, 1))).toBe('running');
    expect(reviewState(on(24, 0), late, on(24, 1))).toBe('stopped');
    expect(reviewState(on(24, 0), { ...late, lastReadAt: on(24, 0) }, on(25, 0))).toBe('done');
  });

  it('tells her who wrote, never an amount, and nothing when nobody did', () => {
    const one = sold(20, 1000);
    expect(herReviewOf(one, OF, NOW)).toEqual({ title: 'sortie 20', days: DAYS, wrote: 1, quiet: 0 });
    expect(herReviewOf({ ...one, reactions: [] }, OF, NOW)).toBeNull();
    expect(herReviewOf(one, { ...OF, messages: { lastReadAt: null, live: false } }, NOW)).toBeNull();
  });
});
