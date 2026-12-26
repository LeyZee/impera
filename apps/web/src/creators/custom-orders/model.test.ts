import { CustomOrderViewSchema, type CustomOrderView } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  actionsOf,
  camLine,
  stateLabelOf,
  detailLines,
  headlineOf,
  isArrived,
  leftToAskMinor,
  priceLine,
  pieceOf,
  proposedMinor,
  stepsOf,
} from './model';

/* An invented order with neutral values (ADR 0010). */
const order = (over: Partial<CustomOrderView> = {}): CustomOrderView =>
  CustomOrderViewSchema.parse({
    id: '0192f3a0-0000-7000-8000-0000000000a1',
    fanId: '0192f3a0-0000-7000-8000-0000000000b1',
    fanName: 'Basile',
    conversationId: null,
    state: 'awaiting_creator',
    format: 'video',
    supplements: [],
    minutes: 3,
    details: { what: 'test', when: 'demain' },
    card: {
      format: 'video',
      supplements: [],
      minutes: 3,
      details: { what: 'test', when: 'demain' },
      quote: { kind: 'price', totalMinor: 5000, lines: [] },
      to: 'creator',
      missing: [],
    },
    priceMinor: null,
    depositMinor: null,
    createdAt: '2026-11-21T10:00:00.000Z',
    updatedAt: '2026-11-21T10:00:00.000Z',
    decidedAt: null,
    ...over,
  });

