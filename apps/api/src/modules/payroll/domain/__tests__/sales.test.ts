import {
  DomainError,
  newId,
  PlatformAccountIdSchema,
  SALE_WHOLE_BP,
  type PayPeriod,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  closePeriod,
  inputsHashOf,
  paysMember,
  periodIsEmpty,
  planPeriod,
  salesCountedIn,
  salesHeldIn,
  statementOf,
  type MemberForPay,
  type PeriodPlan,
  type PeriodSnapshot,
} from '../recalculation';
import {
  NO_SALES,
  recipientPartOf,
  recipientsOf,
  saleAttribution,
  saleDecisionsOpen,
  saleIdOf,
  saleKeyOf,
  salesLeftHeld,
  salesToDecide,
  salesToGive,
  saleToDecide,
  salesWaitingBefore,
  type AccountSourceForPay,
  type SaleDecisionForPay,
  type RegisteredSale,
  type SaleKey,
  type SaleAuthorForPay,
  type SaleForPay,
  type SalesSnapshot,
  type ShiftForPay,
} from '../sales';

import { member, P1, P2, P3, report, snapshot, USD } from './fixtures';

/** Invented members, sales and amounts only (ADR 0010). */
const ACCOUNT = newId(PlatformAccountIdSchema);
const detectedFrom = (fromPeriod: PayPeriod): AccountSourceForPay => ({
  platformAccountId: ACCOUNT,
  platform: 'reveal',
  fromPeriod,
  earningsSource: 'detected',
});
const declaredFrom = (fromPeriod: PayPeriod): AccountSourceForPay => ({
  ...detectedFrom(fromPeriod),
  earningsSource: 'declared',
});

const linked = (who: MemberForPay, linkVersion = 'v1'): SaleAuthorForPay => ({
  kind: 'member',
  memberId: who.id,
  linkVersion,
});

let saleNumber = 0;
/** A sale on the account at `at`, in the period of that day (the agency's zone is not read here). */
const sale = (
  author: SaleAuthorForPay,
  at: string,
  netMinor: number,
  patch: Partial<SaleForPay> = {},
): SaleForPay => {
  saleNumber += 1;
  const period: PayPeriod = at < '2025-03-16' ? P1 : at < '2025-04-01' ? P2 : P3;
  return {
    platform: 'reveal',
    platformSaleId: `sale-${String(saleNumber).padStart(3, '0')}`,
    event: 'sale',
    platformAccountId: ACCOUNT,
    saleType: 'ppv',
    status: 'paid',
    occurredAt: new Date(at),
    period,
    saleOccurredAt: new Date(at),
    salePeriod: period,
    currency: 'EUR',
    netMinor,
    author,
    platformChatterId: author.kind === 'none' ? null : 'chatter-of-test',
    ...patch,
  };
};

/** The refund of `of`, on its own day: its sale's author, instant and period, a negative net. */
const refundOf = (of: SaleForPay, period: PayPeriod, netMinor: number, author = of.author): SaleForPay => ({
  ...of,
  event: 'refund',
  status: 'refunded',
  period,
  netMinor: -netMinor,
  author,
});

const shift = (who: MemberForPay, startsAt: string, endsAt: string, stopped = false): ShiftForPay => ({
  memberId: who.id,
  platformAccountId: ACCOUNT,
  startsAt: new Date(startsAt),
  endsAt: new Date(endsAt),
  stopped,
});

const salesOf = (patch: Partial<SalesSnapshot>): SalesSnapshot => ({
  ...NO_SALES,
  sources: [detectedFrom(P1)],
  accessMarginMinutes: 15,
  ...patch,
});

const written = (plan: PeriodPlan) => {
  if (plan.kind !== 'write') throw new Error('nothing written');
  return plan;
};
const contentOf = (plan: PeriodPlan, who: MemberForPay) => {
  const { inserts, updates } = written(plan);
  const found = [...inserts, ...updates].find((draft) => draft.content.memberId === who.id);
  if (found === undefined) throw new Error('no draft');
  return found.content;
};
const keys = (lines: readonly SaleKey[]) => lines.map((one) => saleKeyOf(one));
/** What a closing of `period` registered of `line`, counted for `who` under `linkVersion`. */
const registeredAs = (
  line: SaleForPay,
  who: MemberForPay,
  period: PayPeriod,
  linkVersion = 'v1',
): RegisteredSale => {
  if (line.salePeriod === null) throw new Error('a counted sale has its period');
  return {
    platform: line.platform,
    platformSaleId: line.platformSaleId,
    event: line.event,
    platformAccountId: line.platformAccountId,
    currency: line.currency,
    netMinor: line.netMinor,
    salePeriod: line.salePeriod,
    memberId: who.id,
    linkVersion,
    part: null,
    period,
  };
};
const registryOf = (...entries: RegisteredSale[]): Map<string, RegisteredSale[]> => {
  const registry = new Map<string, RegisteredSale[]>();
  for (const entry of entries) {
    registry.set(saleKeyOf(entry), [...(registry.get(saleKeyOf(entry)) ?? []), entry]);
  }
  return registry;
};
/** The agent's link, at a version of its own. */
const AGENT: SaleAuthorForPay = { kind: 'agent', linkVersion: 'agent-v1' };
/** The keys of some lines, in the order pay keeps them. */
const keysOf = (lines: readonly SaleForPay[]) => lines.map((line) => saleKeyOf(line)).sort();

