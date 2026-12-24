import { z } from 'zod';

import { pageOf, PageQuerySchema } from './conversations';
import { PlatformSchema } from './enums';
import {
  BonusIdSchema,
  BonusTierSetIdSchema,
  CarryOverIdSchema,
  CollectiveGoalIdSchema,
  CommissionStatementIdSchema,
  PayAdjustmentIdSchema,
  PaySaleDecisionIdSchema,
  PaySaleSignalIdSchema,
  PenaltyIdSchema,
  PayoutMinimumIdSchema,
  PlatformAccountIdSchema,
  ShiftReportIdSchema,
  TeamMemberIdSchema,
  UserIdSchema,
} from './ids';
import { InvoiceNotIssuedReasonSchema, PayoutBlockSchema } from './invoices';
import { CurrencySchema, PAY_AMOUNT_MAX_MINOR } from './money';
import { PayPeriodSchema, type PayPeriod } from './pay-periods';
import { EarningsBaseSchema } from './pay-rules';
import { TimezoneSchema } from './persona';
import { SaleEventSchema, SaleStatusSchema, SaleTypeSchema } from './sales-feed';
import { BasisPointsSchema } from './team';
import { CalendarDaySchema } from './team-members';

/**
 * Pay (EQ-04, ADR 0023 § Les règles d'Imperium, § Paie), under `/v1/payroll`. Each member has one commission statement
 * per pay period, computed by the `payroll` module's pure engine from the period's validated reports, the member's
 * rates, bonuses, penalties, carry-overs and adjustments, with Imperium's rules: `draft` while its inputs change, then
 * `validated` (frozen), then `paid`. Integers only, in the database as here: amounts in euro cents, rates in basis
 * points, exchange rates in millionths (ADR 0011). A statement copies every rule and rate it used and the engine's
 * version, so that computing it again gives the same cent.
 *
 * Who: the owner and an active manager (scope `agency`) read every statement and write bonuses, penalties and
 * adjustments, never for themselves; they validate statements, never their own. Only the owner marks a statement paid,
 * sets the bonus tiers, the collective goals and the payout minimum. A member (scope `self`) reads their own statements,
 * bonuses, penalties and adjustments, and the tiers and goals every member works towards.
 *
 * A period closes for the whole team at the first validation of one of its statements (ADR 0032): the reports it
 * counts, its exchange rates and the team's net are frozen then, for every statement of the period. Periods close in
 * order. A report validated after its period's closing counts on the team's first open period, with the period it
 * came from. A member's period is closed once the member's statement of it, or of a later period, is validated:
 * bonuses, penalties and adjustments for a closed period land on the member's first open period.
 */

/** The engine that computes statements, copied into each one (`nirvana-1` for the first). */
export const PayEngineVersionSchema = z.string().regex(/^nirvana-\d+$/);

/** The highest threshold or target, in euro cents of net: 1 000 000 €. */
export const PAY_TARGET_MAX_MINOR = 100_000_000;

/** The payout minimum until the owner sets one: 15 €, Imperium's `paie_report_seuil`. */
export const DEFAULT_MINIMUM_PAYOUT_MINOR = 1_500;

/**
 * How many times in a row a positive amount may be carried over (ADR 0038): the third fortnight pays it, even under the
 * payout minimum, so that its invoice is paid before its due date.
 */
export const CARRY_OVER_RANK_MAX = 2;

/** The longest payout delay the owner may announce to the team (PAIE-32), in business days. */
export const PAYOUT_DELAY_MAX_BUSINESS_DAYS = 30;

/**
 * The widest windows the owner may set for a PPV unlocked after its sender's shift (ADR 0101 § 26), in hours: bounds
 * against a typing slip, never the agency's values, which only the owner enters (CLAUDE.md § 8 bis).
 */
export const LATE_UNLOCK_AFTER_SEND_MAX_HOURS = 336;
export const LATE_UNLOCK_DECISIVE_MAX_HOURS = 168;

/** Exchange rates in millionths of a euro for one unit of the currency: 1 000 000 is one euro. */
export const RATE_MICROS_SCALE = 1_000_000;

const PositiveAmountSchema = z.number().int().min(1).max(PAY_AMOUNT_MAX_MINOR);
const SignedAmountSchema = z
  .number()
  .int()
  .min(-PAY_AMOUNT_MAX_MINOR)
  .max(PAY_AMOUNT_MAX_MINOR)
  .refine((amount) => amount !== 0, 'Un montant de 0 ne change rien');
/** An amount a statement computes: any integer, its sign meaningful. */
const MinorSchema = z.number().int();

/** Why a bonus, a penalty or an adjustment: said to the member, never a fan's data. */
const PayReasonSchema = z.string().trim().min(1).max(500);

/** A SHA-256 in lower-case hexadecimal. */
const Sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);

const sameValues = (values: readonly number[]): boolean => new Set(values).size !== values.length;

export const COMMISSION_STATEMENT_STATUSES = ['draft', 'validated', 'paid'] as const;
export const CommissionStatementStatusSchema = z.enum(COMMISSION_STATEMENT_STATUSES);
export type CommissionStatementStatus = z.infer<typeof CommissionStatementStatusSchema>;

/**
 * A period as pay wrote it the first time it needed it: its first and last instants in the agency's zone of that day.
 * The next period starts where this one ends, so that nothing falls between two periods nor in both, even after the
 * zone changes.
 */
export const PayPeriodWindowSchema = z.object({
  period: PayPeriodSchema,
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  timeZone: TimezoneSchema,
});
export type PayPeriodWindow = z.infer<typeof PayPeriodWindowSchema>;

/** A currency pay converts to euros. */
export const ForeignCurrencySchema = CurrencySchema.exclude(['EUR']);
export type ForeignCurrency = z.infer<typeof ForeignCurrencySchema>;

/**
 * A rate as pay read it (`exchange_rates`, global, written by the rate job only): euros for one unit of `currency`, in
 * millionths, the day it is for, and where it was read. Never a rate written in the code.
 */
export const ExchangeRateSchema = z.object({
  currency: ForeignCurrencySchema,
  day: CalendarDaySchema,
  rateMicros: z.number().int().min(1),
  source: z.string().min(1).max(100),
  fetchedAt: z.iso.datetime(),
});
export type ExchangeRate = z.infer<typeof ExchangeRateSchema>;

/**
 * The rates a statement copies, in their one order: by currency. The database compares a statement's rates with its
 * period's closing as written (ADR 0032), so that every writer goes through this function.
 */
export function canonicalExchangeRates<R extends { readonly currency: string }>(rates: readonly R[]): R[] {
  return [...rates].sort((a, b) => (a.currency < b.currency ? -1 : a.currency > b.currency ? 1 : 0));
}

/**
 * `GET /v1/payroll/exchange-rates` (owner and an active manager): the latest rate of each currency, `null` before the
 * first one is read. A member reads the rate of their own statement's lines (`rateMicros`), never this one.
 */
export const ExchangeRatesSchema = z.object({ usd: ExchangeRateSchema.nullable() });
export type ExchangeRates = z.infer<typeof ExchangeRatesSchema>;

/**
 * The highest payout minimum the owner sets, in euro cents: 5 000 € (Charles, 06/11). A slip guard on what he types,
 * nothing caps what a statement pays. A minimum written before it keeps its value: reads take the wider bound below.
 */
export const PAYOUT_MINIMUM_MAX_MINOR = 500_000;

const MinimumPayoutMinorSchema = z.number().int().min(0).max(PAY_AMOUNT_MAX_MINOR);
const NewMinimumPayoutMinorSchema = MinimumPayoutMinorSchema.max(PAYOUT_MINIMUM_MAX_MINOR);

/** A threshold on a sale's net, in euro cents: any whole amount pay may hold. */
const SaleOwnerThresholdSchema = z.number().int().min(0).max(PAY_AMOUNT_MAX_MINOR);

/** Business days between a statement's validation and its payout, as the owner announces it (PAIE-32). */
const PayoutDelaySchema = z.number().int().min(1).max(PAYOUT_DELAY_MAX_BUSINESS_DAYS);

/**
 * `GET /v1/payroll/settings` (the whole team reads it), and `settings` of a period's view. `minimumPayoutMinor`: the
 * minimum in force for the period read (today's for `GET /settings`): below it, a statement's total is carried over.
 * `nextMinimum`: the first change set after that period, `null` without one (PAIE-22: a minimum changes only from a
 * period that has not begun). `payoutDelayBusinessDays`: the usual delay between validation and payout that Commissions
 * shows each member (PAIE-32), `null` while the owner announces none; never written in the code.
 */
/**
 * The owner's two windows of a PPV unlocked after its sender's shift (ADR 0101 §§ 23–26), in hours, `null` while unset:
 * `afterSendHours`, how long after its sending such a PPV still counts for its sender (unset, the rule is off and the
 * sale stays to decide); `decisiveHours`, how long before the purchase the AI's relaunch of that very PPV makes the
 * sale the AI's, and a human's message makes it to decide (unset, any message after the shift makes it to decide).
 */
export const LateUnlockWindowsSchema = z.object({
  afterSendHours: z.number().int().min(1).max(LATE_UNLOCK_AFTER_SEND_MAX_HOURS).nullable(),
  decisiveHours: z.number().int().min(1).max(LATE_UNLOCK_DECISIVE_MAX_HOURS).nullable(),
});
export type LateUnlockWindows = z.infer<typeof LateUnlockWindowsSchema>;

/** No window set: the rule is off (ADR 0101 § 26). */
export const LATE_UNLOCK_OFF: LateUnlockWindows = { afterSendHours: null, decisiveHours: null };

export const PayrollSettingsSchema = z.object({
  minimumPayoutMinor: MinimumPayoutMinorSchema,
  nextMinimum: z
    .object({ fromPeriod: PayPeriodSchema, minimumPayoutMinor: MinimumPayoutMinorSchema })
    .nullable(),
  payoutDelayBusinessDays: PayoutDelaySchema.nullable(),
  /**
   * The net of a sale, in euro cents, over which only the owner settles it (Charles, 27/11/2026: a manager settles the
   * gaps, the big ones come back to the owner); `null` while the owner enters none, and a manager settles every sale.
   * A setting, never written in the code (CLAUDE.md, rule 8 bis).
   */
  saleOwnerAboveMinor: SaleOwnerThresholdSchema.nullable().default(null),
  lateUnlock: LateUnlockWindowsSchema,
});
export type PayrollSettings = z.infer<typeof PayrollSettingsSchema>;

