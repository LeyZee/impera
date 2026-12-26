import {
  PayoutBlockReasonSchema,
  ApiErrorSchema,
  BonusSchema,
  BonusTierSetSchema,
  CollectiveGoalSchema,
  CommissionStatementSchema,
  ExchangeRatesSchema,
  HeldSalesSchema,
  MyFiguresSchema,
  SaleGiftCountsSchema,
  SaleProofSchema,
  SalesToGiveSchema,
  MySalesSchema,
  PayAdjustmentSchema,
  PayPeriodPageSchema,
  PAYROLL_ERROR_CODES,
  PayrollEntriesSchema,
  PayrollPeriodSchema,
  PayrollSettingsSchema,
  PayoutMinimumSchema,
  PaySaleDecisionSchema,
  PaySaleSignalSchema,
  PenaltySchema,
  MySaleClaimsSchema,
  PendingSaleClaimsSchema,
  REAUTHENTICATION_ERROR_CODE,
  SaleClaimSchema,
  type AnswerSaleClaimBody,
  type CreateSaleClaimBody,
  type MySaleClaims,
  type PendingSaleClaims,
  type SaleClaim,
  type Bonus,
  type BonusTierSet,
  type CollectiveGoal,
  type CommissionStatement,
  type CreateBonusBody,
  type CreateBonusTierSetBody,
  type CreateCollectiveGoalBody,
  type CreatePayAdjustmentBody,
  type CreatePayoutMinimumBody,
  type CreatePaySaleDecisionBody,
  type CreatePaySaleSignalBody,
  type CreatePenaltyBody,
  type ExchangeRates,
  type HeldSale,
  type HeldSales,
  type MyFigures,
  type SaleGiftCounts,
  type SaleProof,
  type SalesToGive,
  type MySales,
  type PayAdjustment,
  type PayCommissionStatementBody,
  type PayPeriod,
  type PayPeriodPage,
  type PayrollEntries,
  type PayrollErrorCode,
  type PayrollPeriod,
  type PayrollSettings,
  type PayoutMinimum,
  type PaySaleDecision,
  type PaySaleSignal,
  type Penalty,
  type UpdatePayrollSettingsBody,
} from '@impera/contracts';
import {
  useInfiniteQuery,
  useQueries,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type UseInfiniteQueryResult,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useCallback } from 'react';
import { z } from 'zod';

/**
 * `/v1/payroll` as Paie and Commissions read and write it (EQ-05). Every answer is parsed with the contract; the server
 * decides who reads and writes what (`withMember`), the screens only say it.
 */

const JSON_HEADERS = { 'content-type': 'application/json' };

/** A page cursor the list of periods did not give (`cursor_invalid`): the list reads again from its start. */
export class PeriodCursorInvalid extends Error {}

async function read<T>(url: string, parse: (body: unknown) => T): Promise<T> {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) {
    if (response.status === 400 && (await codeOf(response)) === 'cursor_invalid')
      throw new PeriodCursorInvalid(url);
    throw new Error(`GET ${url}: ${String(response.status)}`);
  }
  return parse(await response.json());
}

const codeOf = async (response: Response): Promise<string | null> => {
  const parsed = ApiErrorSchema.safeParse(await response.json().catch(() => null));
  return parsed.success ? parsed.data.error.code : null;
};

export const PAYROLL_KEY = ['payroll'] as const;

/**
 * A read of pay tries once more, not three times: a server that does not answer is said within a second or two, never
 * behind a skeleton that looks like loading.
 */
const READ_RETRY = 1;
const READ_RETRY_DELAY_MS = 400;
const periodKey = (period: PayPeriod) => [...PAYROLL_KEY, 'period', period] as const;

const readPeriod = (period: PayPeriod): Promise<PayrollPeriod> =>
  read(`/v1/payroll/periods/${period}`, (body) => PayrollPeriodSchema.parse(body));

/** A period as its reader may see it: its statements, closing, tiers, goal and minimum. */
export function usePayPeriod(period: PayPeriod | null): UseQueryResult<PayrollPeriod> {
  return useQuery({
    queryKey: [...PAYROLL_KEY, 'period', period],
    queryFn: () => (period === null ? Promise.reject(new Error('No period')) : readPeriod(period)),
    enabled: period !== null,
    // A recalculation lands without a write here (a report validated, the hourly run): read again every minute.
    refetchInterval: 60_000,
    placeholderData: (before) => before,
    retry: READ_RETRY,
    retryDelay: READ_RETRY_DELAY_MS,
  });
}

