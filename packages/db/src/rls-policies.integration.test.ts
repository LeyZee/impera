import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createTestDb, type TestDb } from './test/test-db';

/**
 * What every policy of the catalogue must say, read from Postgres itself (audit des tests d'isolation, 06/11): a table
 * added tomorrow with a policy that forgets its tenant fails here, before any route could reach it. The rules:
 * - on a table with a `creator_id`, each permissive policy binds `app.creator_id` in what it lets read or touch
 *   (`USING`) and in what it lets write (`WITH CHECK`, or `USING` when Postgres reuses it);
 * - on a table without one, each permissive policy binds the person (`app.user_id`), the team's reach
 *   (`app.team_scope`, `app.account_role`) or the creator;
 * - no permissive policy is `true`;
 * - a table under RLS without any policy is closed to `nirvana_app`, and a table outside RLS it may reach is listed below.
 * An exception says why it holds; a new one is a decision, read by the reviewer of the policy.
 */

/** Policies that delegate their tenant to another table under RLS, or open on purpose: `table.policy` → why. */
const POLICY_EXCEPTIONS: Readonly<Record<string, string>> = {
  'announcements.team_insert':
    'agency-level, the owner or an active manager in his own name (app.team_scope, app.user_id): creator_id is whom an announcement is addressed to, a manager only to a creator of his own list, not a tenant (EQ-12)',
  'announcements.team_read':
    'agency-level (app.team_scope), a member those addressed to him through his own list (app.user_id): creator_id is an addressee, not a tenant (EQ-12)',
  'announcements.team_withdraw':
    'agency-level, the owner or its author in his own name (app.team_scope, app.user_id): creator_id is an addressee, not a tenant (EQ-12)',
  'chatter_weekly_samples.owner_or_mine_read':
    "agency-level, the owner (app.team_scope) or the member it names once approved (app.user_id): creator_id is whose conversations were drawn, not a tenant; the owner's queue spans every creator (ADR 0170 § 33)",
  'chatter_weekly_samples.owner_approve':
    'agency-level, the owner alone in his own name (app.team_scope, app.user_id), once, while pending: creator_id is whose conversations were drawn, not a tenant (ADR 0170 § 33)',
  'invoice_events.member_read': 'EXISTS on invoices, itself under RLS by member and team scope',
  'invoice_lines.member_read': 'EXISTS on invoices, itself under RLS by member and team scope',
  'invoice_pdf_copies.member_read': 'EXISTS on invoices, itself under RLS by member and team scope',
  'invoice_pdfs.member_read': 'EXISTS on invoices, itself under RLS by member and team scope',
  'pay_sale_claim_answers.member_read':
    'EXISTS on pay_sale_claims, itself under RLS by creator, member and team scope (trou 15, Sécurité #1026)',
  'mcp_grants.owner_insert':
    'agency-level, the owner alone in his own name (app.team_scope, app.user_id): creator_id is the creator an agent access is bound to, not a tenant (migration 0193)',
  'mcp_grants.owner_read':
    'agency-level, the owner alone (app.team_scope): creator_id is the creator an agent access is bound to, not a tenant (migration 0193)',
  'mcp_grants.owner_update':
    'agency-level, the owner alone (app.team_scope), last use and revocation only: creator_id is the creator an agent access is bound to, not a tenant (migration 0193)',
  'kill_switches.global_read':
    'creator_id IS NULL: the global switch, read by every creator (migration 0010)',
  'platform_chatter_account_periods.chatter_periods_read':
    "agency-level, the owner (app.team_scope), a manager for the creators of his own list, or the member himself (app.user_id): one member's figures span his creators, never open to a creator's account (ADR 0092, avenant du 24/12/2026)",
  'shift_swap_requests.requester_withdraw':
    'USING binds the creator; WITH CHECK names the member through team_members, under RLS',
  'shift_swap_requests.target_answer':
    'USING binds the creator; WITH CHECK names the member through team_members, under RLS',
};

/**
 * Under RLS without a policy: only `withAdmin` reads them (ADR 0068; an owner's removal, ADR 0096; the creators' Telegram channels, ADR 0080; the
 * calls to a platform's statistics, ADR 0081; the agency's key of the redirect service, ADR 0120 § 3).
 */
const CLOSED_TABLES = [
  'instagram_accounts',
  'instagram_apps',
  'instagram_connect_states',
  'link_service_credentials',
  'owner_removals',
  'password_reset_links',
  'sales_feed_stats_calls',
  'sending_keys',
  'telegram_arrivals',
  'telegram_channels',
  'telegram_invites',
  'telegram_link_codes',
  'telegram_private_links',
  'view_as_sessions',
  'view_as_settings',
  'x_accounts',
  'x_apps',
  'x_connect_states',
];

/**
 * Outside RLS and still reachable by `nirvana_app`, as data-model.md § RLS « Hors RLS » says, with why. A table that
 * comes here holds nothing of one creator, or is filtered by its module on a key the person cannot choose.
 */
