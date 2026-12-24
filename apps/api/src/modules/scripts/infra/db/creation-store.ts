import {
  AuditEntryIdSchema,
  CreatorIdSchema,
  MediaSlotKindSchema,
  newId,
  OUR_SCRIPT_REF_PREFIX,
  ourScriptRef,
  PlatformAccountIdSchema,
  PlatformSchema,
  PlatformScriptIdSchema,
  PreparedCreationProblemSchema,
  PreparedCreationStatusSchema,
  PreparedScriptContentSchema,
} from '@impera/contracts';
import {
  and,
  eq,
  inArray,
  onCreatorList,
  schema,
  sql,
  withAdmin,
  withTenantMember,
  type Database,
  type Transaction,
} from '@impera/db';
import { z } from 'zod';

import { createdScriptOf, platformScriptOf, type StoredCreation } from '../../domain/creations';
import { platformDraftsOf } from '../../domain/platform-drafts';
import { platformScriptFingerprint } from '../../domain/platform-scripts';
import type { ClaimedCreation, CreationStore, CreationTries } from '../../domain/ports';
import { transferredSettings } from '../../domain/recognition';

import { writeSteps } from './platform-script-store';

const {
  auditLog,
  mediaPlatformRefs,
  platformAccounts,
  platformScriptBranches,
  platformScripts,
  preparedScriptCreations: creations,
  preparedScripts,
} = schema;

/** `{ [branchKey]: the platform's script id }`. */
const RefsSchema = z.record(z.string(), z.string());

/** How many creations one run of the job looks at: the rest is due at the next. */
const DUE_MAX = 50;

/** A script's creations, the latest asked first, in the caller's transaction and under its RLS. */
export async function creationsOf(tx: Transaction, preparedScriptId: string): Promise<StoredCreation[]> {
  const rows = await tx
    .select({ creation: creations, active: platformScripts.active })
    .from(creations)
    .leftJoin(
      platformScripts,
      and(
        eq(platformScripts.platformAccountId, creations.platformAccountId),
        eq(platformScripts.platformScriptRef, sql`${OUR_SCRIPT_REF_PREFIX} || ${creations.id}::text`),
      ),
    )
    .where(eq(creations.preparedScriptId, preparedScriptId))
    .orderBy(sql`${creations.askedAt} desc`, sql`${creations.id} desc`);
  return rows.map(({ creation, active }) => ({
    id: creation.id,
    status: PreparedCreationStatusSchema.parse(creation.status),
    content: PreparedScriptContentSchema.parse(creation.content),
    revision: creation.revision,
    problem: PreparedCreationProblemSchema.nullable().parse(creation.problem),
    problemAt: creation.problemAt,
    refusedStep: creation.refusedStep,
    refusalCode: creation.refusalCode,
    askedAt: creation.askedAt,
    createdOnPlatformAt: creation.createdOnPlatformAt,
    activatedAt: creation.activatedAt,
    retiredAt: creation.retiredAt,
    present: active === true,
  }));
}

function audit(
  tx: Transaction,
  action: string,
  of: { readonly preparedScriptId: string; readonly creatorId: string; readonly id: string },
  userId: string | null,
) {
  return tx.insert(auditLog).values({
    id: newId(AuditEntryIdSchema),
    userId,
    action,
    entity: 'prepared_script',
    entityId: of.preparedScriptId,
    details: { creatorId: of.creatorId, creationId: of.id },
  });
}

const MOVES = {
  activate: { from: 'created', action: 'prepared_script.activated' },
  retire: { from: 'created', action: 'prepared_script.retired' },
  stop: { from: 'asked', action: 'prepared_script.creation_stopped' },
  retry: { from: 'asked', action: 'prepared_script.creation_retried' },
} as const;

