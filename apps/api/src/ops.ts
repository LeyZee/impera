import {
  AuditEntryIdSchema,
  ConversationIdSchema,
  CreatorIdSchema,
  EventIdSchema,
  JOB_MAX_ATTEMPTS,
  jobKeyFor,
  KillSwitchIdSchema,
  KillSwitchScopeSchema,
  type JobName,
  newId,
  PlatformAccountIdSchema,
  queueNameFor,
  resumeRunAt,
  type KillSwitchScope,
} from '@impera/contracts';
import {
  and,
  decryptSecret,
  encryptSecret,
  eq,
  keyVersionOf,
  resetSecondFactor,
  revokeExtensionLinks,
  revokeSignIns,
  schema,
  sql,
  withAdmin,
  type Database,
  type EncryptionKey,
  type Transaction,
} from '@impera/db';
import { z } from 'zod';

import { publishSecurityAlert, roleOf } from './security-alerts';

/**
 * Operator commands run from a terminal on the server (operations.md, runbooks). Owner role: they act across
 * creators. Each one leaves an `audit_log` line with `user_id` null, the actor being whoever holds the server.
 */

export const KillSwitchInputSchema = z
  .object({
    active: z.boolean(),
    scope: KillSwitchScopeSchema,
    scopeId: z.uuid().nullable(),
    reason: z.string().min(1),
  })
  .refine((input) => (input.scope === 'global') === (input.scopeId === null), {
    message: 'global sans identifiant ; creator et conversation avec un identifiant',
  });
export type KillSwitchInput = z.infer<typeof KillSwitchInputSchema>;

/** The creator a scoped switch belongs to (RLS of `kill_switches`); `null` for the global one. */
async function creatorOf(
  tx: Transaction,
  scope: KillSwitchScope,
  scopeId: string | null,
): Promise<string | null> {
  if (scopeId === null) return null;
  if (scope === 'creator') return CreatorIdSchema.parse(scopeId);
  const [row] = await tx
    .select({ creatorId: schema.conversations.creatorId })
    .from(schema.conversations)
    .where(eq(schema.conversations.id, ConversationIdSchema.parse(scopeId)));
  if (row === undefined) throw new Error('Conversation introuvable');
  return row.creatorId;
}

/**
 * Turns a kill switch on or off (message-flow.md §6): the latest row of a scope decides, `respond` and `send`
 * re-read it on every run. Writes the switch, its `kill_switch_toggled` event and the audit line together.
 */
