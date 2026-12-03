import { ConversationIdSchema, CreatorIdSchema } from '@impera/contracts';
import { and, eq, schema, sql, withAdmin, type Database } from '@impera/db';

import type { AgeSweepList } from '../../domain/ports';

const { conversations, creators } = schema;

/**
 * The conversations the age watch reads again, on the admin connection: the sweep runs for no creator. Ids only, in id
 * order; each conversation is then read in its creator's transaction.
 */
export function createDrizzleAgeSweep(adminDb: Database): AgeSweepList {
  return {
    list: (after, limit) =>
      withAdmin(adminDb, async (tx) => {
        const rows = await tx
          .select({ creatorId: conversations.creatorId, conversationId: conversations.id })
          .from(conversations)
          .innerJoin(creators, eq(creators.id, conversations.creatorId))
          .where(
            and(
              sql`${creators.archivedAt} is null`,
              after === null ? undefined : sql`${conversations.id} > ${after}`,
            ),
          )
          .orderBy(conversations.id)
          .limit(limit);
        return rows.map((row) => ({
          creatorId: CreatorIdSchema.parse(row.creatorId),
          conversationId: ConversationIdSchema.parse(row.conversationId),
        }));
      }),
  };
}
