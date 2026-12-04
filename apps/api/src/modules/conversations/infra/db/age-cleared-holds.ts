import { ConversationIdSchema, CreatorIdSchema } from '@impera/contracts';
import { and, inArray, schema, sql, withAdmin, type Database } from '@impera/db';
import { z } from 'zod';

import type { AgeClearedHolds } from '../../domain/ports';
import { statesAllowing } from '../../domain/state-machine';

import { ageHoldCleared } from './holds';

const { conversations, fans } = schema;

const AgeClearedHoldSchema = z.object({
  creatorId: CreatorIdSchema,
  conversationId: ConversationIdSchema,
});

/**
 * The conversations a handoff for his age still holds once a person confirmed his age (ADR 0178 § 3, recette L02-21),
 * on the admin connection: the job runs for no creator. The handoff is the last word on the hand (no takeover nor
 * release since: a person who took him after it keeps him), his age was confirmed after it and not after limits that could not be saved (`ageHoldCleared`), no doubt is left, and « Bloquer et
 * signaler » was never decided (that fan stays muted for good). Only those in a state `release` allows. Read only; each
 * release is then written in its creator's transaction, where his limits are read again under the lock.
 */
export function createDrizzleAgeClearedHolds(adminDb: Database): AgeClearedHolds {
  return {
    list: (limit) =>
      withAdmin(adminDb, async (tx) => {
        const rows = await tx
          .select({ creatorId: conversations.creatorId, conversationId: conversations.id })
          .from(conversations)
          .innerJoin(fans, sql`${fans.id} = ${conversations.fanId}`)
          .where(
            and(
              inArray(conversations.state, [...statesAllowing('release')]),
              sql`${fans.flags} ? 'ageConfirmedAt'`,
              sql`not (${fans.flags} ? 'ageDisputed')`,
              sql`not (${fans.flags} ? 'minorReport')`,
              ageHoldCleared(),
            ),
          )
          .orderBy(conversations.creatorId, conversations.id)
          .limit(limit);
        return rows.map((row) => AgeClearedHoldSchema.parse(row));
      }),
  };
}
