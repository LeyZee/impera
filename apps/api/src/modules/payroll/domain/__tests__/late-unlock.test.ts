import { newId, PlatformAccountIdSchema, SALE_WHOLE_BP, type PayPeriod } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  NO_SALES,
  saleAttribution,
  saleDecisionsOpen,
  saleIdOf,
  salesCounted,
  salesHeld,
  type LateUnlockSettings,
  type PpvSaleFacts,
  type SaleDecisionForPay,
  type SaleForPay,
  type SalesSnapshot,
  type ShiftForPay,
} from '../sales';

import { member, P2 } from './fixtures';

/**
 * ADR 0101 §§ 23–28: a PPV unlocked after its sender's shift. Invented members, windows and amounts only (CLAUDE.md
 * § 8 bis): the windows below are values of the test, never the agency's.
 */
const ACCOUNT = newId(PlatformAccountIdSchema);
const theo = member();
const lea = member();

/** Théo's evening shift, then Léa's night one; a margin of 10 minutes. */
const evening: ShiftForPay = {
  memberId: theo.id,
  platformAccountId: ACCOUNT,
  startsAt: new Date('2025-03-17T17:00:00.000Z'),
  endsAt: new Date('2025-03-17T21:00:00.000Z'),
  stopped: false,
};
const night: ShiftForPay = {
  memberId: lea.id,
  platformAccountId: ACCOUNT,
  startsAt: new Date('2025-03-17T21:00:00.000Z'),
  endsAt: new Date('2025-03-18T03:00:00.000Z'),
  stopped: false,
};
const WINDOWS: LateUnlockSettings = { afterSendHours: 30, decisiveHours: 3 };

let saleNumber = 0;
const ppv = (at: string, patch: Partial<SaleForPay> = {}): SaleForPay => {
  saleNumber += 1;
  const period: PayPeriod = P2;
  return {
    platform: 'reveal',
    platformSaleId: `late-${String(saleNumber).padStart(3, '0')}`,
    event: 'sale',
    platformAccountId: ACCOUNT,
    saleType: 'ppv',
    status: 'paid',
    occurredAt: new Date(at),
    period,
    saleOccurredAt: new Date(at),
    salePeriod: period,
    currency: 'EUR',
    netMinor: 1_234,
    author: { kind: 'member', memberId: theo.id, linkVersion: 'v1' },
    platformChatterId: 'chatter-of-test',
    ...patch,
  };
};

const facts = (
  sends: readonly { sentAt: string; relaunches?: readonly string[] }[],
  humans: readonly string[] = [],
): PpvSaleFacts => ({
  sends: sends.map((one) => ({
    sentAt: new Date(one.sentAt),
    aiRelaunchesAt: (one.relaunches ?? []).map((at) => new Date(at)),
  })),
  humanWritesAt: humans.map((at) => new Date(at)),
});

const salesWith = (
  line: SaleForPay,
  read: PpvSaleFacts | undefined,
  patch: Partial<SalesSnapshot> = {},
): SalesSnapshot => ({
  ...NO_SALES,
  lines: [line],
  sources: [{ platformAccountId: ACCOUNT, platform: 'reveal', fromPeriod: P2, earningsSource: 'detected' }],
  shifts: [evening, night],
  accessMarginMinutes: 10,
  lateUnlock: WINDOWS,
  ...(read !== undefined && { ppvSends: new Map([[saleIdOf(line), read]]) }),
  ...patch,
});

const SENDER = { kind: 'member', memberId: theo.id, linkVersion: 'v1' } as const;
/** Sent during Théo's shift, bought at 23:00, two hours after it ended. */
const SENT = '2025-03-17T20:30:00.000Z';
const BOUGHT = '2025-03-17T23:00:00.000Z';