describe('whose a sale is (ADR 0050 §§ 5, 8)', () => {
  const theo = member();
  const lea = member();
  const morning = shift(theo, '2025-03-17T10:00:00.000Z', '2025-03-17T14:00:00.000Z');
  const sales = salesOf({ shifts: [morning] });
  const at = (instant: string, author = linked(theo)) => saleAttribution(sale(author, instant, 1_000), sales);

  it('is the linked member’s when they were on shift, the margin included on both sides', () => {
    expect(at('2025-03-17T12:00:00.000Z')).toEqual({ kind: 'member', memberId: theo.id, linkVersion: 'v1' });
    expect(at('2025-03-17T09:45:00.000Z').kind).toBe('member');
    expect(at('2025-03-17T14:14:59.999Z').kind).toBe('member');
  });

  it('is held when the member was neither on shift nor in their margin, on that account', () => {
    expect(at('2025-03-17T09:44:59.999Z')).toEqual({ kind: 'held', reason: 'off_shift' });
    expect(at('2025-03-17T14:15:00.000Z')).toEqual({ kind: 'held', reason: 'off_shift' });
    expect(at('2025-03-17T12:00:00.000Z', linked(lea))).toEqual({ kind: 'held', reason: 'off_shift' });
    const elsewhere = { ...morning, platformAccountId: newId(PlatformAccountIdSchema) };
    expect(
      saleAttribution(
        sale(linked(theo), '2025-03-17T12:00:00.000Z', 1_000),
        salesOf({ shifts: [elsewhere] }),
      ),
    ).toEqual({ kind: 'held', reason: 'off_shift' });
  });

  it('gives no margin after a shift stopped while under way', () => {
    const stopped = salesOf({ shifts: [{ ...morning, stopped: true }] });
    expect(saleAttribution(sale(linked(theo), '2025-03-17T13:59:59.999Z', 1_000), stopped).kind).toBe(
      'member',
    );
    expect(saleAttribution(sale(linked(theo), '2025-03-17T14:00:00.000Z', 1_000), stopped)).toEqual({
      kind: 'held',
      reason: 'off_shift',
    });
    // Its margin before the start stays.
    expect(saleAttribution(sale(linked(theo), '2025-03-17T09:45:00.000Z', 1_000), stopped).kind).toBe(
      'member',
    );
  });

  it('is held for a chatter not linked yet or a status Impera does not know, and nobody’s for the agent or none', () => {
    expect(at('2025-03-17T12:00:00.000Z', { kind: 'unlinked' })).toEqual({
      kind: 'held',
      reason: 'chatter_unlinked',
    });
    expect(at('2025-03-17T12:00:00.000Z', AGENT)).toEqual({ kind: 'nobody' });
    expect(at('2025-03-17T12:00:00.000Z', { kind: 'none' })).toEqual({ kind: 'nobody' });
    expect(
      saleAttribution(sale(linked(theo), '2025-03-17T12:00:00.000Z', 1_000, { status: 'other' }), sales),
    ).toEqual({ kind: 'held', reason: 'status_unknown' });
    // A refund asked still counts (ADR 0050 § 7).
    expect(
      saleAttribution(
        sale(linked(theo), '2025-03-17T12:00:00.000Z', 1_000, { status: 'refund_asked' }),
        sales,
      ).kind,
    ).toBe('member');
  });

  it('stays outside while the account is paid on its reports: declared, without rules, or before its detected rules', () => {
    const line = sale(linked(theo), '2025-03-17T12:00:00.000Z', 1_000);
    const outside = { kind: 'outside' };
    expect(saleAttribution(line, salesOf({ shifts: [morning], sources: [declaredFrom(P1)] }))).toEqual(
      outside,
    );
    expect(saleAttribution(line, salesOf({ shifts: [morning], sources: [] }))).toEqual(outside);
    expect(saleAttribution(line, salesOf({ shifts: [morning], sources: [detectedFrom(P3)] }))).toEqual(
      outside,
    );
    const onlyfans = { ...detectedFrom(P1), platform: 'onlyfans' as const };
    expect(saleAttribution(line, salesOf({ shifts: [morning], sources: [onlyfans] }))).toEqual(outside);
  });

  it('holds a refund whose sale was never paid on the platform’s net, without taking it off anyone (03/11)', () => {
    const fromP2 = salesOf({ shifts: [morning], sources: [detectedFrom(P2)] });
    const before = sale(linked(theo), '2025-03-10T12:00:00.000Z', 1_000);
    expect(saleAttribution(refundOf(before, P2, 1_000), fromP2)).toEqual({
      kind: 'held',
      reason: 'refund_before_base',
    });
    const unknown = refundOf(before, P2, 1_000);
    expect(saleAttribution({ ...unknown, saleOccurredAt: null, salePeriod: null }, fromP2)).toEqual({
      kind: 'held',
      reason: 'refund_before_register',
    });
    // On a day still under the reports, it is theirs.
    expect(saleAttribution(refundOf(before, P1, 1_000), fromP2)).toEqual({ kind: 'outside' });
  });

  it('takes a refund off the member its sale was counted for, whatever the link says since', () => {
    const counted = sale(linked(theo), '2025-03-17T12:00:00.000Z', 1_000);
    const registered = registryOf(registeredAs(counted, theo, P2));
    const refund = refundOf(counted, P3, 1_000, linked(lea, 'v2'));
    expect(saleAttribution(refund, salesOf({ registered }))).toEqual({
      kind: 'member',
      memberId: theo.id,
      linkVersion: 'v1',
    });
  });
});

describe('the sales a period counts (ADR 0032, ADR 0050 § 5)', () => {
  const theo = member();
  const lea = member();
  const shifts = [
    shift(theo, '2025-03-10T10:00:00.000Z', '2025-03-10T14:00:00.000Z'),
    shift(theo, '2025-03-17T10:00:00.000Z', '2025-03-17T14:00:00.000Z'),
    shift(theo, '2025-04-02T10:00:00.000Z', '2025-04-02T14:00:00.000Z'),
  ];
  const counted = sale(linked(theo), '2025-03-10T11:00:00.000Z', 3_000);
  const late = sale(linked(theo), '2025-03-10T12:00:00.000Z', 2_000);
  const own = sale(linked(theo), '2025-03-17T11:00:00.000Z', 5_000);
  const later = sale(linked(theo), '2025-04-02T11:00:00.000Z', 7_000);
  const offShift = sale(linked(theo), '2025-03-17T20:00:00.000Z', 900);
  const lines = [counted, late, own, later, offShift];
  const registered = registryOf(registeredAs(counted, theo, P1));
  const sales = salesOf({ lines, registered, shifts });

  it('counts in the team’s first open period its own sales and the late ones no closing registered', () => {
    const open = snapshot({ period: P2, firstClosed: P1, lastClosed: P1, sales });
    expect(keys(salesCountedIn(open))).toEqual(keysOf([late, own]));
    const byKey = new Map(salesCountedIn(open).map((one) => [saleKeyOf(one), one]));
    expect(byKey.get(saleKeyOf(late))?.lateFrom).toBe(P1);
    expect(byKey.get(saleKeyOf(own))?.lateFrom).toBeNull();
    expect(byKey.get(saleKeyOf(own))).toMatchObject({ netMinor: 5_000, salePeriod: P2, memberId: theo.id });
    expect(salesHeldIn(open)).toEqual([{ line: offShift, reason: 'off_shift' }]);
  });

  it('counts in a later open period its own sales only: a late one goes to the first open one', () => {
    const open = snapshot({ period: P3, firstClosed: P1, lastClosed: P1, sales });
    expect(keys(salesCountedIn(open))).toEqual(keysOf([later]));
  });

  it('counts in a closed period exactly what its closing registered, for the member it registered, unread', () => {
    // The register is not read for a closed period: its lines, and their links since, change nothing.
    const closed = snapshot({
      period: P1,
      closing: { teamNetMinor: 0, collective: null, exchangeRates: [] },
      firstClosed: P1,
      lastClosed: P1,
      sales: salesOf({ registered, shifts }),
    });
    expect(
      salesCountedIn(closed).map((one) => [saleKeyOf(one), one.memberId, one.linkVersion, one.netMinor]),
    ).toEqual([[saleKeyOf(counted), theo.id, 'v1', 3_000]]);
    expect(salesHeldIn(closed)).toEqual([]);
    // A late line its closing registered says where it came from.
    const lateOne = registeredAs(late, theo, P2);
    const closedP2 = snapshot({
      period: P2,
      closing: { teamNetMinor: 0, collective: null, exchangeRates: [] },
      firstClosed: P1,
      lastClosed: P2,
      sales: salesOf({ registered: registryOf(registeredAs(counted, theo, P1), lateOne) }),
    });
    expect(salesCountedIn(closedP2).map((one) => [saleKeyOf(one), one.lateFrom])).toEqual([
      [saleKeyOf(late), P1],
    ]);
  });

  it('never counts a registered sale again after its chatter is linked to someone else', () => {
    const relinked = salesOf({ lines: [{ ...counted, author: linked(lea, 'v2') }], registered, shifts });
    const open = snapshot({ period: P2, firstClosed: P1, lastClosed: P1, sales: relinked });
    expect(salesCountedIn(open)).toEqual([]);
  });

  it('counts every sale in its own period before any closing, and a closing waits for an earlier one', () => {
    const first = snapshot({ period: P2, sales: salesOf({ lines: [late, own], shifts }) });
    expect(keys(salesCountedIn(first))).toEqual(keysOf([own]));
    expect(keys(salesWaitingBefore(first.sales, P2))).toEqual(keysOf([late]));
    expect(() => closePeriod({ ...first, members: [theo] })).toThrow('An earlier period');
  });
});

