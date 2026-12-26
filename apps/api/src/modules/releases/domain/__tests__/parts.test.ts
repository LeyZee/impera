import type { ReleasePartKind, ReleasePartState } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  MassDmAlreadySent,
  MassDmWithoutPost,
  ReleaseHourRefused,
  ReleaseNotFound,
  ReleasePartMoved,
  ReleasePartNotOutYet,
} from '../errors';
import {
  approve,
  assertEditable,
  assertRewordable,
  bySoonestOut,
  dropGone,
  goesOutInPublic,
  isUnconfirmed,
  ownerHearsOf,
  say,
  urgencyOf,
  withdraw,
  type PartStanding,
} from '../parts';

const at = (hour: number) => new Date(Date.UTC(2026, 0, 10, hour));
const BEFORE = at(8);
const HOURS: Record<ReleasePartKind, number> = { story: 10, post: 12, mass_dm: 14 };
const part = (
  kind: ReleasePartKind,
  state: ReleasePartState,
  more: Partial<PartStanding> = {},
): PartStanding => ({
  kind,
  state,
  at: at(HOURS[kind]),
  removalReason: null,
  wasOnline: false,
  sentByImpera: false,
  ...more,
});
const all = (state: ReleasePartState): PartStanding[] => [
  part('story', state),
  part('post', state),
  part('mass_dm', state),
];
const states = (changes: { kind: string; state: string }[]) =>
  Object.fromEntries(changes.map((change) => [change.kind, change.state]));

describe('one yes for a release (ADR 0205 § 1)', () => {
  it('sends the parts named out and sets the others aside', () => {
    expect(states(approve('fans', all('to_review'), ['story', 'post', 'mass_dm'], BEFORE))).toEqual({
      story: 'approved',
      post: 'approved',
      mass_dm: 'approved',
    });
    expect(states(approve('fans', all('to_review'), ['post'], BEFORE))).toEqual({
      story: 'set_aside',
      post: 'approved',
      mass_dm: 'set_aside',
    });
    expect(states(approve('fans', all('to_review'), [], BEFORE))).toEqual({
      story: 'set_aside',
      post: 'set_aside',
      mass_dm: 'set_aside',
    });
  });

  it('refuses the Mass DM that announces a post set aside, not the trial one to visitors', () => {
    expect(() => approve('fans', all('to_review'), ['mass_dm'], BEFORE)).toThrow(MassDmWithoutPost);
    expect(states(approve('everyone', all('to_review'), ['mass_dm'], BEFORE))['mass_dm']).toBe('approved');
  });

  it('refuses an hour already past, a Mass DM before its post, a second yes and a part she took back', () => {
    expect(() => approve('fans', all('to_review'), ['story', 'post'], at(11))).toThrow(ReleaseHourRefused);
    const early = [part('post', 'to_review'), part('mass_dm', 'to_review', { at: at(11) })];
    expect(() => approve('fans', early, ['post', 'mass_dm'], BEFORE)).toThrow(ReleaseHourRefused);
    expect(states(approve('fans', early, ['post'], BEFORE))).toEqual({
      post: 'approved',
      mass_dm: 'set_aside',
    });
    expect(() => approve('fans', all('approved'), ['post'], BEFORE)).toThrow(ReleasePartMoved);
    const without = [part('story', 'removed', { removalReason: 'withdrawn' }), part('post', 'to_review')];
    expect(() => approve('fans', without, ['story', 'post'], BEFORE)).toThrow(ReleasePartMoved);
    expect(states(approve('fans', without, ['post'], BEFORE))).toEqual({ post: 'approved' });
    expect(() => approve('fans', without, ['mass_dm'], BEFORE)).toThrow(ReleaseNotFound);
  });
});

