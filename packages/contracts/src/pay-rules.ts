import { z } from 'zod';

import type { Platform } from './enums';
import { AccountPayRulesIdSchema, CreatorIdSchema, PlatformAccountIdSchema } from './ids';
import { CurrencySchema } from './money';
import { PayPeriodSchema, type PayPeriod } from './pay-periods';
import { PlanningAccountSchema } from './scheduling';
import { BasisPointsSchema } from './team';

/**
 * The pay rules of a platform account (EQ-03; the platform settings of EQ-01 and ADR 0023), under `/v1/team/pay-rules`.
 * Set per account rather than per platform, so that an account with a negotiated fee keeps its own.
 */

/**
 * Where pay reads an account's amounts for a period (ADR 0023 § Une seule source de revenus par compte): `declared`,
 * the validated end-of-shift reports; `detected`, the sales the connector records. Never both, so that a sale never
 * counts twice.
 */
export const EARNINGS_SOURCES = ['declared', 'detected'] as const;
export const EarningsSourceSchema = z.enum(EARNINGS_SOURCES);
export type EarningsSource = z.infer<typeof EarningsSourceSchema>;

/**
 * Where a sale's base comes from (ADR 0050 § 8, a calculation per platform): `platform_net`, the net the platform gives
 * once its VAT, commission and payment fees are taken off (Reveal's `netAmount`); `gross_chain`, the chain of ADR 0023
 * (gross, euros, excl. VAT, net of the platform's commission) with the account's `vatBps` and `platformFeeBps`.
 */
export const EARNINGS_BASES = ['platform_net', 'gross_chain'] as const;
export const EarningsBaseSchema = z.enum(EARNINGS_BASES);
export type EarningsBase = z.infer<typeof EarningsBaseSchema>;

/** The platforms whose sales feed gives a net pay can take as it is (ADR 0050 § 8): Reveal alone today. */
const PLATFORM_NET_PLATFORMS: readonly Platform[] = ['reveal'];

/**
 * The base of an account's sales under its rules of a period (ADR 0050 § 8): the platform's net only for a `detected`
 * account of a platform that gives one; the chain of ADR 0023 everywhere else, `declared` accounts included, since the
 * platform then gives no net. Read from the rules in force, so it follows them period by period; a statement freezes
 * it in its inputs with the rules, and a closed period never changes base (ADR 0084 § 2).
 */
export function earningsBaseOf(platform: Platform, source: EarningsSource): EarningsBase {
  return source === 'detected' && PLATFORM_NET_PLATFORMS.includes(platform) ? 'platform_net' : 'gross_chain';
}

/**
 * An account's pay rules from `fromPeriod` on, until its next rules. Added only: never changed nor deleted, and one per
 * account and period at most (a unique constraint). `currency` is the account's: its reports declare in it, and pay
 * converts it to euros (EQ-04). `vatBps` is the VAT pay takes off the gross, then `platformFeeBps` the platform's
 * commission it takes off what is left, both in whole basis points (2000 = 20 %): no float in pay (ADR 0011).
 */
export const AccountPayRulesSchema = z.object({
  id: AccountPayRulesIdSchema,
  platformAccountId: PlatformAccountIdSchema,
  creatorId: CreatorIdSchema,
  fromPeriod: PayPeriodSchema,
  currency: CurrencySchema,
  vatBps: BasisPointsSchema,
  platformFeeBps: BasisPointsSchema,
  earningsSource: EarningsSourceSchema,
  createdAt: z.iso.datetime(),
});
export type AccountPayRules = z.infer<typeof AccountPayRulesSchema>;

/** The rules in force for `period`: those with the latest `fromPeriod` at or before it, or `null` before the first. */
export function payRulesFor<R extends { readonly fromPeriod: PayPeriod }>(
  rules: readonly R[],
  period: PayPeriod,
): R | null {
  let found: R | null = null;
  for (const one of rules) {
    if (one.fromPeriod <= period && (found === null || one.fromPeriod > found.fromPeriod)) found = one;
  }
  return found;
}

/**
 * `GET /v1/team/pay-rules` (owner, active manager): every platform account, with its rules newest first (none while
 * they are not set), and the period running now in the agency's zone. `checkedPeriod` is the fortnight the owner may
 * switch the account to its platform's net from although it has begun (ADR 0084): the one the platform's latest
 * check covers, when that check is clean, a model of the platform is linked to the account, no period is closed from
 * it on and the account has no rules from it yet; `null` otherwise, and always for a manager, who sets no rules.
 */
export const AccountPayRulesListSchema = z.object({
  currentPeriod: PayPeriodSchema,
  accounts: z.array(
    z.object({
      account: PlanningAccountSchema,
      rules: z.array(AccountPayRulesSchema),
      checkedPeriod: PayPeriodSchema.nullable(),
      /**
       * The VAT its platform read on its sales of the last 30 days, in basis points (recette PARC-10): what the screen
       * compares with the rules' `vatBps` to warn the owner. Pay reads the platform's VAT of each report's own fortnight
       * (L01-16), the rules' only where it read none. `null` without sales, and always for a manager.
       */
      observedVatBps: BasisPointsSchema.nullable().default(null),
      /**
       * How many sales its platform read on it in the period running now, in its rules' currency (Charles, 04/12,
       * L01-16): the sample the VAT pay takes for that fortnight rests on, said when it is under `vatMinSales`. `null`
       * without rules for the period, and always for a manager.
       */
      fortnightSales: z.number().int().nonnegative().nullable().default(null),
    }),
  ),
  /** The owner's threshold under which a fortnight's read VAT is said to rest on too few sales (`VatSampleSchema`). */
  vatMinSales: z.number().int().positive().nullable().default(null),
});
export type AccountPayRulesList = z.infer<typeof AccountPayRulesListSchema>;

