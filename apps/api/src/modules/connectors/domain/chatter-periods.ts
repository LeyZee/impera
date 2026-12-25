import type {
  ChatterWork,
  ChatterWorkChange,
  ChatterWorkPeriod,
  ChatterWorkShare,
  CreatorId,
  Platform,
  PlatformChatterPeriod,
} from '@impera/contracts';

import { addDays, type LinkedAccount } from './daily-stats';

/**
 * « Son travail dans Reveal » (ADR 0092, avenant du 24/12/2026), pure: which periods the hourly reading asks and when,
 * the rows kept of an answer, and the card made of them for the one who reads it.
 */

/** The lengths the card shows; the platform reads 31 days at most in one call. */
const LENGTHS = [7, 30] as const;
type PeriodLength = (typeof LENGTHS)[number];

/** The day Reveal began to measure the reply time (its documentation). */
const REPLIES_MEASURED_FROM = '2026-12-01';

const HOUR_MS = 60 * 60 * 1000;

export interface AskedPeriod {
  readonly days: PeriodLength;
  /** The same length just before. */
  readonly before: boolean;
  readonly from: string;
  readonly to: string;
}

const periodEnding = (days: PeriodLength, before: boolean, to: string): AskedPeriod => {
  const last = before ? addDays(to, -days) : to;
  return { days, before, from: addDays(last, 1 - days), to: last };
};

/** The four periods that end with `to`: whole days only, so that a day under way never looks like a fall. */
export const askedPeriods = (to: string): AskedPeriod[] =>
  LENGTHS.flatMap((days) => [periodEnding(days, false, to), periodEnding(days, true, to)]);

/** How the reading of the periods stands (`sales_feed_cursors`). */
export interface ChatterPeriodsState {
  readonly to: string | null;
  readonly readAt: Date | null;
  readonly complete: boolean;
  readonly failedAt: Date | null;
}

/**
 * The last day to read up to, or `null` when nothing is due: once a day, up to yesterday, and again every hour while
 * the platform has not finished counting, or once the key was verified again (another key may see other creators).
 */
export function chatterPeriodsDue(
  now: Date,
  today: string,
  state: ChatterPeriodsState,
  keyVerifiedAt: Date,
): string | null {
  const to = addDays(today, -1);
  if (state.to !== to || state.readAt === null || state.readAt < keyVerifiedAt) return to;
  return !state.complete && now.getTime() - state.readAt.getTime() > HOUR_MS / 2 ? to : null;
}

interface PeriodCounts {
  readonly fansContacted: number | null;
  readonly fansBuyers: number | null;
  readonly ppvSent: number | null;
  readonly ppvPurchased: number | null;
  readonly messagesSent: number | null;
  readonly scriptMessagesSent: number | null;
}

interface PeriodKey {
  readonly platformChatterId: string;
  readonly days: number;
  readonly before: boolean;
  readonly toDay: string;
}

/** Every creator of the member together, each fan once. */
export interface ChatterPeriodRow extends PeriodKey, PeriodCounts {
  readonly platform: Platform;
  readonly replySeconds: number | null;
  readonly repliesUnder5MinPct: number | null;
  readonly repliesMeasured: number | null;
  readonly creatorIds: readonly string[];
  /** A model linked to no creator of Impera is in it too. */
  readonly outsideAgency: boolean;
}

/** One creator account of the member. */
export interface ChatterAccountPeriodRow extends PeriodKey, PeriodCounts {
  readonly platform: Platform;
  readonly platformAccountId: string;
  readonly creatorId: string;
}

export interface ChatterPeriodRows {
  readonly totals: readonly ChatterPeriodRow[];
  readonly accounts: readonly ChatterAccountPeriodRow[];
  /** Whether the platform had finished counting: the reading is tried again otherwise. */
  readonly complete: boolean;
}