describe('the validator’s decision on a sale (CRM-03 lot b3, ADR 0050 § 5)', () => {
  const theo = member();
  const lea = member();
  const morning = shift(theo, '2025-03-17T10:00:00.000Z', '2025-03-17T14:00:00.000Z');
  const decided = (line: SaleForPay, decision: SaleDecisionForPay) => new Map([[saleIdOf(line), decision]]);
  const counts = (who: MemberForPay, linkVersion = 'v1'): SaleDecisionForPay => ({
    outcome: 'count',
    linkVersion,
    memberId: who.id,
    shareBp: SALE_WHOLE_BP,
    note: null,
    excludeReason: null,
  });
  const excludes = (linkVersion: string | null = 'v1'): SaleDecisionForPay => ({
    outcome: 'exclude',
    linkVersion,
    memberId: null,
    shareBp: SALE_WHOLE_BP,
    note: null,
    excludeReason: 'other',
  });

  it('counts a sale made off shift for the member its chatter is linked to, while the link keeps its version', () => {
    const night = sale(linked(theo), '2025-03-17T20:00:00.000Z', 900);
    const withCount = salesOf({ shifts: [morning], decisions: decided(night, counts(theo)) });
    expect(saleAttribution(night, withCount)).toEqual({
      kind: 'member',
      memberId: theo.id,
      linkVersion: 'v1',
    });
    // Linked elsewhere since, or again with a new version: the decision lapses, the sale is held again.
    expect(saleAttribution({ ...night, author: linked(lea, 'v2') }, withCount)).toEqual({
      kind: 'held',
      reason: 'off_shift',
    });
    expect(saleAttribution({ ...night, author: linked(theo, 'v2') }, withCount)).toEqual({
      kind: 'held',
      reason: 'off_shift',
    });
    // A count for another member than the link gives is never applied: the link says who made it.
    const forLea = salesOf({ shifts: [morning], decisions: decided(night, counts(lea)) });
    expect(saleAttribution(night, forLea)).toEqual({ kind: 'held', reason: 'off_shift' });
  });

  it('counts a sale of an unknown status, and excludes a sale and its refund together', () => {
    const odd = sale(linked(theo), '2025-03-17T12:00:00.000Z', 1_000, { status: 'other' });
    expect(saleAttribution(odd, salesOf({ shifts: [morning] }))).toEqual({
      kind: 'held',
      reason: 'status_unknown',
    });
    expect(
      saleAttribution(odd, salesOf({ shifts: [morning], decisions: decided(odd, counts(theo)) })).kind,
    ).toBe('member');
    const paid = sale(linked(theo), '2025-03-17T12:00:00.000Z', 1_000);
    const out = salesOf({ shifts: [morning], decisions: decided(paid, excludes()) });
    expect(saleAttribution(paid, out)).toEqual({ kind: 'nobody' });
    expect(saleAttribution(refundOf(paid, P2, 1_000), out)).toEqual({ kind: 'nobody' });
  });

  it('excludes a chatter not linked until it is linked, and a refund never paid on this net without a deduction', () => {
    const unlinked = sale({ kind: 'unlinked' }, '2025-03-17T12:00:00.000Z', 1_000);
    const out = salesOf({ shifts: [morning], decisions: decided(unlinked, excludes(null)) });
    expect(saleAttribution(unlinked, out)).toEqual({ kind: 'nobody' });
    expect(saleAttribution({ ...unlinked, author: linked(theo) }, out).kind).toBe('member');
    const fromP2 = salesOf({ shifts: [morning], sources: [detectedFrom(P2)] });
    const before = refundOf(sale(linked(theo), '2025-03-10T12:00:00.000Z', 1_000), P2, 1_000);
    expect(saleAttribution(before, { ...fromP2, decisions: decided(before, excludes()) })).toEqual({
      kind: 'nobody',
    });
  });

  it('never decides again the refund of a sale a closing counted: it comes off that member', () => {
    const counted = sale(linked(theo), '2025-03-17T12:00:00.000Z', 1_000);
    const refund = refundOf(counted, P3, 1_000);
    const sales = salesOf({
      registered: registryOf(registeredAs(counted, theo, P2)),
      decisions: decided(counted, excludes()),
    });
    expect(saleAttribution(refund, sales)).toEqual({ kind: 'member', memberId: theo.id, linkVersion: 'v1' });
    expect(saleDecisionsOpen(refund, sales)).toEqual([]);
  });

  it('offers to count or exclude a sale off shift or of an unknown status, to exclude anything else held or paid', () => {
    const sales = salesOf({ shifts: [morning], sources: [detectedFrom(P2)] });
    const at = (author: SaleAuthorForPay, patch: Partial<SaleForPay> = {}) =>
      saleDecisionsOpen(sale(author, '2025-03-17T12:00:00.000Z', 1_000, patch), sales);
    expect(saleDecisionsOpen(sale(linked(theo), '2025-03-17T20:00:00.000Z', 900), sales)).toEqual([
      'count',
      'exclude',
    ]);
    expect(at(linked(theo), { status: 'other' })).toEqual(['count', 'exclude']);
    expect(at({ kind: 'unlinked' })).toEqual(['exclude']);
    expect(at(linked(theo))).toEqual(['exclude']);
    expect(at({ kind: 'none' })).toEqual([]);
    const before = refundOf(sale(linked(theo), '2025-03-10T12:00:00.000Z', 1_000), P2, 1_000);
    expect(saleDecisionsOpen(before, sales)).toEqual(['exclude']);
    // A decision in force can be taken the other way, or taken back: none is final before a closing counts the sale.
    const night = sale(linked(theo), '2025-03-17T20:00:00.000Z', 900);
    expect(saleDecisionsOpen(night, { ...sales, decisions: decided(night, counts(theo)) })).toEqual([
      'exclude',
      'withdraw',
    ]);
    const paid = sale(linked(theo), '2025-03-17T12:00:00.000Z', 1_000);
    expect(saleDecisionsOpen(paid, { ...sales, decisions: decided(paid, excludes()) })).toEqual(['withdraw']);
    expect(saleDecisionsOpen(before, { ...sales, decisions: decided(before, excludes()) })).toEqual([
      'withdraw',
    ]);
    // Made on a link's version the chatter no longer has, it is not in force: the sale offers what it offers alone.
    expect(saleDecisionsOpen(paid, { ...sales, decisions: decided(paid, excludes('v0')) })).toEqual([
      'exclude',
    ]);
  });

  it('gives a sale back to the rules once its decision is taken back, and shows every decided one', () => {
    const night = sale(linked(theo), '2025-03-17T20:00:00.000Z', 900);
    const paid = sale(linked(theo), '2025-03-17T12:00:00.000Z', 1_000);
    const quiet = sale(AGENT, '2025-03-17T13:00:00.000Z', 700);
    const sales = salesOf({ lines: [night, paid, quiet], shifts: [morning] });
    const place = { period: P2, closed: false, firstOpen: P2 };
    // A withdrawal leaves no decision in force (pay reads none): the sale is what the rules say.
    expect(saleAttribution(paid, sales)).toEqual({ kind: 'member', memberId: theo.id, linkVersion: 'v1' });
    expect(
      salesToDecide(sales, place).map((one) => [
        saleKeyOf(one.line),
        one.reason,
        one.decision?.outcome ?? null,
      ]),
    ).toEqual([[saleKeyOf(night), 'off_shift', null]]);
    const decisions = new Map([...decided(paid, excludes()), ...decided(night, counts(theo))]);
    expect(
      salesToDecide({ ...sales, decisions }, place).map((one) => [
        saleKeyOf(one.line),
        one.reason,
        one.decision?.outcome ?? null,
        one.outcomes,
      ]),
    ).toEqual([
      [saleKeyOf(night), 'off_shift', 'count', ['exclude', 'withdraw']],
      [saleKeyOf(paid), null, 'exclude', ['withdraw']],
    ]);
    expect(salesToDecide({ ...sales, decisions }, { ...place, closed: true })).toEqual([]);
  });

  it('shows a paid line its member signalled, while it would pay them, and the decision that answers it', () => {
    const paid = sale(linked(theo), '2025-03-17T12:00:00.000Z', 1_000);
    const quiet = sale(linked(theo), '2025-03-17T12:30:00.000Z', 600);
    const sales = salesOf({ lines: [paid, quiet], shifts: [morning] });
    const place = { period: P2, closed: false, firstOpen: P2 };
    const signal = { memberId: theo.id, note: 'Vendue pendant le shift de Léa', signalledAt: new Date(0) };
    // Léa's signal on Théo's line has no effect: only the member the line pays signals it.
    const signals = new Map([
      [saleKeyOf(paid), [signal]],
      [saleKeyOf(quiet), [{ ...signal, memberId: lea.id }]],
    ]);
    expect(salesToDecide(sales, place)).toEqual([]);
    expect(
      salesToDecide(sales, place, signals).map((one) => [
        saleKeyOf(one.line),
        one.reason,
        one.decision,
        one.outcomes,
        one.signal,
      ]),
    ).toEqual([[saleKeyOf(paid), null, null, ['exclude'], signal]]);
    // Excluded, it still shows with the signal it answers, and can be taken back.
    const excluded = { ...sales, decisions: decided(paid, excludes()) };
    expect(
      salesToDecide(excluded, place, signals).map((one) => [one.decision?.outcome, one.outcomes, one.signal]),
    ).toEqual([['exclude', ['withdraw'], signal]]);
    // Linked again to Léa, the line would no longer pay Théo: his signal has no effect.
    const relinked = salesOf({ lines: [{ ...paid, author: linked(lea, 'v2') }], shifts: [morning] });
    expect(salesToDecide(relinked, place, signals).map((one) => one.signal)).toEqual([null]);
  });

  it('finds the sale an open period takes to decide on, never one a closing counted or of a closed period', () => {
    const night = sale(linked(theo), '2025-03-17T20:00:00.000Z', 900);
    const refund = refundOf(night, P3, 900);
    const sales = salesOf({ lines: [refund, night], shifts: [morning] });
    const place = { period: P2, closed: false, firstOpen: P2 };
    expect(saleToDecide(sales, place, night)).toEqual({
      line: night,
      reason: 'off_shift',
      decision: null,
      outcomes: ['count', 'exclude'],
      recipients: [],
      signal: null,
    });
    expect(saleToDecide(sales, { ...place, closed: true }, night)).toBeNull();
    expect(saleToDecide(sales, { ...place, period: P3, firstOpen: P2 }, night)).toBeNull();
    const counted = salesOf({ ...sales, registered: registryOf(registeredAs(night, theo, P2)) });
    expect(saleToDecide(counted, { ...place, period: P3, firstOpen: P3 }, night)).toBeNull();
  });

  it('keeps at a closing the lines it leaves held, the earlier periods’ too before the first one', () => {
    const early = sale({ kind: 'unlinked' }, '2025-03-10T12:00:00.000Z', 400);
    const night = sale(linked(theo), '2025-03-17T20:00:00.000Z', 900);
    const sales = salesOf({ lines: [early, night], shifts: [morning] });
    expect(salesLeftHeld(sales, P2).map((one) => [saleKeyOf(one.line), one.reason])).toEqual(
      [
        [saleKeyOf(early), 'chatter_unlinked'],
        [saleKeyOf(night), 'off_shift'],
      ].sort(([a = ''], [b = '']) => (a < b ? -1 : 1)),
    );
    const { closing } = closePeriod(snapshot({ period: P2, members: [theo], sales }));
    expect(closing.heldSales.map((one) => saleKeyOf(one.line)).sort()).toEqual(keysOf([early, night]));
    expect(closing.countedSales).toEqual([]);
  });
});