export async function setKillSwitch(adminDb: Database, input: KillSwitchInput): Promise<void> {
  const parsed = KillSwitchInputSchema.parse(input);
  return withAdmin(adminDb, async (tx) => {
    const creatorId = await creatorOf(tx, parsed.scope, parsed.scopeId);
    // Same lock and clock as the Dashboard's control (PUT /v1/agent/mode): a click and a command land in order.
    if (parsed.scope === 'creator' && creatorId !== null) {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`agent_mode:${creatorId}`}, 0))`);
    }
    const at = new Date();
    await tx.insert(schema.killSwitches).values({
      id: newId(KillSwitchIdSchema),
      scope: parsed.scope,
      scopeId: parsed.scopeId,
      creatorId,
      active: parsed.active,
      reason: parsed.reason,
      setBy: 'ops',
      setAt: sql`clock_timestamp()`,
    });
    await tx.insert(schema.domainEvents).values({
      id: newId(EventIdSchema),
      creatorId,
      type: 'kill_switch_toggled',
      payload: { scope: parsed.scope, scopeId: parsed.scopeId, active: parsed.active, reason: parsed.reason },
      actor: 'system',
      correlationId: `ops:${at.toISOString()}`,
      createdAt: at,
    });
    await tx.insert(schema.auditLog).values({
      id: newId(AuditEntryIdSchema),
      userId: null,
      action: parsed.active ? 'kill_switch.on' : 'kill_switch.off',
      entity: 'kill_switch',
      entityId: parsed.scopeId,
      details: { scope: parsed.scope, reason: parsed.reason },
    });
    if (!parsed.active) await answerWhoWaited(tx, parsed, creatorId, `ops:${at.toISOString()}`);
  });
}

/**
 * A fan who wrote while a switch was on stays `pending`: `respond` ran, saw the switch and did nothing. Lifting it
 * answers each of them now (recette R-G2); a switch still on elsewhere keeps `respond` doing nothing, as before.
 */
async function answerWhoWaited(
  tx: Transaction,
  input: KillSwitchInput,
  creatorId: string | null,
  correlationId: string,
): Promise<void> {
  const pending = eq(schema.conversations.state, 'pending');
  const waiting = await tx
    .select({ id: schema.conversations.id, creatorId: schema.conversations.creatorId })
    .from(schema.conversations)
    .where(
      input.scope === 'global'
        ? pending
        : input.scope === 'creator' && creatorId !== null
          ? and(pending, eq(schema.conversations.creatorId, creatorId))
          : and(pending, eq(schema.conversations.id, ConversationIdSchema.parse(input.scopeId))),
    )
    .orderBy(sql`${schema.conversations.lastInboundAt} asc nulls last`, schema.conversations.id);
  // One after the other, the longest wait first, as from the Dashboard (`setAgentMode`).
  const now = new Date();
  for (const [index, conversation] of waiting.entries()) {
    await tx.execute(sql`select public.enqueue_job(
      task => 'conversation.respond',
      payload => ${JSON.stringify({ creatorId: conversation.creatorId, conversationId: conversation.id, correlationId })}::jsonb,
      queue_name => ${queueNameFor(conversation.id)},
      run_at => ${resumeRunAt(index, now).toISOString()}::timestamptz,
      max_attempts => ${JOB_MAX_ATTEMPTS['conversation.respond']}::int,
      job_key => ${jobKeyFor('conversation.respond', conversation.id)}
    )`);
  }
}

/** The account of an e-mail, as typed on the command line; refuses one that does not exist. */
async function accountOf(tx: Transaction, email: string): Promise<string> {
  const [row] = await tx
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(eq(schema.user.email, email.trim().toLowerCase()));
  if (row === undefined) throw new Error('Aucun compte avec cet e-mail');
  return row.id;
}

/**
 * Signs out every dashboard session, or one user's (by e-mail), with their trusted devices (ADR 0046 § 3). Returns how
 * many sessions were revoked.
 */
export function revokeDashboardSessions(adminDb: Database, email: string | null): Promise<number> {
  return withAdmin(adminDb, async (tx) => {
    const account = email === null ? null : await accountOf(tx, email);
    const revoked = await revokeSignIns(tx, account);
    await revokeExtensionLinks(tx, account);
    await tx.insert(schema.auditLog).values({
      id: newId(AuditEntryIdSchema),
      userId: null,
      action: 'auth.sessions_revoked',
      entity: 'session',
      entityId: null,
      details: {
        scope: email === null ? 'all' : 'user',
        revoked: revoked.sessions,
        trustedDevices: revoked.trustedDevices,
      },
    });
    return revoked.sessions;
  });
}

/**
 * Puts one account's second factor back to zero from the server (ADR 0046 § 2): the owner who lost his phone and his
 * backup codes, who has nobody to send him a reset link. His sessions and trusted devices end; at his next sign-in,
 * with his password, he activates a new code. Never reachable from the dashboard.
 */
export function resetAccountSecondFactor(
  adminDb: Database,
  email: string,
): Promise<{ hadSecondFactor: boolean }> {
  return withAdmin(adminDb, async (tx) => {
    const userId = await accountOf(tx, email);
    const reset = await resetSecondFactor(tx, userId);
    await revokeExtensionLinks(tx, userId);
    await tx.insert(schema.auditLog).values({
      id: newId(AuditEntryIdSchema),
      userId: null,
      action: 'auth.second_factor_reset',
      entity: 'user',
      entityId: userId,
      details: {
        via: 'ops',
        hadSecondFactor: reset.hadSecondFactor,
        sessionsEnded: reset.sessions,
        trustedDevicesEnded: reset.trustedDevices,
        passkeysRemoved: reset.passkeys,
      },
    });
    // Told to the urgent groups (ADR 0046 § 8) when there was one to reset: a forgotten account set up anew is not.
    if (reset.hadSecondFactor) {
      await publishSecurityAlert(tx, null, {
        reason: 'second_factor_reset',
        userId,
        role: await roleOf(tx, userId),
        network: null,
        via: 'ops',
      });
    }
    return { hadSecondFactor: reset.hadSecondFactor };
  });
}

/**
 * After a key rotation (`SESSION_ENCRYPTION_KEYS=v2:…,v1:…`, rotate-secrets.md): re-seals every platform session
 * still under an older key with the newest one. Idempotent; returns how many were rewritten.
 */
export function reencryptPlatformSessions(
  adminDb: Database,
  keys: readonly EncryptionKey[],
): Promise<number> {
  const current = keys[0]?.version;
  if (current === undefined) throw new Error('SESSION_ENCRYPTION_KEYS est vide');
  return withAdmin(adminDb, async (tx) => {
    const rows = await tx
      .select({ id: schema.platformAccounts.id, sealed: schema.platformAccounts.sessionCiphertext })
      .from(schema.platformAccounts)
      .for('update');
    let rewritten = 0;
    for (const row of rows) {
      if (row.sealed === null || keyVersionOf(row.sealed) === current) continue;
      const session = decryptSecret(row.sealed, keys, row.id);
      await tx
        .update(schema.platformAccounts)
        .set({ sessionCiphertext: encryptSecret(session, keys, row.id) })
        .where(eq(schema.platformAccounts.id, row.id));
      rewritten += 1;
    }
    await tx.insert(schema.auditLog).values({
      id: newId(AuditEntryIdSchema),
      userId: null,
      action: 'connector.sessions_reencrypted',
      entity: 'platform_account',
      entityId: null,
      details: { keyVersion: current, rewritten },
    });
    return rewritten;
  });
}

/** A platform account as `pnpm ops:release-ai-account --list` shows it: never a session, only its state. */
export interface PlatformAccountLine {
  readonly id: string;
  readonly platform: string;
  readonly handle: string;
  readonly creator: string;
  readonly sessionState: string;
  readonly hasSession: boolean;
}

/** Every platform account of the agency, for the operator to find the one to release. */
export function listPlatformAccounts(adminDb: Database): Promise<readonly PlatformAccountLine[]> {
  return withAdmin(adminDb, async (tx) => {
    const rows = await tx
      .select({
        id: schema.platformAccounts.id,
        platform: schema.platformAccounts.platform,
        handle: schema.platformAccounts.handle,
        creator: schema.creators.displayName,
        sessionState: schema.platformAccounts.sessionState,
        sealed: schema.platformAccounts.sessionCiphertext,
      })
      .from(schema.platformAccounts)
      .innerJoin(schema.creators, eq(schema.creators.id, schema.platformAccounts.creatorId))
      .orderBy(schema.creators.displayName, schema.platformAccounts.handle);
    return rows.map(({ sealed, ...row }) => ({ ...row, hasSession: sealed !== null }));
  });
}

/**
 * Forgets the session stored for one platform account, and with it the platform member it pinned (P2-02): the next
 * « Sync » is a first one again, and pins whoever is logged in to the platform then. The way out when the first
 * « Sync » was made with the wrong account (an owner's own, a chatter's) instead of the AI's member (audit de
 * robustesse du 27/11). The account stops reading and writing until that « Sync »: nothing else is touched (messages,
 * fans, sales, its breaker). `false` when the account does not exist; idempotent.
 */
export function releasePlatformSession(adminDb: Database, platformAccountId: string): Promise<boolean> {
  const id = PlatformAccountIdSchema.parse(platformAccountId);
  return withAdmin(adminDb, async (tx) => {
    const [row] = await tx
      .select({
        creatorId: schema.platformAccounts.creatorId,
        sessionState: schema.platformAccounts.sessionState,
        sealed: schema.platformAccounts.sessionCiphertext,
      })
      .from(schema.platformAccounts)
      .where(eq(schema.platformAccounts.id, id))
      .for('update');
    if (row === undefined) return false;
    await tx
      .update(schema.platformAccounts)
      .set({
        sessionCiphertext: null,
        sessionOwner: null,
        sessionState: 'none',
        sessionUpdatedAt: new Date(),
      })
      .where(eq(schema.platformAccounts.id, id));
    await tx.insert(schema.auditLog).values({
      id: newId(AuditEntryIdSchema),
      userId: null,
      action: 'connector.session_released',
      entity: 'platform_account',
      entityId: id,
      details: { from: row.sessionState, hadSession: row.sealed !== null },
    });
    return true;
  });
}

/**
 * Jobs the command never puts back in the queue (bilan robustesse 10/12): each writes to a fan, and a run hours late
 * would say something out of time. Their conversation already waits for a human (« À répondre »), who answers it.
 * Nor the jobs that give the word back to Lyah or post in public (revue Sécurité du 10/12, ADR 0195): a late run would
 * hand her a conversation or publish a post nobody expects any more; the next run of their cron does it in time.
 */
const NEVER_REQUEUED_JOBS = [
  'conversation.respond',
  'conversation.send',
  'conversation.follow_up',
  'conversation.after_sale',
  'conversation.script_after_media',
  'conversation.resume_stopped',
  'conversation.round',
  'conversation.nudge',
  'conversation.release_age_cleared',
  'conversation.reopen',
  'telegram.channel_send',
] as const satisfies readonly JobName[];

const neverRequeued = (task: JobName): boolean => NEVER_REQUEUED_JOBS.some((job) => job === task);

/** The jobs given up on, by task: what `--list` prints before anything is put back. */
export async function countDeadJobs(
  adminDb: Database,
): Promise<readonly { readonly task: string; readonly count: number }[]> {
  const result = await adminDb.execute(sql`
    select task.identifier as task, count(*)::int as count
      from graphile_worker._private_jobs job
      join graphile_worker._private_tasks task on task.id = job.task_id
     where job.attempts >= job.max_attempts and job.locked_at is null
     group by 1
     order by 1`);
  return z.array(z.object({ task: z.string(), count: z.number().int() })).parse(result.rows);
}

export interface RequeueOutcome {
  /** The task is one the command never puts back (`NEVER_REQUEUED_JOBS`): nothing was read nor changed. */
  readonly refused: boolean;
  /** Its jobs given up on (of the creator, when one is named), held by no worker. */
  readonly found: number;
  /** Put back in the queue, attempts from zero: 0 in a dry run. */
  readonly requeued: number;
}

/**
 * Puts the jobs of a task given up on back in the queue (bilan robustesse 10/12, deploy.md § 2): their attempts from
 * zero, due now, through Graphile's own `reschedule_jobs`. A dry run unless `apply`: it only counts. Never a job a
 * worker holds, never one of `NEVER_REQUEUED_JOBS`. An applied run writes its `audit_log` line (`jobs.requeued`), in
 * the same transaction. Owner role: run from the server's `ops` service, never from a route.
 */
export function requeueDeadJobs(
  adminDb: Database,
  task: JobName,
  options: { readonly apply: boolean; readonly creatorId?: string },
): Promise<RequeueOutcome> {
  if (neverRequeued(task)) return Promise.resolve({ refused: true, found: 0, requeued: 0 });
  const creatorId = options.creatorId === undefined ? null : CreatorIdSchema.parse(options.creatorId);
  return withAdmin(adminDb, async (tx) => {
    const dead = await tx.execute(sql`
      select job.id::text as id
        from graphile_worker._private_jobs job
        join graphile_worker._private_tasks task on task.id = job.task_id
       where task.identifier = ${task}
         and job.attempts >= job.max_attempts
         and job.locked_at is null
         and (${creatorId}::text is null or job.payload->>'creatorId' = ${creatorId}::text)
       order by job.id
       for update of job`);
    const ids = z
      .array(z.object({ id: z.string() }))
      .parse(dead.rows)
      .map((row) => row.id);
    if (!options.apply || ids.length === 0) return { refused: false, found: ids.length, requeued: 0 };
    const moved = await tx.execute(sql`
      select id from graphile_worker.reschedule_jobs(
        array[${sql.join(
          ids.map((id) => sql`${id}::bigint`),
          sql`, `,
        )}]::bigint[],
        run_at => now(),
        attempts => 0)`);
    const requeued = moved.rows.length;
    await tx.insert(schema.auditLog).values({
      id: newId(AuditEntryIdSchema),
      userId: null,
      action: 'jobs.requeued',
      entity: 'job_task',
      entityId: task,
      details: { task, count: requeued, ...(creatorId === null ? {} : { creatorId }) },
    });
    return { refused: false, found: ids.length, requeued };
  });
}
