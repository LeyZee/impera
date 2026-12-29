import {
  ReleaseIdSchema,
  ReleasePartKindSchema,
  ReleasePublishingSchema,
  ReleaseSendingFailureSchema,
  type CreatorId,
  type ReleaseId,
  type ReleasePartKind,
  type ReleasePublishing,
} from '@impera/contracts';
import { and, eq, inArray, schema, sql, withTenantJob, type Database, type Transaction } from '@impera/db';

import { goesOutInPublic, programmed, say } from '../../domain/parts';
import type { PartToSend, SendingBook, SendingProgress, SentPart } from '../../domain/ports';
import {
  DAY_MS,
  gestureOpen,
  isLeaving,
  mayBeSent,
  NOTHING_PUBLISHED,
  VIDEO_ENCODING_MS,
} from '../../domain/sending';

import { lockedRelease, releasesOf, write, type MediaRefusal, type StoredRelease } from './release-store';

const p = schema.releaseParts;
const sent = schema.releaseSendings;
const publishing = schema.releasePublishing;

type Row = typeof sent.$inferSelect;

/** What Impera may program for her, in the caller's transaction, under its policies. */
export async function publishingIn(tx: Transaction, creatorId: CreatorId): Promise<ReleasePublishing> {
  const [row] = await tx
    .select({
      story: publishing.story,
      post: publishing.post,
      massDm: publishing.massDm,
      perDay: publishing.perDay,
    })
    .from(publishing)
    .where(eq(publishing.creatorId, creatorId));
  return row === undefined ? NOTHING_PUBLISHED : ReleasePublishingSchema.parse(row);
}

/** What was asked of Reveal, as it was asked. */
function askedOf(row: Row): SentPart {
  const common = { text: row.text, mediaRefs: row.mediaRefs, at: row.at };
  const kind = ReleasePartKindSchema.parse(row.kind);
  switch (kind) {
    case 'story':
      return { ...common, kind };
    case 'post':
      return { ...common, kind, isPublic: row.isPublic };
    case 'mass_dm':
      return { ...common, kind, audience: { to: 'lists', include: row.listRefs, exclude: [] } };
  }
}

/**
 * The media a part goes out with, in their order, as her vault there names them; `null` when one is not there, or is a
 * video put there a moment ago, which Reveal is still encoding.
 */
async function mediaIn(
  tx: Transaction,
  part: PartToSend['part'],
  platformAccountId: string,
  now: Date,
): Promise<string[] | null> {
  const { rows } = await tx.execute<{ ref: string | null }>(sql`
    select (select v.platform_media_id from media_platform_refs v
             where v.media_asset_id = f.media_asset_id and v.platform_account_id = ${platformAccountId}::uuid
               and v.removed_at is null
               and not exists (select 1 from release_shelvings w
                                where w.media_asset_id = f.media_asset_id and w.platform_account_id = v.platform_account_id
                                  and w.ref = v.platform_media_id and f.kind = 'video'
                                  and w.since > ${new Date(now.getTime() - VIDEO_ENCODING_MS).toISOString()}::timestamptz)
             order by v.platform_created_at, v.platform_media_id limit 1) as ref
      from content_drop_files f
     where f.drop_id = ${part.dropId}::uuid and f.replaced_at is null and f.state <> 'refused' and f.kind <> 'audio'
       and (${part.fileId}::uuid is null or f.id = ${part.fileId}::uuid)
     order by f.position, f.id`);
  const refs = rows.flatMap((row) => row.ref ?? []);
  return rows.length > 0 && refs.length === rows.length ? refs : null;
}

/** Whether this row stands at `from`: the step, and when it was written. */
function standsAt(row: Row | undefined, from: SendingProgress): boolean {
  if ((row?.step ?? 'waiting') !== from.step) return false;
  return !('since' in from) || row?.since.getTime() === from.since.getTime();
}

