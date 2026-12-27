import { sql } from 'drizzle-orm';
import { boolean, check, customType, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';

import { createdAt, timestampTz, updatedAt } from './columns';
import { creators } from './tenancy';

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });

/**
 * The agency's X application (ADR 0177 § 1): one row at most. Its id is public; its secret is sealed with
 * CREDENTIALS_ENCRYPTION_KEYS. FORCE RLS without any policy and revoked from `nirvana_app`: read and written through
 * `withAdmin` only.
 */
export const xApps = pgTable(
  'x_apps',
  {
    singleton: boolean('singleton').primaryKey().default(true),
    clientId: text('client_id').notNull(),
    secretCiphertext: bytea('secret_ciphertext').notNull(),
    keyVersion: text('key_version').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('x_apps_singleton_check', sql`${t.singleton}`),
    check('x_apps_client_id_check', sql`${t.clientId} ~ '^[A-Za-z0-9_-]{10,100}$'`),
  ],
).enableRLS();

/**
 * Her X account connected (ADR 0177 § 1): both tokens sealed together, since X replaces both at each renewal. One
 * row per creator, one creator per X account. Closed to the application role. Disconnecting removes the row, and the
 * tokens with it.
 */
export const xAccounts = pgTable(
  'x_accounts',
  {
    creatorId: uuid('creator_id')
      .primaryKey()
      .references(() => creators.id, { onDelete: 'cascade' }),
    accountRef: text('account_ref').notNull(),
    username: text('username').notNull(),
    tokensCiphertext: bytea('tokens_ciphertext').notNull(),
    keyVersion: text('key_version').notNull(),
    /** The end of the access token, a couple of hours after each renewal. */
    accessExpiresAt: timestampTz('access_expires_at').notNull(),
    connectedAt: timestampTz('connected_at').notNull(),
    /** Held by the one pass renewing the tokens: a renewal token serves once. */
    renewingUntil: timestampTz('renewing_until'),
    /** Since when X no longer renews the access: it has to be connected again. */
    lostAt: timestampTz('lost_at'),
  },
  (t) => [
    unique('x_accounts_account_ref_unique').on(t.accountRef),
    check('x_accounts_account_ref_check', sql`${t.accountRef} ~ '^[0-9]{1,19}$'`),
  ],
).enableRLS();

/**
 * One consent in progress: the hash of its state, for whom and by whom, used once, and the sealed proof that the one
 * who finishes it is the one who asked (PKCE). Closed like the two above.
 */
export const xConnectStates = pgTable('x_connect_states', {
  stateHash: text('state_hash').primaryKey(),
  creatorId: uuid('creator_id')
    .notNull()
    .references(() => creators.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull(),
  verifierCiphertext: bytea('verifier_ciphertext').notNull(),
  expiresAt: timestampTz('expires_at').notNull(),
}).enableRLS();