const OPEN_TABLES: Readonly<Record<string, string>> = {
  account: 'Better Auth: read and written by the auth library on the session user',
  audit_log: 'who did what, written by every module; read by the agency (ADR 0028)',
  backup_requests: 'agency-level backup asks (ADR 0028)',
  backup_runs: 'agency-level backup history (ADR 0028)',
  creators: 'the tenants’ register; no DELETE for the application (ADR 0071, migration 0125)',
  passkey: 'Better Auth, on the session user',
  rate_limit_counters: 'counters keyed by a hash, no person’s data',
  restore_tests: 'agency-level restore history (ADR 0028)',
  sales_feed_cursors: 'where the reading of the sales register stands, agency level',
  sales_feed_models: 'link of a platform model to a creator, set by the owner (ADR 0050 § 3)',
  session: 'Better Auth, on the session user',
  two_factor: 'Better Auth, on the session user',
  user: 'Better Auth: the accounts, read by their module on the session',
  verification: 'Better Auth: short-lived codes keyed by a token',
  worker_heartbeats: 'liveness of the workers, no person’s data',
};

/**
 * Of those, the ones that still carry a `creator_id`: a link, never a creator's own data, kept outside RLS on purpose
 * because the sales register reads it before it knows which creator a line belongs to.
 */
const OPEN_WITH_CREATOR = ['sales_feed_models'];

const PolicySchema = z.object({
  table: z.string(),
  policy: z.string(),
  permissive: z.string(),
  cmd: z.string(),
  qual: z.string().nullable(),
  withCheck: z.string().nullable(),
  hasCreator: z.boolean(),
});
type Policy = z.infer<typeof PolicySchema>;

const CREATOR = `current_setting('app.creator_id'`;
const ANY_TENANT = /current_setting\('app\.(creator_id|user_id|team_scope|account_role)'/u;
const READS = new Set(['SELECT', 'UPDATE', 'DELETE', 'ALL']);
const WRITES = new Set(['INSERT', 'UPDATE', 'ALL']);

/** What is wrong with one policy, empty when it holds. */
function faults(policy: Policy): string[] {
  const found: string[] = [];
  const written = policy.withCheck ?? policy.qual;
  if (policy.qual === 'true' || policy.withCheck === 'true') found.push('true');
  if (policy.hasCreator) {
    if (READS.has(policy.cmd) && !(policy.qual ?? '').includes(CREATOR))
      found.push('USING without app.creator_id');
    if (WRITES.has(policy.cmd) && !(written ?? '').includes(CREATOR))
      found.push('WITH CHECK without app.creator_id');
  } else if (!ANY_TENANT.test(`${policy.qual ?? ''} ${policy.withCheck ?? ''}`)) {
    found.push('binds no tenant, member nor team scope');
  }
  return found;
}

describe('the policies of the catalogue (audit des tests d’isolation, 06/11)', () => {
  let test: TestDb;
  let policies: Policy[];

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const result = await test.admin.db.execute(sql`
      select p.tablename as "table", p.policyname as "policy", p.permissive, p.cmd, p.qual,
             p.with_check as "withCheck",
             exists (select 1 from information_schema.columns c
                      where c.table_schema = 'public' and c.table_name = p.tablename
                        and c.column_name = 'creator_id') as "hasCreator"
        from pg_policies p where p.schemaname = 'public' order by 1, 2`);
    policies = z.array(PolicySchema).parse(result.rows);
  });

  afterAll(async () => {
    await test.close();
  });

  it('every permissive policy binds its tenant, but for the exceptions said', () => {
    const wrong = policies
      .filter((p) => p.permissive === 'PERMISSIVE' && !(`${p.table}.${p.policy}` in POLICY_EXCEPTIONS))
      .flatMap((p) => faults(p).map((fault) => `${p.table}.${p.policy} (${p.cmd}): ${fault}`));
    expect(wrong).toEqual([]);
  });

  it('every exception still names a policy that needs it', () => {
    const needed = policies
      .filter((p) => p.permissive === 'PERMISSIVE' && faults(p).length > 0)
      .map((p) => `${p.table}.${p.policy}`);
    expect(Object.keys(POLICY_EXCEPTIONS).sort()).toEqual(needed.sort());
  });

  it('a table under RLS without a policy is listed and closed to the application', async () => {
    const result = await test.admin.db.execute(sql`
      select c.relname as name,
             has_table_privilege('nirvana_app', c.oid, 'SELECT, INSERT, UPDATE, DELETE') as reachable
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity
         and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname)
       order by 1`);
    const rows = z.array(z.object({ name: z.string(), reachable: z.boolean() })).parse(result.rows);
    expect(rows.map((r) => r.name)).toEqual(CLOSED_TABLES);
    expect(rows.filter((r) => r.reachable)).toEqual([]);
  });

  it('a table outside RLS that the application may reach is listed, and only the links said carry a creator_id', async () => {
    const result = await test.admin.db.execute(sql`
      select c.relname as name,
             exists (select 1 from information_schema.columns k
                      where k.table_schema = 'public' and k.table_name = c.relname
                        and k.column_name = 'creator_id') as "hasCreator"
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
         and has_table_privilege('nirvana_app', c.oid, 'SELECT, INSERT, UPDATE, DELETE')
       order by 1`);
    const rows = z.array(z.object({ name: z.string(), hasCreator: z.boolean() })).parse(result.rows);
    expect(rows.map((r) => r.name)).toEqual(Object.keys(OPEN_TABLES).sort());
    expect(rows.filter((r) => r.hasCreator).map((r) => r.name)).toEqual(OPEN_WITH_CREATOR);
  });
});