/** What Impera programs at Reveal (ADR 0205, avenant du 26/12 au soir), under the job's own policies. */
export function createSendingBook(db: Database, mediaRefusal: MediaRefusal): SendingBook {
  const asJob = <T>(creatorId: CreatorId, run: (tx: Transaction) => Promise<T>): Promise<T> =>
    withTenantJob(db, creatorId, 'releases', run);

  const rowOf = async (tx: Transaction, id: ReleaseId, kind: ReleasePartKind): Promise<Row | undefined> => {
    const [row] = await tx
      .select()
      .from(sent)
      .where(and(eq(sent.releaseId, id), eq(sent.kind, kind)));
    return row;
  };
  const partOf = (release: StoredRelease, kind: ReleasePartKind) => {
    const part = release.parts.find((one) => one.kind === kind);
    if (part === undefined) throw new Error('releases: a part followed at Reveal is not in its release');
    return part;
  };
  const underCeiling = async (tx: Transaction, creatorId: CreatorId, perDay: number | null, now: Date) => {
    if (perDay === null) return false;
    const [asked] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(sent)
      .where(
        and(
          eq(sent.creatorId, creatorId),
          sql`${sent.askedAt} > ${new Date(now.getTime() - DAY_MS).toISOString()}::timestamptz`,
        ),
      );
    return (asked?.count ?? 0) < perDay;
  };
  const refused = async (
    tx: Transaction,
    release: Pick<StoredRelease, 'audience'>,
    part: PartToSend['part'],
  ) =>
    (await mediaRefusal(tx, {
      dropId: part.dropId,
      fileId: part.fileId,
      isPublic: goesOutInPublic(release.audience, part.kind),
    })) !== null;

  /** Everything the yes was given on still holds, read again under the lock. */
  const stillGoes = async (
    tx: Transaction,
    creatorId: CreatorId,
    release: StoredRelease,
    asked: SentPart,
    platformAccountId: string,
    now: Date,
  ): Promise<boolean> => {
    // Two parts at once would both read the same count.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`release_sendings:${creatorId}`}, 0))`,
    );
    const part = partOf(release, asked.kind);
    const opened = await publishingIn(tx, creatorId);
    if (!gestureOpen(opened, part.kind) || !mayBeSent(release.audience, release.parts, part, now))
      return false;
    if (part.text !== asked.text || part.at.getTime() !== asked.at.getTime()) return false;
    if (await refused(tx, release, part)) return false;
    const media = await mediaIn(tx, part, platformAccountId, now);
    if (media?.join('\n') !== asked.mediaRefs.join('\n')) return false;
    return underCeiling(tx, creatorId, opened.perDay, now);
  };

  return {
    work: (creatorId, now) =>
      asJob(creatorId, async (tx) => {
        const opened = await publishingIn(tx, creatorId);
        const rows = await tx
          .select({ releaseId: p.releaseId, kind: p.kind, sending: sent })
          .from(p)
          .leftJoin(sent, and(eq(sent.releaseId, p.releaseId), eq(sent.kind, p.kind)))
          .where(
            and(
              eq(p.creatorId, creatorId),
              sql`(${p.state} = 'approved' and ${p.at} > ${now.toISOString()}::timestamptz and coalesce(${sent.step}, 'waiting') = 'waiting')
                or ${sent.step} in ('programming', 'accepted')
                or (${sent.step} = 'programmed' and ${sent.at} > ${new Date(now.getTime() - DAY_MS).toISOString()}::timestamptz)
                or (${p.state} in ('removal_due', 'removed', 'set_aside') and ${sent.ref} is not null and ${sent.step} <> 'removed'
                    and coalesce(${sent.reason}, '') not in ('removal_refused', 'already_leaving'))`,
            ),
          )
          .orderBy(p.at, p.releaseId, p.kind);
        const releases = new Map<string, StoredRelease>();
        const work: PartToSend[] = [];
        for (const row of rows) {
          const releaseId = ReleaseIdSchema.parse(row.releaseId);
          const release = releases.get(releaseId) ?? (await releasesOf(tx, creatorId, { id: releaseId }))[0];
          if (release === undefined) continue;
          releases.set(releaseId, release);
          const part = partOf(release, ReleasePartKindSchema.parse(row.kind));
          const asked = row.sending !== null && row.sending.step !== 'waiting' ? row.sending : null;
          if (
            asked === null &&
            !(gestureOpen(opened, part.kind) && mayBeSent(release.audience, release.parts, part, now))
          )
            continue;
          work.push({
            releaseId,
            kind: part.kind,
            audience: release.audience,
            part,
            sending:
              asked === null || part.sending === null
                ? null
                : { ...part.sending, asked: askedOf(asked), platformAccountId: asked.platformAccountId },
          });
        }
        return work;
      }),

    ready: (creatorId, { part, audience }, platformAccountId, now) =>
      asJob(creatorId, async (tx) => {
        if (await refused(tx, { audience }, part)) return 'media_missing';
        const mediaRefs = await mediaIn(tx, part, platformAccountId, now);
        if (mediaRefs === null) return 'media_missing';
        const { perDay } = await publishingIn(tx, creatorId);
        return (await underCeiling(tx, creatorId, perDay, now)) ? { mediaRefs } : 'day_full';
      }),

    move: (creatorId, { releaseId, kind }, platformAccountId, asked, from, to, now) =>
      asJob(creatorId, async (tx) => {
        const release = await lockedRelease(tx, creatorId, releaseId);
        if (!standsAt(await rowOf(tx, releaseId, kind), from)) return false;
        const part = partOf(release, kind);
        const set = {
          step: to.step,
          reason: to.step === 'failed' ? to.reason : null,
          ref: 'ref' in to ? to.ref : null,
          since: 'since' in to ? to.since : now,
          updatedAt: new Date(),
        };
        if (from.step === 'waiting') {
          if (to.step === 'programming') {
            if (platformAccountId === null) return false;
            if (!(await stillGoes(tx, creatorId, release, asked, platformAccountId, now))) return false;
          } else if (part.state !== 'approved') return false;
          const values = {
            ...set,
            platformAccountId,
            at: asked.at,
            text: asked.text,
            mediaRefs: [...asked.mediaRefs],
            listRefs: asked.kind === 'mass_dm' ? [...asked.audience.include] : [],
            isPublic: goesOutInPublic(release.audience, kind),
            askedAt: to.step === 'programming' ? now : null,
          };
          await tx
            .insert(sent)
            .values({ ...values, releaseId, creatorId, kind })
            .onConflictDoUpdate({ target: [sent.releaseId, sent.kind], set: values });
          return true;
        }
        await tx
          .update(sent)
          // Over Reveal's limit, it surely did nothing: this asking does not count.
          .set({ ...set, ...(to.step === 'waiting' && { askedAt: null }) })
          .where(and(eq(sent.releaseId, releaseId), eq(sent.kind, kind)));
        if (to.step === 'programmed') await write(tx, release, programmed(part));
        return true;
      }),

    settle: (creatorId, { releaseId, kind }, seen, now) =>
      asJob(creatorId, async (tx) => {
        const release = await lockedRelease(tx, creatorId, releaseId);
        const row = await rowOf(tx, releaseId, kind);
        if (row?.step !== 'programmed') return;
        await tx
          .update(sent)
          .set({ step: seen, since: now, updatedAt: new Date() })
          .where(and(eq(sent.releaseId, releaseId), eq(sent.kind, kind)));
        const part = partOf(release, kind);
        // A person may have said so first, or programmed it again at another hour.
        if (part.state !== 'scheduled' || part.at.getTime() !== row.at.getTime()) return;
        await write(
          tx,
          release,
          say(release.audience, release.parts, kind, seen === 'out' ? 'online' : 'not_online', now),
        );
      }),

    takenBack: (creatorId, { releaseId, kind }, how, now) =>
      asJob(creatorId, async (tx) => {
        const release = await lockedRelease(tx, creatorId, releaseId);
        const row = await rowOf(tx, releaseId, kind);
        const part = partOf(release, kind);
        if (row === undefined || row.step === 'removed' || !isLeaving(part)) return;
        await tx
          .update(sent)
          .set({
            step: how === 'removed' ? 'removed' : 'failed',
            reason: how === 'removed' ? null : how,
            since: now,
            updatedAt: new Date(),
          })
          .where(and(eq(sent.releaseId, releaseId), eq(sent.kind, kind)));
        // At another hour, a person programmed it again since: that one is theirs to delete.
        if (how === 'removed' && part.state === 'removal_due' && part.at.getTime() === row.at.getTime())
          await write(tx, release, say(release.audience, release.parts, kind, 'removed', now));
      }),

    knownRefs: (creatorId) =>
      asJob(creatorId, async (tx) => {
        const rows = await tx
          .select({ ref: sent.ref })
          .from(sent)
          .where(and(eq(sent.creatorId, creatorId), sql`${sent.ref} is not null`));
        return new Set(rows.flatMap((row) => row.ref ?? []));
      }),

    givenBack: (creatorId, now) =>
      asJob(creatorId, async (tx) => {
        const rows = await tx
          .select({
            releaseId: sent.releaseId,
            kind: sent.kind,
            step: sent.step,
            reason: sent.reason,
            creatorName: schema.creators.displayName,
          })
          .from(sent)
          .innerJoin(p, and(eq(p.releaseId, sent.releaseId), eq(p.kind, sent.kind)))
          .innerJoin(schema.creators, eq(schema.creators.id, sent.creatorId))
          .where(
            and(
              eq(sent.creatorId, creatorId),
              inArray(sent.step, ['failed', 'missing']),
              // Still to do by hand; a person who did it needs no notice.
              sql`${p.state} = case when ${sent.step} = 'failed' then 'approved' else 'not_online' end`,
              sql`${sent.since} > ${new Date(now.getTime() - DAY_MS).toISOString()}::timestamptz`,
            ),
          )
          .orderBy(sent.at, sent.releaseId, sent.kind);
        return rows.map((row) => ({
          releaseId: ReleaseIdSchema.parse(row.releaseId),
          kind: ReleasePartKindSchema.parse(row.kind),
          creatorName: row.creatorName,
          reason: row.step === 'missing' ? 'missing' : ReleaseSendingFailureSchema.parse(row.reason),
        }));
      }),
  };
}
