import { migrationStatus, sql, type Database } from '@impera/db';

import { countOrphanedJobs } from './orphaned-locks';

/** A worker that has not written its heartbeat for this long is considered gone (P0-04). */
const HEARTBEAT_MAX_AGE_SECONDS = 90;
const CHECK_TIMEOUT_MS = 2_000;

export interface Readiness {
  readonly isReady: boolean;
  readonly checks: {
    readonly database: boolean;
    readonly migrations: boolean;
    readonly worker: boolean;
  };
  /**
   * Jobs Graphile gave up on (attempts spent): they stay in its table with their last error, for an operator to
   * read (operations.md). They do not make the API unready; `null` when the count could not be read. Optional
   * so that a test stub may leave it out.
   */
  readonly deadJobs?: number | null;
  /**
   * Jobs still held by the lock of a worker that is gone (recette MOT-02): a running worker frees them within a
   * minute, so a number that stays says no worker frees them. `null` when the count could not be read.
   */
  readonly orphanedJobs?: number | null;
  /**
   * The releases (`RELEASE`, the commit) the live workers beat with (bilan robustesse 10/12): set against the API's own,
   * a deployment half done shows. `null` when they could not be read. Optional so that a test stub may leave it out.
   */
  readonly workerReleases?: readonly string[] | null;
}