describe('a PPV bought after its sender’s shift (ADR 0101 §§ 23–28)', () => {
  it('counts for its sender when nobody wrote since and the AI did not relaunch it', () => {
    const line = ppv(BOUGHT);
    expect(saleAttribution(line, salesWith(line, facts([{ sentAt: SENT }])))).toEqual(SENDER);
  });

  it('counts for its sender up to the end of the window after its sending, never past it', () => {
    const inside = ppv('2025-03-19T02:30:00.000Z');
    expect(saleAttribution(inside, salesWith(inside, facts([{ sentAt: SENT }])))).toEqual(SENDER);
    const past = ppv('2025-03-19T02:30:00.001Z');
    expect(saleAttribution(past, salesWith(past, facts([{ sentAt: SENT }])))).toEqual({
      kind: 'held',
      reason: 'off_shift',
    });
  });

  it('stays held as before while the owner set no window after the sending', () => {
    const line = ppv(BOUGHT);
    const off = { afterSendHours: null, decisiveHours: 3 };
    expect(saleAttribution(line, salesWith(line, facts([{ sentAt: SENT }]), { lateUnlock: off }))).toEqual({
      kind: 'held',
      reason: 'off_shift',
    });
    const withSettings = salesWith(line, facts([{ sentAt: SENT }]));
    const noSettings: SalesSnapshot = {
      lines: withSettings.lines,
      registered: withSettings.registered,
      decisions: withSettings.decisions,
      sources: withSettings.sources,
      shifts: withSettings.shifts,
      accessMarginMinutes: withSettings.accessMarginMinutes,
      ...(withSettings.ppvSends !== undefined && { ppvSends: withSettings.ppvSends }),
    };
    expect(saleAttribution(line, noSettings)).toEqual({ kind: 'held', reason: 'off_shift' });
  });

  it('stays held when the paid message is not found, or two could have carried it', () => {
    const line = ppv(BOUGHT);
    expect(saleAttribution(line, salesWith(line, undefined))).toEqual({ kind: 'held', reason: 'off_shift' });
    expect(saleAttribution(line, salesWith(line, facts([])))).toEqual({ kind: 'held', reason: 'off_shift' });
    const two = facts([{ sentAt: SENT }, { sentAt: '2025-03-17T19:00:00.000Z' }]);
    expect(saleAttribution(line, salesWith(line, two))).toEqual({ kind: 'held', reason: 'off_shift' });
  });

  it('reads only the sends within the window: an older one of the same price does not make it ambiguous', () => {
    const line = ppv(BOUGHT);
    const older = facts([{ sentAt: SENT }, { sentAt: '2025-03-15T20:30:00.000Z' }]);
    expect(saleAttribution(line, salesWith(line, older))).toEqual(SENDER);
  });

  it('stays held when the sending was not on one of the sender’s shifts on that account', () => {
    const line = ppv(BOUGHT);
    // Sent at 16:00, before his shift and its margin.
    expect(saleAttribution(line, salesWith(line, facts([{ sentAt: '2025-03-17T16:49:59.999Z' }])))).toEqual({
      kind: 'held',
      reason: 'off_shift',
    });
    // His shift on another account does not cover it.
    const elsewhere = { ...evening, platformAccountId: newId(PlatformAccountIdSchema) };
    expect(
      saleAttribution(line, salesWith(line, facts([{ sentAt: SENT }]), { shifts: [elsewhere, night] })),
    ).toEqual({ kind: 'held', reason: 'off_shift' });
    // Léa's shift covering the sending is not his.
    expect(
      saleAttribution(
        line,
        salesWith(line, facts([{ sentAt: '2025-03-17T22:00:00.000Z' }]), { shifts: [evening, night] }),
      ),
    ).toEqual({ kind: 'held', reason: 'off_shift' });
  });

  it('counts a sending in the margin of his shift, not after a shift stopped while under way', () => {
    const line = ppv(BOUGHT);
    const inMargin = facts([{ sentAt: '2025-03-17T21:09:59.999Z' }]);
    expect(saleAttribution(line, salesWith(line, inMargin))).toEqual(SENDER);
    const stopped = { ...evening, stopped: true };
    expect(saleAttribution(line, salesWith(line, inMargin, { shifts: [stopped, night] }))).toEqual({
      kind: 'held',
      reason: 'off_shift',
    });
  });

  it('is the AI’s when it relaunched this very message within the decisive window before the purchase', () => {
    const line = ppv(BOUGHT);
    const relaunched = facts([{ sentAt: SENT, relaunches: ['2025-03-17T22:15:00.000Z'] }]);
    expect(saleAttribution(line, salesWith(line, relaunched))).toEqual({ kind: 'agent_decisive' });
  });

  it('stays its sender’s when the AI’s relaunch is older than the decisive window', () => {
    const line = ppv('2025-03-18T09:00:00.000Z');
    const early = facts([{ sentAt: SENT, relaunches: ['2025-03-18T05:59:59.999Z'] }]);
    expect(saleAttribution(line, salesWith(line, early))).toEqual(SENDER);
    const onTime = facts([{ sentAt: SENT, relaunches: ['2025-03-18T06:00:00.000Z'] }]);
    expect(saleAttribution(line, salesWith(line, onTime))).toEqual({ kind: 'agent_decisive' });
  });

  it('ignores a relaunch after the purchase', () => {
    const line = ppv(BOUGHT);
    const after = facts([{ sentAt: SENT, relaunches: ['2025-03-17T23:00:00.001Z'] }]);
    expect(saleAttribution(line, salesWith(line, after))).toEqual(SENDER);
  });

  it('is to decide when a human wrote after his shift within the decisive window', () => {
    const line = ppv(BOUGHT);
    const human = facts([{ sentAt: SENT }], ['2025-03-17T22:30:00.000Z']);
    expect(saleAttribution(line, salesWith(line, human))).toEqual({
      kind: 'held',
      reason: 'late_unlock_contested',
    });
    // A human and the AI both: to decide, never the AI's.
    const both = facts(
      [{ sentAt: SENT, relaunches: ['2025-03-17T22:15:00.000Z'] }],
      ['2025-03-17T22:30:00.000Z'],
    );
    expect(saleAttribution(line, salesWith(line, both))).toEqual({
      kind: 'held',
      reason: 'late_unlock_contested',
    });
  });

  it('stays its sender’s when the only human writes are his own, before the end of his shift and margin', () => {
    const line = ppv(BOUGHT);
    const his = facts([{ sentAt: SENT }], ['2025-03-17T20:45:00.000Z', '2025-03-17T21:09:59.999Z']);
    expect(saleAttribution(line, salesWith(line, his))).toEqual(SENDER);
  });

  it('stays its sender’s when another human wrote, but before the decisive window', () => {
    const line = ppv('2025-03-18T09:00:00.000Z');
    const early = facts([{ sentAt: SENT }], ['2025-03-17T23:00:00.000Z']);
    expect(saleAttribution(line, salesWith(line, early))).toEqual(SENDER);
  });

  it('leaves to decide any human write or AI relaunch after his shift when no decisive window is set', () => {
    const line = ppv('2025-03-18T09:00:00.000Z');
    const noDecisive = { lateUnlock: { afterSendHours: 30, decisiveHours: null } };
    expect(saleAttribution(line, salesWith(line, facts([{ sentAt: SENT }]), noDecisive))).toEqual(SENDER);
    expect(
      saleAttribution(
        line,
        salesWith(line, facts([{ sentAt: SENT }], ['2025-03-17T23:00:00.000Z']), noDecisive),
      ),
    ).toEqual({ kind: 'held', reason: 'late_unlock_contested' });
    expect(
      saleAttribution(
        line,
        salesWith(line, facts([{ sentAt: SENT, relaunches: ['2025-03-17T23:00:00.000Z'] }]), noDecisive),
      ),
    ).toEqual({ kind: 'held', reason: 'late_unlock_contested' });
  });

  it('never applies to a tip or a paid message: Reveal gives those to whoever wrote last', () => {
    const tip = ppv(BOUGHT, { saleType: 'tip' });
    expect(saleAttribution(tip, salesWith(tip, facts([{ sentAt: SENT }])))).toEqual({
      kind: 'held',
      reason: 'off_shift',
    });
  });

  it('still holds an unknown status, even for its sender', () => {
    const line = ppv(BOUGHT, { status: 'other' });
    expect(saleAttribution(line, salesWith(line, facts([{ sentAt: SENT }])))).toEqual({
      kind: 'held',
      reason: 'status_unknown',
    });
  });

  it('changes nothing for a sale made on shift', () => {
    const line = ppv('2025-03-17T20:45:00.000Z');
    const human = facts(
      [{ sentAt: SENT, relaunches: ['2025-03-17T20:40:00.000Z'] }],
      ['2025-03-17T20:44:00.000Z'],
    );
    expect(saleAttribution(line, salesWith(line, human))).toEqual(SENDER);
  });

  it('pays its sender the whole net in the period, and holds nothing', () => {
    const line = ppv(BOUGHT);
    const sales = salesWith(line, facts([{ sentAt: SENT }]));
    const place = { period: P2, closed: false, firstOpen: P2 };
    const counted = salesCounted(sales, place);
    expect(counted.map((one) => [one.memberId, one.netMinor])).toEqual([[theo.id, 1_234]]);
    expect(salesHeld(sales, place)).toEqual([]);
  });

  it('pays nobody for a sale the AI was decisive on, and holds nothing', () => {
    const line = ppv(BOUGHT);
    const sales = salesWith(line, facts([{ sentAt: SENT, relaunches: ['2025-03-17T22:15:00.000Z'] }]));
    const place = { period: P2, closed: false, firstOpen: P2 };
    expect(salesCounted(sales, place)).toEqual([]);
    expect(salesHeld(sales, place)).toEqual([]);
  });

  it('takes its refund off its sender, and off nobody when the AI was decisive', () => {
    const line = ppv(BOUGHT);
    const refund: SaleForPay = { ...line, event: 'refund', status: 'refunded', netMinor: -1_234 };
    const place = { period: P2, closed: false, firstOpen: P2 };
    const theirs = { ...salesWith(line, facts([{ sentAt: SENT }])), lines: [line, refund] };
    expect(salesCounted(theirs, place).reduce((sum, one) => sum + one.netMinor, 0)).toBe(0);
    const ai = {
      ...salesWith(line, facts([{ sentAt: SENT, relaunches: ['2025-03-17T22:15:00.000Z'] }])),
      lines: [line, refund],
    };
    expect(salesCounted(ai, place)).toEqual([]);
  });

  describe('what the validator may still decide', () => {
    const decided = (patch: Partial<SaleDecisionForPay>): SaleDecisionForPay => ({
      outcome: 'count',
      linkVersion: 'v1',
      memberId: theo.id,
      shareBp: SALE_WHOLE_BP,
      note: null,
      excludeReason: null,
      ...patch,
    });

    it('counts, excludes or gives a contested sale to Léa, on shift at the purchase', () => {
      const line = ppv(BOUGHT);
      const sales = salesWith(line, facts([{ sentAt: SENT }], ['2025-03-17T22:30:00.000Z']));
      expect(saleDecisionsOpen(line, sales)).toEqual(['count', 'exclude', 'give']);
      const given = {
        ...sales,
        decisions: new Map([
          [saleIdOf(line), decided({ outcome: 'give', memberId: lea.id, shareBp: 5_000, note: 'relance' })],
        ]),
      };
      expect(saleAttribution(line, given)).toEqual({
        kind: 'shared',
        author: { memberId: theo.id, linkVersion: 'v1' },
        recipient: { memberId: lea.id, linkVersion: 'v1' },
        recipientShareBp: 5_000,
      });
    });

    it('counts for its sender or gives a sale the AI was decisive on', () => {
      const line = ppv(BOUGHT);
      const sales = salesWith(line, facts([{ sentAt: SENT, relaunches: ['2025-03-17T22:15:00.000Z'] }]));
      expect(saleDecisionsOpen(line, sales)).toEqual(['count', 'give']);
      const counted = { ...sales, decisions: new Map([[saleIdOf(line), decided({})]]) };
      expect(saleAttribution(line, counted)).toEqual(SENDER);
    });

    it('excludes or gives a sale counted for its sender, as any member’s sale', () => {
      const line = ppv(BOUGHT);
      const sales = salesWith(line, facts([{ sentAt: SENT }]));
      expect(saleDecisionsOpen(line, sales)).toEqual(['exclude', 'give']);
      const excluded = {
        ...sales,
        decisions: new Map([
          [saleIdOf(line), decided({ outcome: 'exclude', memberId: null, excludeReason: 'other' })],
        ]),
      };
      expect(saleAttribution(line, excluded)).toEqual({ kind: 'nobody' });
    });
  });
});
