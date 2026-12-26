import { schema, sql, withAdmin, type Database } from '@impera/db';

import type { FactPurge } from '../domain/fan';

/** Owner role: the purge runs for every creator at once, outside any tenant. */
export function createDrizzleFactPurge(adminDb: Database): FactPurge {
  return {
    dropFactsOfFansLastSeenBefore: async (cutoff) => {
      // A fan's whole history goes at once: `superseded_by` only points within one fan, so no row is left dangling. His
      // memories go with it (ADR 0198 § 8), their threads first: a thread points at a memory.
      const lastSeenBefore = sql`(select ${schema.fans.id} from ${schema.fans}
              where ${schema.fans.lastSeenAt} < ${cutoff.toISOString()}::timestamptz)`;
      const removed = await withAdmin(adminDb, async (tx) => {
        await tx.delete(schema.fanThreads).where(sql`${schema.fanThreads.fanId} in ${lastSeenBefore}`);
        await tx.delete(schema.fanMemories).where(sql`${schema.fanMemories.fanId} in ${lastSeenBefore}`);
        // The team's note about him goes too (ADR 0018, avenant du 25/12/2026).
        await tx
          .delete(schema.fanPlatformNotes)
          .where(sql`${schema.fanPlatformNotes.fanId} in ${lastSeenBefore}`);
        await tx
          .delete(schema.fanPlatformPresence)
          .where(sql`${schema.fanPlatformPresence.fanId} in ${lastSeenBefore}`);
        return tx
          .delete(schema.fanFacts)
          .where(sql`${schema.fanFacts.fanId} in ${lastSeenBefore}`)
          .returning({ id: schema.fanFacts.id });
      });
      return removed.length;
    },
  };
}
