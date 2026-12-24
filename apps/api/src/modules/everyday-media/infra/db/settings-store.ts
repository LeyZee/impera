import {
  AuditEntryIdSchema,
  EverydaySettingsSchema,
  newId,
  type CreatorId,
  type EverydaySettings,
} from '@impera/contracts';
import { eq, schema, withTenantMember, type Database, type Transaction } from '@impera/db';

import { EverydayForbidden } from '../../domain/errors';
import { NO_SETTINGS } from '../../domain/sending';

const { auditLog, everydaySettings } = schema;

/** The owner's settings in the caller's transaction, under its reader's policies; off and empty while never typed. */
export async function settingsIn(tx: Transaction, creatorId: string): Promise<EverydaySettings> {
  const [row] = await tx
    .select({
      enabled: everydaySettings.enabled,
      beforePurchase: everydaySettings.beforePurchase,
      perWeek: everydaySettings.perWeek,
    })
    .from(everydaySettings)
    .where(eq(everydaySettings.creatorId, creatorId));
  return row === undefined ? NO_SETTINGS : EverydaySettingsSchema.parse(row);
}

/** Whether Lyah may send her everyday media, and how many (ADR 0203 § 9): the owner's alone, both ways. */
export interface EverydaySettingsStore {
  read(creatorId: CreatorId, userId: string): Promise<EverydaySettings>;
  /** The whole setting, audited without its numbers; the same again writes nothing. */
  write(
    creatorId: CreatorId,
    userId: string,
    settings: EverydaySettings,
    now: Date,
  ): Promise<EverydaySettings>;
}

export function createDrizzleEverydaySettings(db: Database): EverydaySettingsStore {
  const asOwner = <T>(creatorId: CreatorId, userId: string, fn: (tx: Transaction) => Promise<T>) =>
    withTenantMember(db, creatorId, userId, (tx, scope) => {
      if (scope !== 'owner') throw new EverydayForbidden();
      return fn(tx);
    });
  return {
    read: (creatorId, userId) => asOwner(creatorId, userId, (tx) => settingsIn(tx, creatorId)),
    write: (creatorId, userId, settings, now) =>
      asOwner(creatorId, userId, async (tx) => {
        const before = await settingsIn(tx, creatorId);
        if (
          before.enabled === settings.enabled &&
          before.beforePurchase === settings.beforePurchase &&
          before.perWeek === settings.perWeek
        )
          return before;
        const set = { ...settings, updatedBy: userId, updatedAt: now };
        await tx
          .insert(everydaySettings)
          .values({ creatorId, ...set })
          .onConflictDoUpdate({ target: everydaySettings.creatorId, set });
        await tx.insert(auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'everyday_settings.update',
          entity: 'creator',
          entityId: creatorId,
          details: { enabled: settings.enabled },
        });
        return settings;
      }),
  };
}
