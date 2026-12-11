import {
  AuditEntryIdSchema,
  newId,
  OwnerPriorityIdSchema,
  OwnerPriorityOutcomeSchema,
  OwnerReviewSettingsSchema,
  type OwnerPriorities,
  type OwnerPriorityId,
  type OwnerPriorityOutcome,
  type OwnerReviewSettings,
  type PutOwnerPrioritiesBody,
} from '@impera/contracts';
import { and, eq, schema, sql, withMember, type Database, type Transaction } from '@impera/db';

import { OwnerPrioritiesTooMany, OwnerPriorityNotFound, OwnerReviewWeekInvalid } from '../../domain/errors';
import { isMonday, planPriorities } from '../../domain/priorities';
import { settingsChanged } from '../../domain/settings';

const { auditLog, ownerWeeklyPriorities: priorities, ownerWeeklyReviewSettings: settingsTable } = schema;

/** A transaction lock on the week's list: two saves of the same week never cross (replay, double tap). */
const lockWeek = (tx: Transaction, week: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext('owner_weekly_priorities'), hashtext(${week}))`);

/**
 * His settings and his priorities (ADR 0194, migration 0325), under his member context (`withMember`): the policies
 * open them to the owner alone, and the routes ask `requireRole('owner')` before.
 */
export interface WeeklyReviewStore {
  settings(userId: string): Promise<OwnerReviewSettings | null>;
  /** Writes his settings and a line of the audit naming the fields he changed, never their values. */
  saveSettings(
    userId: string,
    settings: OwnerReviewSettings,
    ip: string | null,
  ): Promise<OwnerReviewSettings>;
  priorities(userId: string, week: string): Promise<OwnerPriorities>;
  savePriorities(userId: string, week: string, body: PutOwnerPrioritiesBody): Promise<OwnerPriorities>;
  answer(
    userId: string,
    week: string,
    id: OwnerPriorityId,
    outcome: OwnerPriorityOutcome,
  ): Promise<OwnerPriorities>;
}

async function settingsIn(tx: Transaction): Promise<OwnerReviewSettings | null> {
  const [row] = await tx.select({ settings: settingsTable.settings }).from(settingsTable);
  return row === undefined ? null : OwnerReviewSettingsSchema.parse(row.settings);
}

async function listOf(tx: Transaction, week: string): Promise<OwnerPriorities> {
  const rows = await tx
    .select()
    .from(priorities)
    .where(and(eq(priorities.week, week), sql`${priorities.position} is not null`))
    .orderBy(priorities.position);
  return {
    priorities: rows.map((row) => ({
      id: OwnerPriorityIdSchema.parse(row.id),
      week: row.week,
      position: row.position ?? 0,
      text: row.text,
      outcome: row.outcome === null ? null : OwnerPriorityOutcomeSchema.parse(row.outcome),
    })),
  };
}

export function createWeeklyReviewStore(db: Database, now: () => Date = () => new Date()): WeeklyReviewStore {
  const weekOf = (week: string): string => {
    if (!isMonday(week)) throw new OwnerReviewWeekInvalid();
    return week;
  };
  return {
    settings: (userId) => withMember(db, userId, settingsIn),

    saveSettings: (userId, settings, ip) =>
      withMember(db, userId, async (tx) => {
        const before = await settingsIn(tx);
        const changed = settingsChanged(before, settings);
        if (changed.length === 0 && before !== null) return before;
        await tx
          .insert(settingsTable)
          .values({ settings, updatedBy: userId })
          .onConflictDoUpdate({
            target: settingsTable.singleton,
            set: { settings, updatedBy: userId, updatedAt: now() },
          });
        // The audit says which settings he changed, never their values (the agency's numbers) nor a priority.
        await tx.insert(auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'weekly_review.settings',
          entity: 'owner_weekly_review_settings',
          entityId: null,
          ip,
          details: { changed },
        });
        return OwnerReviewSettingsSchema.parse((await settingsIn(tx)) ?? settings);
      }),

    priorities: (userId, week) => withMember(db, userId, (tx) => listOf(tx, weekOf(week))),

    savePriorities: (userId, week, body) =>
      withMember(db, userId, async (tx) => {
        const monday = weekOf(week);
        const max = (await settingsIn(tx))?.prioritiesMax ?? null;
        if (body.priorities.length > 0 && (max === null || body.priorities.length > max))
          throw new OwnerPrioritiesTooMany(max);
        await lockWeek(tx, monday);
        const stored = await tx
          .select({
            id: priorities.id,
            position: priorities.position,
            text: priorities.text,
            week: priorities.week,
          })
          .from(priorities)
          .where(
            sql`${priorities.week} = ${monday} or ${priorities.id} in (${sql.join(
              body.priorities.map((row) => sql`${row.id}::uuid`).concat([sql`null::uuid`]),
              sql`, `,
            )})`,
          );
        // An id of another week is not this week's: refused, never moved.
        if (stored.some((row) => row.week !== monday)) throw new OwnerPriorityNotFound();
        const plan = planPriorities(
          stored.map((row) => ({
            id: OwnerPriorityIdSchema.parse(row.id),
            position: row.position,
            text: row.text,
          })),
          body.priorities,
        );
        const at = now();
        // Taken out first, then placed, so the unique place never sees two rows.
        const out = plan.update.filter((row) => row.position === null);
        const placed = plan.update.filter((row) => row.position !== null);
        for (const row of [...out, ...placed.map((row) => ({ ...row, position: null }))]) {
          await tx
            .update(priorities)
            .set({ position: null, updatedBy: userId, updatedAt: at })
            .where(eq(priorities.id, row.id));
        }
        for (const row of placed) {
          await tx
            .update(priorities)
            .set({ position: row.position, text: row.text, updatedBy: userId, updatedAt: at })
            .where(eq(priorities.id, row.id));
        }
        if (plan.insert.length > 0) {
          await tx.insert(priorities).values(
            plan.insert.map((row) => ({
              id: row.id,
              week: monday,
              position: row.position,
              text: row.text,
              createdBy: userId,
              updatedBy: userId,
            })),
          );
        }
        return listOf(tx, monday);
      }),

    answer: (userId, week, id, outcome) =>
      withMember(db, userId, async (tx) => {
        const monday = weekOf(week);
        const done = await tx
          .update(priorities)
          .set({ outcome, answeredAt: now(), updatedBy: userId, updatedAt: now() })
          .where(
            and(eq(priorities.id, id), eq(priorities.week, monday), sql`${priorities.position} is not null`),
          )
          .returning({ id: priorities.id });
        if (done.length === 0) throw new OwnerPriorityNotFound();
        return listOf(tx, monday);
      }),
  };
}
