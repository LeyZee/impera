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
import { z } from 'zod';

import type { KeyActor } from '../../domain/sales-feed';
import type { XAccount, XAccountStore, XTokens } from '../../domain/x-account';

const { xAccounts: accounts, xApps: apps, xConnectStates: states } = schema;

/** The associated data each secret is sealed with: one copied elsewhere does not open there. */
const APP_CONTEXT = 'x_app';
const tokensContext = (creatorId: string): string => `x_tokens:${creatorId}`;
const verifierContext = (stateHash: string): string => `x_verifier:${stateHash}`;

const TokensSchema = z.strictObject({ accessToken: z.string(), renewalToken: z.string() });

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
 * The X application, the connected accounts and the consents in progress (ADR 0177 § 1), through the service role
 * only: the migration closes the three tables to `nirvana_app`. Secrets are sealed with CREDENTIALS_ENCRYPTION_KEYS.
 */
export function createXAccountStore(adminDb: Database, keys: readonly EncryptionKey[]): XAccountStore {
  const read = (row: typeof accounts.$inferSelect): XAccount => {
    const tokens = opened(row.tokensCiphertext, keys, tokensContext(row.creatorId));
    return {
      creatorId: row.creatorId,
      accountRef: row.accountRef,
      username: row.username,
      tokens: tokens === null ? null : TokensSchema.parse(JSON.parse(tokens)),
      accessExpiresAt: row.accessExpiresAt,
      connectedAt: row.connectedAt,
      lostAt: row.lostAt,
    };
  };
  const sealedTokens = (creatorId: string, { accessToken, renewalToken }: XTokens) => {
    const sealed = encryptSecret(
      JSON.stringify({ accessToken, renewalToken }),
      keys,
      tokensContext(creatorId),
    );
    return { tokensCiphertext: sealed, keyVersion: keyVersionOf(sealed) };
  };
  const entry = (action: string, creatorId: string, by: KeyActor) => ({
    id: newId(AuditEntryIdSchema),
    userId: by.userId,
    ip: by.ip,
    action,
    entity: 'creator',
    entityId: creatorId,
    details: {},
  });

  return {
    async app() {
      const [row] = await withAdmin(adminDb, (tx) => tx.select().from(apps));
      if (row === undefined) return null;
      return { clientId: row.clientId, secret: opened(row.secretCiphertext, keys, APP_CONTEXT) };
    },

    async saveApp({ clientId, secret }, at, by) {
      const sealed = encryptSecret(secret, keys, APP_CONTEXT);
      const values = { clientId, secretCiphertext: sealed, keyVersion: keyVersionOf(sealed), updatedAt: at };
      await withAdmin(adminDb, async (tx) => {
        await tx
          .insert(apps)
          .values({ singleton: true, createdAt: at, ...values })
          .onConflictDoUpdate({ target: apps.singleton, set: values });
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId: by.userId,
          ip: by.ip,
          action: 'x_app.saved',
          entity: 'x_app',
          entityId: null,
          details: { fingerprint: fingerprint(sealed) },
        });
      });
    },

    saveState({ verifier, ...state }) {
      return withAdmin(adminDb, async (tx) => {
        const [creator] = await tx
          .select({ id: schema.creators.id })
          .from(schema.creators)
          .where(eq(schema.creators.id, state.creatorId));
        if (creator === undefined) return false;
        // The consents never finished are dropped as a new one starts.
        await tx.delete(states).where(sql`${states.expiresAt} < now()`);
        const verifierCiphertext = encryptSecret(verifier, keys, verifierContext(state.stateHash));
        await tx.insert(states).values({ ...state, verifierCiphertext });
        return true;
      });
    },

    takeState(stateHash, userId, now) {
      return withAdmin(adminDb, async (tx) => {
        // Used once, in one statement. Another person's state is left in place: it is still theirs to use.
        const [row] = await tx
          .delete(states)
          .where(and(eq(states.stateHash, stateHash), eq(states.userId, userId)))
          .returning();
        if (row === undefined || row.expiresAt.getTime() <= now.getTime()) return null;
        const verifier = opened(row.verifierCiphertext, keys, verifierContext(stateHash));
        return verifier === null ? null : { creatorId: row.creatorId, verifier };
      });
    },

    async account(creatorId) {
      const [row] = await withAdmin(adminDb, (tx) =>
        tx.select().from(accounts).where(eq(accounts.creatorId, creatorId)),
      );
      return row === undefined ? null : read(row);
    },

    connect(creatorId, { accountRef, username, tokens, expiresAt }, at, by) {
      return withAdmin(adminDb, async (tx) => {
        const [holder] = await tx
          .select({ creatorId: accounts.creatorId })
          .from(accounts)
          .where(eq(accounts.accountRef, accountRef));
        if (holder !== undefined && holder.creatorId !== creatorId) return 'taken';
        const values = {
          accountRef,
          username,
          ...sealedTokens(creatorId, tokens),
          accessExpiresAt: expiresAt,
          connectedAt: at,
          renewingUntil: null,
          lostAt: null,
        };
        await tx
          .insert(accounts)
          .values({ creatorId, ...values })
          .onConflictDoUpdate({ target: accounts.creatorId, set: values });
        await tx.insert(schema.auditLog).values(entry('x_account.connected', creatorId, by));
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
        await tx.insert(schema.auditLog).values(entry('x_account.disconnected', creatorId, by));
        return true;
      });
    },

    async holdForRenewal(creatorId, now, until) {
      // Compared and written in one statement: of two passes, one alone gets the row.
      const [row] = await withAdmin(adminDb, (tx) =>
        tx
          .update(accounts)
          .set({ renewingUntil: until })
          .where(
            and(
              eq(accounts.creatorId, creatorId),
              sql`(${accounts.renewingUntil} is null or ${accounts.renewingUntil} < ${now.toISOString()}::timestamptz)`,
            ),
          )
          .returning(),
      );
      return row === undefined ? null : read(row);
    },

    async endRenewal({ creatorId, connectedAt }, outcome) {
      const values =
        outcome === null
          ? {}
          : 'lostAt' in outcome
            ? { lostAt: outcome.lostAt }
            : { ...sealedTokens(creatorId, outcome.tokens), accessExpiresAt: outcome.expiresAt };
      await withAdmin(adminDb, (tx) =>
        tx
          .update(accounts)
          .set({ ...values, renewingUntil: null })
          .where(and(eq(accounts.creatorId, creatorId), eq(accounts.connectedAt, connectedAt))),
      );
    },
  };
}