/**
 * `PUT /v1/payroll/settings` (owner): the payout delay announced to the team (PAIE-32), `null` announcing none; when
 * sent, the threshold over which a sale is the owner's to settle, `null` turning it off; and, when given, the windows
 * of a PPV unlocked after its sender's shift (ADR 0101 § 26). Each one left out stays as it is.
 */
export const UpdatePayrollSettingsBodySchema = z.object({
  payoutDelayBusinessDays: PayoutDelaySchema.nullable(),
  saleOwnerAboveMinor: SaleOwnerThresholdSchema.nullable().optional(),
  lateUnlock: LateUnlockWindowsSchema.optional(),
});
export type UpdatePayrollSettingsBody = z.infer<typeof UpdatePayrollSettingsBodySchema>;

/**
 * The payout minimum from `fromPeriod` on (PAIE-22), for the whole team. Added only, from a period that has not begun
 * (`pay_rule_started_invalid`): the drafts of a period already worked keep theirs. Before any, the minimum of
 * `payroll_settings` (or `DEFAULT_MINIMUM_PAYOUT_MINOR`) is in force.
 */
export const PayoutMinimumSchema = z.object({
  id: PayoutMinimumIdSchema,
  fromPeriod: PayPeriodSchema,
  minimumPayoutMinor: MinimumPayoutMinorSchema,
  createdBy: UserIdSchema,
  createdAt: z.iso.datetime(),
});
export type PayoutMinimum = z.infer<typeof PayoutMinimumSchema>;

/**
 * `POST /v1/payroll/payout-minimums` (owner) → 201 `PayoutMinimumSchema`, 200 for the same `id` and values. The minimum
 * is at most 5 000 € (`PAYOUT_MINIMUM_MAX_MINOR`), else 400.
 */
export const CreatePayoutMinimumBodySchema = z.object({
  id: PayoutMinimumIdSchema,
  fromPeriod: PayPeriodSchema,
  minimumPayoutMinor: NewMinimumPayoutMinorSchema,
});
export type CreatePayoutMinimumBody = z.infer<typeof CreatePayoutMinimumBodySchema>;

/** The minimum in force for `period`: the latest `fromPeriod` at or before it, the newest of that period; `null` before. */
export function payoutMinimumFor<M extends Pick<PayoutMinimum, 'id' | 'fromPeriod' | 'createdAt'>>(
  minimums: readonly M[],
  period: PayPeriod,
): M | null {
  let found: M | null = null;
  for (const one of minimums) {
    if (one.fromPeriod > period) continue;
    if (found === null || newer(one, found, (minimum) => minimum.fromPeriod)) found = one;
  }
  return found;
}

/** The first change of minimum after `period`: the earliest `fromPeriod` after it, the newest of that period. */
export function nextPayoutMinimum<M extends Pick<PayoutMinimum, 'id' | 'fromPeriod' | 'createdAt'>>(
  minimums: readonly M[],
  period: PayPeriod,
): M | null {
  let found: M | null = null;
  for (const one of minimums) {
    if (one.fromPeriod <= period) continue;
    if (
      found === null ||
      one.fromPeriod < found.fromPeriod ||
      (one.fromPeriod === found.fromPeriod && newer(one, found, (minimum) => minimum.fromPeriod))
    )
      found = one;
  }
  return found;
}

/**
 * One individual tier: a member's net of `thresholdMinor` or more in the period brings `bonusMinor`. Never at 0: a
 * tier at 0 would pay a member who has only a penalty, and not one who has nothing.
 */
export const BonusTierSchema = z.object({
  thresholdMinor: z.number().int().min(1).max(PAY_TARGET_MAX_MINOR),
  bonusMinor: PositiveAmountSchema,
  label: z.string().trim().min(1).max(60),
});
export type BonusTier = z.infer<typeof BonusTierSchema>;

const BonusTiersSchema = z
  .array(BonusTierSchema)
  .max(20)
  .refine((tiers) => !sameValues(tiers.map((tier) => tier.thresholdMinor)), 'Deux paliers au même seuil');

/**
 * The individual tiers from `fromPeriod` on, every member but managers (the highest reached counts). Added only: a new
 * set replaces the one in force from its period, which no validated statement may have reached yet
 * (`pay_period_closed_conflict`). An empty set means no tier from then on.
 */
export const BonusTierSetSchema = z.object({
  id: BonusTierSetIdSchema,
  fromPeriod: PayPeriodSchema,
  tiers: BonusTiersSchema,
  createdBy: UserIdSchema,
  createdAt: z.iso.datetime(),
});
export type BonusTierSet = z.infer<typeof BonusTierSetSchema>;

/** `POST /v1/payroll/bonus-tiers` (owner) → 201 `BonusTierSetSchema`, 200 for the same `id` and values. */
export const CreateBonusTierSetBodySchema = z.object({
  id: BonusTierSetIdSchema,
  fromPeriod: PayPeriodSchema,
  tiers: BonusTiersSchema,
});
export type CreateBonusTierSetBody = z.infer<typeof CreateBonusTierSetBodySchema>;

/** The set in force for `period`: the latest `fromPeriod` at or before it, the newest of that period; `null` before. */
export function bonusTiersFor<S extends Pick<BonusTierSet, 'id' | 'fromPeriod' | 'createdAt'>>(
  sets: readonly S[],
  period: PayPeriod,
): S | null {
  let found: S | null = null;
  for (const one of sets) {
    if (one.fromPeriod > period) continue;
    if (found === null || newer(one, found, (set) => set.fromPeriod)) found = one;
  }
  return found;
}

/** Is `a` after `b`: by `step` first, then by when it was made, then by id (ids made later sort later, UUIDv7). */
function newer<T extends { readonly id: string; readonly createdAt: string }>(
  a: T,
  b: T,
  step: (one: T) => string,
): boolean {
  if (step(a) !== step(b)) return step(a) > step(b);
  if (a.createdAt !== b.createdAt) return a.createdAt > b.createdAt;
  return a.id > b.id;
}

/** One collective tier: the team's net at `reachedBps` of the target or more (10 000 = the target) brings each chatter `bonusMinor`. */
export const CollectiveTierSchema = z.object({
  reachedBps: z.number().int().min(1).max(100_000),
  bonusMinor: PositiveAmountSchema,
});
export type CollectiveTier = z.infer<typeof CollectiveTierSchema>;

const CollectiveTiersSchema = z
  .array(CollectiveTierSchema)
  .max(10)
  .refine((tiers) => !sameValues(tiers.map((tier) => tier.reachedBps)), 'Deux paliers au même pourcentage');

/**
 * Whether a higher tier always pays a higher bonus (COUV-03): read by percentage, each bonus above the one before.
 * Otherwise reaching more of the target would lower what each chatter gets.
 */
export function collectiveTiersRise(
  tiers: readonly Pick<CollectiveTier, 'reachedBps' | 'bonusMinor'>[],
): boolean {
  const ordered = [...tiers].sort((a, b) => a.reachedBps - b.reachedBps);
  return ordered.every((tier, at) => at === 0 || tier.bonusMinor > (ordered[at - 1]?.bonusMinor ?? 0));
}

/**
 * The team's goal for `period`: its net, managers' sales included, against `targetMinor`; the highest tier reached
 * pays each chatter it covers, sales or not, never a manager. Added only: the newest for the period is in force, until
 * a statement of the period is validated (`pay_period_closed_conflict`). No tier means no goal for the period.
 */
export const CollectiveGoalSchema = z.object({
  id: CollectiveGoalIdSchema,
  period: PayPeriodSchema,
  targetMinor: z.number().int().min(1).max(PAY_TARGET_MAX_MINOR),
  tiers: CollectiveTiersSchema,
  createdBy: UserIdSchema,
  createdAt: z.iso.datetime(),
});
export type CollectiveGoal = z.infer<typeof CollectiveGoalSchema>;

/** `POST /v1/payroll/collective-goals` (owner) → 201 `CollectiveGoalSchema`, 200 for the same `id` and values. */
export const CreateCollectiveGoalBodySchema = z.object({
  id: CollectiveGoalIdSchema,
  period: PayPeriodSchema,
  targetMinor: z.number().int().min(1).max(PAY_TARGET_MAX_MINOR),
  // A goal written now: a higher tier pays more (COUV-03). One already kept is read as it is.
  tiers: CollectiveTiersSchema.refine(collectiveTiersRise, 'Un palier plus haut donne une prime plus haute'),
});
export type CreateCollectiveGoalBody = z.infer<typeof CreateCollectiveGoalBodySchema>;

/** The goal in force for `period`: its newest, `null` without one or when the newest has no tier. */
export function collectiveGoalFor<G extends Pick<CollectiveGoal, 'id' | 'period' | 'createdAt' | 'tiers'>>(
  goals: readonly G[],
  period: PayPeriod,
): G | null {
  let found: G | null = null;
  for (const one of goals) {
    if (one.period !== period) continue;
    if (found === null || newer(one, found, (goal) => goal.period)) found = one;
  }
  return found === null || found.tiers.length === 0 ? null : found;
}

/** Who wrote a bonus or a penalty off, and when; `null` while it counts. */
const CancellationSchema = z.object({ cancelledAt: z.iso.datetime(), cancelledBy: UserIdSchema });

/**
 * A manual bonus for `memberId` in `period`, managers included. Cancelled rather than deleted, while the member's
 * period is open (`pay_period_closed_conflict` after).
 */
export const BonusSchema = z.object({
  id: BonusIdSchema,
  memberId: TeamMemberIdSchema,
  period: PayPeriodSchema,
  amountMinor: PositiveAmountSchema,
  reason: PayReasonSchema,
  createdBy: UserIdSchema,
  createdAt: z.iso.datetime(),
  cancellation: CancellationSchema.nullable(),
});
export type Bonus = z.infer<typeof BonusSchema>;

/**
 * `POST /v1/payroll/bonuses` (owner, active manager, never for themselves) → 201 `BonusSchema`, 200 for the same `id`
 * and values. `period` is today's, an earlier one or the next one: further on answers 400 `request_invalid` (a slip of
 * the year). `POST /v1/payroll/bonuses/:id/cancel` → 200 `BonusSchema`, the same answer when already cancelled.
 */
export const CreateBonusBodySchema = z.object({
  id: BonusIdSchema,
  memberId: TeamMemberIdSchema,
  period: PayPeriodSchema,
  amountMinor: PositiveAmountSchema,
  reason: PayReasonSchema,
});
export type CreateBonusBody = z.infer<typeof CreateBonusBodySchema>;