/** What a person does of a creation (ADR 0161 § 13): in his transaction, under her RLS and his scope. */
export function createDrizzleCreationStore(db: Database): CreationStore {
  const asTeam = <T>(creatorId: string, userId: string, no: T, run: (tx: Transaction) => Promise<T>) =>
    withTenantMember(db, creatorId, userId, async (tx, scope) => {
      const may = scope === 'owner' || (scope === 'agency' && (await onCreatorList(tx, userId, creatorId)));
      return may ? run(tx) : no;
    });
  return {
    ask: (creatorId, preparedScriptId, basedOnRevision, userId, now) =>
      asTeam(creatorId, userId, { kind: 'not_found' }, async (tx) => {
        const [script] = await tx
          .select()
          .from(preparedScripts)
          .where(and(eq(preparedScripts.id, preparedScriptId), eq(preparedScripts.creatorId, creatorId)))
          // Two clicks at once: the second waits here, then finds the first's creation.
          .for('update');
        if (script === undefined) return { kind: 'not_found' };
        if (script.state !== 'ready_to_copy' || script.revision !== basedOnRevision) return { kind: 'stale' };
        const id = crypto.randomUUID();
        const [row] = await tx
          .insert(creations)
          .values({
            id,
            preparedScriptId,
            creatorId,
            platformAccountId: script.platformAccountId,
            content: script.content,
            revision: script.revision,
            askedBy: userId,
            askedAt: now,
            nextTryAt: now,
          })
          .onConflictDoNothing()
          .returning({ id: creations.id });
        if (row === undefined) return { kind: 'busy' };
        await audit(tx, 'prepared_script.creation_asked', { preparedScriptId, creatorId, id }, userId);
        return { kind: 'asked', id };
      }),

    move: (creatorId, preparedScriptId, to, userId, now) =>
      asTeam<string | null>(creatorId, userId, null, async (tx) => {
        const { from, action } = MOVES[to];
        const values = {
          activate: { activatedAt: now },
          retire: { status: 'retiring', retiredAt: now, nextTryAt: now },
          stop: { status: 'stopped' },
          retry: { nextTryAt: now },
        }[to];
        const [row] = await tx
          .update(creations)
          .set(values)
          .where(
            and(
              eq(creations.preparedScriptId, preparedScriptId),
              eq(creations.creatorId, creatorId),
              eq(creations.status, from),
            ),
          )
          .returning({ id: creations.id });
        if (row === undefined) return null;
        await audit(tx, action, { preparedScriptId, creatorId, id: row.id }, userId);
        return row.id;
      }),
  };
}