/**
 * After a rotation of CREDENTIALS_ENCRYPTION_KEYS, re-seals the application's secret and the tokens with the newest
 * one (runbooks/rotate-secrets.md); a consent in progress is started again instead. With `dryRun`, only says which
 * open. Re-running it is a no-op.
 */
export function resealXSecrets(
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
      .select({ creatorId: accounts.creatorId, sealed: accounts.tokensCiphertext })
      .from(accounts);
    const appRows = dryRun ? await appQuery : await appQuery.for('update');
    const accountRows = dryRun ? await accountQuery : await accountQuery.for('update');
    const rows = [
      ...appRows.map((row) => ({
        context: APP_CONTEXT,
        sealed: row.sealed,
        save: (sealed: Buffer) =>
          tx.update(apps).set({ secretCiphertext: sealed, keyVersion: keyVersionOf(sealed) }),
      })),
      ...accountRows.map((row) => ({
        context: tokensContext(row.creatorId),
        sealed: row.sealed,
        save: (sealed: Buffer) =>
          tx
            .update(accounts)
            .set({ tokensCiphertext: sealed, keyVersion: keyVersionOf(sealed) })
            .where(eq(accounts.creatorId, row.creatorId)),
      })),
    ];
    let rewritten = 0;
    const unreadable: string[] = [];
    for (const row of rows) {
      const secret = opened(row.sealed, keys, row.context);
      if (secret === null) unreadable.push(row.context);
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
        action: 'x_secrets.reencrypted',
        entity: 'x_app',
        entityId: null,
        details: { rewritten, keyVersion: current },
      });
    }
    return { total: rows.length, rewritten, unreadable };
  });
}