export const PENALTY_KINDS = ['fixed', 'percent'] as const;
export const PenaltyKindSchema = z.enum(PENALTY_KINDS);
export type PenaltyKind = z.infer<typeof PenaltyKindSchema>;

/** What a penalty takes: a fixed amount, or a percent of the member's net, in basis points. */
const PenaltyAmountSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('fixed'), amountMinor: PositiveAmountSchema }),
  z.object({
    kind: z.literal('percent'),
    bps: BasisPointsSchema.refine((bps) => bps > 0, 'Un pourcentage de 0'),
  }),
]);

const PenaltyPeriodsShape = { fromPeriod: PayPeriodSchema, toPeriod: PayPeriodSchema };
const inOrder = (penalty: { readonly fromPeriod: PayPeriod; readonly toPeriod: PayPeriod }): boolean =>
  penalty.toPeriod >= penalty.fromPeriod;

/**
 * A penalty on `memberId`, in each period from `fromPeriod` to `toPeriod` included (Imperium's malus over several
 * periods), capped in each statement at the member's share plus bonuses. A cancellation stops it from `cancelledFrom`
 * on, the member's first open period: the periods already validated keep it.
 */
const PenaltyShape = {
  id: PenaltyIdSchema,
  memberId: TeamMemberIdSchema,
  ...PenaltyPeriodsShape,
  amount: PenaltyAmountSchema,
  reason: PayReasonSchema,
  createdBy: UserIdSchema,
  createdAt: z.iso.datetime(),
  cancellation: CancellationSchema.extend({ cancelledFrom: PayPeriodSchema }).nullable(),
};
const PENALTY_ORDER = { message: 'La dernière quinzaine vient après la première', path: ['toPeriod'] };
export const PenaltySchema = z.object(PenaltyShape).refine(inOrder, PENALTY_ORDER);
export type Penalty = z.infer<typeof PenaltySchema>;

/** Does `penalty` cover `period`: one of the periods it was made for, cancelled since or not. */
export const penaltyCovers = (
  penalty: Pick<Penalty, 'fromPeriod' | 'toPeriod'>,
  period: PayPeriod,
): boolean => penalty.fromPeriod <= period && period <= penalty.toPeriod;

/** Does `penalty` count in `period`: it covers it, and no cancellation stopped it there or before. */
export function penaltyApplies(
  penalty: Pick<Penalty, 'fromPeriod' | 'toPeriod'> & {
    readonly cancellation: { readonly cancelledFrom: PayPeriod } | null;
  },
  period: PayPeriod,
): boolean {
  if (!penaltyCovers(penalty, period)) return false;
  return penalty.cancellation === null || period < penalty.cancellation.cancelledFrom;
}

/**
 * `POST /v1/payroll/penalties` (owner, active manager, never for themselves) → 201 `PenaltySchema`, 200 for the same
 * `id` and values; `fromPeriod` is open for the member. `POST /v1/payroll/penalties/:id/cancel` → 200 `PenaltySchema`,
 * the same answer when already cancelled, `penalty_cancel_conflict` when every period it covers is closed.
 */
export const CreatePenaltyBodySchema = z
  .object({
    id: PenaltyIdSchema,
    memberId: TeamMemberIdSchema,
    ...PenaltyPeriodsShape,
    amount: PenaltyAmountSchema,
    reason: PayReasonSchema,
  })
  .refine(inOrder, { message: 'La dernière quinzaine vient après la première', path: ['toPeriod'] });
export type CreatePenaltyBody = z.infer<typeof CreatePenaltyBodySchema>;

/**
 * A correction of a validated or paid statement (`correctsStatementId`), or of something pay could not see: an amount
 * to add or take off, on the member's first open period when it is made (`period`). Added only, never changed.
 */
export const PayAdjustmentSchema = z.object({
  id: PayAdjustmentIdSchema,
  memberId: TeamMemberIdSchema,
  period: PayPeriodSchema,
  amountMinor: SignedAmountSchema,
  reason: PayReasonSchema,
  correctsStatementId: CommissionStatementIdSchema.nullable(),
  createdBy: UserIdSchema,
  createdAt: z.iso.datetime(),
});
export type PayAdjustment = z.infer<typeof PayAdjustmentSchema>;

/**
 * `POST /v1/payroll/adjustments` (owner, active manager, never for themselves) → 201 `PayAdjustmentSchema`, 200 for
 * the same `id` and values. The server chooses the period: the member's first open one, where their next statement
 * to validate is (their earliest open draft, or else the team's first period not closed).
 */
export const CreatePayAdjustmentBodySchema = z.object({
  id: PayAdjustmentIdSchema,
  memberId: TeamMemberIdSchema,
  amountMinor: SignedAmountSchema,
  reason: PayReasonSchema,
  correctsStatementId: CommissionStatementIdSchema.nullable().default(null),
});
export type CreatePayAdjustmentBody = z.input<typeof CreatePayAdjustmentBodySchema>;

/** Who made or cancelled an entry: the agency's to read, `null` for a member (`withMember`'s scope `self`). */
const EntryAuthorSchema = UserIdSchema.nullable();
const EntryCancellationSchema = z.object({ cancelledAt: z.iso.datetime(), cancelledBy: EntryAuthorSchema });

/**
 * A bonus, a penalty or an adjustment as its reader reads it, in a statement or in the period's entries: the owner and
 * an active manager read who made and cancelled it; a member reads its reason, amount and state, its authors at
 * `null`, never the agency's side.
 */
export const BonusViewSchema = BonusSchema.extend({
  createdBy: EntryAuthorSchema,
  cancellation: EntryCancellationSchema.nullable(),
});
export type BonusView = z.infer<typeof BonusViewSchema>;
export const PenaltyViewSchema = z
  .object({
    ...PenaltyShape,
    createdBy: EntryAuthorSchema,
    cancellation: EntryCancellationSchema.extend({ cancelledFrom: PayPeriodSchema }).nullable(),
  })
  .refine(inOrder, PENALTY_ORDER);
export type PenaltyView = z.infer<typeof PenaltyViewSchema>;
export const PayAdjustmentViewSchema = PayAdjustmentSchema.extend({ createdBy: EntryAuthorSchema });
export type PayAdjustmentView = z.infer<typeof PayAdjustmentViewSchema>;

/**
 * What a validated statement carried instead of paying it (`statementId`): a total under the payout minimum, or below
 * zero. Written by the validation, one per member and period it comes from, never changed; the next period's
 * statement counts it.
 */
export const CarryOverSchema = z
  .object({
    id: CarryOverIdSchema,
    memberId: TeamMemberIdSchema,
    fromPeriod: PayPeriodSchema,
    toPeriod: PayPeriodSchema,
    amountMinor: MinorSchema.refine((amount) => amount !== 0, 'Un report de 0'),
    /**
     * How many times in a row a positive amount has been carried, this carry-over included: 1, then 2 (ADR 0038); always 1
     * for a negative one. A statement counted before the rank existed read 1: a first carry-over.
     */
    rank: z.number().int().min(1).max(CARRY_OVER_RANK_MAX).default(1),
    statementId: CommissionStatementIdSchema,
    createdAt: z.iso.datetime(),
  })
  .refine((carry) => carry.rank === 1 || carry.amountMinor > 0, 'Un report négatif est toujours au rang 1');
export type CarryOver = z.infer<typeof CarryOverSchema>;

/** What the rank rule reads of a carry-over. */
interface RankedCarryOver {
  readonly amountMinor: number;
  readonly rank: number;
}

/** How many times in a row the positive amount coming into a period has been carried (ADR 0038); 0 when none comes in. */
export function positiveCarryRankIn(carryOversIn: readonly RankedCarryOver[]): number {
  return Math.max(0, ...carryOversIn.filter((one) => one.amountMinor > 0).map((one) => one.rank));
}

/**
 * The rank of what a statement carries over (ADR 0038): a positive amount following a positive carry-over takes its
 * rank plus one, any other carry-over rank 1, a negative one included, which starts the count again. The base checks
 * the same rule (`keep_carry_over`, migration 0043) and refuses a third time.
 */
export function carryOverRank(carryOversIn: readonly RankedCarryOver[], carryOverOutMinor: number): number {
  return carryOverOutMinor > 0 ? positiveCarryRankIn(carryOversIn) + 1 : 1;
}

/** A report a statement counts although it was made for an earlier period, closed for the team when it came. */
export const LateReportSchema = z.object({
  shiftReportId: ShiftReportIdSchema,
  period: PayPeriodSchema,
  grossMinor: MinorSchema,
});
export type LateReport = z.infer<typeof LateReportSchema>;

/**
 * What a line on the platform's net counted (ADR 0050 § 8, CRM-03): its sales and its refunds read on the platform,
 * how many of them came after the closing of their own period (late, as a late report), and their net in the account's
 * currency, a late refund taking off. Counts only, never a sale's identifier.
 */
export const StatementCountedSalesSchema = z.object({
  sales: z.number().int().min(0),
  refunds: z.number().int().min(0),
  late: z.number().int().min(0),
  lateNetMinor: MinorSchema,
});
export type StatementCountedSales = z.infer<typeof StatementCountedSalesSchema>;

/**
 * One account of a statement, each step as Imperium showed it, under the account's rules for the period: the gross of
 * the validated reports (`shiftReportIds`, late ones included) in the account's currency, then in euros at
 * `rateMicros`, excluding VAT, net of the platform's fee, and the member's commission. Each step rounded to the cent,
 * half away from zero, and nowhere else. `base` says where the gross comes from: `gross_chain`, the reports; or
 * `platform_net` (CRM-03), the platform's net of the sales `countedSales` counts, without VAT nor the platform's fee to
 * take off (`vatBps` and `platformFeeBps` are 0, no report), so that only the rate applies. `countedSales` is `null`
 * on a line of reports.
 */
export const CommissionStatementLineSchema = z.object({
  platformAccountId: PlatformAccountIdSchema,
  currency: CurrencySchema,
  vatBps: BasisPointsSchema,
  platformFeeBps: BasisPointsSchema,
  rateMicros: z.number().int().min(1),
  grossMinor: MinorSchema,
  grossEurMinor: MinorSchema,
  exclVatMinor: MinorSchema,
  netMinor: MinorSchema,
  commissionMinor: MinorSchema,
  shiftReportIds: z.array(ShiftReportIdSchema),
  lateReports: z.array(LateReportSchema),
  base: EarningsBaseSchema,
  countedSales: StatementCountedSalesSchema.nullable(),
});
export type CommissionStatementLine = z.infer<typeof CommissionStatementLineSchema>;

