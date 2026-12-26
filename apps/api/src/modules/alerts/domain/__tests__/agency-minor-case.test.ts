import { ConversationIdSchema, FanIdSchema, newId } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { classify } from '../agency/classify';
import { toScannedEvent } from '../agency/events';

// A fan whose age is in doubt (ADR 0178 § 4): what the owners are told, never the fan nor his words.
describe('a fan whose age is in doubt, told to the owners', () => {
  const base = {
    id: 'e1',
    creatorId: null,
    createdAt: new Date('2026-12-03T21:12:00Z'),
    type: 'fan_flag_set',
  };
  const conversationId = newId(ConversationIdSchema);
  const fanId = newId(FanIdSchema);
  const strong = {
    since: '2026-12-03T21:12:00.000Z',
    by: 'policy',
    strong: true,
    alert: { reason: 'said_minor', conversationId, at: '2026-12-03T21:11:40.000Z' },
  };
  const read = (payload: object) =>
    toScannedEvent({ ...base, payload: { fanId, ...payload } })?.signal ?? null;

  it('rings a strong suspicion day and night, linking his conversation', () => {
    const signal = read({ flag: 'ageDisputed', flags: { ageDisputed: strong } });
    expect(signal).toEqual({ kind: 'minor_case', what: 'strong', lifted: null, conversationId });
    if (signal === null) throw new Error('read');
    const notice = classify(signal);
    expect(notice).toMatchObject({
      topic: 'urgent',
      link: { path: `/suivi?conversation=${conversationId}` },
    });
    expect(notice?.body).not.toContain(fanId);
  });

  it('rings nobody for a weak signal (Charles 24/12/2026)', () => {
    const weak = {
      since: strong.since,
      by: 'policy',
      weak: true,
      alert: { ...strong.alert, reason: 'age_sign' },
    };
    expect(read({ flag: 'ageDisputed', flags: { ageDisputed: weak } })).toBeNull();
  });

  it('tells the owner a chatter asks for a lift, on the conversation, without the fan', () => {
    const signal = read({ flag: 'ageLiftRequest', flags: { ageDisputed: strong } });
    if (signal === null) throw new Error('read');
    const notice = classify(signal);
    expect(notice).toMatchObject({
      topic: 'important',
      link: { path: `/suivi?conversation=${conversationId}` },
    });
    expect(notice?.body).not.toContain(fanId);
  });

  it('says nothing of a doubt (the handoff rings), nor of the owner’s own decisions', () => {
    expect(
      read({ flag: 'ageDisputed', flags: { ageDisputed: { since: strong.since, by: 'policy' } } }),
    ).toBeNull();
    expect(
      read({
        flag: 'minorReport',
        flags: { ageDisputed: strong, minorReport: { decidedAt: strong.since } },
        decidedAs: 'owner',
      }),
    ).toBeNull();
    expect(read({ flag: 'fragile', flags: { fragile: true } })).toBeNull();
  });

  it('tells the owners of a manager’s « Bloquer et signaler » and of a doubt a manager lifted', () => {
    expect(
      read({
        flag: 'minorReport',
        flags: { ageDisputed: strong, minorReport: { decidedAt: strong.since } },
        decidedAs: 'manager',
      }),
    ).toMatchObject({ kind: 'minor_case', what: 'reported_by_manager' });
    const lifted = read({
      flag: 'ageConfirmedAt',
      flags: { ageConfirmedAt: strong.since },
      decidedAs: 'manager',
      lifted: 'strong',
    });
    expect(lifted).toMatchObject({ kind: 'minor_case', what: 'lifted_by_manager', lifted: 'strong' });
    if (lifted === null) throw new Error('read');
    expect(classify(lifted)).toMatchObject({ topic: 'important' });
    // The steps ticked after the decision say nothing new.
    expect(
      read({
        flag: 'minorReport',
        flags: { ageDisputed: strong, minorReport: { decidedAt: strong.since, blockedAt: strong.since } },
        decidedAs: 'manager',
      }),
    ).toBeNull();
  });
});
