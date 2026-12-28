import {
  responderOf,
  type AgentStatus,
  type ConversationMode,
  type ConversationState,
  type CreatorId,
  type HandoffCause,
  type LyahCreatorLine,
  type LyahHour,
  type LyahNight,
  type LyahOverview,
  type LyahPeriod,
  type LyahSoldHour,
  type UserId,
} from '@impera/contracts';

import { usdToEurMinor, type UsdRate } from './fan-ranking';
import { lyahNight, lyahToday, type LyahCreatorFacts } from './lyah-today';

const HOUR_MS = 3_600_000;

/** Nights in the period, and nights on the chart (Design, 06/12: 14, or 30 on the month). */
const PERIOD_NIGHTS: Readonly<Record<LyahPeriod, number>> = { night: 1, week: 7, month: 30 };
const SPAN: Readonly<Record<LyahPeriod, string>> = {
  night: 'cette nuit',
  week: 'ces 7 nuits',
  month: 'ces 30 nuits',
};
const chartNights = (period: LyahPeriod): number => (period === 'month' ? 30 : 14);

/** What one creator's tenant gives for Lyah › Aperçu; the nights and hours only where something happened. */
export interface LyahOverviewFacts {
  readonly name: string;
  /** Over the period. */
  readonly period: LyahCreatorFacts;
  readonly nights: readonly {
    readonly from: Date;
    readonly salesEurMinor: number;
    readonly salesUsdMinor: number;
    readonly aiCostMicroUsd: number;
    readonly capHit: boolean;
  }[];
  /** Her sales by the hour over the last day, only the hours with one. */
  readonly soldHours: readonly {
    readonly from: Date;
    readonly salesEurMinor: number;
    readonly salesUsdMinor: number;
  }[];
  readonly handoffs: readonly { readonly cause: HandoffCause; readonly count: number }[];
  /** Over the period, by who wrote: the AI or a person. */
  readonly team: {
    readonly ai: LyahSideFacts;
    readonly human: LyahSideFacts;
  };
  readonly hours: readonly {
    readonly from: Date;
    readonly calls: number;
    readonly failed: number;
    readonly fallback: number;
  }[];
  /** The conversations whose fan wrote over the period, grouped by what decides who answers them. */
  readonly talks: readonly LyahTalkFacts[];
}

/** Conversations alike for `responderOf`: their state, mode, whether a person holds them, whether he is hers, muted. */
interface LyahTalkFacts {
  readonly state: ConversationState;
  readonly mode: ConversationMode;
  readonly held: boolean;
  readonly entrusted: boolean;
  readonly ageMuted: boolean;
  readonly count: number;
}

interface LyahSideFacts {
  readonly conversations: number;
  readonly salesEurMinor: number;
  readonly salesUsdMinor: number;
}

export interface LyahOverviewReader {
  /** `undefined` when the reader's team scope does not read her. */
  read(input: {
    readonly creatorId: CreatorId;
    readonly userId: UserId;
    /** The period's window. */
    readonly from: Date;
    readonly to: Date;
    /** The first night of the chart, and the agency's zone that cuts the nights. */
    readonly nightsFrom: Date;
    readonly timeZone: string;
    readonly hoursFrom: Date;
  }): Promise<LyahOverviewFacts | undefined>;
}

/**
 * The starts of the chart's nights, oldest first, the night in progress last: each one the night before the next,
 * read with the same rule as the card (clock changes included).
 */
export function lyahNightStarts(
  now: Date,
  period: LyahPeriod,
  timeZone: string,
  startOfLocalDay: (at: Date, zone: string) => Date,
): readonly Date[] {
  const starts = [lyahNight(now, timeZone, startOfLocalDay).from];
  while (starts.length < chartNights(period)) {
    const next = starts[0];
    if (next === undefined) break;
    starts.unshift(lyahNight(new Date(next.getTime() - 1), timeZone, startOfLocalDay).from);
  }
  return starts;
}

/** The period's window: from the start of its first night to now. */
export function lyahPeriodWindow(
  nightStarts: readonly Date[],
  period: LyahPeriod,
  now: Date,
): { readonly from: Date; readonly to: Date } {
  const first = nightStarts[Math.max(0, nightStarts.length - PERIOD_NIGHTS[period])];
  if (first === undefined) throw new Error('lyah overview: no night');
  return { from: first, to: now };
}

/** The 24 hours that end with the one in progress, oldest first. */
export function lyahHourStarts(now: Date): readonly Date[] {
  const current = Math.floor(now.getTime() / HOUR_MS) * HOUR_MS;
  return Array.from({ length: 24 }, (_, index) => new Date(current - (23 - index) * HOUR_MS));
}

const toEur = (eurMinor: number, usdMinor: number, rate: UsdRate | null): number =>
  eurMinor + (rate === null || usdMinor === 0 ? 0 : usdToEurMinor(usdMinor, rate.rateMicros));
/** Millionths of a dollar to euro cents at the budget's rate, as the card counts it. */
const aiEur = (microUsd: number, usdPerEur: number): number => Math.round(microUsd / 10_000 / usdPerEur);
const ratio = (salesMinor: number, costMinor: number): number | null =>
  costMinor === 0 ? null : Math.round((salesMinor / costMinor) * 10) / 10;

