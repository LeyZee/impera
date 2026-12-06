import { AsyncLocalStorage } from 'node:async_hooks';

import {
  TeamMemberStatusSchema,
  TeamRoleSchema,
  teamScopeFor,
  TenantJobSchema,
  UserRoleSchema,
  type TeamScope,
  type TenantJob,
} from '@impera/contracts';
import { and, eq, sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';

import * as schema from './schema';

export type Database = NodePgDatabase<typeof schema>;
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Isolation and access mode of a transaction, as Drizzle takes them. */
export type TransactionConfig = NonNullable<Parameters<Database['transaction']>[1]>;

/**
 * A read that spans several queries and must see one moment of the database (revue 09, G4): a conversation's state
 * and its drafts read in READ COMMITTED could straddle a commit and disagree.
 */
export const SNAPSHOT_READ: TransactionConfig = {
  isolationLevel: 'repeatable read',
  accessMode: 'read only',
};

/**
 * What the request being served may do to the database (EQ-19). While the owner or a manager reads a member's screen
 * (« Voir comme »), `readOnly` is set for the rest of the request: every transaction opened through a client of
 * `createDbClient` then starts `READ ONLY`, on the app connection and on the service one alike, so Postgres refuses
 * any write whatever the code that asks for it. Outside a request (a job, a script) there is no store and nothing
 * changes.
 */
export interface RequestMode {
  readOnly: boolean;
}
export const requestMode = new AsyncLocalStorage<RequestMode>();

/** SQLSTATE of a write refused in a read-only transaction (`read_only_sql_transaction`). */
export const READ_ONLY_TRANSACTION = '25006';

export interface DbClient {
  readonly db: Database;
  readonly pool: Pool;
  close(): Promise<void>;
}

/** One query of the pool, alone in a read-only transaction: its result, or the refusal of Postgres. */
async function readOnlyQuery(pool: Pool, args: readonly unknown[]): Promise<unknown> {
  // The callback form has no place in a request: refused rather than run outside the guard.
  if (args.some((arg) => typeof arg === 'function')) {
    throw new Error('a read-only request sends its queries as promises');
  }
  const client = await pool.connect();
  try {
    await client.query('begin read only');
    const run = client.query.bind(client);
    const result: unknown = await Reflect.apply(run, client, [...args]);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/**
 * A pool and its Drizzle handle. The app connects as `nirvana_app` (RLS applies), `withAdmin` as `impera_service`
 * (ADR 0087), the migrations and the ops scripts as `nirvana_admin`.
 */
export function createDbClient(connectionString: string, options: PoolConfig = {}): DbClient {
  const pool = new Pool({ connectionString, max: 10, ...options });
  const db = drizzle(pool, { schema, casing: 'snake_case' });
  // Every transaction of this client, whoever opens it (`withTenant`, `withMember`, `withAdmin`, a module's own),
  // reads the request's mode first: read only, it cannot go back to read-write once a query has run.
  const open = db.transaction.bind(db);
  const guarded: Database['transaction'] = (fn, config) =>
    open(async (tx) => {
      if (requestMode.getStore()?.readOnly === true) await tx.execute(sql`set transaction read only`);
      return fn(tx);
    }, config);
  db.transaction = guarded;
  // A query sent outside any transaction goes straight to the pool: in a read-only request it runs in a read-only
  // transaction of its own, so a write that skips `withMember` is refused like the others.
  const direct = pool.query.bind(pool);
  // Writable and configurable like any own property: the worker's pool is a Proxy whose `get` returns a bound copy,
  // and a frozen `query` breaks that Proxy's invariant, which stopped every cron (read_sales included).
  Object.defineProperty(pool, 'query', {
    writable: true,
    configurable: true,
    value: (...args: unknown[]): unknown =>
      requestMode.getStore()?.readOnly === true
        ? readOnlyQuery(pool, args)
        : Reflect.apply(direct, pool, args),
  });
  return { db, pool, close: () => pool.end() };
}

/**
 * Runs `fn` in a transaction scoped to one creator: every RLS policy compares `creator_id` with this value, so
 * nothing of another creator is visible or writable. `set_config(…, true)` is `SET LOCAL`: it ends with the
 * transaction and never leaks to the next user of the pooled connection.
 */
export function withTenant<T>(
  db: Database,
  creatorId: string,
  fn: (tx: Transaction) => Promise<T>,
  config?: TransactionConfig,
): Promise<T> {
  return db.transaction(async (tx) => {
    // No job's name here, said outright: the policies written for a job (`withTenantJob`) never pass.
    await tx.execute(
      sql`select set_config('app.creator_id', ${creatorId}, true), set_config('app.job', '', true)`,
    );
    return fn(tx);
  }, config);
}

/**
 * Runs `fn` in a transaction scoped to one creator, for a named background job: as `withTenant`, plus `app.job`, which
 * the job's own policies ask for. A user's session never sets it, so these policies open nothing to an account; and
 * the job writes one creator at a time, where the service role would cross them all. `SET LOCAL`, as the rest. The
 * name is one of the closed list (`TenantJobSchema`, contracts): any other throws before anything is set.
 */
export function withTenantJob<T>(
  db: Database,
  creatorId: string,
  job: TenantJob,
  fn: (tx: Transaction) => Promise<T>,
  config?: TransactionConfig,
): Promise<T> {
  return db.transaction(async (tx) => {
    const name = TenantJobSchema.parse(job);
    await tx.execute(
      sql`select set_config('app.creator_id', ${creatorId}, true), set_config('app.job', ${name}, true)`,
    );
    return fn(tx);
  }, config);
}

/**
 * Runs `fn` in a transaction scoped to one dashboard account, for the agency's tables without `creator_id` (team,
 * pay; ADR 0023). The scope is derived here, inside the transaction, from the database and never from the caller:
 * `owner` for the owner, `agency` for a manager while `active`, `self` for anyone else, including an unknown account.
 * Every team policy reads `app.user_id` and `app.team_scope`; outside this function they are unset and match nothing.
 */
export function withMember<T>(
  db: Database,
  userId: string,
  fn: (tx: Transaction, scope: TeamScope) => Promise<T>,
  config?: TransactionConfig,
): Promise<T> {
  return db.transaction(async (tx) => {
    // An account's session never carries a job's name (`withTenantJob`), nor a closing it has not entered
    // (`enterPayClosing`): emptied outright.
    await tx.execute(
      sql`select set_config('app.user_id', ${userId}, true), set_config('app.job', '', true), set_config('app.pay_closing', '', true)`,
    );
    const [account] = await tx
      .select({ role: schema.user.role })
      .from(schema.user)
      .where(eq(schema.user.id, userId));
    // His own row only: the scope is not set yet, so the policy lets him read nothing else.
    const [member] = await tx
      .select({ teamRole: schema.teamMembers.teamRole, status: schema.teamMembers.status })
      .from(schema.teamMembers)
      .where(eq(schema.teamMembers.userId, userId));
    const role = UserRoleSchema.safeParse(account?.role);
    // The account's role as the base holds it (CR-02): a creator who came this way by mistake stays a creator to the
    // restrictive policies that read it, never the agency. Unset for an unknown account.
    if (role.success) await tx.execute(sql`select set_config('app.account_role', ${role.data}, true)`);
    const scope = role.success
      ? teamScopeFor(
          role.data,
          member === undefined
            ? null
            : {
                teamRole: TeamRoleSchema.parse(member.teamRole),
                status: TeamMemberStatusSchema.parse(member.status),
              },
        )
      : 'self';
    await tx.execute(sql`select set_config('app.team_scope', ${scope}, true)`);
    return fn(tx, scope);
  }, config);
}

/** The creator's own account does not open a creator's reading (CR-02): not a `creator`, or not linked to exactly one. */
export class NotACreatorAccount extends Error {
  constructor() {
    super('withCreatorAccount: the account is not a creator linked to one creator');
    this.name = 'NotACreatorAccount';
  }
}

/**
 * Runs `fn` in a transaction as a creator's own account (CR-02, ADR 0042 § 2): the only path of every route of her
 * space. Inside the transaction it reads `user.role` and the one creator linked to the account (a constraint holds it
 * to exactly one), never from the caller, then sets `app.user_id`, `app.account_role` (`creator`) and
 * `app.creator_id`, all `SET LOCAL`. The tenant policies then show her creator only, and the restrictive policies
 * that read `app.account_role` close to her what the agency alone reads or writes. Any other account throws.
 */
export function withCreatorAccount<T>(
  db: Database,
  userId: string,
  fn: (tx: Transaction, creatorId: string) => Promise<T>,
  config?: TransactionConfig,
): Promise<T> {
  return db.transaction(async (tx) => {
    const [account] = await tx
      .select({ role: schema.user.role, creatorIds: schema.user.creatorIds })
      .from(schema.user)
      .where(eq(schema.user.id, userId));
    const [creatorId, ...others] = account?.creatorIds ?? [];
    if (account?.role !== 'creator' || creatorId === undefined || others.length > 0)
      throw new NotACreatorAccount();
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true), set_config('app.job', '', true)`);
    await tx.execute(sql`select set_config('app.account_role', 'creator', true)`);
    await tx.execute(sql`select set_config('app.creator_id', ${creatorId}, true)`);
    return fn(tx, creatorId);
  }, config);
}

/**
 * `withMember` inside one creator, for the tables that carry both `creator_id` and `member_id` (shifts and templates,
 * later the shift reports; ADR 0023 § Données et RLS): their policies ask for the creator and for the member himself
 * or the scope `owner` | `agency`. A reader of several creators loops, one transaction per creator.
 */
export function withTenantMember<T>(
  db: Database,
  creatorId: string,
  userId: string,
  fn: (tx: Transaction, scope: TeamScope) => Promise<T>,
  config?: TransactionConfig,
): Promise<T> {
  return withMember(
    db,
    userId,
    async (tx, scope) => {
      await tx.execute(sql`select set_config('app.creator_id', ${creatorId}, true)`);
      return fn(tx, scope);
    },
    config,
  );
}

/**
 * Whether the creator is on the person's own list (`user.creator_ids`): the rule that bounds an active manager to the
 * creators he follows, for what reads her figures and her vault (ADR 0081 § 5, fiche vault-sync). Read in the caller's
 * transaction; the scope (`owner` | `agency`) is the caller's to check.
 */
export async function onCreatorList(tx: Transaction, userId: string, creatorId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(and(eq(schema.user.id, userId), sql`${creatorId}::uuid = any(${schema.user.creatorIds})`));
  return row !== undefined;
}

/** The creators of the person's own list (`user.creator_ids`), read in the caller's transaction. */
export async function creatorListOf(tx: Transaction, userId: string): Promise<readonly string[]> {
  const [row] = await tx
    .select({ creatorIds: schema.user.creatorIds })
    .from(schema.user)
    .where(eq(schema.user.id, userId));
  return row?.creatorIds ?? [];
}

/**
 * The team members an active manager reaches (avenant du 04/12/2026 à l'ADR 0023): his own record, and those whose
 * account follows at least one creator of his own list. A member who works only for other creators is out of reach,
 * as if he did not exist. Read in the caller's transaction, under its policies; the scope (`agency`) is the caller's to
 * check: the owner is never bounded here.
 */
export async function membersInReach(tx: Transaction, userId: string): Promise<ReadonlySet<string>> {
  const rows = await tx
    .select({ id: schema.teamMembers.id })
    .from(schema.teamMembers)
    .innerJoin(schema.user, eq(schema.user.id, schema.teamMembers.userId))
    .where(
      sql`(${schema.teamMembers.userId} = ${userId} or ${schema.user.creatorIds} && (select u.creator_ids from "user" u where u.id = ${userId}))`,
    );
  return new Set(rows.map((row) => row.id));
}

/**
 * The members whose pay an active manager reads (Charles, 04/12/2026): his own, and those of `membersInReach` who are not
 * managers. Another manager's rate, pay, bonuses, penalties, invoices and file are the owner's alone, whatever his
 * creators; his planning and his activity stay in reach. Same transaction and same scope rule as `membersInReach`.
 */
export async function payInReach(tx: Transaction, userId: string): Promise<ReadonlySet<string>> {
  const rows = await tx
    .select({ id: schema.teamMembers.id })
    .from(schema.teamMembers)
    .innerJoin(schema.user, eq(schema.user.id, schema.teamMembers.userId))
    .where(
      sql`(${schema.teamMembers.userId} = ${userId} or (${schema.teamMembers.teamRole} <> 'manager' and ${schema.user.creatorIds} && (select u.creator_ids from "user" u where u.id = ${userId})))`,
    );
  return new Set(rows.map((row) => row.id));
}

/** Whether one member is within an active manager's reach (`membersInReach`). */
export async function memberInReach(tx: Transaction, userId: string, memberId: string): Promise<boolean> {
  return (await membersInReach(tx, userId)).has(memberId);
}

/**
 * Moves a `withMember` or `withTenantMember` transaction to another creator, for what touches several creators at
 * once: a reader of several creators, a swap of shifts on two creators, a leave whose approval reads every creator of
 * the member (ADR 0031). Still `SET LOCAL`. `allowed` is the list the caller checked first (the creators that exist,
 * the two of a swap, those of the member): a creator outside it throws, so that no caller opens a creator it did not
 * check. The policies still decide what the scope reads and writes in her.
 */
export async function enterCreator(
  tx: Transaction,
  creatorId: string,
  allowed: readonly string[],
): Promise<void> {
  if (!allowed.includes(creatorId)) throw new Error('enterCreator: creator outside the allowed list');
  await tx.execute(sql`select set_config('app.creator_id', ${creatorId}, true)`);
}

/**
 * Runs `fn` in a transaction on the service connection (BYPASSRLS, rights on rows only: ADR 0087), for what crosses
 * tenants or reads a table closed to the app role. Callers are named `*Unscoped` so a review sees every place that
 * crosses tenants. The name is older than the service role: `adminDb` is this connection, never the owner's.
 */
export function withAdmin<T>(adminDb: Database, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return adminDb.transaction(fn);
}

/**
 * The advisory lock (member, pay period) of ADR 0023 § Paie: every write to a shift report takes it, and so does the
 * validation of the member's pay for that period (EQ-04), so that a late report and a validation never cross. Held
 * until the transaction ends; the policies do not hide it. `period` is the period's first day (`PayPeriod`).
 */
export async function lockMemberPeriod(tx: Transaction, memberId: string, period: string): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`payroll.member_period:${memberId}:${period}`}, 0))`,
  );
}

/**
 * Inside a validation that holds `payroll.close`, an active manager reads every member's pay (`readsMemberPay`): the
 * period's closing is the whole team's, and counts the pay of the managers he never reads elsewhere. Until the
 * transaction ends (`SET LOCAL`); only the validation calls it, and returns only the statement it validates.
 */
export async function enterPayClosing(tx: Transaction): Promise<void> {
  await lockPayrollClose(tx);
  await tx.execute(sql`select set_config('app.pay_closing', 'on', true)`);
}

/**
 * The lock of a period's closing (ADR 0032), global: the validation of a statement, the recalculation of a period's
 * drafts, the writes of tiers, goals and the payout minimum, and pay rules from a checked fortnight that has begun
 * (ADR 0084 § 2) take it, always before `lockMemberPeriod`. A report never takes it: the registry of counted reports
 * sends one validated during a closing to the next open period.
 */
export async function lockPayrollClose(tx: Transaction): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('payroll.close', 0))`);
}
