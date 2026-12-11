import {
  type BandDelay,
  type BenchmarkRatio,
  type BenchmarkSettings,
  type ChatterBenchmarks,
  type Currency,
  localClock,
  type RevenueConcentration,
  type SyncCoverage,
  TIME_BANDS,
  timeBandOf,
  type TimeBand,
} from '@impera/contracts';

/**
 * A chatter's benchmarks over a period, pure (ADR 0170 §§ 41 and 44, method § 10.18-32 and 34). No model, no
 * threshold of the method: the owner's settings come in, the store's facts come in, figures come out.
 */

/**
 * Who wrote a message (ADR 0170 § 40, method § 10.18-35). `chatter` is the chatter whose benchmarks these are; `other`
 * is anyone else who answers by hand or the agent; `platform` (the platform's own welcome and follow-ups) and `mass`
 * (a message sent to many fans) never answer a fan.
 */
type BenchmarkAuthor = 'fan' | 'chatter' | 'other' | 'platform' | 'mass';

export interface BenchmarkMessage {
  readonly at: Date;
  readonly author: BenchmarkAuthor;
  /** A fan's message that came while the chatter was on watch for this creator. */
  readonly onWatch: boolean;
  /** A paid content or a priced step offered in this message. */
  readonly offer: boolean;
}

/** One conversation's messages over the period, in any order. */
export interface BenchmarkConversation {
  readonly messages: readonly BenchmarkMessage[];
}

/** A sale the store gives to the chatter over the period. */
export interface BenchmarkSale {
  /** An opaque key of the fan, the same for all his sales; never his pseudo. */
  readonly fanKey: string;
  readonly netMinor: number;
  readonly currency: Currency;
  /** The fan's first purchase ever on this creator. */
  readonly firstPurchase: boolean;
}

/** A content announced to a fan over the period (the register of lot 5). */
export interface BenchmarkPromise {
  readonly sent: boolean;
}

export interface CoverageFacts {
  readonly conversationsKnown: number;
  readonly conversationsExpected: number;
  readonly salesKnown: number;
  readonly salesExpected: number;
}

export interface BenchmarkFacts {
  readonly conversations: readonly BenchmarkConversation[];
  readonly sales: readonly BenchmarkSale[];
  /** Null until the register of announced contents exists. */
  readonly promises: readonly BenchmarkPromise[] | null;
  readonly coverage: CoverageFacts;
}

function percentOf(count: number, total: number): number | null {
  return total === 0 ? null : Math.round((count * 100) / total);
}

function ratio(count: number, total: number): BenchmarkRatio {
  return { count, total, percent: percentOf(count, total) };
}

/** The coverage is the lower of the two shares; known counts above expected ones are capped. */
export function syncCoverage(facts: CoverageFacts, coverageMinPercent: number): SyncCoverage {
  const conversations = ratio(
    Math.min(facts.conversationsKnown, facts.conversationsExpected),
    facts.conversationsExpected,
  );
  const sales = ratio(Math.min(facts.salesKnown, facts.salesExpected), facts.salesExpected);
  const shares = [conversations.percent, sales.percent].filter((p): p is number => p !== null);
  const percent = shares.length === 0 ? null : Math.min(...shares);
  return { conversations, sales, percent, partial: percent !== null && percent < coverageMinPercent };
}

