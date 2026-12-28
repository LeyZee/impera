import { UserIdSchema, type FanAvailabilityRecord } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  awaitsReturn,
  afterMediaIdempotencyKey,
  afterMediaJobKey,
  afterMediaRuns,
  answersHisLastMessage,
  boundFanText,
  bubbleIdempotencyKey,
  canSend,
  debounceFor,
  DEFAULT_DEBOUNCE_SECONDS,
  deferredRespondAt,
  fanAwaitsAnswer,
  farewellNotBefore,
  followUpIdempotencyKey,
  followUpRetry,
  nextFollowUp,
  nextMediaLook,
  PREPARE_AFTER_SECONDS,
  respondAt,
  waitLeftMs,
  stepCutBy,
  ageMuted,
} from '../rules';

const AT = new Date('2026-10-17T20:00:00Z');
const later = (seconds: number) => new Date(AT.getTime() + seconds * 1_000);

describe('conversation rules', () => {
  it('answers at her usual pace up to 60 answers in the hour, then every three minutes, and never stops', () => {
    expect(respondAt({ now: AT, repliesLastHour: 59, lastReplyAt: later(-5) })).toEqual(
      later(PREPARE_AFTER_SECONDS),
    );
    // Slowed down: three minutes after her last answer, whatever he writes meanwhile.
    expect(respondAt({ now: AT, repliesLastHour: 60, lastReplyAt: later(-5) })).toEqual(later(175));
    expect(respondAt({ now: later(60), repliesLastHour: 60, lastReplyAt: later(-5) })).toEqual(later(175));
    // Her last answer is far enough: the usual wait, never sooner.
    expect(respondAt({ now: AT, repliesLastHour: 80, lastReplyAt: later(-600) })).toEqual(
      later(PREPARE_AFTER_SECONDS),
    );
    expect(respondAt({ now: AT, repliesLastHour: 0, lastReplyAt: null })).toEqual(
      later(PREPARE_AFTER_SECONDS),
    );
  });

  it('holds an answer written early until the usual wait after his last message is over', () => {
    expect(waitLeftMs(AT, later(15))).toBe(30_000);
    expect(waitLeftMs(AT, later(45))).toBe(0);
    expect(waitLeftMs(AT, later(600))).toBe(0);
    // A clock behind his message never holds her longer than the whole wait.
    expect(waitLeftMs(AT, later(-600))).toBe(45_000);
    expect(waitLeftMs(null, AT)).toBe(0);
  });

  it('cuts a fan message at 4 000 characters without splitting a character', () => {
    expect(boundFanText('coucou')).toBe('coucou');
    expect(boundFanText('a'.repeat(5_000))).toHaveLength(4_000);
    const cut = boundFanText(`${'a'.repeat(3_999)}😘 et la suite`);
    expect(cut).toBe('a'.repeat(3_999));
  });

  it('waits 45 s by default and keeps a persona pace between 30 and 90 s', () => {
    expect(debounceFor()).toBe(DEFAULT_DEBOUNCE_SECONDS);
    expect(debounceFor({ debounceSeconds: 5 })).toBe(30);
    expect(debounceFor({ debounceSeconds: 60 })).toBe(60);
    expect(debounceFor({ debounceSeconds: 600 })).toBe(90);
  });

  it('sends an approved draft while the conversation is sending and the fan has not written since', () => {
    const base = {
      draftStatus: 'approved',
      draftCreatedAt: AT,
      conversationState: 'sending',
      lastInboundAt: AT,
    } as const;
    expect(canSend(base)).toBe(true);
    expect(canSend({ ...base, draftStatus: 'edited' })).toBe(true);
    expect(canSend({ ...base, draftStatus: 'pending' })).toBe(false);
    expect(canSend({ ...base, conversationState: 'human' })).toBe(false);
    expect(canSend({ ...base, lastInboundAt: later(1) })).toBe(false);
  });

  it('gives each bubble its own idempotency key', () => {
    expect(bubbleIdempotencyKey('d', 0)).not.toBe(bubbleIdempotencyKey('d', 1));
  });

  it('follows up at the first delay still ahead of his last message, never past the last one', () => {
    const hours = (h: number) => later(h * 3_600);
    expect(nextFollowUp(AT, [12, 23], hours(0.1))).toEqual({ step: 0, runAt: hours(12) });
    // She answered after 13 h: the 12 h follow-up is gone, the 23 h one is next.
    expect(nextFollowUp(AT, [12, 23], hours(13))).toEqual({ step: 1, runAt: hours(23) });
    // The 23 h follow-up itself went out: nothing after it.
    expect(nextFollowUp(AT, [12, 23], hours(23))).toBeNull();
    expect(nextFollowUp(AT, [], hours(1))).toBeNull();
    // He never wrote: she never writes first.
    expect(nextFollowUp(null, [12, 23], AT)).toBeNull();
  });

  it('waits for his return before a follow-up, and gives up once he has been away too long', () => {
    const hours = (h: number) => later(h * 3_600);
    const seen = (online: number, read: number) => ({ lastOnlineAt: hours(online), readAt: hours(read) });
    // The platform does not say, or was read before her message: nothing changes.
    expect(awaitsReturn(null, AT, hours(12))).toBeNull();
    expect(awaitsReturn(seen(-5, 0), AT, hours(12))).toBeNull();
    // He came back since, or was there when she wrote.
    expect(awaitsReturn(seen(3, 11), AT, hours(12))).toBeNull();
    expect(awaitsReturn(seen(-0.1, 11), AT, hours(12))).toBeNull();
    // Not seen since: looked at again later, at a widening pace of a day at most.
    expect(awaitsReturn(seen(-1, 1), AT, hours(2))).toEqual(hours(8));
    expect(awaitsReturn(seen(-1, 11), AT, hours(12))).toEqual(hours(24));
    expect(awaitsReturn(seen(-1, 99), AT, hours(100))).toEqual(hours(124));
    expect(awaitsReturn(seen(-1, 24 * 29), AT, hours(24 * 30))).toBe('gone');
  });

  it('lets him be after a goodbye on his last message: a night after goodnight, hours after he leaves (ADR 0158 § A)', () => {
    const hours = (h: number) => later(h * 3_600);
    const said = (signal: FanAvailabilityRecord['signal'], at: Date): FanAvailabilityRecord => ({
      state: 'no',
      signal,
      at,
      expiresAt: null,
      seen: [],
      sexualizedAt: null,
      askedAt: null,
      hotAt: null,
    });
    // Read on his last message, a minute after it.
    expect(farewellNotBefore(said('says_goodnight', hours(0.02)), AT)).toEqual(hours(9.02));
    expect(farewellNotBefore(said('leaving_soon', hours(0.02)), AT)).toEqual(hours(3.02));
    expect(farewellNotBefore(said('busy_now', hours(0.02)), AT)).toEqual(hours(3.02));
    // Someone beside him is no goodbye; a goodbye before he wrote again says nothing of now.
    expect(farewellNotBefore(said('someone_nearby', hours(0.02)), AT)).toBeNull();
    expect(farewellNotBefore(said('says_goodnight', hours(-1)), AT)).toBeNull();
    expect(farewellNotBefore(null, AT)).toBeNull();
    // The follow-up waits for it, never comes sooner than the persona's delay.
    expect(nextFollowUp(AT, [2, 23], hours(0.1), hours(9))).toEqual({ step: 0, runAt: hours(9) });
    expect(nextFollowUp(AT, [12, 23], hours(0.1), hours(9))).toEqual({ step: 0, runAt: hours(12) });
  });

  it('keys a follow-up draft by his silence and its step', () => {
    expect(followUpIdempotencyKey('c', AT, 1)).toBe(`follow_up:c:${String(AT.getTime())}:1`);
  });

  it('puts a follow-up off within eight days, never into the past nor further', () => {
    expect(followUpRetry(undefined, AT)).toBeNull();
    expect(followUpRetry(later(9 * 3_600), AT)).toEqual(later(9 * 3_600));
    expect(followUpRetry(later(24 * 3_600), AT)).toEqual(later(24 * 3_600));
    // Her next reply slot may be days away (P3-14): up to eight days.
    expect(followUpRetry(later(8 * 24 * 3_600), AT)).toEqual(later(8 * 24 * 3_600));
    expect(followUpRetry(later(8 * 24 * 3_600 + 1), AT)).toBeNull();
    expect(followUpRetry(AT, AT)).toBeNull();
  });

  it('tries her answer again after a wait between 5 and 25 minutes, never otherwise (P3-11)', () => {
    expect(deferredRespondAt(undefined, AT)).toBeNull();
    expect(deferredRespondAt(later(5 * 60 - 1), AT)).toBeNull();
    expect(deferredRespondAt(later(5 * 60), AT)).toEqual(later(5 * 60));
    expect(deferredRespondAt(later(20 * 60), AT)).toEqual(later(20 * 60));
    expect(deferredRespondAt(later(25 * 60), AT)).toEqual(later(25 * 60));
    expect(deferredRespondAt(later(25 * 60 + 1), AT)).toBeNull();
  });
});

