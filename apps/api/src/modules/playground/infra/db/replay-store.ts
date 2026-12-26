import { randomUUID } from 'node:crypto';

import { and, eq, schema, sql, withTenant, type Database } from '@impera/db';

import type { ReplayStore } from '../../application/replays';

/** The replays read back at once: the latest of each refusal is what the screen shows. */
const RUNS_READ = 500;

/** `playground_cases` and `playground_case_runs` (migration 0185), inside her tenant, closed to her own account. */
export function createDbReplayStore(db: Database): ReplayStore {
  const cases = schema.playgroundCases;
  const runs = schema.playgroundCaseRuns;
  return {
    async list(creatorId) {
      const rows = await withTenant(db, creatorId, (tx) =>
        tx
          .select({ run: runs, ratingId: cases.ratingId })
          .from(runs)
          .innerJoin(cases, eq(runs.caseId, cases.id))
          .where(and(eq(runs.creatorId, creatorId), eq(cases.creatorId, creatorId)))
          .orderBy(sql`${runs.createdAt} desc`)
          .limit(RUNS_READ),
      );
      return rows.flatMap(({ run, ratingId }) =>
        ratingId === null
          ? []
          : [
              {
                id: run.id,
                ratingId,
                personaVersionId: run.personaVersionId,
                batchId: run.batchId,
                bubbles: run.bubbles,
                passed: run.ownerPassed,
                costUsd: run.costUsd ?? 0,
                at: run.createdAt,
              },
            ],
      );
    },

    async add(replayed, run) {
      const { creatorId, ratingId } = replayed;
      await withTenant(db, creatorId, async (tx) => {
        const [known] = await tx
          .select({ id: cases.id })
          .from(cases)
          .where(and(eq(cases.creatorId, creatorId), eq(cases.ratingId, ratingId)))
          .orderBy(sql`${cases.createdAt} asc`)
          .limit(1);
        const caseId = known?.id ?? randomUUID();
        if (known === undefined)
          await tx.insert(cases).values({
            id: caseId,
            creatorId,
            ratingId,
            personaVersionId: replayed.personaVersionId,
            moment: replayed.moment,
            fanMessage: replayed.fanMessage,
            missedBubbles: [...replayed.missedBubbles],
            expectation: replayed.expectation,
            createdBy: replayed.createdBy,
            createdAt: run.at,
          });
        await tx.insert(runs).values({
          id: run.id,
          creatorId,
          caseId,
          personaVersionId: run.personaVersionId,
          batchId: run.batchId,
          bubbles: [...run.bubbles],
          ownerPassed: run.passed,
          costUsd: run.costUsd,
          createdAt: run.at,
        });
      });
    },

    async judge(creatorId, runId, passed) {
      await withTenant(db, creatorId, (tx) =>
        tx
          .update(runs)
          .set({ ownerPassed: passed })
          .where(and(eq(runs.id, runId), eq(runs.creatorId, creatorId))),
      );
    },
  };
}