describe('a custom order as the screens say it', () => {
  it('undoes only a payment the code read alone', () => {
    const paid = order({ state: 'deposit_paid', priceMinor: 5000, depositMinor: 2500 });
    expect(actionsOf(paid).some((action) => action.kind === 'undo')).toBe(false);
    // It names what his tip was read as: the deposit, or the whole price.
    const undoOf = (over: Partial<CustomOrderView>): unknown =>
      actionsOf({ ...paid, depositByTip: true, ...over }).find((action) => action.kind === 'undo');
    expect(undoOf({ priceMinor: 5000, depositMinor: 2500 })).toEqual({
      kind: 'undo',
      label: 'Ce n’était pas l’acompte',
    });
    expect(undoOf({ priceMinor: 3000, depositMinor: 3000 })).toEqual({
      kind: 'undo',
      label: 'Ce n’était pas son paiement',
    });
  });

  it('is to send once what she made arrived, paid before or at its delivery', () => {
    const drop = { id: '0192f3a0-0000-7000-8000-0000000000d1', at: '2026-11-22T10:00:00.000Z', ready: true };
    const arrived = (over: Partial<CustomOrderView>): boolean =>
      isArrived(CustomOrderViewSchema.parse({ ...order(over), drop }));
    expect(arrived({ state: 'deposit_paid', priceMinor: 5000, depositMinor: 2500 })).toBe(true);
    expect(arrived({ state: 'creator_yes', format: 'photo', priceMinor: 2000 })).toBe(true);
    // Its payment taken back: he pays first.
    expect(arrived({ state: 'creator_yes', priceMinor: 5000, depositMinor: 2500 })).toBe(false);
    expect(arrived({ state: 'delivered', priceMinor: 5000, depositMinor: 2500 })).toBe(false);
    expect((['photo', 'rating', 'video'] as const).map((format) => pieceOf({ format }))).toEqual([
      'Photo',
      'Note',
      'Vidéo',
    ]);
  });

  it('a video waits on her: card done, then her yes, the deposit and delivery', () => {
    expect(stepsOf(order())).toEqual([
      { label: 'Demande', done: true },
      { label: 'Son oui', done: false },
      { label: 'Acompte', done: false },
      { label: 'Envoyée', done: false },
    ]);
    expect(actionsOf(order())).toEqual([{ kind: 'decide' }]);
    expect(proposedMinor(order())).toBe(5000);
  });

  it('a photo takes no deposit: three steps, delivered next', () => {
    const yes = order({ state: 'creator_yes', format: 'photo', minutes: null, priceMinor: 2000 });
    expect(stepsOf(yes).map((step) => step.label)).toEqual(['Demande', 'Son oui', 'Envoyée']);
    expect(priceLine(yes)).toBe('20 € à la livraison');
    expect(actionsOf(yes).map((action) => (action.kind === 'advance' ? action.to : action.kind))).toEqual([
      'delivered',
      'cancelled',
    ]);
  });

  it('says her price with the deposit, then the full price paid for a call', () => {
    expect(priceLine(order({ state: 'creator_yes', priceMinor: 5000, depositMinor: 2500 }))).toBe(
      '50 € · acompte 25 €',
    );
    const call = order({ state: 'creator_yes', format: 'call', priceMinor: 3000, depositMinor: 3000 });
    expect(priceLine(call)).toBe('30 € à payer d’avance');
    expect(priceLine({ ...call, state: 'deposit_paid' })).toBe('30 € payés d’avance');
    expect(priceLine({ ...call, state: 'delivered' })).toBe('30 € payés d’avance');
    // Closed before he paid: never said as paid.
    expect(priceLine({ ...call, state: 'cancelled' })).toBe('30 € d’avance');
    expect(priceLine({ ...call, state: 'expired' })).toBe('30 € d’avance');
    expect(stepsOf(call).map((step) => step.label)).toEqual(['Demande', 'Son oui', 'Payé', 'Faite']);
    expect(actionsOf(call)[0]).toMatchObject({ to: 'deposit_paid', label: 'Paiement reçu' });
  });

  it('a delivered order is full and closed; a refused one offers nothing', () => {
    expect(
      stepsOf(order({ state: 'delivered', priceMinor: 5000, depositMinor: 2500 })).every((step) => step.done),
    ).toBe(true);
    expect(actionsOf(order({ state: 'creator_no' }))).toEqual([]);
  });

  it('labels his details and his format', () => {
    expect(detailLines(order())).toEqual([
      { label: 'Ce qu’il veut', value: 'test' },
      { label: 'Pour quand', value: 'demain' },
    ]);
    expect(headlineOf(order())).toBe('Vidéo pour lui · 3 min');
    expect(headlineOf(order({ format: null, minutes: null }))).toBe('Demande à préciser');
  });

  it('says when his cam happens, in her time, once he paid it all (ADR 0159 § 5)', () => {
    const cam = { format: 'video_call_talk', minutes: 30, priceMinor: 5000, depositMinor: 5000 } as const;
    expect(camLine(order({ ...cam, state: 'creator_yes' }), 'Europe/Paris', '2030-03-04')?.booked).toBe(
      false,
    );
    expect(
      camLine(
        order({
          ...cam,
          state: 'deposit_paid',
          cam: { startsAt: '2030-03-04T20:15:00.000Z', endsAt: '2030-03-04T20:45:00.000Z' },
        }),
        'Europe/Paris',
        '2030-03-04',
      ),
    ).toEqual({ booked: true, text: 'Aujourd’hui · 21\u00a0h\u00a015 – 21\u00a0h\u00a045' });
    expect(camLine(order({ ...cam, state: 'deposit_paid' }), 'Europe/Paris', '2030-03-04')).toEqual({
      booked: false,
      text: 'Payée, pas encore d’heure convenue',
    });
    // A video has no slot.
    expect(camLine(order({ state: 'deposit_paid' }), 'Europe/Paris', '2030-03-04')).toBeNull();
  });

  it('says « Payé » for a cam paid in full, « Acompte reçu » for half a video', () => {
    expect(
      stateLabelOf({ format: 'video', state: 'deposit_paid', priceMinor: 5000, depositMinor: 5000 }),
    ).toBe('Payé');
    expect(
      stateLabelOf({ format: 'video', state: 'deposit_paid', priceMinor: 5000, depositMinor: 2500 }),
    ).toBe('Acompte reçu');
  });

  it('says what is left to ask before it is sent, and nothing once all is paid', () => {
    const paid = { state: 'deposit_paid', priceMinor: 5000 } as const;
    expect(leftToAskMinor({ ...paid, depositMinor: 2500 })).toBe(2500);
    expect(leftToAskMinor({ ...paid, depositMinor: 5000 })).toBeNull();
    expect(leftToAskMinor({ ...paid, state: 'creator_yes', depositMinor: 2500 })).toBeNull();
  });
});