describe('fanAwaitsAnswer', () => {
  const at = (minute: number) => new Date(`2026-11-05T18:${String(minute).padStart(2, '0')}:00Z`);

  it('is true while nothing left after his last message, and only then', () => {
    expect(fanAwaitsAnswer({ lastInboundAt: at(2), lastOutboundAt: null })).toBe(true);
    expect(fanAwaitsAnswer({ lastInboundAt: at(2), lastOutboundAt: at(1) })).toBe(true);
    expect(fanAwaitsAnswer({ lastInboundAt: at(2), lastOutboundAt: at(3) })).toBe(false);
    // A follow-up to a fan who never wrote answers nothing.
    expect(fanAwaitsAnswer({ lastInboundAt: null, lastOutboundAt: at(3) })).toBe(false);
  });
});

describe('ageMuted (ADR 0178 § 2, two levels of 10/12/2026)', () => {
  const since = '2026-12-10T15:00:00.000Z';

  it('mutes everyone on a real doubt or a report, and no one on a weak signal', () => {
    expect(ageMuted({ ageDisputed: { since, by: 'policy' } })).toBe(true);
    expect(ageMuted({ ageDisputed: { since, by: 'policy', strong: true } })).toBe(true);
    const decidedBy = UserIdSchema.parse('0199f2a0-0000-7000-8000-0000000000a1');
    expect(ageMuted({ minorReport: { decidedAt: since, decidedBy } })).toBe(true);
    expect(ageMuted(null)).toBe(true);
    expect(ageMuted({ ageDisputed: { since, by: 'policy', weak: true } })).toBe(false);
    expect(ageMuted({})).toBe(false);
  });
});

