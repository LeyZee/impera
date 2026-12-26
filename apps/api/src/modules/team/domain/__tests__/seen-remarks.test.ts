import {
  ConversationIdSchema,
  MessageIdSchema,
  newId,
  PlatformAccountIdSchema,
  ShiftIdSchema,
  TeamMemberIdSchema,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { seenRemarkId, seenRemarks, type ReviewedMessage, type ReviewedShift } from '../seen-remarks';

/** Invented messages, prices and hours only (ADR 0010, rule 8 bis). */
const me = newId(TeamMemberIdSchema);
const colleague = newId(TeamMemberIdSchema);
const account = newId(PlatformAccountIdSchema);
const conversationId = newId(ConversationIdSchema);
const at = (hour: number, minute = 0) => new Date(Date.UTC(2026, 10, 26, hour, minute));
const shift: ReviewedShift = {
  id: newId(ShiftIdSchema),
  memberId: me,
  platformAccountId: account,
  startsAt: at(18),
  endsAt: at(22),
};
const offer = (patch: Partial<ReviewedMessage> = {}): ReviewedMessage => ({
  id: newId(MessageIdSchema),
  conversationId,
  platformAccountId: account,
  at: at(19),
  sender: { kind: 'chatter', memberId: me, mass: 'unknown' },
  priceMinor: 700,
  currency: 'EUR',
  isPaid: false,
  mediaRefs: [],
  maybeMass: false,
  ...patch,
});
const codes = (messages: readonly ReviewedMessage[], shifts = [shift]) =>
  seenRemarks(messages, shifts).map((one) => one.faultCode ?? one.kind);

describe('what the code sees of a shift by itself (ADR 0170 § 42)', () => {
  it('sees an offer sent while his previous one was never bought', () => {
    const first = offer();
    const second = offer({ at: at(19, 30) });
    // The order they are read in changes nothing.
    const [seen, ...others] = seenRemarks([second, first], [shift]);
    expect(others).toEqual([]);
    expect(seen).toMatchObject({
      id: seenRemarkId('fault.offer_after_unopened', second.id),
      faultCode: 'fault.offer_after_unopened',
      memberId: me,
      shiftId: shift.id,
      messageIds: [first.id, second.id],
      occurredAt: second.at,
      earned: null,
    });
  });

  it('sees none of it once either was bought, nor across two shifts or two fans', () => {
    const later = offer({ at: at(20) });
    expect(codes([offer({ isPaid: true }), later])).toEqual(['well_done']);
    expect(codes([offer(), { ...later, isPaid: true }])).toEqual(['well_done']);
    expect(codes([offer({ conversationId: newId(ConversationIdSchema) }), later])).toEqual([]);
    const before = { ...shift, id: newId(ShiftIdSchema), startsAt: at(10), endsAt: at(18) };
    expect(codes([offer({ at: at(17) }), later], [before, shift])).toEqual([]);
  });

  it('holds against him only what he signed, on his hours, and that is no mass message', () => {
    const later = offer({ at: at(20) });
    const senders: ReviewedMessage['sender'][] = [
      { kind: 'agent', by: 'impera' },
      { kind: 'automation', origin: 'welcome' },
      { kind: 'unattributed', reason: 'ambiguous_label', mass: 'unknown' },
      { kind: 'chatter', memberId: colleague, mass: 'unknown' },
    ];
    for (const sender of senders) {
      expect(codes([offer({ sender }), later])).toEqual([]);
      expect(codes([offer(), { ...later, sender }])).toEqual([]);
    }
    expect(codes([offer({ maybeMass: true }), later])).toEqual([]);
    expect(codes([offer(), { ...later, maybeMass: true }])).toEqual([]);
    expect(codes([offer(), offer({ at: shift.endsAt })])).toEqual([]);
  });

  it('sees a media sold to a fan who already has it, whoever gave it, never one he left unopened', () => {
    const again = offer({ at: at(20), mediaRefs: ['m1', 'm2'] });
    const old = { at: new Date('2026-08-01T10:00:00Z'), mediaRefs: ['m2'] };
    const bought = offer({ ...old, isPaid: true, sender: { kind: 'agent', by: 'impera' } });
    expect(codes([bought, again])).toEqual(['fault.media_already_received']);
    expect(codes([offer({ ...old, priceMinor: null, currency: null }), again])).toEqual([
      'fault.media_already_received',
    ]);
    expect(codes([offer(old), again])).toEqual([]);
    expect(codes([again, offer({ at: at(21), priceMinor: null, mediaRefs: ['m1'] })])).toEqual([]);
  });

  it('keeps the best sale of the shift alone', () => {
    const small = offer({ isPaid: true });
    const big = offer({ isPaid: true, priceMinor: 2300, at: at(20) });
    expect(seenRemarks([small, big, offer({ isPaid: true, at: at(21) })], [shift])).toMatchObject([
      { kind: 'well_done', messageIds: [big.id], earned: { minor: 2300, currency: 'EUR' } },
    ]);
  });

  it('names a remark the same at each reading, and two remarks of one message apart', () => {
    const about = newId(MessageIdSchema);
    const id = seenRemarkId('well_done', about);
    expect(z.uuid().safeParse(id).success).toBe(true);
    expect(seenRemarkId('well_done', about)).toBe(id);
    expect(seenRemarkId('fault.media_already_received', about)).not.toBe(id);
  });
});