describe('what a person did or saw in Reveal (§ 2)', () => {
  it('is scheduled before its hour, then online or not after it', () => {
    expect(states(say('fans', all('approved'), 'post', 'scheduled', BEFORE))).toEqual({ post: 'scheduled' });
    expect(() => say('fans', all('approved'), 'post', 'scheduled', at(12))).toThrow(ReleaseHourRefused);
    expect(() => say('fans', all('to_review'), 'post', 'scheduled', BEFORE)).toThrow(ReleasePartMoved);
    expect(() => say('fans', all('scheduled'), 'post', 'online', at(11))).toThrow(ReleasePartNotOutYet);
    expect(states(say('fans', all('scheduled'), 'post', 'online', at(12)))).toEqual({ post: 'online' });
    expect(() => say('fans', all('approved'), 'post', 'online', at(13))).toThrow(ReleasePartMoved);
  });

  it('a post that did not go out takes back the Mass DM still to leave, and nothing else', () => {
    expect(say('fans', all('scheduled'), 'post', 'not_online', at(13))).toEqual([
      { kind: 'post', from: 'scheduled', state: 'not_online', removalReason: null, wasOnline: false },
      {
        kind: 'mass_dm',
        from: 'scheduled',
        state: 'removal_due',
        removalReason: 'post_not_online',
        wasOnline: false,
      },
    ]);
    // Already gone, not scheduled yet, or on its own: nothing to stop.
    for (const [audience, parts, now] of [
      ['fans', all('scheduled'), at(15)],
      ['fans', [part('post', 'scheduled'), part('mass_dm', 'approved')], at(13)],
      ['everyone', all('scheduled'), at(13)],
    ] as const)
      expect(states(say(audience, parts, 'post', 'not_online', now))).toEqual({ post: 'not_online' });
    expect(states(say('fans', all('scheduled'), 'story', 'not_online', at(13)))).toEqual({
      story: 'not_online',
    });
  });

  it('deleted for a missed post, the Mass DM waits for another evening; taken back by her, it stays out', () => {
    const missed = [
      part('post', 'not_online'),
      part('mass_dm', 'removal_due', { removalReason: 'post_not_online' }),
    ];
    expect(states(say('fans', missed, 'mass_dm', 'removed', at(13)))).toEqual({ mass_dm: 'approved' });
    const hers = [part('post', 'removal_due', { removalReason: 'withdrawn', wasOnline: true })];
    expect(say('fans', hers, 'post', 'removed', at(13))).toEqual([
      { kind: 'post', from: 'removal_due', state: 'removed', removalReason: 'withdrawn', wasOnline: true },
    ]);
    expect(() => say('fans', all('scheduled'), 'post', 'removed', at(13))).toThrow(ReleasePartMoved);
  });

  it('a missed post is scheduled again, and its Mass DM after it only', () => {
    const again = [part('post', 'not_online', { at: at(20) }), part('mass_dm', 'approved')];
    expect(states(say('fans', again, 'post', 'scheduled', at(13)))).toEqual({ post: 'scheduled' });
    expect(() => say('fans', again, 'mass_dm', 'scheduled', at(13))).toThrow(ReleaseHourRefused);
  });
});

describe('she takes a part back (§ 4)', () => {
  it('is out at once when nothing is in Reveal, to delete there otherwise', () => {
    for (const state of ['to_review', 'set_aside', 'approved'] as const)
      expect(states(withdraw('fans', [part('story', state)], 'story', BEFORE))).toEqual({ story: 'removed' });
    // It missed its hour: it may still sit in Reveal's list.
    expect(states(withdraw('fans', [part('story', 'not_online')], 'story', at(11)))).toEqual({
      story: 'removal_due',
    });
    expect(withdraw('fans', [part('story', 'online')], 'story', at(11))).toEqual([
      { kind: 'story', from: 'online', state: 'removal_due', removalReason: 'withdrawn', wasOnline: true },
    ]);
  });

  it('her post takes along the Mass DM that announces it, unless it left', () => {
    expect(states(withdraw('fans', all('scheduled'), 'post', at(13)))).toEqual({
      post: 'removal_due',
      mass_dm: 'removal_due',
    });
    expect(states(withdraw('fans', all('scheduled'), 'post', at(15)))).toEqual({ post: 'removal_due' });
    expect(states(withdraw('everyone', all('scheduled'), 'post', at(13)))).toEqual({ post: 'removal_due' });
    expect(() => withdraw('fans', all('scheduled'), 'mass_dm', at(15))).toThrow(MassDmAlreadySent);
  });

  it('a second touch changes nothing; one to delete for a missed post is now for good', () => {
    const hers = [part('story', 'removed', { removalReason: 'withdrawn' })];
    expect(withdraw('fans', hers, 'story', BEFORE)).toEqual([]);
    const due = [part('mass_dm', 'removal_due', { removalReason: 'post_not_online' })];
    expect(withdraw('fans', due, 'mass_dm', at(13))).toMatchObject([
      { state: 'removal_due', removalReason: 'withdrawn' },
    ]);
  });
});