describe('stepCutBy (relecture Sécurité de #812)', () => {
  const since = '2026-11-16T20:00:00.000Z';

  it('keeps a paid step under care, not to contact, sales frozen, age in doubt, or limits it cannot read', () => {
    expect(stepCutBy({}, new Date(since))).toBe('care');
    expect(stepCutBy({ doNotContact: true }, null)).toBe('do_not_contact');
    expect(stepCutBy({ salesFrozen: { reason: 'distress', since } }, null)).toBe('sales_frozen');
    expect(stepCutBy({ ageDisputed: { since, by: 'policy' } }, null)).toBe('age_disputed');
    // A weak signal only (Charles 10/12/2026): nothing paid leaves either.
    expect(stepCutBy({ ageDisputed: { since, by: 'policy', weak: true } }, null)).toBe('age_disputed');
    expect(stepCutBy(null, null)).toBe('limits_unreadable');
  });

  it('lets it leave otherwise, whatever else he set', () => {
    expect(stepCutBy({}, null)).toBeNull();
    expect(stepCutBy({ fragile: true, noExplicit: true, spendingLimitMinor: 5_000 }, null)).toBeNull();
  });
});

describe('answersHisLastMessage (recette REV-04)', () => {
  const his = { direction: 'inbound' as const, at: new Date('2026-11-21T10:00:00Z') };

  it('answers him when it comes after his last message on the platform', () => {
    expect(answersHisLastMessage([his], new Date('2026-11-21T10:01:00Z'))).toBe(true);
  });

  it('never answers him with a message dated before his, whatever the order it reached us', () => {
    expect(answersHisLastMessage([his], new Date('2026-11-21T09:59:00Z'))).toBe(false);
  });
});

describe('afterMediaRuns (ADR 0112 § 9 bis)', () => {
  // Invented delays, chosen only to differ: the owner enters hers, never a value of the agency (rule 8 bis).
  const SET = { enabled: true, justAfterSeconds: 47, unreadSeconds: 613, readNotBoughtSeconds: 401 };

  it('queues « juste après » at its delay and one nudge of a paid step at the earlier of its two', () => {
    expect(afterMediaRuns(SET, AT, true)).toEqual([
      { trigger: 'just_after', runAt: later(47) },
      { trigger: 'nudge', runAt: later(401) },
    ]);
    expect(afterMediaRuns({ ...SET, readNotBoughtSeconds: null }, AT, true)).toEqual([
      { trigger: 'just_after', runAt: later(47) },
      { trigger: 'nudge', runAt: later(613) },
    ]);
  });

  it('queues no nudge after an offered step, nothing when off, nothing for a delay unset', () => {
    expect(afterMediaRuns(SET, AT, false)).toEqual([{ trigger: 'just_after', runAt: later(47) }]);
    expect(afterMediaRuns({ ...SET, enabled: false }, AT, true)).toEqual([]);
    expect(
      afterMediaRuns(
        { enabled: true, justAfterSeconds: null, unreadSeconds: null, readNotBoughtSeconds: null },
        AT,
        true,
      ),
    ).toEqual([]);
  });

  it('keys a draft and a job by conversation, script, step and trigger: never twice', () => {
    const target = { scriptRef: 'seq-1', stepIndex: 2, trigger: 'nudge' };
    expect(afterMediaIdempotencyKey('conv-1', target)).toBe('script-after-media:conv-1:seq-1:2:nudge');
    expect(afterMediaJobKey('conv-1', target)).toBe('conversation.script_after_media:conv-1:seq-1:2:nudge');
    expect(afterMediaIdempotencyKey('conv-1', { ...target, trigger: 'just_after' })).not.toBe(
      afterMediaIdempotencyKey('conv-1', target),
    );
  });
});

describe('nextMediaLook (ADR 0199)', () => {
  it('looks twice more, soon, then leaves him to a human', () => {
    const now = new Date('2026-12-25T10:00:00Z');
    expect(nextMediaLook(0, now)?.getTime()).toBeGreaterThan(now.getTime());
    expect(nextMediaLook(1, now)?.getTime()).toBeGreaterThan(nextMediaLook(0, now)?.getTime() ?? 0);
    expect(nextMediaLook(2, now)).toBeNull();
  });
});
