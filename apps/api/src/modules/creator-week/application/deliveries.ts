import { DeliveryRecordSchema, type DeliveryRecord } from '@impera/contracts';

import type { WeekAgendaStore } from '../../creator-tasks';
import { addDays, wallClockToInstant } from '../../scheduling/pure';
import { deliveryOutcome, stillMissing } from '../domain/delivery';
import { deliveryDue } from '../domain/plan';
import type { WeekFactsReader } from '../domain/ports';

import { deliveryLines } from './her-week';

export interface DeliveriesDeps {
  readonly agenda: Pick<WeekAgendaStore, 'teamWeek'>;
  readonly facts: Pick<WeekFactsReader, 'teamArrivals'>;
}

const earliest = (a: Date, b: Date): Date => (a < b ? a : b);

/**
 * One week of her delivery as her owner reads it (ADR 0194 § 2, item 8), on the same doors as « Où elle en est »: her
 * validated week's frames, and her drops arrived from her Monday until her deadline, then until the end of the week
 * after (a drop that late may also count for that week: « en retard » is read generously, never « pas livré » by
 * mistake). Never later than `now`.
 */
export async function deliveryRecord(
  deps: DeliveriesDeps,
  creatorId: string,
  userId: string,
  week: string,
  now: Date,
): Promise<DeliveryRecord> {
  const read = await deps.agenda.teamWeek(creatorId, userId, week, now);
  if (!read.frames.some((frame) => frame.role === 'delivery')) {
    return DeliveryRecordSchema.parse({ week, outcome: null, missing: {} });
  }
  const requestIds = read.frames.flatMap((frame) =>
    frame.role === 'shoot_day'
      ? frame.lines.flatMap((line) => (line.requestId === null ? [] : [line.requestId]))
      : [],
  );
  const from = wallClockToInstant(week, 0, read.timeZone);
  const dueAt = deliveryDue(week, read.timeZone);
  const lateUntil = wallClockToInstant(addDays(week, 14), 0, read.timeZone);
  const [byDue, byRead] = await Promise.all([
    deps.facts.teamArrivals(creatorId, userId, { from, to: earliest(dueAt, now) }, requestIds),
    deps.facts.teamArrivals(creatorId, userId, { from, to: earliest(lateUntil, now) }, requestIds),
  ]);
  const atRead = deliveryLines(read.frames, byRead);
  return DeliveryRecordSchema.parse({
    week,
    outcome: deliveryOutcome(deliveryLines(read.frames, byDue), atRead, dueAt, now),
    missing: stillMissing(atRead),
  });
}

/** Her last `count` weeks up to the one starting `lastWeek`, oldest first: her on-time share is read on them. */
export async function deliveryRecords(
  deps: DeliveriesDeps,
  creatorId: string,
  userId: string,
  lastWeek: string,
  count: number,
  now: Date,
): Promise<DeliveryRecord[]> {
  const weeks = Array.from({ length: count }, (_, index) => addDays(lastWeek, 7 * (index - count + 1)));
  return Promise.all(weeks.map((week) => deliveryRecord(deps, creatorId, userId, week, now)));
}
