import { createHash } from 'node:crypto';

import { AuditEntryIdSchema, newId } from '@impera/contracts';
import {
  and,
  decryptSecret,
  encryptSecret,
  eq,
  keyVersionOf,
  schema,
  sql,
  withAdmin,
  type Database,
  type EncryptionKey,
} from '@impera/db';

import type { InstagramAccount, InstagramAccountStore } from '../../domain/instagram-account';

const { instagramAccounts: accounts, instagramApps: apps, instagramConnectStates: states } = schema;

/** The associated data each secret is sealed with: one copied elsewhere does not open there. */
const APP_CONTEXT = 'instagram_app';
const tokenContext = (creatorId: string): string => `instagram_token:${creatorId}`;

/** 8 hex characters of the SHA-256 of a sealed value: tells a replacement in `audit_log`, nothing usable. */
const fingerprint = (sealed: Buffer): string => createHash('sha256').update(sealed).digest('hex').slice(0, 8);

function opened(sealed: Buffer, keys: readonly EncryptionKey[], context: string): string | null {
  try {
    return decryptSecret(sealed, keys, context);
  } catch {
    return null;
  }
}

/**
 * The Meta application, the connected accounts and the consents in progress (ADR 0120 § 1), through the service role
 * only: the migration closes the three tables to `nirvana_app`. Secrets are sealed with CREDENTIALS_ENCRYPTION_KEYS.
 */
export function createInstagramAccountStore(
  adminDb: Database,
  keys: readonly EncryptionKey[],
): InstagramAccountStore {
  const read = (row: typeof accounts.$inferSelect): InstagramAccount => ({
    creatorId: row.creatorId,
    username: row.username,
    accessToken: opened(row.tokenCiphertext, keys, tokenContext(row.creatorId)),
    connectedAt: row.connectedAt,
    expiresAt: row.expiresAt,
    refreshedAt: row.refreshedAt,
    lastReadAt: row.lastReadAt,
    failingSince: row.failingSince,
    callsWindowStart: row.callsWindowStart,
    callsInWindow: row.callsInWindow,
  });
  const sealedToken = (creatorId: string, token: string) => {
    const sealed = encryptSecret(token, keys, tokenContext(creatorId));
    return { tokenCiphertext: sealed, keyVersion: keyVersionOf(sealed) };
  };

  return {
    async app() {
      const [row] = await withAdmin(adminDb, (tx) => tx.select().from(apps));
      if (row === undefined) return null;
      return { appId: row.appId, secret: opened(row.secretCiphertext, keys, APP_CONTEXT) };
    },

    async saveApp(appId, secret, at, by) {
      const sealed = encryptSecret(secret, keys, APP_CONTEXT);
      const values = { appId, secretCiphertext: sealed, keyVersion: keyVersionOf(sealed), updatedAt: at };
      await withAdmin(adminDb, async (tx) => {
        await tx
          .insert(apps)
          .values({ singleton: true, createdAt: at, ...values })
          .onConflictDoUpdate({ target: apps.singleton, set: values });
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId: by.userId,
          ip: by.ip,
          action: 'instagram_app.saved',
          entity: 'instagram_app',
          entityId: null,
          details: { fingerprint: fingerprint(sealed) },
        });
      });
    },

    saveState(input) {
      return withAdmin(adminDb, async (tx) => {
        const [creator] = await tx
          .select({ id: schema.creators.id })
          .from(schema.creators)
          .where(eq(schema.creators.id, input.creatorId));
        if (creator === undefined) return false;
        // The consents never finished are dropped as a new one starts.
        await tx.delete(states).where(sql`${states.expiresAt} < now()`);
        await tx.insert(states).values(input);
        return true;
      });
    },

    takeState(stateHash, userId, now) {
      return withAdmin(adminDb, async (tx) => {
        // Used once, in one statement. Another person's state is left in place: it is still theirs to use.
        const [row] = await tx
          .delete(states)
          .where(and(eq(states.stateHash, stateHash), eq(states.userId, userId)))
          .returning({ creatorId: states.creatorId, expiresAt: states.expiresAt });
        return row !== undefined && row.expiresAt.getTime() > now.getTime() ? row.creatorId : null;
      });
    },

    async account(creatorId) {
      const [row] = await withAdmin(adminDb, (tx) =>
        tx.select().from(accounts).where(eq(accounts.creatorId, creatorId)),
      );
      return row === undefined ? null : read(row);
    },

    async accounts() {
      const rows = await withAdmin(adminDb, (tx) => tx.select().from(accounts).orderBy(accounts.creatorId));
      return rows.map(read);
    },

    connect(creatorId, token, at, by) {
      return withAdmin(adminDb, async (tx) => {
        const [holder] = await tx
          .select({ creatorId: accounts.creatorId })
          .from(accounts)
          .where(eq(accounts.accountRef, token.accountRef));
        if (holder !== undefined && holder.creatorId !== creatorId) return 'taken';
        const values = {
          accountRef: token.accountRef,
          username: token.username,
          ...sealedToken(creatorId, token.accessToken),
          expiresAt: token.expiresAt,
          connectedAt: at,
          refreshedAt: at,
          failingSince: null,
        };
        await tx
          .insert(accounts)
          .values({ creatorId, ...values })
          .onConflictDoUpdate({ target: accounts.creatorId, set: values });
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId: by.userId,
          ip: by.ip,
          action: 'instagram_account.connected',
          entity: 'creator',
          entityId: creatorId,
          details: {},
        });
        return 'connected';
      });
    },

    disconnect(creatorId, by) {
      return withAdmin(adminDb, async (tx) => {
        await tx.delete(states).where(eq(states.creatorId, creatorId));
        const removed = await tx
          .delete(accounts)
          .where(eq(accounts.creatorId, creatorId))
          .returning({ creatorId: accounts.creatorId });
        if (removed.length === 0) return false;
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId: by.userId,
          ip: by.ip,
          action: 'instagram_account.disconnected',
          entity: 'creator',
          entityId: creatorId,
          details: {},
        });
        return true;
      });
    },

    async saveToken(creatorId, token, at) {
      await withAdmin(adminDb, (tx) =>
        tx
          .update(accounts)
          .set({ ...sealedToken(creatorId, token.accessToken), expiresAt: token.expiresAt, refreshedAt: at })
          .where(eq(accounts.creatorId, creatorId)),
      );
    },

    async expire(creatorId, at) {
      await withAdmin(adminDb, (tx) =>
        tx.update(accounts).set({ expiresAt: at }).where(eq(accounts.creatorId, creatorId)),
      );
    },

    async recordRun(creatorId, run) {
      await withAdmin(adminDb, async (tx) => {
        const [row] = await tx
          .select({ failingSince: accounts.failingSince })
          .from(accounts)
          .where(eq(accounts.creatorId, creatorId))
          .for('update');
        // Disconnected while it was read: nothing to keep.
        if (row === undefined) return;
        await tx
          .update(accounts)
          .set({
            ...(run.failed
              ? { failingSince: row.failingSince ?? run.at }
              : { failingSince: null, lastReadAt: run.at }),
            callsWindowStart: run.callsWindowStart,
            callsInWindow: run.callsInWindow,
          })
          .where(eq(accounts.creatorId, creatorId));
      });
    },
  };
}

