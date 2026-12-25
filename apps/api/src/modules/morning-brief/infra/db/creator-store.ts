import { CreatorMorningSettingsSchema, type CreatorMorningSettings } from '@impera/contracts';
import { eq, schema, sql, withAdmin, withCreatorAccount, type Database } from '@impera/db';

import { CREATOR_MORNING_ON, type CreatorMorningAccount } from '../../domain/settings';

const table = schema.morningBriefSettings;

/** Her own row of `morning_brief_settings` and her creator's zone, in her own account (`withCreatorAccount`). */
export interface CreatorMorningStore {
  account(userId: string): Promise<CreatorMorningAccount>;
  saveSettings(userId: string, settings: CreatorMorningSettings): Promise<void>;
  /** « C'est vu » on the morning of `day`; an older day never brings one back. */
  seen(userId: string, day: string): Promise<void>;
  /** The accounts of the creators not archived, for the hourly job. */
  creatorAccounts(): Promise<readonly string[]>;
}

export function createCreatorMorningStore(db: Database, adminDb: Database): CreatorMorningStore {
  return {
    account: (userId) =>
      withCreatorAccount(db, userId, async (tx, creatorId) => {
        const [creator] = await tx
          .select({ timeZone: schema.creators.timezone })
          .from(schema.creators)
          .where(eq(schema.creators.id, creatorId));
        const [row] = await tx.select().from(table).where(eq(table.userId, userId));
        return {
          settings:
            row === undefined
              ? CREATOR_MORNING_ON
              : CreatorMorningSettingsSchema.parse({ enabled: row.enabled, hour: row.hour }),
          seenDay: row?.seenDay ?? null,
          timeZone: creator?.timeZone ?? 'Europe/Paris',
        };
      }),
    saveSettings: (userId, settings) =>
      withCreatorAccount(db, userId, async (tx) => {
        await tx
          .insert(table)
          .values({ userId, ...settings })
          .onConflictDoUpdate({ target: table.userId, set: { ...settings, updatedAt: sql`now()` } });
      }),
    seen: (userId, day) =>
      withCreatorAccount(db, userId, async (tx) => {
        // She may close her first card without ever opening her settings: the row begins with them as they were.
        await tx
          .insert(table)
          .values({ userId, ...CREATOR_MORNING_ON, seenDay: day })
          .onConflictDoUpdate({
            target: table.userId,
            set: { seenDay: sql`greatest(${table.seenDay}, ${day}::date)`, updatedAt: sql`now()` },
          });
      }),
    creatorAccounts: () =>
      withAdmin(adminDb, async (tx) => {
        const rows = await tx
          .select({ id: schema.user.id })
          .from(schema.user)
          .innerJoin(schema.creators, sql`${schema.user.creatorIds} = array[${schema.creators.id}]::uuid[]`)
          .where(sql`${schema.user.role} = 'creator' and ${schema.creators.archivedAt} is null`)
          .orderBy(schema.user.id);
        return rows.map((row) => row.id);
      }),
  };
}
