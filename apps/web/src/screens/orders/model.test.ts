import { ContentDropIdSchema, CustomOrderIdSchema, type CreatorCustomOrder } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  beforeWords,
  groupsOf,
  isLate,
  lateLeadOf,
  leadOf,
  leftWords,
  rowLine,
  titleOf,
  waitsOnHer,
} from './model';

/* Invented fans, prices and hours, never a real creator's (ADR 0010). */
const ZONE = 'Europe/Paris';
const NOW = new Date('2030-03-04T18:00:00.000Z'); // 19 h in Paris.

let counter = 0;
function order(patch: Partial<CreatorCustomOrder>): CreatorCustomOrder {
  counter += 1;
  return {
    id: CustomOrderIdSchema.parse(`0192f3a0-0000-7000-8000-${String(counter).padStart(12, '0')}`),
    fanName: 'Fan',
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
    drop: null,
    redo: null,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    ...patch,
  };
}

describe('her fans’ orders, as her app says them', () => {
  it('names an order by its fan and what he asks', () => {
    expect(titleOf(order({ fanName: 'Nathan', format: 'video_call_dressed', minutes: 15 }))).toBe(
      'Nathan · cam habillée, 15 min',
    );
    expect(titleOf(order({ fanName: 'Tom', format: null, minutes: null }))).toBe('Tom · demande à préciser');
  });

  it('says her limit in her time: today, tomorrow, or a later day', () => {
    expect(beforeWords('2030-03-04T21:00:00.000Z', ZONE, NOW)).toBe('avant 22 h');
    expect(beforeWords('2030-03-05T09:00:00.000Z', ZONE, NOW)).toBe('avant demain 10 h');
    expect(beforeWords('2030-03-07T09:00:00.000Z', ZONE, NOW)).toBe('avant jeudi 7 mars à 10\u00a0h');
  });

  it('groups by step, the nearest limit first, and leads with the answers to give and tonight’s cam', () => {
    const later = order({ fanName: 'B', answerBy: '2030-03-05T09:00:00.000Z' });
    const sooner = order({ fanName: 'A', answerBy: '2030-03-04T21:00:00.000Z' });
    const cam = order({
      fanName: 'C',
      step: 'todo',
      state: 'deposit_paid',
      format: 'call',
      cam: { startsAt: '2030-03-04T20:15:00.000Z', endsAt: '2030-03-04T20:25:00.000Z' },
    });
    const groups = groupsOf([later, cam, sooner]);
    expect(groups.decide.map((one) => one.fanName)).toEqual(['A', 'B']);
    expect(groups.todo).toHaveLength(1);
    expect(leadOf(groups, ZONE, NOW)).toBe(
      '2 réponses à donner, la première avant 22 h. Aujourd’hui : une cam à 21 h 15.',
    );
    expect(leadOf(groupsOf([]), ZONE, NOW)).toBe('Aucune réponse à donner.');
  });

  it('says on each row what she must keep in mind', () => {
    expect(rowLine(order({ step: 'todo', state: 'deposit_paid', redo: 'Un mot' }), ZONE, NOW)).toBe(
      'À refaire : l’agence t’a laissé un mot',
    );
    expect(rowLine(order({ format: 'call' }), ZONE, NOW)).toBe('L’heure se fixe quand il paie');
    expect(
      rowLine(
        order({ step: 'payment', state: 'creator_yes', priceMinor: 6000, depositMinor: 3000 }),
        ZONE,
        NOW,
      ),
    ).toBe('Tu as dit oui à 60 € · à faire quand il paie');
    expect(rowLine(order({ step: 'todo', state: 'deposit_paid', format: 'call' }), ZONE, NOW)).toBe(
      'Payée · l’heure se cale avec l’agence',
    );
    expect(rowLine(order({ step: 'done', state: 'creator_no' }), ZONE, NOW)).toBe('Tu as dit non');
  });

  it('counts down a made order to deliver, then says it late', () => {
    const due = (deliverBy: string | null) =>
      rowLine(order({ step: 'todo', state: 'deposit_paid', format: 'video', deliverBy }), ZONE, NOW);
    expect(due(null)).toBe('Payé, à faire');
    expect(due('2030-03-06T19:00:00.000Z')).toBe(
      `À livrer ${beforeWords('2030-03-06T19:00:00.000Z', ZONE, NOW)} · encore 2 jours`,
    );
    expect(due('2030-03-04T17:00:00.000Z')).toBe('En retard');
    expect(leftWords('2030-03-06T19:00:00.000Z', NOW)).toBe('encore 2 jours');
    expect(leftWords('2030-03-04T23:30:00.000Z', NOW)).toBe('encore 5 h');
    expect(leftWords('2030-03-04T18:20:00.000Z', NOW)).toBe('moins d’une heure');
    expect(leftWords('2030-03-04T17:00:00.000Z', NOW)).toBeNull();
  });

  it('says first, on top, the orders late to deliver', () => {
    const late = (n: number) => ({
      agency: [],
      decide: [],
      payment: [],
      todo: Array.from({ length: n }, () =>
        order({ step: 'todo', state: 'deposit_paid', deliverBy: '2030-03-04T17:00:00.000Z' }),
      ),
      done: [],
    });
    expect(lateLeadOf(late(0), NOW)).toBeNull();
    expect(lateLeadOf(late(1), NOW)).toBe('1 commande en retard : dépose-la dès que tu peux.');
    expect(lateLeadOf(late(2), NOW)).toBe('2 commandes en retard : dépose-les dès que tu peux.');
  });

  it('leaves what she dropped to the agency: no longer hers, never late', () => {
    const drop = {
      id: ContentDropIdSchema.parse('0190a1b2-0000-7000-8000-0000000000d1'),
      at: '2030-03-04T12:00:00.000Z',
      ready: true,
    };
    const dropped = order({
      step: 'todo',
      state: 'deposit_paid',
      format: 'video',
      deliverBy: '2030-03-04T17:00:00.000Z',
      drop,
    });
    expect(isLate(dropped, NOW)).toBe(false);
    expect(waitsOnHer(dropped, NOW)).toBe(false);
    expect(groupsOf([dropped]).agency).toEqual([dropped]);
    // Still going up from her phone: hers until it is there.
    const going = { ...dropped, drop: { ...drop, ready: false } };
    expect(groupsOf([going]).todo).toEqual([going]);
    expect(isLate(going, NOW)).toBe(false);
  });
});
