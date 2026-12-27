import { describe, expect, it } from 'vitest';

import { payByOf, stillHis, type ToPay } from '../payment';

/* Invented minutes and hours (règle 8 bis): the real delay is typed by the agency. */
const at = (time: string): Date => new Date(`2030-03-04T${time}:00.000Z`);
const order: ToPay = { state: 'creator_yes', depositMinor: 5000, decidedAt: at('17:00'), hour: null };

describe('payByOf', () => {
  it('gives him the typed delay from her yes, never past the hour agreed', () => {
    expect(payByOf(order, 37)).toEqual(at('17:37'));
    expect(payByOf({ ...order, hour: at('20:00') }, 37)).toEqual(at('17:37'));
    expect(payByOf({ ...order, hour: at('17:20') }, 37)).toEqual(at('17:20'));
  });

  it('without a delay, a cam waits until its hour and a video for ever', () => {
    expect(payByOf({ ...order, hour: at('20:00') }, null)).toEqual(at('20:00'));
    expect(payByOf(order, null)).toBeNull();
  });

  it('awaits nothing before her yes, once paid, or when it is paid at delivery', () => {
    expect(payByOf({ ...order, state: 'awaiting_creator' }, 37)).toBeNull();
    expect(payByOf({ ...order, state: 'deposit_paid' }, 37)).toBeNull();
    expect(payByOf({ ...order, depositMinor: null }, 37)).toBeNull();
  });
});

describe('stillHis', () => {
  const closed = at('17:00');
  const after = (hours: number): Date => new Date(closed.getTime() + hours * 3_600_000);

  it('opens a closed order again within the typed days alone', () => {
    expect(stillHis(closed, after(71), 3)).toBe(true);
    expect(stillHis(closed, after(72), 3)).toBe(false);
  });

  it('never opens it again while the delay is empty', () => {
    expect(stillHis(closed, after(1), null)).toBe(false);
  });
});