/** Several periods at once, from the same cache as `usePayPeriod`: those that say where a member's next entry goes. */
export function usePayPeriodReads(
  periods: readonly PayPeriod[],
): (period: PayPeriod) => PayrollPeriod | undefined {
  const reads = useQueries({
    queries: periods.map((period) => ({
      queryKey: periodKey(period),
      queryFn: () => readPeriod(period),
      refetchInterval: 60_000,
      retry: READ_RETRY,
      retryDelay: READ_RETRY_DELAY_MS,
    })),
  });
  return (period) => reads[periods.indexOf(period)]?.data;
}

/**
 * The sales a period holds or a decision settles (CRM-03 lot b4b), for the owner and an active manager; a closed period
 * has none, what its closing left shows in the team's first open period.
 */
export function useHeldSales(period: PayPeriod | null, enabled: boolean): UseQueryResult<HeldSales> {
  return useQuery({
    queryKey: [...PAYROLL_KEY, 'held-sales', period],
    queryFn: () =>
      period === null
        ? Promise.reject(new Error('No period'))
        : read(`/v1/payroll/periods/${period}/held-sales`, (body) => HeldSalesSchema.parse(body)),
    enabled: enabled && period !== null,
    // A sale read, a chatter linked or a shift added lands without a write here: read again every minute.
    refetchInterval: 60_000,
    retry: READ_RETRY,
    retryDelay: READ_RETRY_DELAY_MS,
  });
}

/**
 * The sales of `day` the reader may give (ADR 0101 §§ 1, 2): a member's or the agent's, on which someone else they may
 * name was on shift. Read only once a day is chosen, and again every minute like the held sales.
 */
export function useSalesToGive(
  period: PayPeriod | null,
  day: string | null,
  enabled: boolean,
): UseQueryResult<SalesToGive> {
  return useQuery({
    queryKey: [...PAYROLL_KEY, 'sales-to-give', period, day],
    queryFn: () =>
      period === null || day === null
        ? Promise.reject(new Error('No period or day'))
        : read(`/v1/payroll/periods/${period}/sales-to-give?day=${day}`, (body) =>
            SalesToGiveSchema.parse(body),
          ),
    enabled: enabled && period !== null && day !== null,
    refetchInterval: 60_000,
    retry: READ_RETRY,
    retryDelay: READ_RETRY_DELAY_MS,
  });
}

/** What the conversation says of a sale (ADR 0101 §§ 31 to 35), read when its sheet opens and never on its own again. */
export function useSaleProof(
  period: PayPeriod,
  sale: Pick<HeldSale, 'platform' | 'platformSaleId'>,
): UseQueryResult<SaleProof> {
  const { platform, platformSaleId } = sale;
  return useQuery({
    queryKey: [...PAYROLL_KEY, 'sale-proof', period, platform, platformSaleId],
    queryFn: () =>
      read(
        `/v1/payroll/periods/${period}/sale-proof?${new URLSearchParams({ platform, platformSaleId }).toString()}`,
        (body) => SaleProofSchema.parse(body),
      ),
    retry: READ_RETRY,
    retryDelay: READ_RETRY_DELAY_MS,
  });
}

/** How many sales each validator gave in the month of `period` (ADR 0101 § 17): the owner's read alone. */
export function useSaleGifts(period: PayPeriod | null, enabled: boolean): UseQueryResult<SaleGiftCounts> {
  return useQuery({
    queryKey: [...PAYROLL_KEY, 'sale-gifts', period],
    queryFn: () =>
      period === null
        ? Promise.reject(new Error('No period'))
        : read(`/v1/payroll/periods/${period}/sale-gifts`, (body) => SaleGiftCountsSchema.parse(body)),
    enabled: enabled && period !== null,
    retry: READ_RETRY,
    retryDelay: READ_RETRY_DELAY_MS,
  });
}

/** The first page of a list: no cursor. */
const FIRST_PAGE: string | null = null;

/**
 * The member's own figures (CHF-01, ADR 0104 § A): the fortnight under way day by day, the one before, when they sell
 * and their records. Read again every minute, as the period: a sale read by the hourly run lands without a write here.
 */
