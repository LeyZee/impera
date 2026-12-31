import { AuditEntryIdSchema, newId, PlatformSchema, type Platform } from '@impera/contracts';
import {
  and,
  decryptSecret,
  encryptSecret,
  eq,
  keyVersionOf,
  schema,
  withAdmin,
  type Database,
  type EncryptionKey,
} from '@impera/db';

import type { SendingKeyStore } from '../../domain/key-rights';

import { fingerprint, StoredRightsSchema, type ResealReport } from './sales-feed-keys';

const table = schema.sendingKeys;

/** Its own label: the reading key's ciphertext put here, or this one there, does not open. */
const contextOf = (platform: Platform): string => `sending_key:${platform}`;

/** `sending_keys` through the service role only (the migration closes it to `nirvana_app`), sealed like the first key. */
export function createSendingKeyStore(adminDb: Database, keys: readonly EncryptionKey[]): SendingKeyStore {
  return {
    async find(platform) {
      const [row] = await withAdmin(adminDb, (tx) =>
        tx.select().from(table).where(eq(table.platform, platform)),
      );
      if (row === undefined) return null;
      let key: string | null;
      try {
        key = decryptSecret(row.keyCiphertext, keys, contextOf(platform));
      } catch {
        key = null;
      }
      return {
        key,
        savedAt: row.savedAt,
        rights: StoredRightsSchema.parse(row.rights),
        readAt: row.rightsReadAt,
      };
    },

    async save(platform, key, rights, at, by) {
      const sealed = encryptSecret(key, keys, contextOf(platform));
      const values = {
        keyCiphertext: sealed,
        keyVersion: keyVersionOf(sealed),
        rights,
        rightsReadAt: at,
        savedAt: at,
      };
      await withAdmin(adminDb, async (tx) => {
        const [before] = await tx
          .select({ platform: table.platform })
          .from(table)
          .where(eq(table.platform, platform))
          .for('update');
        await tx
          .insert(table)
          .values({ platform, ...values })
          .onConflictDoUpdate({ target: table.platform, set: values });
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId: by.userId,
          ip: by.ip,
          action: before === undefined ? 'sending_key.connected' : 'sending_key.replaced',
          entity: 'sending_key',
          entityId: platform,
          details: { platform, fingerprint: fingerprint(key), rights: rights.rights },
        });
      });
    },

    async markRights(platform, savedAt, rights, at) {
      await withAdmin(adminDb, (tx) =>
        tx
          .update(table)
          .set({ rights, rightsReadAt: at })
          .where(and(eq(table.platform, platform), eq(table.savedAt, savedAt))),
      );
    },

    remove(platform, by) {
      return withAdmin(adminDb, async (tx) => {
        const removed = await tx
          .delete(table)
          .where(eq(table.platform, platform))
          .returning({ platform: table.platform });
        if (removed.length === 0) return false;
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId: by.userId,
          ip: by.ip,
          action: 'sending_key.disconnected',
          entity: 'sending_key',
          entityId: platform,
          details: { platform },
        });
        return true;
      });
    },
  };
}

/** Until when the sending key writes for each account of the platform: these ones `until`, every other none. */
export function createKeySendsMark(adminDb: Database) {
  const accounts = schema.platformAccounts;
  return async (platform: Platform, accountIds: readonly string[], until: Date | null): Promise<void> => {
    const told = new Set(until === null ? [] : accountIds);
    await withAdmin(adminDb, async (tx) => {
      const rows = await tx
        .select({ id: accounts.id, until: accounts.keySendsUntil })
        .from(accounts)
        .where(eq(accounts.platform, platform));
      for (const row of rows) {
        const next = told.has(row.id) ? until : null;
        if (row.until?.getTime() !== next?.getTime())
          await tx.update(accounts).set({ keySendsUntil: next }).where(eq(accounts.id, row.id));
      }
    });
  };
}

/** After a rotation of CREDENTIALS_ENCRYPTION_KEYS: the sending keys re-sealed, as `resealSalesFeedKeys` does. */
export function resealSendingKeys(
  adminDb: Database,
  keys: readonly EncryptionKey[],
  dryRun = false,
): Promise<ResealReport> {
  const current = keys[0]?.version;
  if (current === undefined) throw new Error('CREDENTIALS_ENCRYPTION_KEYS est vide');
  return adminDb.transaction(async (tx) => {
    const query = tx.select({ platform: table.platform, sealed: table.keyCiphertext }).from(table);
    const rows = dryRun ? await query : await query.for('update');
    let rewritten = 0;
    const unreadable: string[] = [];
    for (const row of rows) {
      const platform = PlatformSchema.parse(row.platform);
      let key: string;
      try {
        key = decryptSecret(row.sealed, keys, contextOf(platform));
      } catch {
        unreadable.push(`${platform} (envoi)`);
        continue;
      }
      if (dryRun || keyVersionOf(row.sealed) === current) continue;
      const sealed = encryptSecret(key, keys, contextOf(platform));
      await tx
        .update(table)
        .set({ keyCiphertext: sealed, keyVersion: keyVersionOf(sealed) })
        .where(eq(table.platform, platform));
      rewritten += 1;
    }
    if (rewritten > 0)
      await tx.insert(schema.auditLog).values({
        id: newId(AuditEntryIdSchema),
        userId: null,
        ip: null,
        action: 'sending_key.reencrypted',
        entity: 'sending_key',
        entityId: null,
        details: { rewritten, keyVersion: current },
      });
    return { total: rows.length, rewritten, unreadable };
  });
}
