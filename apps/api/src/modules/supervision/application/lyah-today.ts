import type {
  AgentStatus,
  CreatorId,
  LyahOverview,
  LyahPeriod,
  LyahRange,
  LyahToday,
  UserId,
} from '@impera/contracts';

import { creatorAgentStatus } from '../domain/creators-overview';
import type { BudgetReading } from '../domain/dashboard';
import type { CreatorOverviewView, UsdRateView } from '../domain/dashboard-ports';
import {
  lyahHourStarts,
  lyahNightStarts,
  lyahOverview,
  lyahPeriodWindow,
  type LyahOverviewFacts,
  type LyahOverviewReader,
} from '../domain/lyah-overview';
import { lyahRange, type LyahRangeFacts, type LyahRangeReader } from '../domain/lyah-range';
import { lyahNight, lyahToday, type LyahCreatorFacts, type LyahTodayReader } from '../domain/lyah-today';

export interface LyahTodayDeps {
  readonly lyah: LyahTodayReader;
  readonly allCreatorIds: () => Promise<readonly CreatorId[]>;
  readonly usdRate: UsdRateView;
  /** The day's AI spend and cap, every creator together (the gateway's health). */
  readonly budget: () => BudgetReading;
  /** The budget's own rate and midnight: the AI's cost is counted the way the cap counts it. */
  readonly usdPerEur: number;
  readonly agencyTimeZone: string;
  readonly startOfLocalDay: (at: Date, zone: string) => Date;
  readonly now?: () => Date;
}

/** The cap's state as the gateway decides it: reached stops every call, the alert comes before. */
export function budgetStateOf(budget: BudgetReading): 'ok' | 'alert' | 'reached' {
  if (budget.spentEur >= budget.capEur) return 'reached';
  return budget.spentEur >= budget.alertAtEur ? 'alert' : 'ok';
}

/**
 * « Lyah aujourd'hui », the owner's alone (the route checks the role): every creator, one tenant transaction after
 * the other (a read holds one connection of the pool), summed by the domain.
 */
export async function readLyahToday(deps: LyahTodayDeps, userId: UserId): Promise<LyahToday> {
  const now = (deps.now ?? (() => new Date()))();
  const window = lyahNight(now, deps.agencyTimeZone, deps.startOfLocalDay);
  const creators: LyahCreatorFacts[] = [];
  for (const creatorId of await deps.allCreatorIds()) {
    const facts = await deps.lyah.read({ creatorId, userId, from: window.from, to: window.to });
    if (facts !== undefined) creators.push(facts);
  }
  return lyahToday({
    now,
    window,
    creators,
    usdRate: await deps.usdRate.latest(userId),
    usdPerEur: deps.usdPerEur,
    budgetState: budgetStateOf(deps.budget()),
  });
}

/** Lyah › Aperçu, the owner's alone (the route checks the role): every creator in turn, summed by the domain. */
export async function readLyahOverview(
  deps: Omit<LyahTodayDeps, 'lyah'> & {
    readonly overview: LyahOverviewReader;
    /** Her card's facts, for what her agent does now (who answers her fans). */
    readonly agent: CreatorOverviewView;
  },
  userId: UserId,
  period: LyahPeriod,
): Promise<LyahOverview> {
  const now = (deps.now ?? (() => new Date()))();
  const nightStarts = lyahNightStarts(now, period, deps.agencyTimeZone, deps.startOfLocalDay);
  const window = lyahPeriodWindow(nightStarts, period, now);
  const hourStarts = lyahHourStarts(now);
  const creators: (LyahOverviewFacts & {
    readonly creatorId: CreatorId;
    readonly agentStatus: AgentStatus | null;
  })[] = [];
  for (const creatorId of await deps.allCreatorIds()) {
    const facts = await deps.overview.read({
      creatorId,
      userId,
      from: window.from,
      to: window.to,
      nightsFrom: nightStarts[0] ?? window.from,
      timeZone: deps.agencyTimeZone,
      hoursFrom: hourStarts[0] ?? window.from,
    });
    if (facts === undefined) continue;
    const card = await deps.agent.read(creatorId, userId);
    creators.push({ ...facts, creatorId, agentStatus: card === undefined ? null : creatorAgentStatus(card) });
  }
  return lyahOverview({
    now,
    period,
    window,
    nightStarts,
    hourStarts,
    creators,
    usdRate: await deps.usdRate.latest(userId),
    usdPerEur: deps.usdPerEur,
    budgetState: budgetStateOf(deps.budget()),
  });
}

/**
 * Lyah face à l'équipe over a range the caller names (ADR 0194 § 2, item 6), for the owner's weekly review: every
 * creator the reader's scope reads, in turn. The owner-only reading is the caller's.
 */
export async function readLyahRange(
  deps: Pick<LyahTodayDeps, 'allCreatorIds' | 'usdRate' | 'usdPerEur'> & { readonly range: LyahRangeReader },
  userId: UserId,
  window: { readonly from: Date; readonly to: Date },
): Promise<LyahRange | null> {
  const creators: (LyahRangeFacts & { readonly creatorId: CreatorId })[] = [];
  for (const creatorId of await deps.allCreatorIds()) {
    const facts = await deps.range.read({ creatorId, userId, from: window.from, to: window.to });
    // Read by the owner alone, on every creator: anyone else reads nothing (ADR 0194 § 1, Sécurité).
    if (facts === undefined) return null;
    creators.push({ ...facts, creatorId });
  }
  return lyahRange({
    ...window,
    creators,
    usdRate: await deps.usdRate.latest(userId),
    usdPerEur: deps.usdPerEur,
  });
}