/** The tries and the import's read of them, as the service role: out of any person (ADR 0026 § 1). */
export function createDrizzleCreationTries(adminDb: Database): CreationTries {
  /** Written only by the try that holds it, and only while nobody stopped it. */
  const mine = (claimed: ClaimedCreation) =>
    and(
      eq(creations.id, claimed.id),
      eq(creations.attempt, claimed.attempt),
      eq(creations.status, claimed.status),
    );

  return {
    due: (now) =>
      withAdmin(adminDb, async (tx) =>
        (
          await tx
            .select({ id: creations.id })
            .from(creations)
            .where(
              and(inArray(creations.status, ['asked', 'retiring']), sql`${creations.nextTryAt} <= ${now}`),
            )
            .orderBy(creations.nextTryAt, creations.id)
            .limit(DUE_MAX)
        ).map((row) => row.id),
      ),

    claim: (id, now, leaseUntil) =>
      withAdmin(adminDb, async (tx) => {
        const [row] = await tx
          .update(creations)
          .set({ attempt: sql`${creations.attempt} + 1`, nextTryAt: leaseUntil })
          .where(
            and(
              eq(creations.id, id),
              inArray(creations.status, ['asked', 'retiring']),
              sql`${creations.nextTryAt} <= ${now}`,
            ),
          )
          .returning();
        if (row === undefined) return null;
        const [account] = await tx
          .select({ platform: platformAccounts.platform })
          .from(platformAccounts)
          .where(eq(platformAccounts.id, row.platformAccountId));
        return {
          id: row.id,
          status: row.status === 'retiring' ? 'retiring' : 'asked',
          creatorId: CreatorIdSchema.parse(row.creatorId),
          platformAccountId: PlatformAccountIdSchema.parse(row.platformAccountId),
          platform: PlatformSchema.parse(account?.platform),
          content: PreparedScriptContentSchema.parse(row.content),
          attempt: row.attempt,
          sentAt: row.sentAt,
          refs: row.refs === null ? [] : Object.values(RefsSchema.parse(row.refs)),
          retiredAt: row.retiredAt,
        };
      }),

    knownRefs: (platformAccountId) =>
      withAdmin(adminDb, async (tx) => {
        const rows = await tx
          .select({ refs: creations.refs })
          .from(creations)
          .where(and(eq(creations.platformAccountId, platformAccountId), sql`${creations.refs} is not null`));
        return new Set(rows.flatMap((row) => Object.values(RefsSchema.parse(row.refs))));
      }),

    sending: (claimed, at) =>
      withAdmin(adminDb, async (tx) => {
        const rows = await tx
          .update(creations)
          .set({ sentAt: at })
          .where(mine(claimed))
          .returning({ id: creations.id });
        return rows.length === 1;
      }),

    hold: (claimed, problem, { now, next, exists }) =>
      withAdmin(adminDb, async (tx) => {
        await tx
          .update(creations)
          .set({
            problem,
            // The same problem goes on since it began.
            problemAt: sql`case when ${creations.problem} = ${problem} then ${creations.problemAt} else ${now} end`,
            nextTryAt: next,
            ...(exists === 'no' && { sentAt: null }),
          })
          .where(mine(claimed));
      }),

    wait: (claimed, next) =>
      withAdmin(adminDb, async (tx) => {
        await tx.update(creations).set({ nextTryAt: next }).where(mine(claimed));
      }),

    refuse: (claimed, step, code) =>
      withAdmin(adminDb, async (tx) => {
        await tx
          .update(creations)
          .set({ status: 'refused', refusedStep: step, refusalCode: code, problem: null, problemAt: null })
          .where(mine(claimed));
      }),

    block: (claimed, problem, now) =>
      withAdmin(adminDb, async (tx) => {
        await tx
          .update(creations)
          .set({ status: 'blocked', problem, problemAt: now, sentAt: null })
          .where(mine(claimed));
      }),

    created: (claimed, refs, now) =>
      withAdmin(adminDb, async (tx) => {
        const [row] = await tx.select().from(creations).where(eq(creations.id, claimed.id)).for('update');
        if (row?.refs !== null) return;
        const byBranch = Object.fromEntries(
          platformDraftsOf(claimed.content).map((draft, at) => {
            const ref = refs[at];
            if (ref === undefined) throw new Error('a branch without its platform id');
            return [draft.branchKey, ref];
          }),
        );
        const there = { refs: byBranch, createdOnPlatformAt: now, problem: null, problemAt: null };
        if (row.status !== 'asked') {
          // Stopped while the call was out: these scripts are ours and nobody waits for them, they go.
          await tx
            .update(creations)
            .set({ ...there, status: 'retiring', retiredAt: now, nextTryAt: now })
            .where(eq(creations.id, row.id));
          return;
        }
        // The version before it: still played to its end by whoever is in it, then taken away. Its going on with new
        // fans passes to this one, asked by a person who saw it active.
        const [before] = await tx
          .update(creations)
          .set({ status: 'retiring', retiredAt: now, nextTryAt: now })
          .where(and(eq(creations.preparedScriptId, row.preparedScriptId), eq(creations.status, 'created')))
          .returning({ activatedAt: creations.activatedAt });
        await tx
          .update(creations)
          .set({ ...there, status: 'created', activatedAt: before?.activatedAt == null ? null : now })
          .where(eq(creations.id, row.id));

        const mediaRefs = [
          ...new Set(
            claimed.content.steps.flatMap((step) =>
              step.branches.flatMap((branch) => branch.media.map((media) => media.ref)),
            ),
          ),
        ];
        const kinds = new Map(
          mediaRefs.length === 0
            ? []
            : (
                await tx
                  .select({ ref: mediaPlatformRefs.platformMediaId, kind: mediaPlatformRefs.kind })
                  .from(mediaPlatformRefs)
                  .where(
                    and(
                      eq(mediaPlatformRefs.platformAccountId, row.platformAccountId),
                      inArray(mediaPlatformRefs.platformMediaId, mediaRefs),
                    ),
                  )
              ).map((media) => [media.ref, MediaSlotKindSchema.parse(media.kind)] as const),
        );
        const script = platformScriptOf(claimed, refs, (ref) => kinds.get(ref) ?? null);
        const scriptId = newId(PlatformScriptIdSchema);
        await tx.insert(platformScripts).values({
          id: scriptId,
          creatorId: row.creatorId,
          platformAccountId: row.platformAccountId,
          platformScriptRef: script.ref.id,
          name: script.name,
          moment: script.moment,
          fingerprint: platformScriptFingerprint(script),
          syncedAt: now,
          versionAt: now,
          createdAt: now,
        });
        await writeSteps(tx, scriptId, row.creatorId, script);
        const settings = transferredSettings(claimed.content, new Map(Object.entries(byBranch)));
        if (settings.length > 0)
          await tx.insert(platformScriptBranches).values(
            settings.map((setting) => ({
              platformScriptId: scriptId,
              creatorId: row.creatorId,
              platformStepRef: setting.stepRef,
              branchOrder: setting.order,
              condition: setting.condition,
              updatedBy: row.askedBy,
            })),
          );
        await audit(tx, 'prepared_script.created_on_platform', row, null);
      }),

    removed: (claimed, now) =>
      withAdmin(adminDb, async (tx) => {
        const [row] = await tx
          .update(creations)
          .set({ status: 'removed', removedAt: now, problem: null, problemAt: null })
          .where(mine(claimed))
          .returning();
        if (row === undefined) return;
        await tx
          .update(platformScripts)
          .set({ active: false, deactivatedAt: now })
          .where(
            and(
              eq(platformScripts.platformAccountId, row.platformAccountId),
              eq(platformScripts.platformScriptRef, ourScriptRef(row.id)),
              eq(platformScripts.active, true),
            ),
          );
        await audit(tx, 'prepared_script.removed_from_platform', row, null);
      }),

    ofAccount: (platformAccountId) =>
      withAdmin(adminDb, async (tx) => {
        const rows = await tx
          .select({ id: creations.id, content: creations.content, refs: creations.refs })
          .from(creations)
          .where(
            and(
              eq(creations.platformAccountId, platformAccountId),
              inArray(creations.status, ['created', 'retiring']),
            ),
          )
          .orderBy(creations.askedAt, creations.id);
        return rows.map((row) =>
          createdScriptOf(row.id, PreparedScriptContentSchema.parse(row.content), RefsSchema.parse(row.refs)),
        );
      }),
  };
}
