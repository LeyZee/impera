import {
  AuditEntryIdSchema,
  CreatorRhythmSchema,
  WeekAdjustmentSchema,
  newId,
  type CreatorRhythm,
  type WeekAdjustment,
} from '@impera/contracts';
import {
  and,
  eq,
  onCreatorList,
  schema,
  withAdmin,
  withTenantMember,
  type Database,
  type Transaction,
} from '@impera/db';

import { CreatorWeekForbidden, WeekAdjustmentInvalid } from '../../domain/errors';
import { mondayOf } from '../../domain/plan';

const { auditLog, creatorRhythms, creatorWeekAdjustments } = schema;

/**
 * Her rhythm in the caller's transaction (audit du 03/12), under its policies: herself, her team, or the week's job.
 * `null` while the owner entered none, or turned it off. A row that no longer reads is refused loudly: a rhythm is
 * never guessed.
 */
export async function rhythmIn(tx: Transaction, creatorId: string): Promise<CreatorRhythm | null> {
  const [row] = await tx
    .select({ rhythm: creatorRhythms.rhythm })
    .from(creatorRhythms)
    .where(eq(creatorRhythms.creatorId, creatorId));
  return row?.rhythm == null ? null : CreatorRhythmSchema.parse(row.rhythm);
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

/** One week of her to-do changed for that week only, in the caller's transaction; `null` while none. */
async function adjustmentIn(
  tx: Transaction,
  creatorId: string,
  week: string,
): Promise<WeekAdjustment | null> {
  const [row] = await tx
    .select({ adjustment: creatorWeekAdjustments.adjustment })
    .from(creatorWeekAdjustments)
    .where(and(eq(creatorWeekAdjustments.creatorId, creatorId), eq(creatorWeekAdjustments.week, week)));
  return row?.adjustment == null ? null : WeekAdjustmentSchema.parse(row.adjustment);
}

/** A week of her to-do changed for that week only (onglet « Tournage », 03/12): read and written like her rhythm. */
export interface WeekAdjustmentStore {
  /** Her owner, or an active manager with her on his list; anyone else is refused. */
  read(creatorId: string, userId: string, week: string): Promise<WeekAdjustment | null>;
  /** The owner alone: the whole adjustment, or `null` to go back to her rhythm; audited; the same again writes nothing. */
  write(
    creatorId: string,
    userId: string,
    week: string,
    adjustment: WeekAdjustment | null,
  ): Promise<WeekAdjustment | null>;
}

export function createDrizzleWeekAdjustmentStore(db: Database): WeekAdjustmentStore {
  const monday = (week: string): string => {
    if (mondayOf(week) !== week) throw new WeekAdjustmentInvalid();
    return week;
  };
  return {
    read: (creatorId, userId, week) =>
      withTenantMember(db, creatorId, userId, async (tx, scope) => {
        if (scope !== 'owner' && scope !== 'agency') throw new CreatorWeekForbidden('read');
        if (scope === 'agency' && !(await onCreatorList(tx, userId, creatorId)))
          throw new CreatorWeekForbidden('read');
        return adjustmentIn(tx, creatorId, monday(week));
      }),
    write: (creatorId, userId, week, adjustment) =>
      withTenantMember(db, creatorId, userId, async (tx, scope) => {
        if (scope !== 'owner') throw new CreatorWeekForbidden('validate');
        const before = await adjustmentIn(tx, creatorId, monday(week));
        if (JSON.stringify(before) === JSON.stringify(adjustment)) return before;
        await tx
          .insert(creatorWeekAdjustments)
          .values({ creatorId, week, adjustment, updatedBy: userId })
          .onConflictDoUpdate({
            target: [creatorWeekAdjustments.creatorId, creatorWeekAdjustments.week],
            set: { adjustment, updatedBy: userId, updatedAt: new Date() },
          });
        await tx.insert(auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'creator_week.adjust',
          entity: 'creator',
          entityId: creatorId,
          details: { week, set: adjustment !== null },
        });
        return adjustment;
      }),
  };
}

/** The week's job (`withAdmin`, every creator): her adjustment of `week`, `null` while none. */
export const adjustmentOfUnscoped = (
  adminDb: Database,
  creatorId: string,
  week: string,
): Promise<WeekAdjustment | null> => withAdmin(adminDb, (tx) => adjustmentIn(tx, creatorId, week));
