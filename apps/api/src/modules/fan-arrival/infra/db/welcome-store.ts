import {
  WelcomeGestureSchema,
  WelcomeStepSchema,
  type ArrivalMedia,
  type CreatorId,
} from '@impera/contracts';
import {
  and,
  eq,
  onCreatorList,
  schema,
  sql,
  withTenantMember,
  type Database,
  type Transaction,
} from '@impera/db';
import { z } from 'zod';

import type { WelcomeStore } from '../../domain/ports';
import type { VaultMediaFacts, VersionToAdd } from '../../domain/welcome';

import { versionOf } from './store';

const texts = schema.arrivalTexts;
const reads = schema.welcomeReads;
const writes = schema.welcomeWrites;

/** As on the arrival page: a read never holds a connection of the small server longer than this. */
const STATEMENT_TIMEOUT = '15s';
/** Enough past chains to find the one to come back to. */
const WRITES_MAX = 50;
/** The window shows them all: past this, the oldest wait. */
const FREE_MEDIA_MAX = 300;

const KINDS: Readonly<Record<string, Exclude<ArrivalMedia, 'none'>>> = {
  image: 'photo',
  video: 'video',
  audio: 'voice',
};
const StepsSchema = z.array(WelcomeStepSchema);
const ReadStepsSchema = z.array(
  z.object({ text: z.string(), mediaRefs: z.array(z.string()), delaySeconds: z.number() }),
);
const VaultRowsSchema = z.array(
  z.object({
    ref: z.string(),
    kind: z.enum(['image', 'video', 'audio']).transform((kind) => KINDS[kind] ?? 'photo'),
    seconds: z.number().nullable(),
    gone: z.boolean(),
    for_sale: z.boolean(),
    uploaded_at: z.union([z.string(), z.date()]).transform((at) => new Date(at)),
    folder: z.string().nullable(),
    blurhash: z.string().nullable(),
  }),
);

/**
 * Her vault's media, each with whether it is sold: a paid step of a script active there, a script in preparation, a
 * drop she made for a script, or a message a fan was asked a price for. Offered to every new subscriber, it could no
 * longer be sold (ADR 0145 § 2).
 */
async function vaultRows(tx: Transaction, creatorId: string, refs: readonly string[] | null) {
  const wanted =
    refs === null
      ? sql`r.removed_at is null`
      : sql`r.platform_media_id in (${sql.join(
          refs.map((ref) => sql`${ref}`),
          sql`, `,
        )})`;
  const rows = await tx.execute(sql`
    with priced as (
      select distinct media ->> 'ref' as ref
        from messages m cross join lateral jsonb_array_elements(m.platform_media) media
       where m.creator_id = ${creatorId}::uuid and m.direction = 'outbound' and m.price_minor > 0
    )
    select r.platform_media_id as ref, r.kind, r.duration_seconds as seconds, r.removed_at is not null as gone,
           r.platform_created_at as uploaded_at, r.folder_name as folder,
           r.preview_blurhash as blurhash,
           (r.platform_media_id in (select ref from priced where ref is not null)
             or ${schema.mediaInScript(sql`r.media_asset_id`)}
             or exists (
               select 1 from platform_script_step_media sm
                 join platform_scripts ps on ps.id = sm.platform_script_id and ps.active
                 join platform_script_steps st on st.platform_script_id = sm.platform_script_id
                   and st.position = sm.position
                where ps.platform_account_id = r.platform_account_id and sm.role = 'sold'
                  and sm.platform_media_ref = r.platform_media_id and st.price_minor > 0)
             or exists (
               select 1 from prepared_scripts p
                where p.creator_id = r.creator_id
                  and strpos(p.content::text, to_json(r.platform_media_id)::text) > 0)) as for_sale
      from media_platform_refs r
     where r.creator_id = ${creatorId}::uuid and ${wanted}
     order by r.platform_created_at desc, r.platform_media_id`);
  return VaultRowsSchema.parse(rows.rows);
}

/** A draft is dated just after what is in place: it was left behind by it. */
const dated = (pasted: boolean) => (pasted ? sql`now()` : sql`now() + interval '1 millisecond'`);

async function addVersions(
  tx: Transaction,
  creatorId: string,
  userId: string,
  versions: readonly VersionToAdd[],
): Promise<void> {
  if (versions.length === 0) return;
  await tx.insert(texts).values(
    versions.map(({ slot, step, pasted }) => ({
      id: crypto.randomUUID(),
      creatorId,
      slot,
      texts: step === null ? [] : [step.text],
      // A media her synchronised vault does not have yet is kept as a photo: its id is what counts.
      media: step?.media ? (step.media.kind ?? 'photo') : 'none',
      mediaSeconds: secondsOf(step?.media?.seconds ?? null, step?.media?.kind ?? null),
      mediaRefs: step?.media?.refs ?? [],
      delaySeconds: step?.delaySeconds ?? null,
      pasted,
      createdBy: userId,
      createdAt: dated(pasted),
    })),
  );
}

/** Kept only where the table takes it: a video or a voice note, within the form's bounds. */
const secondsOf = (seconds: number | null, kind: string | null): number | null =>
  seconds === null || seconds < 1 || seconds > 600 || kind === 'photo' ? null : seconds;