/**
 * The sample under which the VAT read on a fortnight is said to rest on too few sales (Charles, 04/12, L01-16), an
 * agency setting (`PUT /v1/scheduling/vat-sample`, owner; read in `GET /v1/team/pay-rules`): pay always takes the VAT
 * the platform read, and an account whose fortnight counts fewer sales than `minSales` gets a line in « À faire ».
 * `null`: no line. The owner's own figure, never written in the code.
 */
export const VAT_MIN_SALES_MAX = 10_000;
export const VatSampleSchema = z.strictObject({
  minSales: z.number().int().min(1).max(VAT_MIN_SALES_MAX).nullable(),
});
export type VatSample = z.infer<typeof VatSampleSchema>;

/**
 * `POST /v1/team/pay-rules` (owner only, the database refuses anyone else) → 201 `AccountPayRulesSchema`, or 200 when
 * the same `id` was already recorded with the same values (`pay_rules_conflict` otherwise). `id` is made by the client
 * when the panel opens, so a retry records one rule. Rules start with a period that has not begun, the next one at the
 * earliest, so that a period never changes rules under way; the account's first rules alone may start with the
 * current period, since nothing of that account could be declared before them (`pay_rules_period_invalid`
 * otherwise). `detected` rules may also start with the fortnight the platform's latest clean check covers, begun or
 * over, while no period is closed from it on (ADR 0084; `pay_rules_source_conflict` with `period_closed` when one is):
 * the drafts of each period they touch are computed again at once. A second rule for the same account and period answers `pay_rules_period_conflict` with
 * `details.accountPayRulesId`: the screen has the owner confirm the rules before sending them, and a mistake is put
 * right by the next rules, and in the periods it touched by an adjustment (EQ-04). `detected` answers
 * `pay_rules_source_conflict` (`details.reason`, `PayRulesSourceRefusal`) unless the account can be paid on its
 * platform's net (ADR 0050 § 8): a platform that gives one, a model of it linked to the account, and the platform's
 * latest reliability check clean over that very fortnight (ADR 0084) or one that ends before the rules start (CRM-02,
 * CRM-03). The switch is the owner's own act: nothing switches an account by itself.
 */
export const CreateAccountPayRulesBodySchema = z.object({
  id: AccountPayRulesIdSchema,
  platformAccountId: PlatformAccountIdSchema,
  fromPeriod: PayPeriodSchema,
  currency: CurrencySchema,
  vatBps: BasisPointsSchema,
  platformFeeBps: BasisPointsSchema,
  earningsSource: EarningsSourceSchema,
});
export type CreateAccountPayRulesBody = z.input<typeof CreateAccountPayRulesBodySchema>;

/**
 * Why `detected` is refused (`pay_rules_source_conflict`, `details.reason`; ADR 0050 § 8, CRM-03):
 * - `platform_without_net`: the account's platform gives no net pay can take as it is (Reveal alone today);
 * - `model_unlinked`: no model of the platform is linked to the account, so none of its sales is recorded;
 * - `check_missing`: the platform's sales were never checked against its statistics and export (CRM-02);
 * - `check_not_clean`: the platform's latest check is not a clean match over one whole fortnight;
 * - `check_not_before`: the latest clean check covers neither the period the rules start with nor a fortnight that ends
 *   before it;
 * - `period_closed`: the rules start with the checked fortnight, but a period is closed from it on (ADR 0084 § 2).
 */
export const PAY_RULES_SOURCE_REFUSALS = [
  'platform_without_net',
  'model_unlinked',
  'check_missing',
  'check_not_clean',
  'check_not_before',
  'period_closed',
] as const;
export const PayRulesSourceRefusalSchema = z.enum(PAY_RULES_SOURCE_REFUSALS);
export type PayRulesSourceRefusal = z.infer<typeof PayRulesSourceRefusalSchema>;

/**
 * The error codes of `/v1/team/pay-rules`, for the screen to say them in French (the suffix gives the status, api.md):
 * `platform_account_not_found` 404 ; `pay_rules_conflict` 409, the same `id` with other values ;
 * `pay_rules_period_conflict` 409, this account already has rules from that period (`details.accountPayRulesId`) ;
 * `pay_rules_period_invalid` 400, a period that has begun, other than the current one for the account's first rules ;
 * `pay_rules_source_conflict` 409, `detected` on an account that cannot be paid on its platform's net yet
 * (`details.reason`, `PayRulesSourceRefusal`).
 */
export const PAY_RULES_ERROR_CODES = [
  'platform_account_not_found',
  'pay_rules_conflict',
  'pay_rules_period_conflict',
  'pay_rules_period_invalid',
  'pay_rules_source_conflict',
] as const;
export type PayRulesErrorCode = (typeof PAY_RULES_ERROR_CODES)[number];
