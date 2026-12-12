import { MyShiftSchema, type MyShift, type MyShifts } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { readMyShifts, shiftEndOf, shiftToTakeOf } from './shift';

/* Invented data (ADR 0010). */
const NOW = new Date('2026-12-06T20:00:00Z');
const at = (minutes: number): string => new Date(NOW.getTime() + minutes * 60_000).toISOString();
const shift = (startsIn: number, endsIn: number, over: Partial<MyShift> = {}): MyShift =>
  MyShiftSchema.parse({
    id: '00000000-0000-4000-8000-000000000001',
    creatorId: '00000000-0000-4000-8000-000000000002',
    platformAccountId: '00000000-0000-4000-8000-000000000003',
    memberId: '00000000-0000-4000-8000-000000000004',
    startsAt: at(startsIn),
    endsAt: at(endsIn),
    templateId: null,
    stoppedAt: null,
    checkedInAt: null,
    creatorName: 'Lina',
    platform: 'reveal',
    handle: 'lina_demo',
    accessStartsAt: at(startsIn - 15),
    accessEndsAt: at(endsIn + 15),
    ...over,
  });
const shifts = (over: Partial<MyShifts>): MyShifts => ({ current: null, next: null, ended: null, ...over });

describe('the end of the shift in the panel (maquette du 06/12)', () => {
  it('says the end coming in its last ten minutes, then the report once ended', () => {
    expect(shiftEndOf(shifts({ current: shift(-300, 30) }), NOW)).toBeNull();
    expect(shiftEndOf(shifts({ current: shift(-300, 9) }), NOW)).toEqual({ kind: 'ending', minutes: 9 });
    expect(shiftEndOf(shifts({ ended: shift(-360, -2) }), NOW)).toEqual({ kind: 'ended', endsAt: at(-2) });
    expect(shiftEndOf(null, NOW)).toBeNull();
  });

  it('says nothing of an end another shift of his follows at once', () => {
    expect(shiftEndOf(shifts({ current: shift(-300, 5), next: shift(5, 300) }), NOW)).toBeNull();
  });
});

describe('the shift the popup offers to take', () => {
  it('is the one under way not taken, or the next one once its window opens', () => {
    expect(shiftToTakeOf(shifts({ current: shift(-5, 300) }), NOW)?.startsAt).toBe(at(-5));
    expect(shiftToTakeOf(shifts({ current: shift(-5, 300, { checkedInAt: at(-4) }) }), NOW)).toBeNull();
    expect(shiftToTakeOf(shifts({ next: shift(4, 300) }), NOW)?.startsAt).toBe(at(4));
    expect(shiftToTakeOf(shifts({ next: shift(60, 300) }), NOW)).toBeNull();
    expect(shiftToTakeOf(null, NOW)).toBeNull();
  });
});

describe('readMyShifts', () => {
  it('reads with the CRM session and gives null on anything but the contract', async () => {
    const body = shifts({ current: shift(-5, 300) });
    const ok = (json: unknown) => () => Promise.resolve(new Response(JSON.stringify(json), { status: 200 }));
    expect(await readMyShifts('https://crm.exemple.fr', ok(body))).toEqual(body);
    expect(await readMyShifts('https://crm.exemple.fr', ok({ current: 'x' }))).toBeNull();
    expect(
      await readMyShifts('https://crm.exemple.fr', () => Promise.resolve(new Response('', { status: 401 }))),
    ).toBeNull();
  });
});