export function createDrizzleWelcomeStore(db: Database): WelcomeStore {
  /** The owner, or an active manager who has her on his list, in her tenant; `null` for anyone else. */
  const asTeam = <T>(
    creatorId: CreatorId,
    userId: string,
    run: (tx: Transaction, owner: boolean) => Promise<T>,
  ): Promise<T | null> =>
    withTenantMember(db, creatorId, userId, async (tx, scope) => {
      if (scope === 'self' || (scope !== 'owner' && !(await onCreatorList(tx, userId, creatorId))))
        return null;
      await tx.execute(sql.raw(`set local statement_timeout = '${STATEMENT_TIMEOUT}'`));
      return run(tx, scope === 'owner');
    });

  return {
    facts: (creatorId, userId) =>
      asTeam(creatorId, userId, async (tx, owner) => {
        const accounts = await tx
          .select({ id: schema.platformAccounts.id })
          .from(schema.platformAccounts)
          .where(eq(schema.platformAccounts.creatorId, creatorId))
          .orderBy(schema.platformAccounts.createdAt, schema.platformAccounts.id);
        const versions = await tx
          .select()
          .from(texts)
          .where(eq(texts.creatorId, creatorId))
          .orderBy(texts.createdAt, texts.id);
        const read = await tx.select().from(reads).where(eq(reads.creatorId, creatorId));
        const asked = await tx
          .select()
          .from(writes)
          .where(eq(writes.creatorId, creatorId))
          .orderBy(sql`${writes.askedAt} desc`)
          .limit(WRITES_MAX);
        return {
          owner,
          accounts: accounts.map((account) => account.id),
          versions: versions.map(versionOf),
          reads: new Map(
            read.map((row) => [
              row.platformAccountId,
              { steps: ReadStepsSchema.parse(row.steps), at: row.readAt },
            ]),
          ),
          writes: asked.reverse().map((row) => ({
            id: row.id,
            platformAccountId: row.platformAccountId,
            gesture: WelcomeGestureSchema.exclude(['keep']).parse(row.gesture),
            before: StepsSchema.parse(row.before),
            steps: StepsSchema.parse(row.steps),
            askedAt: row.askedAt,
            outcome: z.enum(schema.WELCOME_WRITE_OUTCOMES).nullable().parse(row.outcome),
            settledAt: row.settledAt,
          })),
        };
      }),

    vault: async (creatorId, userId, refs) => {
      const facts = new Map<string, VaultMediaFacts>();
      if (refs.length === 0) return facts;
      const rows = (await asTeam(creatorId, userId, (tx) => vaultRows(tx, creatorId, refs))) ?? [];
      for (const row of rows)
        facts.set(row.ref, { kind: row.kind, seconds: row.seconds, gone: row.gone, forSale: row.for_sale });
      return facts;
    },

    freeMedia: async (creatorId, userId) => {
      const rows = await asTeam(creatorId, userId, (tx) => vaultRows(tx, creatorId, null));
      if (rows === null) return null;
      return rows
        .filter((row) => !row.for_sale)
        .slice(0, FREE_MEDIA_MAX)
        .map((row) => ({
          ref: row.ref,
          kind: row.kind,
          seconds: row.seconds,
          uploadedAt: row.uploaded_at,
          folder: row.folder,
          blurhash: row.blurhash,
        }));
    },

    saveRead: async (creatorId, userId, platformAccountId, steps, at) => {
      await asTeam(creatorId, userId, (tx) =>
        tx
          .insert(reads)
          .values({ platformAccountId, creatorId, steps, readAt: at })
          .onConflictDoUpdate({ target: reads.platformAccountId, set: { steps, readAt: at } }),
      );
    },

    open: async (creatorId, userId, write) => {
      const rows = await asTeam(creatorId, userId, (tx) =>
        tx
          .insert(writes)
          .values({ ...write, creatorId, askedBy: userId })
          .onConflictDoNothing()
          .returning({ id: writes.id }),
      );
      return (rows?.length ?? 0) > 0;
    },

    settle: async (creatorId, userId, write, outcome, at, versions) => {
      await asTeam(creatorId, userId, async (tx) => {
        const ended = await tx
          .update(writes)
          .set({ outcome, settledAt: at })
          .where(and(eq(writes.id, write.id), sql`${writes.outcome} is null`))
          .returning({ id: writes.id });
        // Two people reading at once: the first one ended it.
        if (ended.length === 0 || outcome !== 'done') return;
        await addVersions(tx, creatorId, userId, versions);
        const refs = write.steps.flatMap((step) => step.media?.refs ?? []);
        if (refs.length === 0) return;
        await tx.execute(sql`
          update media_platform_refs set sent_for_free_at = coalesce(sent_for_free_at, now())
           where platform_account_id = ${write.platformAccountId}::uuid and platform_media_id in (${sql.join(
             refs.map((ref) => sql`${ref}`),
             sql`, `,
           )})`);
      });
    },

    learn: async (creatorId, userId, versions) => {
      await asTeam(creatorId, userId, (tx) => addVersions(tx, creatorId, userId, versions));
    },
  };
}
