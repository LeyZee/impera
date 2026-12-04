import { AuditEntryIdSchema, newId, type CreatorRhythm } from '@impera/contracts';
import { eq, onCreatorList, schema, withTenantMember, type Database, type Transaction } from '@impera/db';

import { CreatorWeekForbidden } from '../../domain/errors';
import { rhythmOfStored } from '../../domain/rhythm';

const { auditLog, creatorRhythms } = schema;

/**
 * Her rhythm in the caller's transaction (audit du 03/12), under its policies: herself, her team, or the week's job.
 * `null` while the owner entered none, or turned it off. A retired key is dropped; a row that otherwise no longer
 * reads is refused loudly: a rhythm is never guessed.
 */
export async function rhythmIn(tx: Transaction, creatorId: string): Promise<CreatorRhythm | null> {
  const [row] = await tx
    .select({ rhythm: creatorRhythms.rhythm })
    .from(creatorRhythms)
    .where(eq(creatorRhythms.creatorId, creatorId));
  return row?.rhythm == null ? null : rhythmOfStored(row.rhythm);
}

/** Her rhythm as her team reads it and the owner enters it (audit du 03/12). */
export interface RhythmStore {
  /** Her owner, or an active manager with her on his list; anyone else is refused. */
  read(creatorId: string, userId: string): Promise<CreatorRhythm | null>;
  /** The owner alone: her whole rhythm, or `null` to ask nothing of her; audited; the same again writes nothing. */
  write(creatorId: string, userId: string, rhythm: CreatorRhythm | null): Promise<CreatorRhythm | null>;
}

export function createDrizzleRhythmStore(db: Database): RhythmStore {
  return {
    read: (creatorId, userId) =>
      withTenantMember(db, creatorId, userId, async (tx, scope) => {
        if (scope !== 'owner' && scope !== 'agency') throw new CreatorWeekForbidden('read');
        if (scope === 'agency' && !(await onCreatorList(tx, userId, creatorId)))
          throw new CreatorWeekForbidden('read');
        return rhythmIn(tx, creatorId);
      }),
    write: (creatorId, userId, rhythm) =>
      withTenantMember(db, creatorId, userId, async (tx, scope) => {
        if (scope !== 'owner') throw new CreatorWeekForbidden('validate');
        const before = await rhythmIn(tx, creatorId);
        if (JSON.stringify(before) === JSON.stringify(rhythm)) return before;
        await tx
          .insert(creatorRhythms)
          .values({ creatorId, rhythm, updatedBy: userId })
          .onConflictDoUpdate({
            target: creatorRhythms.creatorId,
            set: { rhythm, updatedBy: userId, updatedAt: new Date() },
          });
        await tx.insert(auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'creator_rhythm.update',
          entity: 'creator',
          entityId: creatorId,
          details: { set: rhythm !== null },
        });
        return rhythm;
      }),
  };
}
