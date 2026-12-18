import { schema, sql, withMember, type Database } from '@impera/db';

/** The same counter for every API instance and grant. The conditional upsert takes one place or changes no row. */
export function createDbFanSimQuota(db: Database) {
  const usage = schema.fanSimDailyUsage;
  return (userId: string, day: string, limit: number): Promise<boolean> =>
    withMember(db, userId, async (tx) => {
      const rows = await tx
        .insert(usage)
        .values({ day, starts: 1 })
        .onConflictDoUpdate({
          target: usage.day,
          set: { starts: sql`${usage.starts} + 1` },
          setWhere: sql`${usage.starts} < ${limit}`,
        })
        .returning({ starts: usage.starts });
      return rows.length === 1;
    });
}