export function useMyFigures(): UseQueryResult<MyFigures> {
  return useQuery({
    queryKey: [...PAYROLL_KEY, 'my-figures'],
    queryFn: () => read('/v1/payroll/my-figures', (body) => MyFiguresSchema.parse(body)),
    refetchInterval: 60_000,
    placeholderData: (before) => before,
    retry: READ_RETRY,
    retryDelay: READ_RETRY_DELAY_MS,
  });
}

/**
 * The member's own lines of a period (CRM-03 lot b4c): their statement's, and those they signalled that left it, the
 * most recent first, a page at a time; every page carries the period's days whole.
 */
export function useMySales(period: PayPeriod | null): UseInfiniteQueryResult<InfiniteData<MySales>> {
  return useInfiniteQuery({
    queryKey: [...PAYROLL_KEY, 'my-sales', period],
    queryFn: ({ pageParam }) =>
      period === null
        ? Promise.reject(new Error('No period'))
        : read(
            pageParam === null
              ? `/v1/payroll/my-sales?period=${period}`
              : `/v1/payroll/my-sales?period=${period}&cursor=${pageParam}`,
            (body) => MySalesSchema.parse(body),
          ),
    enabled: period !== null,
    initialPageParam: FIRST_PAGE,
    getNextPageParam: (last) => last.nextCursor,
    // A recalculation lands without a write here (a sale read, a decision): read again every minute.
    refetchInterval: 60_000,
    retry: (count, error) => !(error instanceof PeriodCursorInvalid) && count < READ_RETRY,
    retryDelay: READ_RETRY_DELAY_MS,
  });
}

/** The periods the reader has statements in, the most recent first, a page at a time. */
export function usePayPeriods(): UseInfiniteQueryResult<InfiniteData<PayPeriodPage>> {
  return useInfiniteQuery({
    queryKey: [...PAYROLL_KEY, 'periods'],
    queryFn: ({ pageParam }) =>
      read(pageParam === null ? '/v1/payroll/periods' : `/v1/payroll/periods?cursor=${pageParam}`, (body) =>
        PayPeriodPageSchema.parse(body),
      ),
    initialPageParam: FIRST_PAGE,
    getNextPageParam: (last) => last.nextCursor,
    retry: (count, error) => !(error instanceof PeriodCursorInvalid) && count < READ_RETRY,
    retryDelay: READ_RETRY_DELAY_MS,
  });
}

/** A period's bonuses, penalties and adjustments, cancelled ones included. */
export function usePayEntries(period: PayPeriod | null): UseQueryResult<PayrollEntries> {
  return useQuery({
    queryKey: [...PAYROLL_KEY, 'entries', period],
    queryFn: () =>
      read(`/v1/payroll/entries?period=${period ?? ''}`, (body) => PayrollEntriesSchema.parse(body)),
    enabled: period !== null,
    placeholderData: (before) => before,
    retry: READ_RETRY,
    retryDelay: READ_RETRY_DELAY_MS,
  });
}

export function usePayrollSettings(): UseQueryResult<PayrollSettings> {
  return useQuery({
    queryKey: [...PAYROLL_KEY, 'settings'],
    queryFn: () => read('/v1/payroll/settings', (body) => PayrollSettingsSchema.parse(body)),
    staleTime: 5 * 60_000,
    retry: READ_RETRY,
    retryDelay: READ_RETRY_DELAY_MS,
  });
}

/** The latest rate the job read: the agency's, for the notice of a missing rate. */
export function useExchangeRates(enabled: boolean): UseQueryResult<ExchangeRates> {
  return useQuery({
    queryKey: [...PAYROLL_KEY, 'exchange-rates'],
    queryFn: () => read('/v1/payroll/exchange-rates', (body) => ExchangeRatesSchema.parse(body)),
    enabled,
    staleTime: 10 * 60_000,
    retry: READ_RETRY,
    retryDelay: READ_RETRY_DELAY_MS,
  });
}

/** Besides pay's own: a role guard, and a body the server refuses that the screen let through. */
export type PayRefusalCode = PayrollErrorCode | 'role_forbidden' | 'request_invalid';

/**
 * What some refusals say more: a count of reports, a period, a member, an amount, a day; for a transfer that waits for
 * a tax residence certificate, why and the year it must cover (ADR 0041); for an adjustment refused to a member who
 * left, the total it would have left (ADR 0072 § 5).
 */
const DetailsSchema = z
  .object({
    count: z.number().int(),
    period: z.string(),
    memberId: z.string(),
    statementId: z.string(),
    payableMinor: z.number().int(),
    totalMinor: z.number().int(),
    today: z.string(),
    currency: z.string(),
    reason: PayoutBlockReasonSchema,
    year: z.string().nullable(),
  })
  .partial();
