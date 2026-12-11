import {
  calendarDayAt,
  type AgencySteering,
  type CreatorId,
  type OwnerWeekSales,
  type WeekBuyers,
  type WeekObjective,
} from '@impera/contracts';

import {
  agencySteering,
  steeringRange,
  type AgencySteeringReader,
  type SteeringCreatorRead,
} from '../domain/agency-steering';
import type { UsdRateView } from '../domain/dashboard-ports';
import { weekBuyers, weekRange } from '../domain/week-buyers';
import { monthsOfWeek, weekObjective } from '../domain/week-objective';

import { readAgencyInsights, type AgencyReader, type AgencyReadsDeps } from './agency-reads';

export interface AgencySteeringDeps {
  readonly steering: AgencySteeringReader;
  readonly usdRate: UsdRateView;
  readonly allCreatorIds: () => Promise<readonly CreatorId[]>;
  readonly agencyTimeZone: string;
  readonly now?: () => Date;
}

export type SteeringAnswer =
  | { readonly kind: 'creator_out_of_scope' }
  | { readonly kind: 'team_out_of_scope' }
  | { readonly kind: 'read'; readonly steering: AgencySteering };

/** The hour of `at` in `timeZone`, its minutes as a fraction. */
function hourAt(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const get = (type: string): number => Number(parts.find((part) => part.type === type)?.value ?? '0');
  return get('hour') + get('minute') / 60;
}

/**
 * The agency's steering as a person reads it: the same rule as the agency's figures (ADR 0078 § 1, ADR 0043 § 7),
 * the owner and an active manager only, a manager on the creators of his list.
 */
export async function readAgencySteering(
  deps: AgencySteeringDeps,
  reader: AgencyReader,
  creatorId?: CreatorId,
): Promise<SteeringAnswer> {
  if (reader.role !== 'owner' && reader.role !== 'operator') return { kind: 'team_out_of_scope' };
  const owner = reader.role === 'owner';
  const every = await deps.allCreatorIds();
  let chosen: readonly CreatorId[];
  if (creatorId !== undefined) {
    if (!owner && !reader.creatorIds.includes(creatorId)) return { kind: 'creator_out_of_scope' };
    chosen = [creatorId];
  } else {
    chosen = owner ? every : every.filter((id) => reader.creatorIds.includes(id));
  }
  const now = (deps.now ?? (() => new Date()))();
  const range = steeringRange(calendarDayAt(now, deps.agencyTimeZone));
  const reads: SteeringCreatorRead[] = [];
  let outOfScope = 0;
  for (const id of chosen) {
    const answer = await deps.steering.read(id, reader.userId, range);
    if (answer.kind === 'out_of_scope') outOfScope += 1;
    if (answer.kind === 'read') reads.push(answer.read);
  }
  if (!owner && (chosen.length === 0 || outOfScope === chosen.length)) return { kind: 'team_out_of_scope' };
  const rate = await deps.usdRate.latest(reader.userId);
  return {
    kind: 'read',
    steering: agencySteering({
      creators: reads,
      range,
      rate,
      timeZone: deps.agencyTimeZone,
      nowHour: hourAt(now, deps.agencyTimeZone),
    }),
  };
}

/**
 * The week's buyers by basket band (ADR 0194 § 2, item 5), for the owner's weekly review: the owner alone reads them,
 * on every creator, `null` for anyone else. `bounds` is his setting.
 */
export async function readWeekBuyers(
  deps: Omit<AgencySteeringDeps, 'agencyTimeZone' | 'now'>,
  reader: AgencyReader,
  monday: string,
  bounds: readonly number[],
): Promise<WeekBuyers | null> {
  if (reader.role !== 'owner') return null;
  const range = weekRange(monday);
  const reads: SteeringCreatorRead[] = [];
  for (const id of await deps.allCreatorIds()) {
    const answer = await deps.steering.read(id, reader.userId, range);
    if (answer.kind === 'read') reads.push(answer.read);
  }
  return weekBuyers(reads, range, await deps.usdRate.latest(reader.userId), bounds);
}

/**
 * The objective of the week from `monday` (ADR 0194 § 2, item 1), for the owner's weekly review: the owner alone,
 * `null` for anyone else. Each month the week touches is read once by the steering's reader, its objectives summed.
 */
export async function readWeekObjective(
  deps: Omit<AgencySteeringDeps, 'agencyTimeZone' | 'now' | 'usdRate'>,
  reader: AgencyReader,
  monday: string,
): Promise<WeekObjective | null> {
  if (reader.role !== 'owner') return null;
  const creatorIds = await deps.allCreatorIds();
  const byMonth = new Map<string, number | null>();
  for (const monthFrom of monthsOfWeek(monday)) {
    // The steering's read of the week, its month moved to the one wanted: only `objectiveMinor` is taken.
    const range = { ...weekRange(monday), monthFrom };
    let sum: number | null = null;
    for (const id of creatorIds) {
      const answer = await deps.steering.read(id, reader.userId, range);
      if (answer.kind !== 'read' || answer.read.objectiveMinor === null) continue;
      sum = (sum ?? 0) + answer.read.objectiveMinor;
    }
    byMonth.set(monthFrom, sum);
  }
  return weekObjective(monday, byMonth);
}

/**
 * The week from `monday` as the Dashboard reads a calendar week (ADR 0146), for the owner's weekly review: figures,
 * days, fans and subscribers, the owner alone, `null` for anyone else.
 */
export async function readWeekSales(
  deps: AgencyReadsDeps,
  reader: AgencyReader,
  monday: string,
): Promise<OwnerWeekSales | null> {
  if (reader.role !== 'owner') return null;
  const answer = await readAgencyInsights(deps, reader, { kind: 'calendar', unit: 'week', at: monday });
  if (answer.kind !== 'read') return null;
  const { totals, byCreator, days, previousDays, fans, subscribers, dollarsLeftOut } = answer.insights;
  return { totals, byCreator, days, previousDays, fans, subscribers, dollarsLeftOut };
}