/** The rows of the periods read; `to` is the day the reading ends with, the mark of a same reading. */
export function chatterPeriodRows(
  platform: Platform,
  to: string,
  read: readonly { readonly asked: AskedPeriod; readonly answer: PlatformChatterPeriod }[],
  links: ReadonlyMap<string, LinkedAccount>,
): ChatterPeriodRows {
  const totals: ChatterPeriodRow[] = [];
  const accounts: ChatterAccountPeriodRow[] = [];
  for (const { asked, answer } of read) {
    const key = { platform, days: asked.days, before: asked.before, toDay: to };
    for (const chatter of answer.chatters) {
      const models = answer.byModel.filter((row) => row.platformChatterId === chatter.platformChatterId);
      const linked = models.flatMap((row) => links.get(row.platformModelId) ?? []);
      totals.push({
        ...key,
        ...chatter,
        creatorIds: [...new Set(linked.map((link) => link.creatorId))].sort(),
        outsideAgency: linked.length < models.length,
      });
    }
    for (const { platformModelId, ...counts } of answer.byModel) {
      const link = links.get(platformModelId);
      if (link !== undefined)
        accounts.push({
          ...key,
          ...counts,
          platformAccountId: link.platformAccountId,
          creatorId: link.creatorId,
        });
    }
  }
  const complete = totals.every((row) => row.fansContacted !== null && row.ppvSent !== null);
  return { totals, accounts, complete };
}

/** Who reads the card, as far as the figures change with it. */
export interface ChatterWorkReader {
  /** The member himself: his number of messages is not shown to him (ADR 0104 § 11). */
  readonly self: boolean;
  /** The owner's minimum under which nothing is compared; `null` until he sets it. */
  readonly minCount: number | null;
}

/** `null` as soon as one part is: a sum of what is not all counted would look complete. */
const sumOf = (values: readonly (number | null)[]): number | null =>
  values.reduce<number | null>((sum, value) => (sum === null || value === null ? null : sum + value), 0);

function summed(rows: readonly PeriodCounts[]): PeriodCounts {
  const of = (pick: (row: PeriodCounts) => number | null) => sumOf(rows.map(pick));
  return {
    fansContacted: of((row) => row.fansContacted),
    fansBuyers: of((row) => row.fansBuyers),
    ppvSent: of((row) => row.ppvSent),
    ppvPurchased: of((row) => row.ppvPurchased),
    messagesSent: of((row) => row.messagesSent),
    scriptMessagesSent: of((row) => row.scriptMessagesSent),
  };
}

const shareOf = (part: number | null, whole: number | null): ChatterWorkShare =>
  part === null || whole === null ? null : { part, whole };
const buyersOf = (row: PeriodCounts): ChatterWorkShare => shareOf(row.fansBuyers, row.fansContacted);
const ppvOf = (row: PeriodCounts): ChatterWorkShare => shareOf(row.ppvPurchased, row.ppvSent);

/** The percent the card writes, so that the change is the difference of the two figures read. */
const percentOf = (share: { readonly part: number; readonly whole: number }): number =>
  Math.round((share.part / share.whole) * 100);

function shareChange(
  now: ChatterWorkShare,
  before: ChatterWorkShare,
  minCount: number | null,
): ChatterWorkChange {
  if (minCount === null || now === null || before === null || before.whole === 0 || now.whole === 0)
    return { kind: 'none' };
  if (now.whole < minCount || before.whole < minCount) return { kind: 'few' };
  const was = percentOf(before);
  return { kind: 'change', by: percentOf(now) - was, before: was };
}

function replyOf(
  period: AskedPeriod,
  now: ChatterPeriodRow,
  before: ChatterPeriodRow | undefined,
  minCount: number | null,
): ChatterWorkPeriod['reply'] {
  if (now.replySeconds === null) return { kind: now.repliesMeasured === 0 ? 'none' : 'not_yet' };
  const wholeBefore = addDays(period.from, -period.days) >= REPLIES_MEASURED_FROM;
  const comparable = minCount !== null && wholeBefore && before !== undefined && before.replySeconds !== null;
  const change: ChatterWorkChange = !comparable
    ? { kind: 'none' }
    : (now.repliesMeasured ?? 0) < minCount || (before.repliesMeasured ?? 0) < minCount
      ? { kind: 'few' }
      : { kind: 'change', by: now.replySeconds - before.replySeconds, before: before.replySeconds };
  return {
    kind: 'measured',
    seconds: now.replySeconds,
    under5MinPct: now.repliesUnder5MinPct,
    since: period.from < REPLIES_MEASURED_FROM ? REPLIES_MEASURED_FROM : null,
    change,
  };
}

