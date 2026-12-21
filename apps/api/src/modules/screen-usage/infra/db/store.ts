import { CountedScreenSchema, SCREEN_USAGE_KEPT_DAYS } from '@impera/contracts';
import { and, eq, schema, sql, withMember, type Database, type Transaction } from '@impera/db';

import type { ScreenUsageStore } from '../../domain/ports';

const opens = schema.screenOpens;
const settings = schema.screenUsageSettings;

/** No row: counted, as the owner asked (ADR 0200 § 4). */
async function isEnabled(tx: Transaction, userId: string): Promise<boolean> {
  const [row] = await tx
    .select({ enabled: settings.enabled })
    .from(settings)
    .where(eq(settings.userId, userId));
  return row?.enabled ?? true;
}

async function dropOld(tx: Transaction, userId: string, today: string): Promise<void> {
  await tx
    .delete(opens)
    .where(
      and(eq(opens.userId, userId), sql`${opens.day} <= ${today}::date - ${SCREEN_USAGE_KEPT_DAYS}::integer`),
    );
}

/** Each call runs as the account (`withMember`): the policy lets it see and write its own rows only. */
export function createDrizzleScreenUsageStore(db: Database): ScreenUsageStore {
  return {
    count: (userId, screen, today) =>
      withMember(db, userId, async (tx) => {
        if (!(await isEnabled(tx, userId))) return;
        await dropOld(tx, userId, today);
        await tx
          .insert(opens)
          .values({ userId, screen, day: today, opens: 1 })
          .onConflictDoUpdate({
            target: [opens.userId, opens.screen, opens.day],
            set: { opens: sql`${opens.opens} + 1` },
          });
      }),

    read: (userId, today) =>
      withMember(db, userId, async (tx) => {
        await dropOld(tx, userId, today);
        const rows = await tx
          .select({
            screen: opens.screen,
            opens: sql<number>`sum(${opens.opens})::integer`,
            since: sql<string>`min(${opens.day})::text`,
          })
          .from(opens)
          .where(eq(opens.userId, userId))
          .groupBy(opens.screen)
          .orderBy(sql`sum(${opens.opens}) desc`, opens.screen);
        return {
          enabled: await isEnabled(tx, userId),
          today,
          since: rows.map((row) => row.since).sort()[0] ?? null,
          // A screen that left the list since is no longer one: its rows go with their days.
          screens: rows.flatMap((row) => {
            const screen = CountedScreenSchema.safeParse(row.screen);
            return screen.success ? [{ screen: screen.data, opens: row.opens }] : [];
          }),
        };
      }),

    setEnabled: async (userId, enabled) => {
      await withMember(db, userId, (tx) =>
        tx
          .insert(settings)
          .values({ userId, enabled })
          .onConflictDoUpdate({ target: settings.userId, set: { enabled, updatedAt: new Date() } }),
      );
    },

    clear: async (userId) => {
      await withMember(db, userId, (tx) => tx.delete(opens).where(eq(opens.userId, userId)));
    },
  };
}