describe('a statement on the platform’s net (ADR 0050 § 8)', () => {
  const theo = member();
  const lea = member();
  const shifts = [
    shift(theo, '2025-03-17T10:00:00.000Z', '2025-03-17T14:00:00.000Z'),
    shift(lea, '2025-03-18T10:00:00.000Z', '2025-03-18T14:00:00.000Z'),
  ];
  const open = (lines: readonly SaleForPay[], patch: Partial<PeriodSnapshot> = {}) =>
    snapshot({
      period: P2,
      firstClosed: P1,
      lastClosed: P1,
      members: [theo, lea],
      sales: salesOf({ lines, shifts }),
      ...patch,
    });

  it('pays the rate on the net, on a line of its own after the reports’ lines, with the sales it counts', () => {
    const one = sale(linked(theo), '2025-03-17T11:00:00.000Z', 10_000);
    const plan = planPeriod(open([one], { reports: [report(theo, P2, 10_000)] }));
    const content = contentOf(plan, theo);
    expect(
      content.lines.map((line) => [
        line.base,
        line.vatBps,
        line.platformFeeBps,
        line.netMinor,
        line.commissionMinor,
      ]),
    ).toEqual([
      [undefined, 0, 2_000, 8_000, 1_600],
      ['platform_net', 0, 0, 10_000, 2_000],
    ]);
    // With its instant, for Théo to read it (CRM-03 lot b4c): kept out of the statement's hash.
    expect(content.lines[1]?.sales).toEqual([
      {
        platform: 'reveal',
        platformSaleId: one.platformSaleId,
        event: 'sale',
        netMinor: 10_000,
        linkVersion: 'v1',
        occurredAt: '2025-03-17T11:00:00.000Z',
        saleType: 'ppv',
      },
    ]);
    expect(content.lines[1]?.shiftReportIds).toEqual([]);
    expect(content.netMinor).toBe(18_000);
    expect(content.teamNetMinor).toBe(18_000);
  });

  it('keeps a statement without sales as it was: no base, no sales on its lines', () => {
    const content = contentOf(planPeriod(open([], { reports: [report(theo, P2, 10_000)] })), theo);
    expect(content.lines).toHaveLength(1);
    expect(content.lines[0]).not.toHaveProperty('base');
    expect(content.lines[0]).not.toHaveProperty('sales');
  });

  it('takes a refund off on the same line, negative, and leaves the agent’s sales to nobody', () => {
    const one = sale(linked(theo), '2025-03-17T11:00:00.000Z', 10_000);
    const agents = sale(AGENT, '2025-03-17T12:00:00.000Z', 50_000);
    const plan = planPeriod(open([one, refundOf(one, P2, 4_000), agents]));
    const content = contentOf(plan, theo);
    expect(content.lines.map((line) => [line.grossMinor, line.commissionMinor])).toEqual([[6_000, 1_200]]);
    // In the order of their keys: a refund before its sale.
    expect(content.lines[0]?.sales?.map((line) => [line.event, line.netMinor])).toEqual([
      ['refund', -4_000],
      ['sale', 10_000],
    ]);
    expect(content.teamNetMinor).toBe(6_000);
    expect(written(plan).inserts.map((draft) => draft.content.memberId)).toEqual([theo.id]);
  });

  it('converts a sale in dollars at the latest rate of the period’s last day, and refuses one without a rate', () => {
    const dollars = sale(linked(theo), '2025-03-17T11:00:00.000Z', 10_000, { currency: 'USD' });
    const content = contentOf(planPeriod(open([dollars], { latestRates: [USD] })), theo);
    expect(content.rules.exchangeRates).toEqual([USD]);
    // 100 $ at 0.92: 92 € of net, nothing more taken off.
    expect(content.netMinor).toBe(9_200);
    expect(() => planPeriod(open([dollars]))).toThrow(DomainError);
  });

  it('pays each member their own sales, and a member with sales only gets a statement', () => {
    const plan = planPeriod(
      open([
        sale(linked(theo), '2025-03-17T11:00:00.000Z', 1_000),
        sale(linked(lea), '2025-03-18T11:00:00.000Z', 2_000),
      ]),
    );
    expect(contentOf(plan, theo).netMinor).toBe(1_000);
    expect(contentOf(plan, lea).netMinor).toBe(2_000);
    expect(paysMember(open([sale(linked(lea), '2025-03-18T11:00:00.000Z', 2_000)]), lea.id)).toBe(true);
    expect(periodIsEmpty(open([sale(linked(lea), '2025-03-18T11:00:00.000Z', 2_000)]))).toBe(false);
    expect(periodIsEmpty(open([sale(linked(lea), '2025-03-18T20:00:00.000Z', 2_000)]))).toBe(true);
  });

  it('refuses a sale counted for someone the period does not know, never paying it to nobody', () => {
    const stranger = member();
    const sales = salesOf({
      lines: [sale(linked(stranger), '2025-03-17T11:00:00.000Z', 1_000)],
      shifts: [shift(stranger, '2025-03-17T10:00:00.000Z', '2025-03-17T14:00:00.000Z')],
    });
    expect(() => planPeriod(open([], { sales }))).toThrow('has no member');
  });
});

