import {
  CreatorIdSchema,
  EVENT_PAYLOADS,
  EventIdSchema,
  isSafetyJob,
  JOB_FAILURES_BURST_CODE,
  newId,
  SAFETY_JOB_ABANDONED_CODE,
} from '@impera/contracts';
import { schema, sql, withAdmin, type Database } from '@impera/db';
import { z } from 'zod';

/**
 * A safety job given up on rings the owners at most this often per job and creator (bilan robustesse 10/12): a job that
 * fails every minute (`alerts.remind_safety`) is told once an hour, not sixty times.
 */
export const SAFETY_JOB_ALERT_QUIET_MINUTES = 60;

/** A job's run as Graphile's `job:failed` gives it: its name and its payload, read for its creator only. */
export interface FailedJob {
  readonly task: string;
  readonly payload: unknown;
}

const CreatorOfPayloadSchema = z.object({ creatorId: CreatorIdSchema });

/**
 * A safety job (`SAFETY_JOBS`) that spent all its attempts: one `error` event `safety_job_abandoned` with its name and
 * her id when it has one, which the agency's alerts ring at once (bilan robustesse 10/12). Never its payload: what a
 * fan wrote may be in it. Once per job and creator in `SAFETY_JOB_ALERT_QUIET_MINUTES`, across workers (a transaction
 * lock, then the window read). Says whether it published.
 */
export async function alertSafetyJobAbandoned(
  adminDb: Database,
  failed: FailedJob,
  at: Date = new Date(),
): Promise<boolean> {
  if (!isSafetyJob(failed.task)) return false;
  const task = failed.task;
  const parsed = CreatorOfPayloadSchema.safeParse(failed.payload);
  const creatorId = parsed.success ? parsed.data.creatorId : null;
  return withAdmin(adminDb, async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`job_failure_alert:${task}:${creatorId ?? ''}`}, 0))`,
    );
    const since = new Date(at.getTime() - SAFETY_JOB_ALERT_QUIET_MINUTES * 60_000);
    const told = await tx.execute<{ told: boolean }>(sql`
      select exists (
        select 1 from domain_events
         where type = 'error'
           and payload->>'code' = ${SAFETY_JOB_ABANDONED_CODE}
           and payload->>'jobName' = ${task}
           and creator_id is not distinct from ${creatorId}
           and created_at > ${since.toISOString()}::timestamptz
      ) as told`);
    if (told.rows[0]?.told === true) return false;
    await tx.insert(schema.domainEvents).values({
      id: newId(EventIdSchema),
      creatorId,
      type: 'error',
      payload: EVENT_PAYLOADS.error.parse({
        code: SAFETY_JOB_ABANDONED_CODE,
        jobName: task,
        retryable: false,
      }),
      actor: 'system',
      correlationId: `job_failure:${task}:${at.toISOString()}`,
      createdAt: at,
    });
    return true;
  });
}

/** How many jobs given up on, within how many minutes, ring the owners as one burst (`JOB_FAILURE_BURST_*`). */
export interface FailureBurstSettings {
  readonly count: number;
  readonly windowMinutes: number;
}

/**
 * Counts the jobs this worker gave up on (Graphile's `job:failed`, never a superseded run) over a sliding window
 * (bilan robustesse 10/12). Returns how many when they reach `count`, then nothing more until a window has passed
 * since: a burst is one alert, not one per failure.
 */
export function failureBurstWatch(settings: FailureBurstSettings): (at: Date) => number | null {
  const windowMs = settings.windowMinutes * 60_000;
  let failures: number[] = [];
  let toldAt: number | null = null;
  return (at) => {
    const now = at.getTime();
    failures = [...failures.filter((time) => now - time < windowMs), now];
    if (failures.length < settings.count) return null;
    if (toldAt !== null && now - toldAt < windowMs) return null;
    toldAt = now;
    return failures.length;
  };
}

/**
 * One `error` event `job_failures_burst` (how many, over how long), which the agency's alerts ring: at most once per
 * window across workers (a transaction lock, then the window read). Says whether it published.
 */
export async function alertJobFailureBurst(
  adminDb: Database,
  count: number,
  settings: FailureBurstSettings,
  at: Date = new Date(),
): Promise<boolean> {
  return withAdmin(adminDb, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'job_failure_alert:burst'}, 0))`);
    const since = new Date(at.getTime() - settings.windowMinutes * 60_000);
    const told = await tx.execute<{ told: boolean }>(sql`
      select exists (
        select 1 from domain_events
         where type = 'error'
           and payload->>'code' = ${JOB_FAILURES_BURST_CODE}
           and created_at > ${since.toISOString()}::timestamptz
      ) as told`);
    if (told.rows[0]?.told === true) return false;
    await tx.insert(schema.domainEvents).values({
      id: newId(EventIdSchema),
      creatorId: null,
      type: 'error',
      payload: EVENT_PAYLOADS.error.parse({
        code: JOB_FAILURES_BURST_CODE,
        retryable: false,
        count,
        windowMinutes: settings.windowMinutes,
      }),
      actor: 'system',
      correlationId: `job_failures_burst:${at.toISOString()}`,
      createdAt: at,
    });
    return true;
  });
}