describe('texts, hours and what presses', () => {
  it('a text changes until the part is online, an hour until it is scheduled', () => {
    const edit = (state: ReleasePartState, what: { text?: boolean; at?: Date }) => () => {
      assertEditable(
        'fans',
        all(state),
        'mass_dm',
        { text: what.text ?? false, at: what.at ?? null },
        BEFORE,
      );
    };
    expect(edit('scheduled', { text: true })).not.toThrow();
    expect(edit('online', { text: true })).toThrow(ReleasePartMoved);
    expect(edit('approved', { at: at(16) })).not.toThrow();
    expect(edit('scheduled', { at: at(16) })).toThrow(ReleasePartMoved);
    expect(edit('approved', { at: at(7) })).toThrow(ReleaseHourRefused);
    expect(edit('approved', { at: at(11) })).toThrow(ReleaseHourRefused);
    expect(() => {
      assertRewordable(all('online'), 'post');
    }).toThrow(ReleasePartMoved);
  });

  it('ranks a deletion first, then a confirmation, then a yes', () => {
    expect(urgencyOf([part('post', 'removal_due', { removalReason: 'withdrawn' })], BEFORE)).toBe(0);
    expect(isUnconfirmed(part('post', 'scheduled'), at(12))).toBe(true);
    expect(urgencyOf(all('scheduled'), at(11))).toBe(1);
    expect(urgencyOf(all('to_review'), BEFORE)).toBe(2);
    expect(urgencyOf(all('scheduled'), BEFORE)).toBe(3);
  });

  it('reads what goes out soonest first, by the hours still held, then what left, the latest first', () => {
    const on = (day: number, state: ReleasePartState, late = 0): PartStanding[] => [
      part('story', state, { at: new Date(Date.UTC(2026, 0, day, 10)) }),
      part('post', state, { at: new Date(Date.UTC(2026, 0, day + late, 12)) }),
    ];
    const [tomorrow, later, lastWeek, yesterday] = [
      on(11, 'approved'),
      on(12, 'to_review'),
      on(3, 'online'),
      on(9, 'online'),
    ];
    expect([lastWeek, later, yesterday, tomorrow].sort(bySoonestOut(BEFORE))).toEqual([
      tomorrow,
      later,
      yesterday,
      lastWeek,
    ]);
    // Its first part set aside, only the post's evening counts.
    const moved = on(11, 'to_review', 3).map((one) =>
      one.kind === 'story' ? { ...one, state: 'set_aside' as const } : one,
    );
    expect([moved, later].sort(bySoonestOut(BEFORE))).toEqual([later, moved]);
  });

  it('what a stranger sees stays soft', () => {
    expect(goesOutInPublic('fans', 'story')).toBe(true);
    expect(goesOutInPublic('fans', 'post')).toBe(false);
    expect(goesOutInPublic('fans', 'mass_dm')).toBe(false);
    expect(goesOutInPublic('everyone', 'mass_dm')).toBe(true);
  });
});

describe('the session gone from her drops (ADR 0205 § 4)', () => {
  it('takes every part back: what is in Reveal is to delete there, the rest is simply out', () => {
    const parts = [part('story', 'online'), part('post', 'scheduled'), part('mass_dm', 'approved')];
    const changes = dropGone(parts, 'media_gone', BEFORE);
    expect(states(changes)).toEqual({ story: 'removal_due', post: 'removal_due', mass_dm: 'removed' });
    expect(changes.map((change) => [change.removalReason, change.wasOnline])).toEqual([
      ['media_gone', true],
      ['media_gone', false],
      ['media_gone', false],
    ]);
  });

  it('leaves a message already received, and what was taken back before', () => {
    const gone = [
      part('story', 'removal_due', { removalReason: 'withdrawn' }),
      part('post', 'removal_due', { removalReason: 'media_gone' }),
      part('mass_dm', 'scheduled'),
    ];
    expect(dropGone(gone, 'media_gone', at(15))).toEqual([]);
    // The post had missed its evening: now for good.
    const missed = [part('mass_dm', 'removal_due', { removalReason: 'post_not_online' })];
    expect(dropGone(missed, 'withdrawn', BEFORE)[0]).toMatchObject({
      state: 'removal_due',
      removalReason: 'withdrawn',
    });
  });

  it('is heard by the owner halfway to the hour, at once when it is out or its hour passed', () => {
    const due = { since: at(8), at: at(12), wasOnline: false };
    expect(ownerHearsOf(due, at(9))).toBe(false);
    expect(ownerHearsOf(due, at(10))).toBe(true);
    expect(ownerHearsOf({ ...due, wasOnline: true }, at(8))).toBe(true);
    expect(ownerHearsOf({ ...due, since: at(13) }, at(13))).toBe(true);
  });
});
