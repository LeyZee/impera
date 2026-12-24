import { CreatorIdSchema, PendingRemarkSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { askedOf, byPerson, leftToRead, messagesOf, titleOf, whenOf, type QueuedRemark } from './pending';

/* Invented people and words only (ADR 0010). */
const id = (n: number): string => `0192f3a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const NOW = new Date('2026-12-23T20:00:00Z');

function queued(n: number, member: number, occurredAt: string, patch: object = {}): QueuedRemark {
  return {
    creatorId: CreatorIdSchema.parse(id(900)),
    creatorName: 'Nora',
    remark: PendingRemarkSchema.parse({
      remarkId: id(n),
      memberId: id(member),
      memberName: `Membre ${String(member)}`,
      shiftId: id(800),
      conversationId: id(700),
      fanName: 'fan inventé',
      kind: 'fault',
      faultCode: 'fault.media_already_received',
      fault: null,
      occurredAt,
      earned: null,
      excerpt: [],
      ...patch,
    }),
  };
}
/** Without the narrow and unbreakable spaces French typography puts in. */
const plain = (text: string): string => text.replace(/\s/gu, ' ');
const ids = (list: readonly QueuedRemark[]): string[] => list.map((one) => one.remark.remarkId);

describe('the owner’s points to read (ADR 0170 § 50)', () => {
  it('goes one person after the other, the latest first', () => {
    const queue = byPerson([
      queued(1, 51, '2026-12-20T10:00:00Z'),
      queued(2, 52, '2026-12-21T10:00:00Z'),
      queued(3, 51, '2026-12-22T10:00:00Z'),
    ]);
    expect(ids(queue)).toEqual([id(3), id(1), id(2)]);
  });

  it('puts what is kept for later at the end, and leaves out what is decided', () => {
    const queue = [1, 2, 3].map((n) => queued(n, 51, '2026-12-20T10:00:00Z'));
    expect(ids(leftToRead(queue, new Set([id(3)]), [id(1)]))).toEqual([id(2), id(1)]);
    expect(ids(leftToRead(queue, new Set(), [id(2), id(1)]))).toEqual([id(3), id(2), id(1)]);
  });

  it('names a fault by the owner’s words once saved', () => {
    expect(titleOf(queued(1, 51, '2026-12-20T10:00:00Z').remark)).toBe('Un média qu’il avait déjà');
    const fault = { level: 'advice', label: 'Libellé inventé', fanFeeling: '', alternative: [] };
    expect(titleOf(queued(1, 51, '2026-12-20T10:00:00Z', { fault }).remark)).toBe('Libellé inventé');
  });

  it('says when, the day once, its date past a week', () => {
    const say = (at: string, before: string | null) => plain(whenOf(at, before, 'Europe/Paris', NOW));
    expect(say('2026-12-21T15:12:00Z', null)).toBe('lundi, 16 h 12');
    expect(say('2026-12-21T15:40:00Z', '2026-12-21T15:12:00Z')).toBe('16 h 40');
    expect(say('2026-12-02T20:15:00Z', null)).toBe('mercredi 2 décembre, 21 h 15');
  });

  it('says what a message asked and what he did', () => {
    const line = { messageId: id(1), from: 'chatter', text: 'x', at: '2026-12-21T15:12:00Z' } as const;
    const [read] = queued(1, 51, '2026-12-20T10:00:00Z', {
      excerpt: [{ ...line, price: { minor: 700, currency: 'EUR' }, paid: false }],
    }).remark.excerpt;
    if (read === undefined) throw new Error('no line');
    expect(plain(askedOf(read))).toBe('7,00 €, pas ouvert');
    expect(plain(askedOf({ ...read, paid: true }))).toBe('7,00 €, acheté');
    expect(plain(askedOf({ ...read, price: null }))).toBe('gratuit');
  });

  it('reads one message per line', () => {
    expect(messagesOf(' un \n\n deux\n')).toEqual(['un', 'deux']);
  });
});