/**
 * The rules a statement used, copied into it: the member's rate and team share in force on the period's last day,
 * the tiers, the goal, the minimum, the rates (for each currency, the latest read on the period's last day or before;
 * once the period is closed, its closing's), and whether it is a final statement of a member who left (EQ-14, ADR
 * 0072: from the fortnight of his departure on; no minimum, everything paid, a total below zero written off).
 */
export const CommissionStatementRulesSchema = z.object({
  commissionRateBps: BasisPointsSchema,
  teamShareBps: BasisPointsSchema.nullable(),
  bonusTiers: z.array(BonusTierSchema),
  collectiveGoal: z
    .object({ targetMinor: z.number().int().min(1), tiers: z.array(CollectiveTierSchema) })
    .nullable(),
  minimumPayoutMinor: z.number().int().min(0),
  exchangeRates: z.array(ExchangeRateSchema),
  final: z.boolean(),
});
export type CommissionStatementRules = z.infer<typeof CommissionStatementRulesSchema>;

/**
 * How far the team got toward the period's collective goal, in basis points, and the tier it reached (`null` below
 * the first).
 */
export const CollectiveReachedSchema = z.object({
  reachedBps: z.number().int().min(0),
  tier: CollectiveTierSchema.nullable(),
});

/**
 * How the owner paid a statement (ADR 0023 § Factures): a closed list the screen says in French. The chatters are paid
 * by WorldRemit only (Charles, 28/10/2026); a new method is a migration of the check on
 * `commission_statements.payment_method`, never free text.
 */
export const PAYMENT_METHODS = ['worldremit'] as const;
export const PaymentMethodSchema = z.enum(PAYMENT_METHODS);
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

/** The longest transfer reference pay keeps. */
export const PAYMENT_REFERENCE_MAX = 100;

/**
 * How long an IBAN is in each country that issues them: ISO 13616's registry, and the national formats banks issue
 * outside it (UEMOA and CEMAC zones, a few others), each with its check digits.
 */
const IBAN_LENGTHS: ReadonlyMap<string, number> = new Map(
  (
    'AD24 AE23 AL28 AO25 AT20 AZ28 BA20 BE16 BF28 BG22 BH22 BI27 BJ28 BR29 BY28 CF27 CG27 CH21 CI28 ' +
    'CM27 CR22 CV25 CY28 CZ24 DE22 DJ27 DK18 DO28 DZ26 EE20 EG29 ES24 FI18 FK18 FO18 FR27 GA27 GB22 ' +
    'GE22 GI23 GL18 GQ27 GR27 GT28 GW25 HN28 HR21 HU28 IE22 IL23 IQ23 IR26 IS26 IT27 JO30 KM27 KW30 ' +
    'KZ20 LB28 LC32 LI21 LT20 LU20 LV21 LY25 MA28 MC27 MD24 ME22 MG27 MK19 ML28 MN20 MR27 MT31 MU30 ' +
    'MZ25 NE28 NI28 NL18 NO15 OM23 PK24 PL28 PS29 PT25 QA29 RO24 RS22 RU33 SA24 SC31 SD18 SE24 SI19 ' +
    'SK24 SM27 SN28 SO23 ST25 SV28 TD27 TG28 TL23 TN24 TR26 UA29 VA22 VG24 XK20 YE30'
  )
    .split(' ')
    .map((entry): [string, number] => [entry.slice(0, 2), Number(entry.slice(2))]),
);

/** ISO 7064 mod 97-10: the first four characters moved to the end, a letter read as 10 to 35, one at a time. */
function ibanCheckPasses(candidate: string): boolean {
  let remainder = 0;
  for (const char of candidate.slice(4) + candidate.slice(0, 4)) {
    const value = Number.parseInt(char, 36);
    remainder = (remainder * (value < 10 ? 10 : 100) + value) % 97;
  }
  return remainder === 1;
}

/**
 * Whether `text` holds an IBAN anywhere: kept to its letters and digits in capitals, some window of it starts with a
 * country code and two digits, has that country's exact length, and passes mod 97. « Transfert FR76 3000… » is one.
 */
export function containsIban(text: string): boolean {
  const compact = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
  for (let start = 0; start + 4 <= compact.length; start += 1) {
    const length = IBAN_LENGTHS.get(compact.slice(start, start + 2));
    if (length === undefined || start + length > compact.length) continue;
    const candidate = compact.slice(start, start + length);
    if (/^[A-Z]{2}\d{2}/.test(candidate) && ibanCheckPasses(candidate)) return true;
  }
  return false;
}

/**
 * Whether `text` holds a phone number (COUV-07): an international one (« + » and at least 8 digits, spaces, dots,
 * dashes or brackets between), or a French one (« 0 », then 9 digits, in pairs or not, one separator throughout). A transfer's reference
 * (« Transfer #1284759302 ») is neither.
 */
export function containsPhoneNumber(text: string): boolean {
  if (/\+\s*\d(?:[\s.()-]*\d){7,}/u.test(text)) return true;
  return /(?<![\dA-Za-z])0[1-9]([\s.-]?)\d{2}(?:\1\d{2}){3}(?![\dA-Za-z])/u.test(text);
}

/**
 * The transfer's reference as the bank or the service shows it, to find it again; never an IBAN (refused, here for the
 * screen and the server alike: the repository is public and real payments go through this column) nor an account
 * number (said by the screen).
 */
const PaymentReferenceSchema = z
  .string()
  .trim()
  .min(1)
  .max(PAYMENT_REFERENCE_MAX)
  .refine((reference) => !containsIban(reference), 'Une référence de transfert, jamais un IBAN')
  .refine(
    (reference) => !containsPhoneNumber(reference),
    'Une référence de transfert, jamais un numéro de téléphone',
  );

/** What was sent, in euro cents: never nothing. */
const SentMinorSchema = z.number().int().min(1).max(PAY_AMOUNT_MAX_MINOR);

/** A statement's payment: the day of the transfer, how, its reference when there is one, and what was sent. */
export const StatementPaymentSchema = z.object({
  paidOn: CalendarDaySchema,
  method: PaymentMethodSchema,
  reference: PaymentReferenceSchema.nullable(),
  sentMinor: SentMinorSchema,
});
export type StatementPayment = z.infer<typeof StatementPaymentSchema>;

/**
 * A member's statement for a period. `revision` grows by one each time a recalculation changes it; a validation names
 * the revision it shows, and the server computes it again under its locks, on the period's closing: another revision,
 * or other inputs (`inputsHash`, which covers the reports counted, the rates, the period's team net, collective tier
 * and a manager's base too), answer `commission_statement_changed_conflict`, never a statement the reader did not see.
 *
 * `team` is `null` for a member reading their own statement when the period has no collective goal. With one, the
 * member reads how far the team got (`collective`), never the team's net itself: `netMinor` is `null` for them (the
 * agency's figure; default until Charles decides otherwise). Its bonuses, penalties and adjustments are read as in
 * the period's entries: a member reads none of their authors.
 *
 * `teamShare` is a manager's share of the others' net. `penaltiesRequestedMinor` is what the penalties asked for,
 * `penaltiesMinor` what the cap let through. `totalMinor` = commission + team share + bonuses − penalties +
 * carry-overs in + adjustments; `carryOverOutMinor` is carried to the next period (a total under the minimum, or below
 * zero) and `payableMinor` = total − carried − written off, never below zero. `writtenOffMinor` is what a final
 * statement of a member who left extinguishes (ADR 0072 § 4): its total below zero, never carried, shown positive as
 * « Solde abandonné »; zero on every other statement (the base checks it).
 */
export const CommissionStatementSchema = z.object({
  id: CommissionStatementIdSchema,
  memberId: TeamMemberIdSchema,
  window: PayPeriodWindowSchema,
  status: CommissionStatementStatusSchema,
  revision: z.number().int().min(1),
  engineVersion: PayEngineVersionSchema,
  inputsHash: Sha256Schema,
  lines: z.array(CommissionStatementLineSchema),
  netMinor: MinorSchema,
  commissionMinor: MinorSchema,
  teamShare: z
    .object({ baseNetMinor: MinorSchema, bps: BasisPointsSchema, amountMinor: MinorSchema })
    .nullable(),
  tierBonus: BonusTierSchema.nullable(),
  collectiveBonusMinor: MinorSchema,
  bonuses: z.array(BonusViewSchema),
  penalties: z.array(PenaltyViewSchema),
  carryOversIn: z.array(CarryOverSchema),
  adjustments: z.array(PayAdjustmentViewSchema),
  bonusesMinor: MinorSchema,
  penaltiesRequestedMinor: MinorSchema,
  penaltiesMinor: MinorSchema,
  carryOversInMinor: MinorSchema,
  adjustmentsMinor: MinorSchema,
  totalMinor: MinorSchema,
  carryOverOutMinor: MinorSchema,
  writtenOffMinor: z.number().int().max(0),
  payableMinor: z.number().int().min(0),
  /** The period's team, as the engine saw it: its net (`null` for a member), and the collective goal as reached. */
  team: z
    .object({ netMinor: MinorSchema.nullable(), collective: CollectiveReachedSchema.nullable() })
    .nullable(),
  rules: CommissionStatementRulesSchema,
  /** Whether the reader may validate it now (`mayValidateStatement`): never one's own. */
  canValidate: z.boolean(),
  computedAt: z.iso.datetime(),
  validatedAt: z.iso.datetime().nullable(),
  validatedBy: UserIdSchema.nullable(),
  paidAt: z.iso.datetime().nullable(),
  paidBy: UserIdSchema.nullable(),
  /** How the owner paid it, `null` until it is paid. */
  payment: StatementPaymentSchema.nullable(),
  /**
   * Why its transfer could not be recorded today, as pay would refuse it (`payout_blocked_conflict`, ADR 0041): read for
   * a validated statement with something to pay, `null` otherwise and when nothing stops it.
   */
  payoutBlock: PayoutBlockSchema.nullable(),
  /**
   * With a `documents_not_issued` block, why a document it pays is not issued, as the invoicing said it last
   * (`invoice_not_issued`, EQ-06): what the member or the owner has left to do (recette EQP-04). `null` otherwise, and
   * while the invoicing has said nothing for it yet.
   */
  notIssuedReason: InvoiceNotIssuedReasonSchema.nullable(),
});
export type CommissionStatement = z.infer<typeof CommissionStatementSchema>;

