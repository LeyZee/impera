import {
  DEFAULT_NOTIFICATION_CHOICES,
  NotificationChoicesSchema,
  type NotificationChoices,
} from '@impera/contracts';
import { and, eq, schema, sql, withMember, type Database } from '@impera/db';

import type { ChoicesStore } from '../../domain/ports';

const table = schema.notificationChoices;
const kinds = schema.notificationKindPreferences;
const deliveries = schema.notificationDeliveries;

/** `notification_choices` as the account (`withMember`, RLS: its own row). */
export function createChoicesStore(db: Database): ChoicesStore {
  const write = (userId: string, set: Partial<typeof table.$inferInsert>): Promise<void> =>
    withMember(db, userId, async (tx) => {
      await tx
        .insert(table)
        .values({ userId, ...set })
        .onConflictDoUpdate({ target: table.userId, set: { ...set, updatedAt: sql`now()` } });
    });
  return {
    get: (userId) =>
      withMember(db, userId, async (tx) => {
        const [row] = await tx.select().from(table).where(eq(table.userId, userId));
        // She turned « Tes ventes » off before she could choose which ones ring: still off.
        const [off] = await tx
          .select({ enabled: kinds.enabled })
          .from(kinds)
          .where(and(eq(kinds.userId, userId), eq(kinds.kind, 'earnings'), eq(kinds.enabled, false)));
        const defaults: NotificationChoices =
          off === undefined
            ? DEFAULT_NOTIFICATION_CHOICES
            : { ...DEFAULT_NOTIFICATION_CHOICES, sales: 'none' };
        if (row === undefined) return { ...defaults, pausedUntil: null };
        const { sales, bigSaleMinor, discreet, camReminderMinutes, pausedUntil } = row;
        return {
          ...NotificationChoicesSchema.parse({
            sales: sales ?? defaults.sales,
            bigSaleMinor,
            discreet,
            camReminderMinutes,
          }),
          pausedUntil,
        };
      }),
    put: (userId, { sales, bigSaleMinor, discreet, camReminderMinutes }: NotificationChoices) =>
      write(userId, { sales, bigSaleMinor, discreet, camReminderMinutes }),
    pause: (userId, until) => write(userId, { pausedUntil: until }),
    inboxSeen: (userId, at) => write(userId, { inboxSeenAt: at }),
    unread: (userId) =>
      withMember(db, userId, async (tx) => {
        const [row] = await tx
          .select({ seenAt: table.inboxSeenAt })
          .from(table)
          .where(eq(table.userId, userId));
        const seenAt = row?.seenAt ?? null;
        if (seenAt === null) return null;
        const [counted] = await tx
          .select({ unread: sql<number>`count(*)::int` })
          .from(deliveries)
          .where(
            and(
              eq(deliveries.userId, userId),
              sql`${deliveries.decidedAt} > ${seenAt.toISOString()}::timestamptz`,
              sql`${deliveries.reason} not in ('sale', 'creator_morning')`,
              sql`${deliveries.decision} <> 'silent'`,
            ),
          );
        return counted?.unread ?? 0;
      }),
  };
}