export type PayRefusalDetails = z.infer<typeof DetailsSchema>;

/** A refusal the screen words, or a server that does not answer. */
export type PayRefusal =
  | { readonly kind: 'refused'; readonly code: PayRefusalCode; readonly details: PayRefusalDetails }
  /** 403 `reauthentication_forbidden` (EQ-15): the password and the code are asked again, then the write runs again. */
  | { readonly kind: 'reauth' }
  | { readonly kind: 'failed' };

export type PayOutcome<T> = { readonly kind: 'ok'; readonly value: T } | PayRefusal;

const KNOWN: ReadonlySet<string> = new Set<string>([
  ...PAYROLL_ERROR_CODES,
  'role_forbidden',
  'request_invalid',
]);
const isKnown = (code: string): code is PayRefusalCode => KNOWN.has(code);

async function refusalOf(response: Response): Promise<PayRefusal> {
  const parsed = ApiErrorSchema.safeParse(await response.json().catch(() => null));
  if (parsed.success && parsed.data.error.code === REAUTHENTICATION_ERROR_CODE) return { kind: 'reauth' };
  if (!parsed.success || !isKnown(parsed.data.error.code)) return { kind: 'failed' };
  const details = DetailsSchema.safeParse(parsed.data.error.details);
  return { kind: 'refused', code: parsed.data.error.code, details: details.success ? details.data : {} };
}

async function send<T>(
  method: 'POST' | 'PUT',
  url: string,
  body: unknown,
  parse: (json: unknown) => T,
): Promise<PayOutcome<T>> {
  try {
    const response = await fetch(url, {
      method,
      credentials: 'include',
      headers: JSON_HEADERS,
      // A held validation is sent as the page goes away too (Hold.tsx): the request outlives it.
      keepalive: true,
      body: JSON.stringify(body),
    });
    if (!response.ok) return await refusalOf(response);
    return { kind: 'ok', value: parse(await response.json()) };
  } catch {
    return { kind: 'failed' };
  }
}

const statement = (json: unknown): CommissionStatement => CommissionStatementSchema.parse(json);

/** A statement validated on the revision the reader saw; the first of a period closes it for the team. */
export const validateStatement = (id: string, revision: number): Promise<PayOutcome<CommissionStatement>> =>
  send('POST', `/v1/payroll/statements/${id}/validate`, { revision }, statement);

/** A validated statement marked paid (owner): the day, the method, the reference, the amount sent. */
export const payStatement = (
  id: string,
  body: PayCommissionStatementBody,
): Promise<PayOutcome<CommissionStatement>> =>
  send('POST', `/v1/payroll/statements/${id}/pay`, body, statement);

export const addBonus = (body: CreateBonusBody): Promise<PayOutcome<Bonus>> =>
  send('POST', '/v1/payroll/bonuses', body, (json) => BonusSchema.parse(json));

export const cancelBonus = (id: string): Promise<PayOutcome<Bonus>> =>
  send('POST', `/v1/payroll/bonuses/${id}/cancel`, {}, (json) => BonusSchema.parse(json));

export const addPenalty = (body: CreatePenaltyBody): Promise<PayOutcome<Penalty>> =>
  send('POST', '/v1/payroll/penalties', body, (json) => PenaltySchema.parse(json));

export const cancelPenalty = (id: string): Promise<PayOutcome<Penalty>> =>
  send('POST', `/v1/payroll/penalties/${id}/cancel`, {}, (json) => PenaltySchema.parse(json));

export const addAdjustment = (body: CreatePayAdjustmentBody): Promise<PayOutcome<PayAdjustment>> =>
  send('POST', '/v1/payroll/adjustments', body, (json) => PayAdjustmentSchema.parse(json));

export const addBonusTiers = (body: CreateBonusTierSetBody): Promise<PayOutcome<BonusTierSet>> =>
  send('POST', '/v1/payroll/bonus-tiers', body, (json) => BonusTierSetSchema.parse(json));

export const addCollectiveGoal = (body: CreateCollectiveGoalBody): Promise<PayOutcome<CollectiveGoal>> =>
  send('POST', '/v1/payroll/collective-goals', body, (json) => CollectiveGoalSchema.parse(json));