describe('the closing of a period with sales (ADR 0032, ADR 0050 § 7)', () => {
  const theo = member();
  const lea = member();
  const shifts = [shift(theo, '2025-03-17T10:00:00.000Z', '2025-03-17T14:00:00.000Z')];
  const one = sale(linked(theo), '2025-03-17T11:00:00.000Z', 10_000);
  const open = snapshot({
    period: P2,
    firstClosed: P1,
    lastClosed: P1,
    members: [theo, lea],
    sales: salesOf({ lines: [one], shifts }),
  });

  it('registers the sales it counts, for the member and the link’s version it saw, and freezes them', () => {
    const { closing, closed } = closePeriod(open);
    expect(keys(closing.countedSales)).toEqual(keysOf([one]));
    expect(closing.teamNetMinor).toBe(10_000);
    expect(closed.sales.registered.get(saleKeyOf(one))).toEqual([registeredAs(one, theo, P2)]);
    expect(statementOf(closed, theo.id).inputsHash).toBe(statementOf(open, theo.id).inputsHash);
    // Read again from its registry alone, its lines and their links left unread: the same statement.
    const again: PeriodSnapshot = { ...closed, sales: { ...closed.sales, lines: [] } };
    expect(statementOf(again, theo.id).inputsHash).toBe(statementOf(open, theo.id).inputsHash);
  });

  it('keeps the instants of its sales out of a statement’s hash, never its amounts (CRM-03 lot b4c)', () => {
    const { content } = statementOf(open, theo.id);
    const line = content.lines[0];
    if (line?.sales === undefined) throw new Error('a line of sales');
    // As a statement written before CRM-03 lot b4c kept it: the same hash, never written again for it.
    const before = line.sales.map(({ platform, platformSaleId, event, netMinor, linkVersion }) => ({
      platform,
      platformSaleId,
      event,
      netMinor,
      linkVersion,
    }));
    expect(line.sales.every((one) => one.occurredAt !== undefined)).toBe(true);
    expect(inputsHashOf({ ...content, lines: [{ ...line, sales: before }] })).toBe(inputsHashOf(content));
    const other = {
      ...content,
      lines: [{ ...line, sales: line.sales.map((one) => ({ ...one, netMinor: 1 })) }],
    };
    expect(inputsHashOf(other)).not.toBe(inputsHashOf(content));
  });

  it('keeps what was sold on each sale without moving an amount, a total nor the hash (ADR 0104 § 6)', () => {
    const tip = sale(linked(theo), '2025-03-17T11:00:00.000Z', 4_000, { saleType: 'tip' });
    const ppv = { ...tip, saleType: 'ppv' as const };
    const with_ = (line: SaleForPay) =>
      statementOf(
        snapshot({ period: P2, members: [theo, lea], sales: salesOf({ lines: [line], shifts }) }),
        theo.id,
      );
    const withTip = with_(tip);
    const withPpv = with_(ppv);
    expect(withTip.content.lines[0]?.sales?.map((one) => one.saleType)).toEqual(['tip']);
    expect(withPpv.content.lines[0]?.sales?.map((one) => one.saleType)).toEqual(['ppv']);
    // The type is the only thing that differs: once levelled, every amount, every total and the hash are the same.
    const bare = (content: typeof withTip.content) => ({
      ...content,
      lines: content.lines.map(({ sales, ...line }) => ({
        ...line,
        ...(sales !== undefined && { sales: sales.map((one) => ({ ...one, saleType: 'other' as const })) }),
      })),
    });
    expect(bare(withTip.content)).toEqual(bare(withPpv.content));
    expect(withTip.inputsHash).toBe(withPpv.inputsHash);
    // A statement written before the type was kept: the same hash, never written again for it.
    const line = withTip.content.lines[0];
    if (line?.sales === undefined) throw new Error('a line of sales');
    const before = line.sales.map(({ platform, platformSaleId, event, netMinor, linkVersion }) => ({
      platform,
      platformSaleId,
      event,
      netMinor,
      linkVersion,
    }));
    expect(inputsHashOf({ ...withTip.content, lines: [{ ...line, sales: before }] })).toBe(
      withTip.inputsHash,
    );
  });

  it('takes a refund after the closing off the first open period, for the member the sale paid', () => {
    const { closed } = closePeriod(open);
    const refund = refundOf(one, P3, 10_000, linked(lea, 'v2'));
    const next = snapshot({
      period: P3,
      firstClosed: P1,
      lastClosed: P2,
      members: [theo, lea],
      sales: { ...closed.sales, lines: [{ ...one, author: linked(lea, 'v2') }, refund] },
    });
    const counted = salesCountedIn(next);
    expect(counted.map((line) => [line.event, line.memberId, line.lateFrom])).toEqual([
      ['refund', theo.id, P2],
    ]);
    const content = contentOf(planPeriod(next), theo);
    expect(content.lines.map((line) => [line.netMinor, line.commissionMinor])).toEqual([[-10_000, -2_000]]);
    expect(content.lines[0]?.sales).toEqual([
      {
        platform: 'reveal',
        platformSaleId: one.platformSaleId,
        event: 'refund',
        netMinor: -10_000,
        linkVersion: 'v1',
        lateFrom: P2,
        occurredAt: refund.occurredAt.toISOString(),
        saleType: 'ppv',
      },
    ]);
    expect(paysMember(next, lea.id)).toBe(false);
  });
});

