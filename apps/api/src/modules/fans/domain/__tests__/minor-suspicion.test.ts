import { ConversationIdSchema, UserIdSchema, type FanFlags } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  AgeDisputeForbidden,
  AgeDisputeReasonInvalid,
  AgeLiftRequestMissing,
  AgeLiftRequestStrong,
  AgeNotDisputed,
  MinorReported,
  MinorReportStep,
} from '../errors';
import {
  decisionOf,
  mayConfirmAgeOf,
  withHumanConfirmation,
  withLiftDecision,
  withLiftRequest,
  withMinorReportStep,
  withMinorSuspicion,
  withoutFlag,
} from '../flags';

// Invented people and dates (CLAUDE.md rule 8 bis).
const now = new Date('2026-12-03T21:12:00.000Z');
const later = new Date('2026-12-03T21:29:00.000Z');
const owner = UserIdSchema.parse('0199f2a0-0000-7000-8000-0000000000a1');
const manager = UserIdSchema.parse('0199f2a0-0000-7000-8000-0000000000a2');
const chatter = UserIdSchema.parse('0199f2a0-0000-7000-8000-0000000000a3');
const conversationId = ConversationIdSchema.parse('0199f2a0-0000-7000-8000-0000000000c1');
const saidAt = '2026-12-03T21:11:40.000Z';
const said = { reason: 'said_minor', conversationId, at: saidAt } as const;
const sign = { reason: 'age_sign', conversationId, at: '2026-12-03T20:00:00.000Z' } as const;

const doubt: FanFlags = {
  ageDisputed: { since: '2026-12-03T20:00:10.000Z', by: 'policy', alert: sign },
};
const strong: FanFlags = {
  ageDisputed: { since: now.toISOString(), by: 'policy', strong: true, alert: said },
};

describe('withMinorSuspicion (ADR 0178 § 1)', () => {
  it('puts a confirmed age in doubt, with the message that raised it', () => {
    expect(
      withMinorSuspicion(
        { ageConfirmedAt: '2026-11-01T10:00:00.000Z' },
        { by: 'policy', strong: false, alert: sign },
        now,
      ),
    ).toEqual({ ageDisputed: { since: now.toISOString(), by: 'policy', alert: sign } });
  });

  it('opens a strong suspicion at once when he says it himself', () => {
    expect(withMinorSuspicion({}, { by: 'policy', strong: true, alert: said }, now)).toEqual(strong);
  });

  it('raises a doubt to a strong suspicion, keeping its first date, and drops a chatter’s pending request', () => {
    const asked: FanFlags = { ...doubt, ageLiftRequest: { at: saidAt, by: chatter, reason: 'Vu sa pièce' } };
    expect(withMinorSuspicion(asked, { by: 'policy', strong: true, alert: said }, now)).toEqual({
      ageDisputed: { since: '2026-12-03T20:00:10.000Z', by: 'policy', strong: true, alert: said },
    });
  });

  it('never lowers a strong suspicion to a doubt, and keeps a doubt’s first alert', () => {
    expect(withMinorSuspicion(strong, { by: 'policy', strong: false, alert: sign }, later)).toBeNull();
    expect(
      withMinorSuspicion(doubt, { by: 'human', strong: false, alert: { reason: 'team' } }, later),
    ).toBeNull();
  });

  describe('a weak signal (Charles 10/12/2026)', () => {
    const hint = { reason: 'age_sign', conversationId, at: '2026-12-03T20:00:00.000Z' } as const;
    const weak: FanFlags = {
      ageDisputed: { since: '2026-12-03T20:00:10.000Z', by: 'policy', weak: true, alert: hint },
    };

    it('takes his age back and marks a weak signal, with the message that raised it', () => {
      expect(
        withMinorSuspicion(
          { ageConfirmedAt: '2026-12-01T10:00:00.000Z' },
          { by: 'policy', strong: false, weak: true, alert: hint },
          now,
        ),
      ).toEqual({ ageDisputed: { since: now.toISOString(), by: 'policy', weak: true, alert: hint } });
    });

    it('keeps the kind of a weak signal beside the alert, and drops it once the doubt is real (Sécurité, #1302)', () => {
      const kept = withMinorSuspicion(
        {},
        { by: 'policy', strong: false, weak: true, sign: 'class', alert: hint },
        now,
      );
      expect(kept).toEqual({
        ageDisputed: { since: now.toISOString(), by: 'policy', weak: true, sign: 'class', alert: hint },
      });
      if (kept === null) throw new Error('not kept');
      const second = { ...hint, at: '2026-12-03T21:00:00.000Z' };
      expect(
        withMinorSuspicion(
          kept,
          { by: 'policy', strong: false, weak: true, sign: 'number', alert: second },
          later,
        )?.ageDisputed,
      ).toEqual({ since: now.toISOString(), by: 'policy', alert: second });
      // Never on a real doubt, whatever the caller says.
      expect(
        withMinorSuspicion({}, { by: 'policy', strong: false, sign: 'class', alert: hint }, now)?.ageDisputed,
      ).toEqual({ since: now.toISOString(), by: 'policy', alert: hint });
    });

    it('changes nothing on the message that opened it, read again', () => {
      expect(
        withMinorSuspicion(weak, { by: 'policy', strong: false, weak: true, alert: hint }, later),
      ).toBeNull();
    });

    it('becomes a real doubt on a second weak signal, keeping its first date', () => {
      const second = { ...hint, at: '2026-12-03T21:00:00.000Z' };
      expect(
        withMinorSuspicion(weak, { by: 'policy', strong: false, weak: true, alert: second }, later),
      ).toEqual({
        ageDisputed: { since: weak.ageDisputed?.since, by: 'policy', alert: second },
      });
    });

    it('becomes a real doubt, or a strong suspicion, on a real sign', () => {
      expect(
        withMinorSuspicion(weak, { by: 'human', strong: false, alert: { reason: 'team' } }, later),
      ).toEqual({
        ageDisputed: { since: weak.ageDisputed?.since, by: 'human', alert: { reason: 'team' } },
      });
      expect(withMinorSuspicion(weak, { by: 'policy', strong: true, alert: said }, later)).toEqual({
        ageDisputed: { since: weak.ageDisputed?.since, by: 'policy', strong: true, alert: said },
      });
    });

    it('never lowers a real doubt to a weak signal', () => {
      expect(
        withMinorSuspicion(doubt, { by: 'policy', strong: false, weak: true, alert: hint }, later),
      ).toBeNull();
    });
  });

  it('changes nothing once « Bloquer et signaler » was decided', () => {
    const reported: FanFlags = { ...doubt, minorReport: { decidedAt: now.toISOString(), decidedBy: owner } };
    expect(withMinorSuspicion(reported, { by: 'policy', strong: true, alert: said }, later)).toBeNull();
  });
});