/**
 * After a rotation of CREDENTIALS_ENCRYPTION_KEYS, re-seals the application's secret and the tokens with the newest
 * one (runbooks/rotate-secrets.md). With `dryRun`, only says which open. Re-running it is a no-op.
 */
export function resealInstagramSecrets(
  adminDb: Database,
  keys: readonly EncryptionKey[],
  dryRun = false,
): Promise<{ readonly total: number; readonly rewritten: number; readonly unreadable: readonly string[] }> {
  const current = keys[0]?.version;
  if (current === undefined) throw new Error('CREDENTIALS_ENCRYPTION_KEYS est vide');
  return adminDb.transaction(async (tx) => {
    // A dry run only reads: it locks nothing, the check runs in a read-only transaction.
    const appQuery = tx.select({ sealed: apps.secretCiphertext }).from(apps);
    const accountQuery = tx
      .select({ creatorId: accounts.creatorId, sealed: accounts.tokenCiphertext })
      .from(accounts);
    const appRows = dryRun ? await appQuery : await appQuery.for('update');
    const accountRows = dryRun ? await accountQuery : await accountQuery.for('update');
    const rows = [
      ...appRows.map((row) => ({
        name: 'instagram_app',
        context: APP_CONTEXT,
        sealed: row.sealed,
        save: (sealed: Buffer) =>
          tx.update(apps).set({ secretCiphertext: sealed, keyVersion: keyVersionOf(sealed) }),
      })),
      ...accountRows.map((row) => ({
        name: `instagram_token:${row.creatorId}`,
        context: tokenContext(row.creatorId),
        sealed: row.sealed,
        save: (sealed: Buffer) =>
          tx
            .update(accounts)
            .set({ tokenCiphertext: sealed, keyVersion: keyVersionOf(sealed) })
            .where(eq(accounts.creatorId, row.creatorId)),
      })),
    ];
    let rewritten = 0;
    const unreadable: string[] = [];
    for (const row of rows) {
      const secret = opened(row.sealed, keys, row.context);
      if (secret === null) unreadable.push(row.name);
      else if (!dryRun && keyVersionOf(row.sealed) !== current) {
        await row.save(encryptSecret(secret, keys, row.context));
        rewritten += 1;
      }
    }
    if (rewritten > 0) {
      await tx.insert(schema.auditLog).values({
        id: newId(AuditEntryIdSchema),
        userId: null,
        ip: null,
        action: 'instagram_secrets.reencrypted',
        entity: 'instagram_app',
        entityId: null,
        details: { rewritten, keyVersion: current },
      });
    }
    return { total: rows.length, rewritten, unreadable };
  });
}