describe('a sale given to the member who was decisive, whole or shared (ADR 0101)', () => {
  const theo = member();
  const lea = member();
  const sam = member();
  // Léa holds the account in the evening; Théo's morning ended before the sale.
  const morning = shift(theo, '2025-03-17T10:00:00.000Z', '2025-03-17T14:00:00.000Z');
  const evening = shift(lea, '2025-03-17T18:00:00.000Z', '2025-03-17T23:00:00.000Z');
  const decided = (line: SaleForPay, decision: SaleDecisionForPay) => new Map([[saleIdOf(line), decision]]);
  const gives = (to: MemberForPay, shareBp = SALE_WHOLE_BP, linkVersion = 'v1'): SaleDecisionForPay => ({
    outcome: 'give',
    linkVersion,
    memberId: to.id,
    shareBp,
    note: 'Elle a relancé le fan et l’a convaincu',
    excludeReason: null,
  });
  const night = sale(linked(theo), '2025-03-17T20:00:00.000Z', 10_001);
  const base = salesOf({ shifts: [morning, evening] });
  /** Some counted or registered lines by their member, whatever their order. */
  const byMember = <T extends { readonly memberId: string }>(
    rows: readonly T[],
    value: (one: T) => unknown,
  ) => Object.fromEntries(rows.map((one) => [one.memberId, value(one)]));
  const place = { period: P2, closed: false, firstOpen: P2 };

  it('offers only the members on shift on the account at the sale’s instant, margin included, never its author', () => {
    expect(recipientsOf(night, base)).toEqual([lea.id]);
    expect(recipientsOf(sale(linked(theo), '2025-03-17T12:00:00.000Z', 100), base)).toEqual([]);
    // Léa's margin before her shift counts; a shift elsewhere does not; Sam on the account counts too.
    expect(recipientsOf(sale(linked(theo), '2025-03-17T17:45:00.000Z', 100), base)).toEqual([lea.id]);
    const elsewhere = { ...shift(sam, '2025-03-17T18:00:00.000Z', '2025-03-17T23:00:00.000Z') };
    expect(
      recipientsOf(night, {
        ...base,
        shifts: [morning, evening, { ...elsewhere, platformAccountId: newId(PlatformAccountIdSchema) }],
      }),
    ).toEqual([lea.id]);
    expect(recipientsOf(night, { ...base, shifts: [morning, evening, elsewhere] })).toEqual(
      [lea.id, sam.id].sort(),
    );
    // On a refund, of a chatter not linked, of no chatter: nobody, the sale's own line is what is given.
    expect(recipientsOf(refundOf(night, P2, 100), base)).toEqual([]);
    expect(recipientsOf({ ...night, author: { kind: 'unlinked' } }, base)).toEqual([]);
    expect(recipientsOf({ ...night, author: { kind: 'none' } }, base)).toEqual([]);
  });

  it('offers to give a sale off shift, a paid one, and the agent’s, while a member may receive it', () => {
    expect(saleDecisionsOpen(night, base)).toEqual(['count', 'exclude', 'give']);
    const paid = sale(linked(lea), '2025-03-17T20:00:00.000Z', 1_000);
    expect(saleDecisionsOpen(paid, salesOf({ shifts: [evening] }))).toEqual(['exclude']);
    expect(
      saleDecisionsOpen(
        paid,
        salesOf({ shifts: [evening, shift(sam, '2025-03-17T19:00:00.000Z', '2025-03-17T21:00:00.000Z')] }),
      ),
    ).toEqual(['exclude', 'give']);
    expect(saleDecisionsOpen(sale(AGENT, '2025-03-17T20:00:00.000Z', 700), base)).toEqual(['give']);
    expect(saleDecisionsOpen(sale(AGENT, '2025-03-17T16:00:00.000Z', 700), base)).toEqual([]);
    expect(saleDecisionsOpen(sale({ kind: 'unlinked' }, '2025-03-17T20:00:00.000Z', 700), base)).toEqual([
      'exclude',
    ]);
    // Given, it can be given again (another member, another share), counted, excluded or taken back.
    expect(saleDecisionsOpen(night, { ...base, decisions: decided(night, gives(lea)) })).toEqual([
      'count',
      'exclude',
      'give',
      'withdraw',
    ]);
  });

  it('counts a sale given whole for its recipient, on its author’s link, and never for its author', () => {
    const sales = { ...base, lines: [night], decisions: decided(night, gives(lea)) };
    expect(saleAttribution(night, sales)).toEqual({ kind: 'member', memberId: lea.id, linkVersion: 'v1' });
    expect(
      salesCountedIn(snapshot({ period: P2, members: [theo, lea], sales })).map((one) => [
        one.memberId,
        one.netMinor,
        one.part,
      ]),
    ).toEqual([[lea.id, 10_001, null]]);
    expect(paysMember(snapshot({ period: P2, members: [theo, lea], sales }), theo.id)).toBe(false);
    // Its refund follows the sale: off the recipient, never off the author.
    const refund = refundOf(night, P2, 4_000);
    expect(saleAttribution(refund, { ...sales, lines: [night, refund] })).toEqual({
      kind: 'member',
      memberId: lea.id,
      linkVersion: 'v1',
    });
    // Linked elsewhere since, the gift lapses and the sale comes back to decide.
    expect(saleAttribution({ ...night, author: linked(theo, 'v2') }, sales)).toEqual({
      kind: 'held',
      reason: 'off_shift',
    });
  });

  it('leaves a Mass DM to nobody, on shift, off shift or not linked, and never holds it (ADR 0101 § 29)', () => {
    const at = '2025-03-17T20:00:00.000Z';
    const dm = (author: SaleAuthorForPay) => sale(author, at, 1_000, { saleType: 'mass_dm' });
    // Léa is on shift in the evening, Théo is not.
    for (const author of [linked(lea), linked(theo), { kind: 'unlinked' } as const, AGENT]) {
      const one = dm(author);
      expect(saleAttribution(one, base)).toEqual({ kind: 'nobody' });
      expect(saleAttribution(refundOf(one, P2, 400), base)).toEqual({ kind: 'nobody' });
    }
    const one = dm(linked(theo));
    const sales = { ...base, lines: [one] };
    expect(salesToDecide(sales, { period: P2, closed: false, firstOpen: P2 })).toEqual([]);
  });

  it('lets the validator count or give a Mass DM by hand, and keeps one a closing counted (ADR 0101 § 30)', () => {
    const at = '2025-03-17T20:00:00.000Z';
    const place = { period: P2, closed: false, firstOpen: P2 };
    const one = sale(linked(theo), at, 1_000, { saleType: 'mass_dm' });
    expect(saleDecisionsOpen(one, base)).toEqual(['count', 'give']);
    expect(saleAttribution(one, { ...base, decisions: decided(one, gives(lea)) })).toMatchObject({
      kind: 'member',
      memberId: lea.id,
    });
    // Its author alone on shift: nobody to give it to, still found by its day, to be counted.
    const alone = sale(linked(lea), at, 1_000, { saleType: 'mass_dm' });
    const sales = { ...base, shifts: [evening], lines: [alone] };
    expect(salesToGive(sales, place, '2025-03-17', 'Europe/Paris').map((found) => found.outcomes)).toEqual([
      ['count'],
    ]);
    const counted: SaleDecisionForPay = { ...gives(lea), outcome: 'count' };
    expect(saleAttribution(alone, { ...sales, decisions: decided(alone, counted) })).toMatchObject({
      kind: 'member',
      memberId: lea.id,
    });
    const refund = refundOf(alone, P2, 400);
    const closed = { ...sales, registered: registryOf(registeredAs(alone, lea, P1)) };
    expect(saleAttribution(refund, closed)).toMatchObject({ kind: 'member', memberId: lea.id });
  });

  it('gives a sale of the agent whole, while the agent’s link keeps its version, never a share of it', () => {
    const bot = sale(AGENT, '2025-03-17T20:00:00.000Z', 3_000);
    const sales = { ...base, lines: [bot], decisions: decided(bot, gives(lea, SALE_WHOLE_BP, 'agent-v1')) };
    expect(saleAttribution(bot, sales)).toEqual({
      kind: 'member',
      memberId: lea.id,
      linkVersion: 'agent-v1',
    });
    expect(saleAttribution({ ...bot, author: { kind: 'agent', linkVersion: 'agent-v2' } }, sales)).toEqual({
      kind: 'nobody',
    });
    // A share of the agent's sale is never written; read anyway, the sale stays the agent's.
    const shared = { ...sales, decisions: decided(bot, gives(lea, 6_000, 'agent-v1')) };
    expect(saleAttribution(bot, shared)).toEqual({ kind: 'nobody' });
  });

  it('shares a sale: the recipient’s part rounded once, the rest to the author, on two lines of their own', () => {
    const sales = { ...base, lines: [night], decisions: decided(night, gives(lea, 5_000)) };
    expect(saleAttribution(night, sales)).toEqual({
      kind: 'shared',
      author: { memberId: theo.id, linkVersion: 'v1' },
      recipient: { memberId: lea.id, linkVersion: 'v1' },
      recipientShareBp: 5_000,
    });
    const open = snapshot({ period: P2, members: [theo, lea], sales });
    const counted = salesCountedIn(open);
    expect(byMember(counted, (one) => [one.netMinor, one.part])).toEqual({
      [theo.id]: [5_000, { shareBp: 5_000, role: 'author' }],
      [lea.id]: [5_001, { shareBp: 5_000, role: 'recipient' }],
    });
    // Each pays their part at their rate, and the team counts the sale once.
    expect(
      contentOf(planPeriod(open), lea).lines.map((line) => [line.netMinor, line.commissionMinor]),
    ).toEqual([[5_001, 1_000]]);
    expect(contentOf(planPeriod(open), theo).lines[0]?.sales).toEqual([
      {
        platform: 'reveal',
        platformSaleId: night.platformSaleId,
        event: 'sale',
        netMinor: 5_000,
        linkVersion: 'v1',
        shareBp: 5_000,
        occurredAt: night.occurredAt.toISOString(),
        saleType: 'ppv',
      },
    ]);
    expect(closePeriod(open).closing.teamNetMinor).toBe(10_001);
  });

  it('always sums the parts to the net, to the cent, from 10 % to 90 %, a sale or a refund', () => {
    for (const net of [0, 1, 5, 99, 101, 1_001, 4_999, 10_001, 123_457]) {
      for (let share = 1_000; share < SALE_WHOLE_BP; share += 1_000) {
        for (const signed of net === 0 ? [0] : [net, -net]) {
          const given = recipientPartOf(signed, share);
          expect(Math.abs(given)).toBe(Math.round((Math.abs(signed) * share) / SALE_WHOLE_BP));
          expect(Math.sign(given) === 0 || Math.sign(given) === Math.sign(signed)).toBe(true);
          expect(Object.is(given, -0)).toBe(false);
          // The author's rest: never more than the net, the two parts its whole.
          const rest = signed - given;
          expect(Math.abs(rest) <= Math.abs(signed)).toBe(true);
          expect(given + rest).toBe(signed);
        }
      }
    }
    // Half a cent goes to the recipient, away from zero: a refund takes back exactly what the sale gave.
    expect(recipientPartOf(5, 5_000)).toBe(3);
    expect(recipientPartOf(-5, 5_000)).toBe(-3);
  });

  it('registers a shared line as two parts at its closing, and takes a refund after it off both with the same shares', () => {
    const open = snapshot({
      period: P2,
      firstClosed: P1,
      lastClosed: P1,
      members: [theo, lea],
      sales: { ...base, lines: [night], decisions: decided(night, gives(lea, 6_000)) },
    });
    const { closing, closed } = closePeriod(open);
    expect(closing.countedSales.map((one) => [one.memberId, one.netMinor, one.part?.role])).toHaveLength(2);
    const parts = closed.sales.registered.get(saleKeyOf(night)) ?? [];
    expect(byMember(parts, (one) => [one.netMinor, one.part])).toEqual({
      [theo.id]: [4_000, { shareBp: 4_000, role: 'author' }],
      [lea.id]: [6_001, { shareBp: 6_000, role: 'recipient' }],
    });
    // Read again from its registry alone: the same statements.
    const again: PeriodSnapshot = { ...closed, sales: { ...closed.sales, lines: [] } };
    expect(statementOf(again, lea.id).inputsHash).toBe(statementOf(open, lea.id).inputsHash);
    expect(statementOf(again, theo.id).inputsHash).toBe(statementOf(open, theo.id).inputsHash);
    // A partial refund after the closing, linked elsewhere and decided otherwise since: the same shares, the same
    // rounding, off the first open period; the whole refund cancels each part exactly.
    for (const [refunded, forLea, forTheo] of [
      [10_001, -6_001, -4_000],
      [2_501, -1_501, -1_000],
    ] as const) {
      const refund = refundOf(night, P3, refunded, linked(sam, 'v9'));
      const next = snapshot({
        period: P3,
        firstClosed: P1,
        lastClosed: P2,
        members: [theo, lea, sam],
        sales: { ...closed.sales, lines: [refund], decisions: new Map() },
      });
      expect(byMember(salesCountedIn(next), (one) => [one.netMinor, one.lateFrom])).toEqual({
        [lea.id]: [forLea, P2],
        [theo.id]: [forTheo, P2],
      });
      expect(saleDecisionsOpen(refund, next.sales)).toEqual([]);
    }
  });

  it('shows a given sale in the open period with the decision in force and who may receive it', () => {
    const sales = { ...base, lines: [night], decisions: decided(night, gives(lea, 7_000)) };
    const [one] = salesToDecide(sales, place);
    expect(one?.decision).toEqual(gives(lea, 7_000));
    expect(one?.recipients).toEqual([lea.id]);
    expect(saleToDecide(sales, place, night)?.outcomes).toEqual(['count', 'exclude', 'give', 'withdraw']);
  });

  it('finds the sales of a day a give may name a member on, a member’s or the agent’s, by their instant', () => {
    const late = shift(sam, '2025-03-17T18:00:00.000Z', '2025-03-17T23:00:00.000Z');
    const agent: SaleAuthorForPay = { kind: 'agent', linkVersion: 'v1' };
    const byAgent = sale(agent, '2025-03-17T21:00:00.000Z', 900);
    const byLea = sale(linked(lea), '2025-03-17T19:00:00.000Z', 700);
    const alone = sale(linked(theo), '2025-03-17T12:00:00.000Z', 500);
    const nextDay = sale(linked(lea), '2025-03-17T23:10:00.000Z', 300);
    const unlinked = sale({ kind: 'unlinked' }, '2025-03-17T20:30:00.000Z', 400);
    const sales = {
      ...base,
      shifts: [morning, evening, late],
      lines: [byAgent, night, alone, byLea, nextDay, unlinked, refundOf(byLea, P2, 700)],
    };
    const found = (day: string, zone = 'UTC') =>
      salesToGive(sales, place, day, zone).map((one) => [
        one.line.platformSaleId,
        one.outcomes,
        one.recipients,
      ]);
    // Théo's morning had nobody else, a chatter not linked is no one's: neither is found; nor is a refund.
    expect(found('2025-03-17')).toEqual([
      [byLea.platformSaleId, ['exclude', 'give'], [sam.id]],
      [night.platformSaleId, ['count', 'exclude', 'give'], [lea.id, sam.id].sort()],
      [byAgent.platformSaleId, ['give'], [lea.id, sam.id].sort()],
      [nextDay.platformSaleId, ['exclude', 'give'], [sam.id]],
    ]);
    // The day is the agency's: ten past eleven in UTC is the next day in Paris.
    expect(found('2025-03-18', 'Europe/Paris').map(([id]) => id)).toEqual([nextDay.platformSaleId]);
    expect(found('2025-03-16')).toEqual([]);
    // A sale given already shows with its decision; a closed period or a registered line gives none.
    const given = { ...sales, decisions: decided(byAgent, gives(sam)) };
    expect(
      salesToGive(given, place, '2025-03-17', 'UTC').find((one) => one.line === byAgent)?.decision,
    ).toEqual(gives(sam));
    expect(salesToGive(sales, { ...place, closed: true }, '2025-03-17', 'UTC')).toEqual([]);
    const registered = { ...sales, registered: new Map([[saleKeyOf(byLea), []]]) };
    expect(salesToGive(registered, place, '2025-03-17', 'UTC').map((one) => one.line)).not.toContain(byLea);
  });
});