/**
 * A period closed for the team (ADR 0032): when, and for the owner and an active manager by whom and on which rates.
 * A member reads of a closing only its date, as in the list of periods: `closedBy` and `exchangeRates` are `null` for
 * them. Its team net and collective goal as reached are those of each of its statements (`CommissionStatement.team`).
 */
export const PayPeriodClosingSchema = z.object({
  period: PayPeriodSchema,
  exchangeRates: z.array(ExchangeRateSchema).nullable(),
  closedBy: UserIdSchema.nullable(),
  closedAt: z.iso.datetime(),
});
export type PayPeriodClosing = z.infer<typeof PayPeriodClosingSchema>;

/** The business reasons pay records when it cannot compute a period (EQ-04, recette du 28/10, Équipe G1). */
export const PAY_PERIOD_BLOCK_CODES = [
  'commission_rate_missing_conflict',
  'exchange_rate_missing_conflict',
] as const;
export type PayPeriodBlockCode = (typeof PAY_PERIOD_BLOCK_CODES)[number];

/**
 * Why pay could not compute a period at its last try, and since when the same reason holds: its statements are those
 * of the last computation that passed, out of date. `commission_rate_missing_conflict`: members it pays have no
 * commission rate in force on the period's last day (`memberIds`, all of them; for a member, only themselves, so
 * possibly none). `exchange_rate_missing_conflict`: no usable rate for `currency`. Gone at the next computation that
 * passes: the ECB rate read, or the data corrected for a member without a rate. Only what is shown: a validation computes
 * the period again under `payroll.close` and refuses with the same code.
 */
export const PayPeriodBlockSchema = z.discriminatedUnion('code', [
  z.object({
    code: z.literal('commission_rate_missing_conflict'),
    memberIds: z.array(TeamMemberIdSchema),
    since: z.iso.datetime(),
  }),
  z.object({
    code: z.literal('exchange_rate_missing_conflict'),
    currency: ForeignCurrencySchema,
    since: z.iso.datetime(),
  }),
]);
export type PayPeriodBlock = z.infer<typeof PayPeriodBlockSchema>;

/** A sum of a period's statements in euro cents: a `bigint` in SQL, read only within JavaScript's exact integers. */
const PeriodSumSchema = z.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER);
const StatementCountSchema = z.number().int().min(0);

/**
 * The statements of a period counted by status and summed, as its reader reads them (`withMember`): the fields of a
 * line of `GET /v1/payroll/periods` (`PayPeriodSummarySchema`), and the `summary` of `GET /v1/payroll/periods/:period`,
 * computed by the server so that every screen shows the same figure (ADR 0047 § 2).
 */
export const PeriodFiguresSchema = z.object({
  statements: z.object({
    draft: StatementCountSchema,
    validated: StatementCountSchema,
    paid: StatementCountSchema,
    carried: StatementCountSchema,
  }),
  netMinor: PeriodSumSchema,
  payableMinor: PeriodSumSchema,
  validatedPayableMinor: PeriodSumSchema,
  carriedMinor: PeriodSumSchema,
  paidMinor: PeriodSumSchema,
});
export type PeriodFigures = z.infer<typeof PeriodFiguresSchema>;

/**
 * Where a period is heading, at the time of the request (ADR 0047 § 2). `lateNetMinor` is the net its statements count
 * from reports of an earlier, closed period, and `forecastNetMinor` the team's net at the end of the period at the pace
 * of the time gone by in the agency's zone, the late net counted once; the net itself once the period has ended, `null`
 * before a first full day or without a window. Both are the agency's: `null` for a member, who never reads the team's
 * net. `goal`, with a collective goal: how far the team got in basis points (as the engine froze it in the statements,
 * else from the net) and the one forecast of it, late reports set apart, the same for every reader (« ok A », 02/11).
 */
export const PeriodPaceSchema = z.object({
  lateNetMinor: MinorSchema.nullable(),
  forecastNetMinor: MinorSchema.nullable(),
  goal: z
    .object({
      reachedBps: z.number().int().min(0).nullable(),
      forecastReachedBps: z.number().int().min(0).nullable(),
    })
    .nullable(),
});
export type PeriodPace = z.infer<typeof PeriodPaceSchema>;

/**
 * `GET /v1/payroll/periods/:period`: the period's statements (every member's for the agency, one's own for a member),
 * with what made them. `window` is `null` while pay has not written the period; `ended` says whether it can be
 * validated (a period validates once it has ended in the agency's zone); `closing` is `null` until its first
 * validation closes it for the team. `beforeFirstClosing` says the period comes before the team's first closing: it is
 * closed for good without a closing of its own and has no statement, and a report of it counts late on the team's
 * first open period (ADR 0032). `blocked` says pay could not compute the period at its last try
 * (`PayPeriodBlockSchema`): its statements are out of date until it can. Absent (an older server) reads as `null`.
 * `summary` sums the statements as the list of periods does, and `pace` says where the period is heading: both computed
 * by the server, never by a screen (ADR 0047 § 2).
 */
export const PayrollPeriodSchema = z.object({
  period: PayPeriodSchema,
  window: PayPeriodWindowSchema.nullable(),
  ended: z.boolean(),
  closing: PayPeriodClosingSchema.nullable(),
  beforeFirstClosing: z.boolean(),
  blocked: PayPeriodBlockSchema.nullable(),
  statements: z.array(CommissionStatementSchema),
  bonusTiers: BonusTierSetSchema.nullable(),
  collectiveGoal: CollectiveGoalSchema.nullable(),
  settings: PayrollSettingsSchema,
  summary: PeriodFiguresSchema,
  pace: PeriodPaceSchema,
});
export type PayrollPeriod = z.infer<typeof PayrollPeriodSchema>;

/**
 * A period of `GET /v1/payroll/periods` (EQ-05): its window, whether it has ended, when the team closed it, and the
 * statements its reader reads there (`withMember`), counted by status and summed. The team's for the owner and an
 * active manager; one's own for a member, never the team's. `closedBy` is `null` while the period is open, and always
 * for a member, who reads of a closing only its date (never the team's net nor its rates).
 *
 * Only a validation makes an amount owed or carried: `payableMinor` sums every statement, those still to validate
 * included (what the period would pay); `validatedPayableMinor` sums the validated and paid ones only (what is owed),
 * so that « reste à envoyer » is `validatedPayableMinor − paidMinor` on every screen. `carried` counts the validated
 * and paid statements whose total was carried over (below the minimum payout, or below zero), never a statement still
 * to validate, and `carriedMinor` sums what they carried with its sign: positive under the minimum, negative below
 * zero. For one member it is what goes over to the next period; over the team it is a net of both kinds, never an
 * amount to show as owed or taken back. `paidMinor` is what was sent. `blocked` says pay could not compute the period at
 * its last try, as in `PayrollPeriodSchema`: its sums are out of date.
 */
export const PayPeriodSummarySchema = z
  .object({
    window: PayPeriodWindowSchema,
    ended: z.boolean(),
    closedAt: z.iso.datetime().nullable(),
    closedBy: UserIdSchema.nullable(),
    blocked: PayPeriodBlockSchema.nullable(),
  })
  .extend(PeriodFiguresSchema.shape);
export type PayPeriodSummary = z.infer<typeof PayPeriodSummarySchema>;

/**
 * `GET /v1/payroll/periods?limit=&cursor=` (`PageQuerySchema`) → 200: the periods where the reader reads at least one
 * statement, the most recent first (api.md § Pagination). 400 `cursor_invalid`, a cursor this route did not give.
 */
export const PayPeriodPageSchema = pageOf(PayPeriodSummarySchema);
export type PayPeriodPage = z.infer<typeof PayPeriodPageSchema>;

/** The most entries of each kind `GET /v1/payroll/entries` gives for one period: beyond, it refuses rather than cut. */
export const PAYROLL_ENTRIES_MAX = 500;

/**
 * `GET /v1/payroll/entries?period=` (EQ-05) → 200: the bonuses of `period`, the penalties that cover it
 * (`penaltyCovers`: one counts there per `penaltyApplies`, otherwise it shows struck through) and its adjustments,
 * cancelled ones included, the newest first. Every member's for the owner and an active manager, one's own for a
 * member, who reads an entry's reason, amount and state but not its authors (`createdBy` and `cancelledBy` are `null`).
 * A period nobody wrote in gives empty lists. 422 `payroll_entries_too_many_unprocessable` beyond `PAYROLL_ENTRIES_MAX`
 * of a kind: never a list cut short.
 */
export const PayrollEntriesSchema = z.object({
  period: PayPeriodSchema,
  bonuses: z.array(BonusViewSchema).max(PAYROLL_ENTRIES_MAX),
  penalties: z.array(PenaltyViewSchema).max(PAYROLL_ENTRIES_MAX),
  adjustments: z.array(PayAdjustmentViewSchema).max(PAYROLL_ENTRIES_MAX),
});
export type PayrollEntries = z.infer<typeof PayrollEntriesSchema>;

/**
 * `POST /v1/payroll/statements/:id/validate` (owner, active manager, never one's own) → 200 `CommissionStatementSchema`.
 * The period has ended, and the member's earlier statements are validated (`commission_statement_order_conflict`
 * otherwise, with `details.statementId`, or `details.period` when pay has not written that statement yet). The first
 * validation of a period closes it for the team (ADR 0032): the team's earlier periods are closed (an empty one is
 * closed on the way, `pay_period_order_conflict` otherwise), each period to close has been written by pay
 * (`pay_period_not_computed_conflict`), no report of the period waits for review
 * (`pay_period_reports_pending_conflict`), and the closing reads every report it counts
 * (`pay_period_reports_unread_conflict`). The statement is computed on the closing, the carry-over is written, and the
 * statement is frozen: the database refuses any later change but `validated` → `paid`.
 */
export const ValidateCommissionStatementBodySchema = z.object({ revision: z.number().int().min(1) });
export type ValidateCommissionStatementBody = z.infer<typeof ValidateCommissionStatementBodySchema>;

/**
 * `POST /v1/payroll/statements/:id/pay` (owner only) → 200 `CommissionStatementSchema`: `validated` → `paid`, once,
 * with how it was paid (ADR 0023 § Factures). `paidOn` is the day of the transfer, never after today in the agency's
 * zone (`payment_in_future_unprocessable`) nor before the first day of the statement's period
 * (`payment_before_period_unprocessable`). `reference` is refused when it holds an IBAN (400, `containsIban`).
 * `sentMinor` is what was sent, and it must be what the statement pays (`payment_amount_unprocessable`; whether another
 * amount may be recorded is a question the EQ-05 card keeps open): a statement that pays nothing, its total carried
 * over, stays validated. The transfer waits (`payout_blocked_conflict`, ADR 0041) until the documents it pays are all
 * issued, and under a tax treaty until the certificate of its year is accepted.
 */
