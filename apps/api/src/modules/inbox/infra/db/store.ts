import type { InboxSnooze } from '@impera/contracts';
import { and, eq, schema, sql, withMember, type Database } from '@impera/db';

import type { SnoozeStore } from '../../domain/ports';

const snoozes = schema.inboxSnoozes;

const snoozeOf = (row: { lineKey: string; until: Date }): InboxSnooze => ({
  key: row.lineKey,
  until: row.until.toISOString(),
});

/** Each call runs as the account (`withMember`): the policy lets it see and write its own rows only. */
export function createDrizzleSnoozeStore(db: Database): SnoozeStore {
  return {
    list: (userId, now) =>
      withMember(db, userId, async (tx) => {
        const rows = await tx
          .select({ lineKey: snoozes.lineKey, until: snoozes.until })
          .from(snoozes)
          .where(and(eq(snoozes.userId, userId), sql`${snoozes.until} > ${now.toISOString()}::timestamptz`))
          .orderBy(snoozes.until);
        return rows.map(snoozeOf);
      }),

    put: (userId, key, until, now) =>
      withMember(db, userId, async (tx) => {
        await tx
          .delete(snoozes)
          .where(and(eq(snoozes.userId, userId), sql`${snoozes.until} <= ${now.toISOString()}::timestamptz`));
        const [row] = await tx
          .insert(snoozes)
          .values({ userId, lineKey: key, until })
          .onConflictDoUpdate({ target: [snoozes.userId, snoozes.lineKey], set: { until } })
          .returning({ lineKey: snoozes.lineKey, until: snoozes.until });
        if (row === undefined) throw new Error('inbox: snooze not written');
        return snoozeOf(row);
      }),

    remove: async (userId, key) => {
      await withMember(db, userId, (tx) =>
        tx.delete(snoozes).where(and(eq(snoozes.userId, userId), eq(snoozes.lineKey, key))),
      );
    },
  };
}