describe('« Bloquer et signaler » (ADR 0178 § 3)', () => {
  it('keeps who decided and when, then each step ticked by hand, once', () => {
    const decided = withMinorReportStep(strong, 'decide', { scope: 'agency', userId: manager }, now);
    expect(decided?.minorReport).toEqual({ decidedAt: now.toISOString(), decidedBy: manager });
    expect(decided?.ageDisputed).toEqual(strong.ageDisputed);
    if (decided === null) throw new Error('decided');
    const blocked = withMinorReportStep(decided, 'blocked', { scope: 'owner', userId: owner }, later);
    expect(blocked?.minorReport).toEqual({
      decidedAt: now.toISOString(),
      decidedBy: manager,
      blockedAt: later.toISOString(),
      blockedBy: owner,
    });
    if (blocked === null) throw new Error('blocked');
    expect(withMinorReportStep(blocked, 'blocked', { scope: 'owner', userId: owner }, later)).toBeNull();
    expect(withMinorReportStep(decided, 'decide', { scope: 'owner', userId: owner }, later)).toBeNull();
  });

  it('is « C’est un mineur » on a doubt too, and drops a pending request', () => {
    const asked: FanFlags = { ...doubt, ageLiftRequest: { at: saidAt, by: chatter, reason: 'Vu sa pièce' } };
    const decided = withMinorReportStep(asked, 'decide', { scope: 'owner', userId: owner }, now);
    expect(decided?.ageLiftRequest).toBeUndefined();
    expect(decided?.ageDisputed).toEqual(doubt.ageDisputed);
  });

  it('is refused to a chatter, on a fan not in doubt, and a step before the decision', () => {
    expect(() => withMinorReportStep(strong, 'decide', { scope: 'self', userId: chatter }, now)).toThrow(
      AgeDisputeForbidden,
    );
    expect(() => withMinorReportStep({}, 'decide', { scope: 'owner', userId: owner }, now)).toThrow(
      AgeNotDisputed,
    );
    expect(() => withMinorReportStep(strong, 'reported', { scope: 'owner', userId: owner }, now)).toThrow(
      MinorReportStep,
    );
  });

  it('closes « Fausse alerte » and every lift for good', () => {
    const reported: FanFlags = { ...strong, minorReport: { decidedAt: now.toISOString(), decidedBy: owner } };
    expect(() =>
      withHumanConfirmation(
        reported,
        { flag: 'ageConfirmedAt', value: later.toISOString() },
        { scope: 'owner', reason: 'Erreur' },
      ),
    ).toThrow(MinorReported);
    expect(() => withoutFlag(reported, 'minorReport')).toThrow(AgeDisputeForbidden);
    // A request left with the report is never accepted either.
    const asked: FanFlags = {
      ...reported,
      ageLiftRequest: { at: now.toISOString(), by: owner, reason: 'x' },
    };
    expect(() => withLiftDecision(asked, true, { scope: 'owner', userId: owner }, later)).toThrow(
      MinorReported,
    );
  });

  it('offers no confirmation once decided, even to the owner (recette L08)', () => {
    const reported: FanFlags = { ...strong, minorReport: { decidedAt: now.toISOString(), decidedBy: owner } };
    expect(mayConfirmAgeOf(strong, 'owner')).toBe(true);
    expect(mayConfirmAgeOf(strong, 'self')).toBe(false);
    expect(mayConfirmAgeOf(reported, 'owner')).toBe(false);
    expect(mayConfirmAgeOf(reported, 'agency')).toBe(false);
  });
});

