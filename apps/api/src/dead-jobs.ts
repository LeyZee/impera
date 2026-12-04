import { sql, type Database } from '@impera/db';
import { z } from 'zod';

/**
 * How long a job that spent all its attempts stays in Graphile's queue. Graphile deletes a job once it succeeds, never
 * once it is given up on: its payload would stay there forever, out of any tenant's table and of row-level security,
 * and a payload can carry what a person wrote (the note a chatter leaves on a fan, `conversation.record_facts`).
 * The Dashboard and `/ready` show a job given up on until then (`readStuckJobs`).
 */
export const DEAD_JOB_RETENTION_DAYS = 30;

const PurgedSchema = z.array(z.object({ id: z.union([z.string(), z.number()]) }));

/**
 * Deletes the jobs given up on for more than `DEAD_JOB_RETENTION_DAYS`, never one a worker holds: Graphile's own
 * `DELETE_PERMAFAILED_JOBS` cleanup, bounded by age. Run by every worker at start and each hour; two at once is
 * harmless. Says how many.
 */
export async function purgeDeadJobs(adminDb: Database): Promise<number> {
  const result = await adminDb.execute(sql`
    delete from graphile_worker._private_jobs
     where attempts >= max_attempts
       and locked_at is null
       and updated_at < now() - make_interval(days => ${DEAD_JOB_RETENTION_DAYS})
    returning id`);
  return PurgedSchema.parse(result.rows).length;
}

/**
 * A keyed job added again while it ran (a fan writing during his answer, a dispatch tick during a poll): Graphile
 * clears its key and spends its attempts, so the run that ends with an error is given up on at once, while its newer
 * sibling does the work. Left there, it read as « bloquée » on her Dashboard for 30 days (grande recette 04/12). Deleted
 * here once the worker saw it fail with attempts left, only while it is still that superseded row: keyless, attempts
 * spent, held by nobody. Says which ids are settled (deleted, or no longer there to delete).
 */
export async function purgeSupersededJobs(
  adminDb: Database,
  ids: readonly string[],
): Promise<readonly string[]> {
  if (ids.length === 0) return [];
  const list = sql.join(
    ids.map((id) => sql`${id}::bigint`),
    sql`, `,
  );
  const result = await adminDb.execute(sql`
    delete from graphile_worker._private_jobs
     where id in (${list})
       and key is null
       and attempts >= max_attempts
       and locked_at is null
    returning id`);
  return PurgedSchema.parse(result.rows).map((row) => String(row.id));
}