export const PayCommissionStatementBodySchema = z.object({
  revision: z.number().int().min(1),
  paidOn: CalendarDaySchema,
  method: PaymentMethodSchema,
  reference: PaymentReferenceSchema.optional(),
  sentMinor: SentMinorSchema,
});
export type PayCommissionStatementBody = z.infer<typeof PayCommissionStatementBodySchema>;

/** May `reader` validate this statement: a draft that is not their own, and a scope that validates. */
export function mayValidateStatement(
  statement: { readonly memberId: string; readonly status: CommissionStatementStatus },
  reader: { readonly scope: 'owner' | 'agency' | 'self'; readonly memberId: string | null },
): boolean {
  return statement.status === 'draft' && reader.scope !== 'self' && reader.memberId !== statement.memberId;
}

/**
 * Why a sale that an account on the platform's net would pay counts for nobody until someone acts (CRM-03, ADR 0050
 * §§ 3, 5, 7), most telling first:
 * - `chatter_unlinked`: a chatter the owner has not linked to a member yet;
 * - `off_shift`: a member neither on shift nor in their margin at the sale's instant (ADR 0025);
 * - `late_unlock_contested`: a member's PPV bought after their shift, but a human wrote to the fan after it ended,
 *   before the purchase (ADR 0101 § 25): the validator says who was decisive;
 * - `status_unknown`: a status the platform added that Impera does not know;
 * - `refund_before_register`: a refund whose sale is older than the register;
 * - `refund_before_base`: a refund whose sale was in a period the account was still paid on its reports (the chain of
 *   ADR 0023): never taken off the platform's net, no deduction until Charles decides (03/11).
 */
export const SALE_HELD_REASONS = [
  'chatter_unlinked',
  'off_shift',
  'late_unlock_contested',
  'status_unknown',
  'refund_before_register',
  'refund_before_base',
] as const;
export const SaleHeldReasonSchema = z.enum(SALE_HELD_REASONS);
export type SaleHeldReason = z.infer<typeof SaleHeldReasonSchema>;

/**
 * What the validator decides on a sale (ADR 0050 § 5, ADR 0101): it counts for the member its chatter is linked to
 * (`count`), for nobody (`exclude`), or for another member who was decisive (`give`), whole or shared with its author;
 * `withdraw` takes back the decision in force, and the sale follows the rules again. Its refunds follow it. Any
 * decision is taken back or changed until a closing counts the sale.
 */
export const SaleDecisionOutcomeSchema = z.enum(['count', 'exclude', 'give', 'withdraw']);
export type SaleDecisionOutcome = z.infer<typeof SaleDecisionOutcomeSchema>;

/** A decision in force on a sale: `withdraw` leaves none. */
export const SaleDecisionInForceSchema = z.enum(['count', 'exclude', 'give']);
export type SaleDecisionInForce = z.infer<typeof SaleDecisionInForceSchema>;

/**
 * Why the validator excludes a sale (ADR 0101 § 8): the agent was decisive (`agent_decisive`, the sale counts for the
 * agent in the Dashboard, never in pay), or another reason (`other`). `null` on a decision made before ADR 0101.
 */
export const SaleExcludeReasonSchema = z.enum(['agent_decisive', 'other']);
export type SaleExcludeReason = z.infer<typeof SaleExcludeReasonSchema>;

/** The whole of a sale, in basis points: a share of `SALE_WHOLE_BP` gives the sale whole. */
export const SALE_WHOLE_BP = 10_000;

/**
 * The share of a sale its recipient takes (ADR 0101 §§ 11–13), in basis points: the whole sale (`SALE_WHOLE_BP`), or a
 * share by steps of 10 %, from 10 % to 90 %. The author keeps the rest.
 */
export const SaleGiveShareSchema = z
  .number()
  .int()
  .min(1_000)
  .max(SALE_WHOLE_BP)
  .refine((bp) => bp % 1_000 === 0, { message: 'A share goes by steps of 10 %' });

/**
 * A `give` in force, as the validator, the author and the recipient read it (ADR 0101 §§ 6, 15): the member who
 * receives the sale, their share (`SALE_WHOLE_BP` for the whole sale) and the validator's note.
 */
export const SaleGivenSchema = z.object({
  recipientMemberId: TeamMemberIdSchema,
  shareBp: SaleGiveShareSchema,
  note: PayReasonSchema,
});
export type SaleGiven = z.infer<typeof SaleGivenSchema>;

/**
 * What a member says of a line on their own statement (CRM-03 lot b4c, ADR 0050 § 5): `signal`, it is not theirs;
 * `withdraw` takes the signal back. A signal changes no amount: it shows the line to the validator, who decides.
 */
export const SaleSignalKindSchema = z.enum(['signal', 'withdraw']);
export type SaleSignalKind = z.infer<typeof SaleSignalKindSchema>;

/** A member's signal in force on a line: who, their note, and when. */
export const SaleSignalInForceSchema = z.object({
  memberId: TeamMemberIdSchema,
  note: PayReasonSchema.nullable(),
  signalledAt: z.iso.datetime(),
});
export type SaleSignalInForce = z.infer<typeof SaleSignalInForceSchema>;

/**
 * A line an open period holds, or that a decision in force settles (CRM-03 lot b3), as the owner and an active manager
 * read it: the line, the member its chatter is linked to (`null` for a chatter not linked), why it is held without a
 * decision, the decision in force and what may be decided on its sale. A line a closing left held, or a decided one no
 * closing counted, shows in the team's first open period until it is settled: decided, linked again, or covered by a
 * shift.
 */
export const HeldSaleSchema = z.object({
  platform: PlatformSchema,
  platformSaleId: z.string().min(1),
  event: SaleEventSchema,
  platformAccountId: PlatformAccountIdSchema,
  /** What was sold: a `mass_dm` counts for no one until the validator says so (ADR 0101 §§ 29, 30). */
  saleType: SaleTypeSchema,
  status: SaleStatusSchema,
  /** The line's own instant: a refund's, not its sale's. */
  occurredAt: z.iso.datetime(),
  /** The sale's instant and period, `null` for a refund whose sale is older than the register. */
  saleOccurredAt: z.iso.datetime().nullable(),
  salePeriod: PayPeriodSchema.nullable(),
  currency: CurrencySchema,
  /** The platform's net in minor units of `currency`, signed: a refund is negative. */
  netMinor: z.number().int(),
  memberId: TeamMemberIdSchema.nullable(),
  /**
   * The day `memberId` left the team (ADR 0072), `null` while he has not or without a member: a sale made after it
   * waits for the validator, and goes on a final statement once counted (Charles, 11/11/2026).
   */
  memberLeftOn: CalendarDaySchema.nullable(),
  /**
   * The platform's account that made the line (a refund's is its sale's), linked or not: the validator names a chatter
   * not linked by it, from the platform's team. `null` for a line made by nobody, such as a subscription.
   */
  platformChatterId: z.string().min(1).nullable(),
  /** Made by the agent (its sale, or the refund of one): it may be given whole, never shared (ADR 0101 §§ 1, 12). */
  byAgent: z.boolean(),
  /** Why the line is held without a decision, `null` for a line a member would be paid for. */
  reason: SaleHeldReasonSchema.nullable(),
  /** The decision in force on its sale, `null` for none. */
  decision: SaleDecisionInForceSchema.nullable(),
  /** For a `give` in force, who receives the sale, their share and the note (ADR 0101); `null` otherwise. */
  given: SaleGivenSchema.nullable(),
  /** For an `exclude` in force, its reason (ADR 0101 § 8); `null` otherwise, or on an exclusion made before it. */
  excludeReason: SaleExcludeReasonSchema.nullable(),
  outcomes: z.array(SaleDecisionOutcomeSchema),
  /**
   * The members `give` may name (ADR 0101 § 2): on shift on the account at the sale's instant, access margin included,
   * other than its author and than the validator reading, and without a validated final statement. Empty when `give`
   * is not offered.
   */
  recipients: z.array(TeamMemberIdSchema),
  /**
   * The signal in force of the member the line would pay (CRM-03 lot b4c): « ce n'est pas ma vente ». `null` for none,
   * or once the line would no longer pay them (linked again, for instance): the signal then has no effect.
   */
  signal: SaleSignalInForceSchema.nullable(),
});
export type HeldSale = z.infer<typeof HeldSaleSchema>;

/**
 * `GET /v1/payroll/periods/:period/held-sales` (owner, active manager) → 200: the lines the period holds, those a
 * decision in force settles, and those a member signalled while the line would pay them, in the order of their keys. A closed period shows none: what its closing left shows in the team's
 * first open period, and before the team's first closing a period shows the earlier ones too, which its closing would
 * leave held.
 */
export const HeldSalesSchema = z.object({
  period: PayPeriodSchema,
  sales: z.array(HeldSaleSchema),
});
export type HeldSales = z.infer<typeof HeldSalesSchema>;

/**
 * `GET /v1/payroll/periods/:period/sales-to-give?day=` (owner, active manager) → 200: the sales of `day`, in the
 * agency's zone, that the period takes and that a give may name a member on (ADR 0101 §§ 1, 2), a member's or the
 * agent's, each as the held sales read it, in the order of their instants: where the validator finds a sale nobody
 * signalled to give it to the member who was decisive. A closed period gives none.
 */
export const SalesToGiveQuerySchema = z.object({ day: CalendarDaySchema });
export type SalesToGiveQuery = z.infer<typeof SalesToGiveQuerySchema>;

export const SalesToGiveSchema = z.object({
  period: PayPeriodSchema,
  day: CalendarDaySchema,
  sales: z.array(HeldSaleSchema),
});
export type SalesToGive = z.infer<typeof SalesToGiveSchema>;

/** How many sales one validator gave in a month (ADR 0101 § 17): in all, and how many of them shared. */
export const SaleGiftCountSchema = z.object({
  decidedBy: UserIdSchema,
  given: z.number().int().min(1),
  shared: z.number().int().min(0),
});
export type SaleGiftCount = z.infer<typeof SaleGiftCountSchema>;

/**
 * `GET /v1/payroll/periods/:period/sale-gifts` (owner) → 200: for the month of `period`, from its first day in the
 * agency's zone (`monthStart`), how many sales each validator gave, whole or shared, by the gives in force written
 * that month (ADR 0101 § 17), the most first. A give taken back or changed into another decision since is not counted.
 */