describe('« Fausse alerte » (ADR 0178 § 3)', () => {
  it('lifts a strong suspicion by the owner or a manager with a written reason, never by a chatter', () => {
    const confirm = { flag: 'ageConfirmedAt', value: later.toISOString() } as const;
    expect(withHumanConfirmation(strong, confirm, { scope: 'agency', reason: 'Il citait un film' })).toEqual({
      ageConfirmedAt: later.toISOString(),
    });
    expect(() => withHumanConfirmation(strong, confirm, { scope: 'self', reason: 'x' })).toThrow(
      AgeDisputeForbidden,
    );
    expect(() => withHumanConfirmation(strong, confirm, { scope: 'owner' })).toThrow(AgeDisputeReasonInvalid);
  });
});

describe('a chatter’s request for a lift (ADR 0178 § 5)', () => {
  it('is kept with his reason, lifts nothing, and a manager accepts it as a confirmation', () => {
    const asked = withLiftRequest(
      doubt,
      { by: chatter, reason: ' Sa fiche Reveal affiche un âge vérifié ' },
      now,
    );
    expect(asked).toEqual({
      ...doubt,
      ageLiftRequest: {
        at: now.toISOString(),
        by: chatter,
        reason: 'Sa fiche Reveal affiche un âge vérifié',
      },
    });
    if (asked === null) throw new Error('asked');
    expect(withLiftDecision(asked, true, { scope: 'agency', userId: manager }, later)).toEqual({
      ageConfirmedAt: later.toISOString(),
    });
  });

  it('refused, the request goes and the doubt stays', () => {
    const asked: FanFlags = { ...doubt, ageLiftRequest: { at: saidAt, by: chatter, reason: 'Vu sa pièce' } };
    expect(withLiftDecision(asked, false, { scope: 'owner', userId: owner }, later)).toEqual(doubt);
  });

  it('is never accepted by a chatter, nor answered when there is none', () => {
    const asked: FanFlags = { ...doubt, ageLiftRequest: { at: saidAt, by: chatter, reason: 'Vu sa pièce' } };
    expect(() => withLiftDecision(asked, true, { scope: 'self', userId: chatter }, later)).toThrow(
      AgeDisputeForbidden,
    );
    expect(() => withLiftDecision(doubt, true, { scope: 'owner', userId: owner }, later)).toThrow(
      AgeLiftRequestMissing,
    );
  });

  it('is refused on a strong suspicion, after « Bloquer et signaler », on a fan not in doubt, without a reason', () => {
    const request = { by: chatter, reason: 'Vu sa pièce' };
    expect(() => withLiftRequest(strong, request, now)).toThrow(AgeLiftRequestStrong);
    const reported: FanFlags = { ...doubt, minorReport: { decidedAt: now.toISOString(), decidedBy: owner } };
    expect(() => withLiftRequest(reported, request, now)).toThrow(MinorReported);
    expect(() => withLiftRequest({}, request, now)).toThrow(AgeNotDisputed);
    expect(() => withLiftRequest(doubt, { by: chatter, reason: '  ' }, now)).toThrow(AgeDisputeReasonInvalid);
  });
});

describe('decisionOf (ADR 0178 § 4)', () => {
  it('names what a manager or the owner decided, for the owners to be told', () => {
    expect(decisionOf(strong, { ageConfirmedAt: later.toISOString() }, 'agency')).toEqual({
      decidedAs: 'manager',
      lifted: 'strong',
    });
    expect(decisionOf(doubt, { ageConfirmedAt: later.toISOString() }, 'owner')).toEqual({
      decidedAs: 'owner',
      lifted: 'doubt',
    });
    const reported: FanFlags = {
      ...strong,
      minorReport: { decidedAt: now.toISOString(), decidedBy: manager },
    };
    expect(decisionOf(strong, reported, 'agency')).toEqual({ decidedAs: 'manager' });
    expect(decisionOf({}, doubt, null)).toEqual({});
  });
});
