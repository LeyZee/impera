import { CustomOrderIdSchema, type CreatorCustomOrder } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { todoOf } from './todo';

/* Invented fans and hours, never a real creator's (ADR 0010). */
const NOW = new Date('2030-03-04T18:00:00.000Z'); // 19 h in Paris.

function order(id: number, patch: Partial<CreatorCustomOrder>): CreatorCustomOrder {
  return {
    id: CustomOrderIdSchema.parse(`0192f3a0-0000-7000-8000-${String(id).padStart(12, '0')}`),
    fanName: 'Tom',
    step: 'decide',
    state: 'awaiting_creator',
    format: 'video',
    minutes: 3,
    details: {},
    suggestedMinor: null,
    priceMinor: null,
    depositMinor: null,
    fanSpentMinor: 0,
    answerBy: null,
    cam: null,
    deliverBy: null,
    lateTold: false,
    ticket: null,
    shareBps: null,
    payBy: null,
    drop: null,
    redo: null,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    ...patch,
  };
}
const PAID = { step: 'todo', state: 'deposit_paid' } as const;
const camAt = (startsAt: string, endsAt: string) =>
  ({ ...PAID, format: 'call', cam: { startsAt, endsAt } }) as const;

const linesOf = (orders: readonly CreatorCustomOrder[], questions = 0) =>
  todoOf({
    questions,
    due: [],
    orders,
    plan: null,
    proposals: 0,
    today: '2030-03-04',
    minute: 19 * 60,
    zone: 'Europe/Paris',
    now: NOW,
  });

describe('her fans’ orders in « Pour toi » (audit du 24/12/2026)', () => {
  it('asks her answer, by when, and her making of what is paid', () => {
    const lines = linesOf([
      order(1, { answerBy: '2030-03-04T21:00:00.000Z' }),
      order(2, { ...PAID, fanName: 'Léo' }),
    ]);
    expect(lines.map(({ title, detail, go }) => [title, detail, go])).toEqual([
      ['Tom · Vidéo de\u00a03\u00a0min', 'À répondre avant 22\u00a0h', { to: 'orders', answer: true }],
      ['Léo · Vidéo de\u00a03\u00a0min', 'À faire', { to: 'orders', answer: false }],
    ]);
  });

  it('puts what is late first', () => {
    const lines = linesOf([order(1, {}), order(2, { ...PAID, deliverBy: '2030-03-04T10:00:00.000Z' })]);
    expect(lines.map(({ detail, late }) => [detail, late])).toEqual([
      ['En retard, à déposer dès que tu peux', true],
      ['Il attend ta réponse', false],
    ]);
  });

  it('puts her team’s questions after a late order, before one that is not', () => {
    const lines = linesOf(
      [order(1, {}), order(2, { ...PAID, fanName: 'Léo', deliverBy: '2030-03-04T10:00:00.000Z' })],
      1,
    );
    expect(lines.map(({ title }) => title)).toEqual([
      'Léo · Vidéo de\u00a03\u00a0min',
      'Ton équipe te demande une chose',
      'Tom · Vidéo de\u00a03\u00a0min',
    ]);
  });

  it('leaves out what waits on him or on the agency, and a cam her agenda already shows', () => {
    expect(
      linesOf([
        order(1, { step: 'payment', state: 'creator_yes' }),
        order(2, { ...PAID, format: 'call' }),
        order(3, camAt('2030-03-04T20:15:00.000Z', '2030-03-04T20:25:00.000Z')),
        order(4, { step: 'done', state: 'delivered' }),
      ]),
    ).toEqual([]);
  });

  it('asks what became of a cam once it is over', () => {
    expect(
      linesOf([order(1, camAt('2030-03-04T17:00:00.000Z', '2030-03-04T17:20:00.000Z'))])[0]?.detail,
    ).toBe('La cam est passée : dis si elle a eu lieu');
  });
});