export const SaleGiftCountsSchema = z.object({
  period: PayPeriodSchema,
  monthStart: CalendarDaySchema,
  counts: z.array(SaleGiftCountSchema),
});
export type SaleGiftCounts = z.infer<typeof SaleGiftCountsSchema>;

/**
 * A decision of the validator on a sale (CRM-03 lot b3, ADR 0050 § 5, ADR 0101), added only: the latest one counts,
 * while the chatter's link keeps the version it was made on; a `withdraw` leaves none. `reason` is why the sale was
 * held without a decision when it was decided, `null` for a sale a member would be paid for (excluded or given away as
 * wrongly theirs) or the agent's; `memberId` the member its chatter was linked to then (`null` for the agent).
 * `recipientMemberId` and `shareBp` are a `give`'s, `excludeReason` an `exclude`'s.
 */
export const PaySaleDecisionSchema = z.object({
  id: PaySaleDecisionIdSchema,
  platform: PlatformSchema,
  platformSaleId: z.string().min(1),
  revision: z.number().int().min(1),
  platformAccountId: PlatformAccountIdSchema,
  outcome: SaleDecisionOutcomeSchema,
  reason: SaleHeldReasonSchema.nullable(),
  memberId: TeamMemberIdSchema.nullable(),
  recipientMemberId: TeamMemberIdSchema.nullable(),
  shareBp: SaleGiveShareSchema.nullable(),
  excludeReason: SaleExcludeReasonSchema.nullable(),
  note: PayReasonSchema.nullable(),
  decidedBy: UserIdSchema,
  createdAt: z.iso.datetime(),
});
export type PaySaleDecision = z.infer<typeof PaySaleDecisionSchema>;

/**
 * `POST /v1/payroll/sale-decisions` (owner, active manager, never on a sale of their own nor given to themselves) →
 * 201 `PaySaleDecisionSchema`, 200 for the same `id` and values. The sale is one `period` takes and no closing counted,
 * with an outcome it offers: one of its held lines, one a decision in force settles (to change or `withdraw` it), or,
 * to `exclude` or `give` it, one a member or the agent is paid for. `give` names one of the line's `recipients`, a share
 * (the whole sale, or by steps of 10 % for a sale of a member, ADR 0101 § 12) and a note; `exclude` its reason. Counted,
 * it goes in its own period, or in the team's first open period once its own is closed (ADR 0032).
 */
export const CreatePaySaleDecisionBodySchema = z
  .object({
    id: PaySaleDecisionIdSchema,
    period: PayPeriodSchema,
    platform: PlatformSchema,
    platformSaleId: z.string().min(1).max(200),
    outcome: SaleDecisionOutcomeSchema,
    note: PayReasonSchema.nullable(),
    recipientMemberId: TeamMemberIdSchema.nullable().default(null),
    shareBp: SaleGiveShareSchema.nullable().default(null),
    excludeReason: SaleExcludeReasonSchema.nullable().default(null),
  })
  .superRefine((body, context) => {
    const give = body.outcome === 'give';
    if (give !== (body.recipientMemberId !== null) || give !== (body.shareBp !== null)) {
      context.addIssue({
        code: 'custom',
        message: 'A give, and a give alone, names its recipient and their share',
      });
    }
    if (give && body.note === null) {
      context.addIssue({
        code: 'custom',
        path: ['note'],
        message: 'A give says why its recipient was decisive',
      });
    }
    if ((body.outcome === 'exclude') !== (body.excludeReason !== null)) {
      context.addIssue({ code: 'custom', message: 'An exclusion, and an exclusion alone, says its reason' });
    }
  });
export type CreatePaySaleDecisionBody = z.infer<typeof CreatePaySaleDecisionBodySchema>;

/**
 * A member's signal on a line of their own statement, or its withdrawal (CRM-03 lot b4c, ADR 0050 § 5), added only and
 * numbered per line, member and period from 1: the latest counts. It keeps what the line was on the statement when it
 * was written (account, currency, signed net, instant), so that the member still reads it once the line has left.
 */
export const PaySaleSignalSchema = z.object({
  id: PaySaleSignalIdSchema,
  period: PayPeriodSchema,
  platform: PlatformSchema,
  platformSaleId: z.string().min(1),
  event: SaleEventSchema,
  memberId: TeamMemberIdSchema,
  revision: z.number().int().min(1),
  kind: SaleSignalKindSchema,
  platformAccountId: PlatformAccountIdSchema,
  currency: CurrencySchema,
  netMinor: z.number().int(),
  occurredAt: z.iso.datetime().nullable(),
  note: PayReasonSchema.nullable(),
  createdAt: z.iso.datetime(),
});
export type PaySaleSignal = z.infer<typeof PaySaleSignalSchema>;

/**
 * `POST /v1/payroll/sale-signals` (any member, on their own statement) → 201 `PaySaleSignalSchema`, 200 for the same
 * `id` and values. The line is on the member's statement of `period`, which no closing has closed, and no closing
 * counted it: `signal` when none is in force, `withdraw` when one is. Nothing is computed again: a signal changes no
 * amount until the validator excludes the sale.
 */
export const CreatePaySaleSignalBodySchema = z.object({
  id: PaySaleSignalIdSchema,
  period: PayPeriodSchema,
  platform: PlatformSchema,
  platformSaleId: z.string().min(1).max(200),
  event: SaleEventSchema,
  kind: SaleSignalKindSchema,
  note: PayReasonSchema.nullable(),
});
export type CreatePaySaleSignalBody = z.infer<typeof CreatePaySaleSignalBodySchema>;

/**
 * Where one of the member's own lines stands for them (CRM-03 lot b4c, ADR 0101 § 6):
 * - `counted`, on their statement, no signal in force;
 * - `signalled`, on their statement, their signal in force: the validator sees it;
 * - `excluded`, signalled, then left their statement on the validator's exclusion;
 * - `removed`, signalled, then left their statement otherwise (linked again to another member, for instance);
 * - `given`, their sale, given whole to another member by the validator: never on their statement.
 */
export const MySaleStateSchema = z.enum(['counted', 'signalled', 'excluded', 'removed', 'given']);
export type MySaleState = z.infer<typeof MySaleStateSchema>;

/**
 * A sale given by the validator, as each of its two members reads it on their own line (ADR 0101 §§ 6, 15): whether
 * the reader made it (`author`) or received it (`recipient`), the reader's own share in basis points (0 for an author
 * who gave the whole sale), the other side by their display name, or the agent for an agent's sale, and the note. A
 * member reads nothing else of the other: no total, no other line (ADR 0043 § 7).
 */
export const MySaleGivenSchema = z.object({
  role: z.enum(['author', 'recipient']),
  myShareBp: z.number().int().min(0).max(SALE_WHOLE_BP),
  other: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('member'), displayName: z.string().min(1) }),
    z.object({ kind: z.literal('agent') }),
  ]),
  note: PayReasonSchema,
});
export type MySaleGiven = z.infer<typeof MySaleGivenSchema>;

/**
 * A line of the platform's net as its member reads it (CRM-03 lot b4c, ADR 0050 § 10): when, on which account, its
 * signed net, the earlier period it comes late from, where it stands, their own signal (`null` for none ever) and
 * whether they may signal it or withdraw the signal now (`open`: their period not closed, no closing counted it). Never
 * the fan.
 */
export const MySaleSchema = z.object({
  platform: PlatformSchema,
  platformSaleId: z.string().min(1),
  event: SaleEventSchema,
  platformAccountId: PlatformAccountIdSchema,
  currency: CurrencySchema,
  netMinor: z.number().int(),
  /** The line's own instant; `null` on a statement written before it was kept. */
  occurredAt: z.iso.datetime().nullable(),
  lateFrom: PayPeriodSchema.nullable(),
  /**
   * For a refund that comes late (`lateFrom`), the instant of the sale it takes back, read on the member's own earlier
   * statement; `null` otherwise, or when that statement does not keep it.
   */
  saleOccurredAt: z.iso.datetime().nullable(),
  state: MySaleStateSchema,
  signal: z.object({ note: PayReasonSchema.nullable(), signalledAt: z.iso.datetime() }).nullable(),
  /** A sale the validator gave, whole or shared (ADR 0101); `null` otherwise. */
  given: MySaleGivenSchema.nullable(),
  open: z.boolean(),
});
export type MySale = z.infer<typeof MySaleSchema>;

/**
 * A day of the member's lines on their statement (signals left aside once the line has left it), in the agency's zone:
 * how many sales and refunds, and their net in each currency. `day` is `null` for lines without an instant.
 */
export const MySalesDaySchema = z.object({
  day: CalendarDaySchema.nullable(),
  sales: z.number().int().min(0),
  refunds: z.number().int().min(0),
  nets: z.array(z.object({ currency: CurrencySchema, netMinor: z.number().int() })),
});
export type MySalesDay = z.infer<typeof MySalesDaySchema>;

/**
 * `GET /v1/payroll/my-sales?period=&limit=&cursor=` (any member) → 200: the member's own lines of `period`, the most
 * recent first, a page at a time (api.md § Pagination), with every day of the period at once. Read from their own
 * statement and signals only, never from the register: a member never reads another's sale. Empty for the owner
 * outside the team, and for a period without a statement on the platform's net. 400 `cursor_invalid`.
 */
export const MySalesQuerySchema = PageQuerySchema.extend({ period: PayPeriodSchema });
export type MySalesQuery = z.infer<typeof MySalesQuerySchema>;

export const MySalesSchema = pageOf(MySaleSchema).extend({
  period: PayPeriodSchema,
  /** A closing closed the period: nothing more is signalled or withdrawn on it. */
  closed: z.boolean(),
  days: z.array(MySalesDaySchema),
});
export type MySales = z.infer<typeof MySalesSchema>;

/** How far back « Quand je vends » reads a member's own sales (ADR 0104 § 5). */
export const MY_FIGURES_WEEKS = 8;

/** Under this many sales, a card that spreads them concludes nothing (ADR 0104 § 9, as ADR 0092 § 5). */
export const MY_FIGURES_MIN_SALES = 30;

const MyNetSchema = z.object({ currency: CurrencySchema, netMinor: z.number().int() });

/**
 * A day of the member's own lines: how many sales and refunds were read, how many shifts count from their validated
 * report instead (ADR 0118 § 10: a report gives a total, never its sales), and the net of all of it per currency.
 */
export const MyFiguresDaySchema = z.object({
  day: CalendarDaySchema,
  sales: z.number().int().min(0),
  refunds: z.number().int().min(0),
  reports: z.number().int().min(0),
  nets: z.array(MyNetSchema),
});
export type MyFiguresDay = z.infer<typeof MyFiguresDaySchema>;