/** Lyah › Aperçu from every creator's facts: the card's verdict over the period, then what the screen draws. */
export function lyahOverview(input: {
  readonly now: Date;
  readonly period: LyahPeriod;
  readonly window: { readonly from: Date; readonly to: Date };
  readonly nightStarts: readonly Date[];
  readonly hourStarts: readonly Date[];
  readonly creators: readonly (LyahOverviewFacts & {
    readonly creatorId: CreatorId;
    /** Her agent's state now; `null` when it could not be read: Lyah is then taken as running. */
    readonly agentStatus: AgentStatus | null;
  })[];
  readonly usdRate: UsdRate | null;
  readonly usdPerEur: number;
  readonly budgetState: 'ok' | 'alert' | 'reached';
}): LyahOverview {
  const { usdRate, usdPerEur } = input;
  const summary = lyahToday({
    now: input.now,
    window: input.window,
    creators: input.creators.map((one) => one.period),
    usdRate,
    usdPerEur,
    budgetState: input.budgetState,
    span: SPAN[input.period],
  });

  const nights = input.nightStarts.map((from): LyahNight => {
    const same = input.creators.flatMap((one) =>
      one.nights.filter((night) => night.from.getTime() === from.getTime()),
    );
    const sum = (pick: (night: (typeof same)[number]) => number): number =>
      same.reduce((total, night) => total + pick(night), 0);
    return {
      from: from.toISOString(),
      salesMinor: toEur(
        sum((night) => night.salesEurMinor),
        sum((night) => night.salesUsdMinor),
        usdRate,
      ),
      aiCostMinor: aiEur(
        sum((night) => night.aiCostMicroUsd),
        usdPerEur,
      ),
      capHit: same.some((night) => night.capHit),
    };
  });

  const nightStart = input.nightStarts.at(-1) ?? input.now;
  const hoursGone = Math.max(1, Math.ceil((input.now.getTime() - nightStart.getTime()) / HOUR_MS));
  const tonight = Array.from({ length: hoursGone }, (_, index): LyahSoldHour => {
    const from = nightStart.getTime() + index * HOUR_MS;
    const same = input.creators.flatMap((one) =>
      one.soldHours.filter((hour) => hour.from.getTime() === from),
    );
    return {
      from: new Date(from).toISOString(),
      salesMinor: toEur(
        same.reduce((total, hour) => total + hour.salesEurMinor, 0),
        same.reduce((total, hour) => total + hour.salesUsdMinor, 0),
        usdRate,
      ),
    };
  });

  const causes = new Map<HandoffCause, number>();
  for (const one of input.creators)
    for (const { cause, count } of one.handoffs) causes.set(cause, (causes.get(cause) ?? 0) + count);
  const handoffs = [...causes]
    .filter(([, count]) => count > 0)
    .map(([cause, count]) => ({ cause, count }))
    .sort((a, b) => b.count - a.count || a.cause.localeCompare(b.cause));

  const creators = input.creators
    .map((one): LyahCreatorLine => {
      const salesMinor = toEur(one.period.salesEurMinor, one.period.salesUsdMinor, usdRate);
      const aiCostMinor = aiEur(one.period.aiCostMicroUsd, usdPerEur);
      return {
        creatorId: one.creatorId,
        name: one.name,
        conversations: one.period.conversations,
        salesMinor,
        aiCostMinor,
        salesPerAiEuro: ratio(salesMinor, aiCostMinor),
        fansWaiting: one.period.fansWaiting,
      };
    })
    .sort((a, b) => b.salesMinor - a.salesMinor || a.name.localeCompare(b.name, 'fr'));

  const side = (pick: (one: LyahOverviewFacts) => LyahSideFacts) => ({
    conversations: input.creators.reduce((total, one) => total + pick(one).conversations, 0),
    salesMinor: toEur(
      input.creators.reduce((total, one) => total + pick(one).salesEurMinor, 0),
      input.creators.reduce((total, one) => total + pick(one).salesUsdMinor, 0),
      usdRate,
    ),
  });

  const health = input.hourStarts.map((from): LyahHour => {
    const same = input.creators.flatMap((one) =>
      one.hours.filter((hour) => hour.from.getTime() === from.getTime()),
    );
    return {
      from: from.toISOString(),
      calls: same.reduce((total, hour) => total + hour.calls, 0),
      failed: same.reduce((total, hour) => total + hour.failed, 0),
      fallback: same.reduce((total, hour) => total + hour.fallback, 0),
    };
  });

  const responders = { lyah: 0, lyah_proposes: 0, chatter: 0, nobody: 0 };
  for (const one of input.creators)
    for (const talk of one.talks) {
      const who = responderOf({
        state: talk.state,
        mode: talk.mode,
        heldBy: talk.held ? 'other' : null,
        ageMuted: talk.ageMuted,
        agentStatus: one.agentStatus,
        entrusted: talk.entrusted,
      });
      responders[who] += talk.count;
    }

  return {
    period: input.period,
    summary,
    nights,
    tonight,
    handoffs,
    creators,
    team: { ai: side((one) => one.team.ai), human: side((one) => one.team.human) },
    health,
    responders,
  };
}