/** What the reader's session let him read of one linked member. */
export interface ChatterPeriodsRead {
  readonly totals: readonly ChatterPeriodRow[];
  readonly accounts: readonly (Omit<ChatterAccountPeriodRow, 'creatorId'> & {
    readonly creatorId: CreatorId;
  })[];
  /** Whether the member worked where the reader does not follow: the total is then kept from him. */
  readonly partial: boolean;
}

/**
 * The card (§ 4). The total of the platform counts a fan once whatever the creators; a manager who does not follow them
 * all reads the sum of his own instead, and no reply time, which the platform gives for all of them only.
 */
export function chatterWork(
  state: ChatterPeriodsState,
  today: string,
  read: ChatterPeriodsRead,
  reader: ChatterWorkReader,
): ChatterWork {
  const { to, readAt } = state;
  if (to === null || readAt === null) return { state: 'waiting', failing: state.failedAt !== null };
  // A key that no longer works reads nothing and fails nothing: a day missed says it as well.
  const failing = (state.failedAt !== null && state.failedAt > readAt) || to < addDays(today, -2);
  const periods = LENGTHS.map((days): ChatterWorkPeriod => {
    const period = periodEnding(days, false, to);
    const pick = <Row extends PeriodKey>(rows: readonly Row[], before: boolean): Row[] =>
      rows.filter((row) => row.days === days && row.before === before && row.toDay === to);
    const accounts = pick(read.accounts, false);
    const [total] = pick(read.totals, false);
    const [totalBefore] = pick(read.totals, true);
    // No row of a period the reader reads whole: the member did nothing in it.
    const now: PeriodCounts = read.partial ? summed(accounts) : (total ?? summed([]));
    const before: PeriodCounts = read.partial
      ? summed(pick(read.accounts, true))
      : (totalBefore ?? summed([]));
    const buyers = buyersOf(now);
    const ppv = ppvOf(now);
    const buyersChange = shareChange(buyers, buyersOf(before), reader.minCount);
    const ppvChange = shareChange(ppv, ppvOf(before), reader.minCount);
    return {
      days,
      from: period.from,
      to: period.to,
      buyers,
      buyersChange,
      buyersBefore: buyersChange.kind === 'none' ? null : buyersOf(before),
      ppv,
      ppvChange,
      ppvBefore: ppvChange.kind === 'none' ? null : ppvOf(before),
      reply: read.partial
        ? { kind: 'hidden' }
        : total === undefined
          ? { kind: 'none' }
          : replyOf(period, total, totalBefore, reader.minCount),
      messages: reader.self ? null : { sent: now.messagesSent, fromScripts: now.scriptMessagesSent },
      creators: accounts.map((row) => ({
        creatorId: row.creatorId,
        buyers: buyersOf(row),
        ppv: ppvOf(row),
      })),
    };
  });
  return { state: 'read', readAt: readAt.toISOString(), failing, periods };
}

/** What the card needs of one member, read as the one who asks (`withMember`); `null` when he is out of reach. */
interface ChatterWorkSource {
  readonly self: boolean;
  /** `null` when no account of the platform is linked to him. */
  readonly linked: {
    readonly state: ChatterPeriodsState;
    readonly read: ChatterPeriodsRead;
    readonly minCount: number | null;
  } | null;
}
export interface ChatterWorkStore {
  /** `memberId` `null`: the one who asks. */
  source(userId: string, memberId: string | null, platform: Platform): Promise<ChatterWorkSource | null>;
}