/** PAIE-32: the payout delay announced to the team, `null` for none. */
export const setPayrollSettings = (body: UpdatePayrollSettingsBody): Promise<PayOutcome<PayrollSettings>> =>
  send('PUT', '/v1/payroll/settings', body, (json) => PayrollSettingsSchema.parse(json));

/** PAIE-22: a payout minimum from a period that has not begun; the same `id` sent twice is one. */
export const addPayoutMinimum = (body: CreatePayoutMinimumBody): Promise<PayOutcome<PayoutMinimum>> =>
  send('POST', '/v1/payroll/payout-minimums', body, (json) => PayoutMinimumSchema.parse(json));

/** The validator's decision on a sale (CRM-03 lot b4b): count, exclude, or withdraw; the same `id` sent twice is one. */
export const decideSale = (body: CreatePaySaleDecisionBody): Promise<PayOutcome<PaySaleDecision>> =>
  send('POST', '/v1/payroll/sale-decisions', body, (json) => PaySaleDecisionSchema.parse(json));

/** A member's signal on a line of their own statement (CRM-03 lot b4c), or its withdrawal; the same `id` sent twice is one. */
export const signalSale = (body: CreatePaySaleSignalBody): Promise<PayOutcome<PaySaleSignal>> =>
  send('POST', '/v1/payroll/sale-signals', body, (json) => PaySaleSignalSchema.parse(json));

/**
 * « J'ai été décisif sur une vente » (ADR 0101 §§ 18 to 22), the member's side: his claims, the newest first, and his
 * ended shifts of the last 15 days that may still take one.
 */
export function useMySaleClaims(enabled: boolean): UseQueryResult<MySaleClaims> {
  return useQuery({
    queryKey: [...PAYROLL_KEY, 'sale-claims', 'mine'],
    queryFn: () => read('/v1/payroll/sale-claims/mine', (body) => MySaleClaimsSchema.parse(body)),
    enabled,
    retry: READ_RETRY,
    retryDelay: READ_RETRY_DELAY_MS,
  });
}

/** The claims no one answered yet, the oldest first, for the owner and an active manager (ADR 0101 § 19). */
export function usePendingSaleClaims(enabled: boolean): UseQueryResult<PendingSaleClaims> {
  return useQuery({
    queryKey: [...PAYROLL_KEY, 'sale-claims', 'pending'],
    queryFn: () => read('/v1/payroll/sale-claims', (body) => PendingSaleClaimsSchema.parse(body)),
    enabled,
    // A claim arrives without a write here: read again every minute, like the held sales.
    refetchInterval: 60_000,
    retry: READ_RETRY,
    retryDelay: READ_RETRY_DELAY_MS,
  });
}

const saleClaim = (json: unknown): SaleClaim => SaleClaimSchema.parse(json);

/** A member's claim on one of his ended shifts; the same `id` sent twice is one. */
export const createSaleClaim = (body: CreateSaleClaimBody): Promise<PayOutcome<SaleClaim>> =>
  send('POST', '/v1/payroll/sale-claims', body, saleClaim);

/** A claim settled or not retained by a validator, or withdrawn by its member; the same answer twice is one. */
export const answerSaleClaim = (id: string, body: AnswerSaleClaimBody): Promise<PayOutcome<SaleClaim>> =>
  send('POST', `/v1/payroll/sale-claims/${id}/answer`, body, saleClaim);

/** After a write, and after a refusal that says the period changed: everything pay shows reads again. */
export function useRefreshPayroll(): () => Promise<void> {
  const client = useQueryClient();
  return useCallback(() => client.invalidateQueries({ queryKey: PAYROLL_KEY }), [client]);
}

/** One period read again, after a refusal that says its statement changed. */
export function useRefreshPayPeriod(): (period: PayPeriod) => Promise<void> {
  const client = useQueryClient();
  return useCallback((period) => client.invalidateQueries({ queryKey: periodKey(period) }), [client]);
}

/**
 * A period as the server has it now, to judge a refusal by: from the cache when `useRefreshPayroll` just read it again,
 * read otherwise (an invalidated or missing period always is); `null` when the server does not answer.
 */
export function useLatestPayPeriod(): (period: PayPeriod) => Promise<PayrollPeriod | null> {
  const client = useQueryClient();
  return useCallback(
    (period) =>
      client
        .query({ queryKey: periodKey(period), queryFn: () => readPeriod(period), staleTime: Infinity })
        .catch(() => null),
    [client],
  );
}