async function within<T>(promise: Promise<T>, fallback: T): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => {
      resolve(fallback);
    }, CHECK_TIMEOUT_MS);
  });
  try {
    return await Promise.race([promise.catch(() => fallback), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * A given-up job of no creator (cron tick, scan) counts this long, then no more: the next tick has redone its work, and
 * nothing ever deletes the row (recette 28/10). A creator's own given-up job counts until it is dealt with.
 */
const SYSTEM_DEAD_JOB_HOURS = 24;

/** A job no worker task takes is stuck once it has waited this long: it never spends an attempt. */
const ORPHAN_AFTER_MINUTES = 15;

/** A stuck job's task, how many, and whether they are hers (payload `creatorId`) or of no creator. */
export interface StuckJobs {
  readonly task: string;
  readonly hers: boolean;
  readonly count: number;
}

/**
 * Stuck jobs that may concern one creator, by task: hers (payload `creatorId`) and the ones of no creator (cron,
 * dispatch, pay). Stuck is given up on (attempts spent), or due for `ORPHAN_AFTER_MINUTES` under a name the worker
 * has no task for (`handledTasks`): Graphile leaves those in the queue forever. Which of them stop her agent is the
 * Dashboard's call (`AGENT_SYSTEM_JOBS`). `null` when they could not be read in time.
 */
export function readStuckJobs(
  adminDb: Database,
  creatorId: string,
  handledTasks: readonly string[],
): Promise<readonly StuckJobs[] | null> {
  // `not in (null)` is never true: without a task list, no job counts as orphaned.
  const handled =
    handledTasks.length === 0
      ? sql`null`
      : sql.join(
          handledTasks.map((task) => sql`${task}`),
          sql`, `,
        );
  return within(
    adminDb
      .execute<{ task: string; hers: boolean; count: number }>(
        // The public `jobs` view has no payload: the tables behind it do.
        sql`select task.identifier as task, (job.payload->>'creatorId' is not null) as hers, count(*)::int as count
            from graphile_worker._private_jobs job
            join graphile_worker._private_tasks task on task.id = job.task_id
            where ((job.attempts >= job.max_attempts
                    and (job.payload->>'creatorId' is not null
                         or job.updated_at > now() - make_interval(hours => ${SYSTEM_DEAD_JOB_HOURS})))
                or (task.identifier not in (${handled}) and job.locked_at is null
                    and job.run_at < now() - make_interval(mins => ${ORPHAN_AFTER_MINUTES})))
              and (job.payload->>'creatorId' is null or job.payload->>'creatorId' = ${creatorId})
            group by 1, 2
            order by 1, 2`,
      )
      .then((result) => result.rows.map((row) => ({ task: row.task, hers: row.hers, count: row.count }))),
    null,
  );
}

/**
 * How late the worker of her real fans is, in seconds (ADR 0172, avenant du 10/12/2026): the age of the oldest job due
 * that no worker holds yet and that may still run. `0` with none; `null` when it cannot be read in time. A simulated
 * fan's run waits while it is late: her real fans come first (Sécurité, 10/12).
 */
export function readWorkerLateSeconds(adminDb: Database): Promise<number | null> {
  return within(
    adminDb
      .execute<{ late: number | null }>(
        sql`select extract(epoch from (now() - min(run_at)))::float8 as late
            from graphile_worker._private_jobs
            where locked_at is null and run_at <= now() and attempts < max_attempts`,
      )
      .then((result) => Math.max(0, result.rows[0]?.late ?? 0)),
    null,
  );
}

/**
 * `/ready` (operations.md § Santé): the database answers, the shipped migrations are applied, and some worker
 * wrote its heartbeat recently. The age is computed by Postgres so that the API's clock does not matter.
 */
export async function checkReadiness(db: Database, adminDb: Database): Promise<Readiness> {
  const [database, migrations, worker, deadJobs, orphanedJobs, workerReleases] = await Promise.all([
    within(
      db.execute(sql`select 1`).then(() => true),
      false,
    ),
    within(
      migrationStatus(adminDb).then((status) => status.isUpToDate),
      false,
    ),
    within(
      db
        .execute<{ fresh: boolean }>(
          sql`select coalesce(max(last_seen_at) > now() - make_interval(secs => ${HEARTBEAT_MAX_AGE_SECONDS}), false) as fresh
              from worker_heartbeats`,
        )
        .then((result) => result.rows[0]?.fresh === true),
      false,
    ),
    within(
      adminDb
        .execute<{ dead: number }>(
          sql`select count(*)::int as dead from graphile_worker._private_jobs
              where attempts >= max_attempts
                and (payload->>'creatorId' is not null
                     or updated_at > now() - make_interval(hours => ${SYSTEM_DEAD_JOB_HOURS}))`,
        )
        .then((result) => result.rows[0]?.dead ?? null),
      null,
    ),
    within(countOrphanedJobs(adminDb), null),
    within(
      db
        .execute<{ version: string }>(
          sql`select distinct version from worker_heartbeats
              where last_seen_at > now() - make_interval(secs => ${HEARTBEAT_MAX_AGE_SECONDS})
              order by version`,
        )
        .then((result): readonly string[] | null => result.rows.map((row) => row.version)),
      null,
    ),
  ]);
  return {
    isReady: database && migrations && worker,
    checks: { database, migrations, worker },
    deadJobs,
    orphanedJobs,
    workerReleases,
  };
}

/** How long one readiness check answers every caller: an uptime check every few seconds, never one each. */
const READINESS_KEPT_MS = 5_000;

/**
 * `/ready` read through one check at a time (grande recette 04/12): callers at once share the check in flight, and its
 * answer is kept `READINESS_KEPT_MS`. However often the route is called, the database sees at most one check per
 * period: the uptime check and the host's health check get a fresh enough answer, the pools stay free for the app.
 */
export function sharedReadiness(
  check: () => Promise<Readiness>,
  now: () => number = Date.now,
  keptMs: number = READINESS_KEPT_MS,
): () => Promise<Readiness> {
  let inFlight: Promise<Readiness> | undefined;
  let kept: { readonly at: number; readonly value: Readiness } | undefined;
  return () => {
    if (kept !== undefined && now() - kept.at < keptMs) return Promise.resolve(kept.value);
    inFlight ??= check()
      .then((value) => {
        kept = { at: now(), value };
        return value;
      })
      .finally(() => {
        inFlight = undefined;
      });
    return inFlight;
  };
}