function sorted(messages: readonly BenchmarkMessage[]): BenchmarkMessage[] {
  return [...messages].sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Whether a message answers the fan: a person or the agent writing to him alone. */
function answers(author: BenchmarkAuthor): boolean {
  return author === 'chatter' || author === 'other';
}

/** Engaged fans of his watch, and those he made at least one offer to. */
export function solicitedShare(
  conversations: readonly BenchmarkConversation[],
  engagedMinFanMessages: number,
): BenchmarkRatio {
  let engaged = 0;
  let solicited = 0;
  for (const { messages } of conversations) {
    const onWatch = messages.filter((m) => m.author === 'fan' && m.onWatch).length;
    if (onWatch < engagedMinFanMessages) continue;
    engaged += 1;
    if (messages.some((m) => m.author === 'chatter' && m.offer)) solicited += 1;
  }
  return ratio(solicited, engaged);
}

/** The middle value; between two, their mean rounded down. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const ordered = [...values].sort((a, b) => a - b);
  const mid = Math.floor(ordered.length / 2);
  const high = ordered[mid];
  if (high === undefined) return null;
  if (ordered.length % 2 === 1) return high;
  const low = ordered[mid - 1] ?? high;
  return Math.floor((low + high) / 2);
}

/**
 * His reply delays, by the band of the fan's message: from the first fan message of his watch left waiting to his
 * next answer. A wait another person or the agent answered is not his; a wait nobody answered is an unanswered end,
 * not a delay.
 */
export function replyDelays(
  conversations: readonly BenchmarkConversation[],
  bandStarts: BenchmarkSettings['bandStarts'],
  timeZone: string,
): BandDelay[] {
  const byBand = new Map<TimeBand, number[]>(TIME_BANDS.map((band) => [band, []]));
  for (const { messages } of conversations) {
    let waitingSince: BenchmarkMessage | null = null;
    for (const message of sorted(messages)) {
      if (message.author === 'fan') {
        if (waitingSince === null && message.onWatch) waitingSince = message;
        continue;
      }
      if (!answers(message.author) || waitingSince === null) continue;
      if (message.author === 'chatter') {
        const hour = Math.floor(localClock(waitingSince.at, timeZone).minute / 60);
        byBand
          .get(timeBandOf(hour, bandStarts))
          ?.push(Math.round((message.at.getTime() - waitingSince.at.getTime()) / 1000));
      }
      waitingSince = null;
    }
  }
  return TIME_BANDS.map((band) => {
    const seconds = byBand.get(band) ?? [];
    return { band, replies: seconds.length, medianSeconds: median(seconds) };
  });
}

/**
 * His conversations (a fan wrote on his watch) that end on a fan's message nobody answered. The platform's own
 * messages and mass messages answer nobody, so they never close a wait.
 */
export function unansweredEnds(conversations: readonly BenchmarkConversation[]): BenchmarkRatio {
  let his = 0;
  let unanswered = 0;
  for (const { messages } of conversations) {
    if (!messages.some((m) => m.author === 'fan' && m.onWatch)) continue;
    his += 1;
    const last = sorted(messages.filter((m) => m.author === 'fan' || answers(m.author))).at(-1);
    if (last?.author === 'fan' && last.onWatch) unanswered += 1;
  }
  return ratio(unanswered, his);
}

/** The share of his revenue made by his biggest payers; null when the sales mix currencies. */
export function revenueConcentration(
  sales: readonly BenchmarkSale[],
  topPayers: number,
  fallback: Currency,
): RevenueConcentration | null {
  const currencies = new Set(sales.map((s) => s.currency));
  if (currencies.size > 1) return null;
  const currency = sales[0]?.currency ?? fallback;
  const byFan = new Map<string, number>();
  for (const sale of sales) byFan.set(sale.fanKey, (byFan.get(sale.fanKey) ?? 0) + sale.netMinor);
  const amounts = [...byFan.values()].sort((a, b) => b - a);
  const totalMinor = amounts.reduce((sum, a) => sum + a, 0);
  const topMinor = amounts.slice(0, topPayers).reduce((sum, a) => sum + a, 0);
  return { currency, totalMinor, topMinor, payers: amounts.length, percent: percentOf(topMinor, totalMinor) };
}

/** Fans whose first purchase ever on the creator he made over the period. */
export function newBuyers(sales: readonly BenchmarkSale[]): number {
  return new Set(sales.filter((s) => s.firstPurchase).map((s) => s.fanKey)).size;
}

/** Contents he announced and never sent. */
export function unsentPromises(promises: readonly BenchmarkPromise[]): BenchmarkRatio {
  return ratio(promises.filter((p) => !p.sent).length, promises.length);
}

/**
 * The benchmarks of one period. A partial period (§ 44) counts no delay and no omission: the solicited fans, the
 * delays, the unanswered ends and the unsent contents are left null.
 */
export function chatterBenchmarks(
  facts: BenchmarkFacts,
  settings: BenchmarkSettings,
  timeZone: string,
  currency: Currency,
): ChatterBenchmarks {
  const coverage = syncCoverage(facts.coverage, settings.coverageMinPercent);
  const counted = !coverage.partial;
  return {
    coverage,
    solicited: counted ? solicitedShare(facts.conversations, settings.engagedMinFanMessages) : null,
    delays: counted ? replyDelays(facts.conversations, settings.bandStarts, timeZone) : null,
    unansweredEnds: counted ? unansweredEnds(facts.conversations) : null,
    concentration: revenueConcentration(facts.sales, settings.topPayers, currency),
    newBuyers: newBuyers(facts.sales),
    unsentPromises: counted && facts.promises !== null ? unsentPromises(facts.promises) : null,
  };
}