/** What the member sold of one type in the period under way: how many sales, and their net (refunds taken off). */
export const MyFiguresKindSchema = z.object({
  type: SaleTypeSchema,
  sales: z.number().int().min(0),
  nets: z.array(MyNetSchema),
});
export type MyFiguresKind = z.infer<typeof MyFiguresKindSchema>;

/** An hour of a weekday (1 Monday to 7 Sunday) in the member's own zone: the sales that fell in it and their net. */
export const MyFiguresCellSchema = z.object({
  weekday: z.number().int().min(1).max(7),
  hour: z.number().int().min(0).max(23),
  sales: z.number().int().min(1),
  nets: z.array(MyNetSchema),
});
export type MyFiguresCell = z.infer<typeof MyFiguresCellSchema>;

/**
 * `GET /v1/payroll/my-figures` (any member) → 200: the member's own figures (ADR 0104 § A), read from their own
 * statements and their own validated reports (ADR 0118 § 10) only, never from the register: never another member's sale, a team's mean, the agency's share nor a fan.
 * - `days`, the period under way day by day in the agency's zone, and `nets` their sum; `previous`, the period before
 *   with `toDateNets` stopped at the same day of the fortnight (`null` without a statement for it);
 * - `hours`, the sales read in the last `MY_FIGURES_WEEKS` weeks by weekday and hour in the member's zone, `enough`
 *   from `MY_FIGURES_MIN_SALES` sales on (a report has no hour of sale: it is not there);
 * - `records`, the best day and the best fortnight in the currency that brought the most.
 * Everything empty for the owner outside the team.
 */
export const MyFiguresSchema = z.object({
  period: PayPeriodSchema,
  today: CalendarDaySchema,
  timeZone: TimezoneSchema,
  days: z.array(MyFiguresDaySchema),
  nets: z.array(MyNetSchema),
  kinds: z.object({
    items: z.array(MyFiguresKindSchema),
    untyped: z.number().int().min(0),
  }),
  previous: z
    .object({
      period: PayPeriodSchema,
      days: z.array(MyFiguresDaySchema),
      toDateNets: z.array(MyNetSchema),
    })
    .nullable(),
  hours: z.object({
    since: CalendarDaySchema,
    sales: z.number().int().min(0),
    enough: z.boolean(),
    cells: z.array(MyFiguresCellSchema),
  }),
  records: z.object({
    bestDay: MyNetSchema.extend({ day: CalendarDaySchema }).nullable(),
    bestPeriod: MyNetSchema.extend({ period: PayPeriodSchema }).nullable(),
  }),
});
export type MyFigures = z.infer<typeof MyFiguresSchema>;

/**
 * The error codes of `/v1/payroll`, for the screen to say them in French (the suffix gives the status, api.md):
 * `team_member_not_found`, `commission_statement_not_found`, `bonus_not_found`, `penalty_not_found` 404 ;
 * `pay_sale_not_found` 404, a sale the period does not hold nor pay a member for as the validator reads it (CRM-03) ;
 * `pay_sale_signal_not_found` 404, a line that is not on the member's own statement of the period (CRM-03 lot b4c) ;
 * `commission_statement_changed_conflict` 409, another revision or other inputs than the reader saw ;
 * `commission_statement_status_conflict` 409, validating what is not a draft, paying what is not validated, correcting
 * a draft ;
 * `commission_statement_open_conflict` 409, a period that has not ended ;
 * `commission_statement_order_conflict` 409, an earlier statement of the member is still a draft or not written yet ;
 * `pay_period_order_conflict` 409, an earlier period of the team must be validated first (`details.period`) ;
 * `pay_period_reports_pending_conflict` 409, reports of the period still wait for review (`details.count`) ;
 * `pay_period_reports_unread_conflict` 409, reports the validator may not read would be left out (`details.count`) ;
 * `pay_period_sales_unread_conflict` 409, sales of the platform the validator may not read would be left out (CRM-03,
 * `details.count`) ;
 * `pay_period_not_computed_conflict` 409, a period to close that pay has not written yet (`details.period`) ;
 * `pay_period_closed_conflict` 409, a bonus, a penalty, tiers or a goal for a period already validated, or for a
 * member before they joined, or a signal on a period closed or a line a closing counted (`details.period`) ;
 * `penalty_cancel_conflict` 409, every period of the penalty is closed ;
 * `pay_adjustment_below_zero_conflict` 409, an adjustment that would bring the total of a member who left below zero
 * (ADR 0072 § 5, `details.totalMinor`, the total it would leave, and `details.memberId`) ;
 * `bonus_conflict`, `penalty_conflict`, `pay_adjustment_conflict`, `bonus_tier_set_conflict`,
 * `collective_goal_conflict`, `payout_minimum_conflict`, `pay_sale_decision_conflict` 409, the same `id` with other
 * values (a decision written meanwhile on the same sale too) ;
 * `pay_sale_outcome_conflict` 409, an outcome the sale does not offer (`details.outcomes`, those it does) ;
 * `pay_sale_recipient_conflict` 409, a give to a member the sale does not offer (not on shift at its instant, its
 * author, the validator, or gone with a validated final statement), or a share of a sale of the agent (ADR 0101) ;
 * `pay_sale_signal_conflict` 409, the same signal `id` with other values ;
 * `pay_sale_signal_state_conflict` 409, a line already signalled, or a withdrawal without a signal in force ;
 * `sale_claim_not_found` 404, a claim the reader may not read (ADR 0101 § 18) ;
 * `sale_claim_conflict` 409, the same claim `id` with other values ;
 * `sale_claim_shift_conflict` 409, a shift he may not claim on: not his, not ended, begun more than 15 days ago, in a
 * closed fortnight, or claimed already ;
 * `sale_claims_too_many_conflict` 409, a fourth claim waiting (`details.max`) ;
 * `sale_claim_answered_conflict` 409, a claim already answered otherwise, or an answer its reader may not give ;
 * `pay_rule_started_invalid` 400, tiers or a payout minimum from a period that has begun (PAIE-22, `details.period`) ;
 * `collective_goal_late_invalid` 400, a goal for a period past its 3rd day (PAIE-22, `details.period`) ;
 * `exchange_rate_missing_conflict` 409, a currency without a rate read ;
 * `commission_rate_missing_conflict` 409, a member to pay without a commission rate in force on the period's last day ;
 * `payment_in_future_unprocessable` 422, a payment dated after today in the agency's zone ;
 * `payment_before_period_unprocessable` 422, a payment dated before the first day of the statement's period ;
 * `payment_amount_unprocessable` 422, an amount sent that is not what the statement pays ;
 * `payout_blocked_conflict` 409, a transfer whose documents are not all issued, or under a tax treaty without the
 * contractor's tax residence certificate of its calendar year accepted by the owner (ADR 0041, `details.reason` and
 * `details.year`) ;
 * `cursor_invalid` 400, a page cursor the periods' list did not give ;
 * `payroll_entries_too_many_unprocessable` 422, more than `PAYROLL_ENTRIES_MAX` entries of a kind in one period ;
 * `payroll_own_forbidden` 403, one's own statement, bonus, penalty, adjustment or sale ;
 * `pay_sale_owner_forbidden` 403, a manager settling a sale whose net goes over the owner's threshold ;
 * `payroll_forbidden` 403, a member who is not the owner nor an active manager writing or reading the latest rate, or
 * a manager doing what only the owner does.
 */
export const PAYROLL_ERROR_CODES = [
  'team_member_not_found',
  'commission_statement_not_found',
  'bonus_not_found',
  'penalty_not_found',
  'pay_sale_not_found',
  'pay_sale_signal_not_found',
  'commission_statement_changed_conflict',
  'commission_statement_status_conflict',
  'commission_statement_open_conflict',
  'commission_statement_order_conflict',
  'pay_period_order_conflict',
  'pay_period_reports_pending_conflict',
  'pay_period_reports_unread_conflict',
  'pay_period_sales_unread_conflict',
  'pay_period_not_computed_conflict',
  'pay_period_closed_conflict',
  'penalty_cancel_conflict',
  'bonus_conflict',
  'penalty_conflict',
  'pay_adjustment_conflict',
  'pay_adjustment_below_zero_conflict',
  'bonus_tier_set_conflict',
  'collective_goal_conflict',
  'payout_minimum_conflict',
  'pay_sale_decision_conflict',
  'pay_sale_outcome_conflict',
  'pay_sale_recipient_conflict',
  'pay_sale_signal_conflict',
  'pay_sale_signal_state_conflict',
  'sale_claim_not_found',
  'sale_claim_conflict',
  'sale_claim_shift_conflict',
  'sale_claims_too_many_conflict',
  'sale_claim_answered_conflict',
  'pay_rule_started_invalid',
  'collective_goal_late_invalid',
  'exchange_rate_missing_conflict',
  'commission_rate_missing_conflict',
  'payment_in_future_unprocessable',
  'payment_before_period_unprocessable',
  'payment_amount_unprocessable',
  'payout_blocked_conflict',
  'cursor_invalid',
  'payroll_entries_too_many_unprocessable',
  'payroll_own_forbidden',
  'pay_sale_owner_forbidden',
  'payroll_forbidden',
] as const;
export type PayrollErrorCode = (typeof PAYROLL_ERROR_CODES)[number];

/**
 * What the chatters cost over a week, for the owner's weekly review (ADR 0194 § 2, items 4 and 7): each member's
 * commission on the week's share of his statements, in euro cents. An estimate, always marked so: a statement is a
 * fortnight's, and its commission is shared out by the net of the week's sales (by the week's days for a line of
 * reports, which has no hour of sale); only pay pays. Bonuses, penalties, a manager's team share and carry-overs are
 * left out.
 */
export const WeekCommissionSchema = z.strictObject({
  memberId: TeamMemberIdSchema,
  /** The net of his sales of the week, after the platform's fee, in euro cents. */
  netEurMinor: MinorSchema,
  commissionMinor: MinorSchema,
});
export type WeekCommission = z.infer<typeof WeekCommissionSchema>;

export const WeekCommissionsSchema = z.strictObject({
  members: z.array(WeekCommissionSchema),
  /** A statement of the week still a draft: pay may still change it. */
  drafts: z.boolean(),
  /** Sales without an hour on a statement of the week, left out of the share. */
  undatedSales: z.number().int().min(0),
});
export type WeekCommissions = z.infer<typeof WeekCommissionsSchema>;
