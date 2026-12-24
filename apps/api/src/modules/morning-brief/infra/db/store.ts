import { MorningBriefSettingsSchema, type MorningBriefSettings } from '@impera/contracts';
import { eq, schema, sql, withMember, type Database } from '@impera/db';

import { MORNING_BRIEF_OFF, type MorningBriefAccount } from '../../domain/settings';

const table = schema.morningBriefSettings;

/** His own row, under his member context (`withMember`): the policy opens no other. */
export interface MorningBriefStore {
  account(userId: string): Promise<MorningBriefAccount>;
  saveSettings(userId: string, settings: MorningBriefSettings): Promise<void>;
  /** « C'est vu » on the brief of `day`; an older day never brings a brief back. */
  seen(userId: string, day: string): Promise<void>;
}

export function createMorningBriefStore(db: Database): MorningBriefStore {
  return {
    account: (userId) =>
      withMember(db, userId, async (tx) => {
        const [row] = await tx.select().from(table).where(eq(table.userId, userId));
        if (row === undefined) return { settings: MORNING_BRIEF_OFF, seenDay: null };
        const { enabled, hour, silentFromDays, seenDay } = row;
        return { settings: MorningBriefSettingsSchema.parse({ enabled, hour, silentFromDays }), seenDay };
      }),
    saveSettings: (userId, settings) =>
      withMember(db, userId, async (tx) => {
        await tx
          .insert(table)
          .values({ userId, ...settings })
          .onConflictDoUpdate({ target: table.userId, set: { ...settings, updatedAt: sql`now()` } });
      }),
    seen: (userId, day) =>
      withMember(db, userId, async (tx) => {
        await tx
          .update(table)
          .set({ seenDay: sql`greatest(${table.seenDay}, ${day}::date)`, updatedAt: sql`now()` })
          .where(eq(table.userId, userId));
      }),
  };
}
