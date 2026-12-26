import { ReleaseShelvingFailureSchema, ReleaseShelvingStepSchema, type CreatorId } from '@impera/contracts';
import { and, eq, schema, sql, withTenantJob, type Database, type Transaction } from '@impera/db';
import { z } from 'zod';

import { goesOutInPublic } from '../../domain/parts';
import type { ShelfBook, ShelvingProgress } from '../../domain/ports';
import { shelfNameOf } from '../../domain/shelving';

import type { MediaRefusal } from './release-store';

const s = schema.releaseShelvings;

const RowSchema = z.object({
  id: z.uuid(),
  kind: z.enum(['image', 'video']),
  place: z.number().int(),
  day: z.string(),
  title: z.string(),
  name: z.string().nullable(),
  step: ReleaseShelvingStepSchema.nullable(),
  reason: ReleaseShelvingFailureSchema.nullable(),
  ref: z.string().nullable(),
  since: z.coerce.date().nullable(),
});

function progressOf({ step, reason, ref, since }: z.output<typeof RowSchema>): ShelvingProgress {
  if ((step === 'sending' || step === 'adding') && since !== null) return { step, since };
  if (step === 'kept' && ref !== null) return { step, ref };
  if (step === 'failed' && reason !== null) return { step, reason };
  return { step: 'waiting' };
}

/** Whether an approved part still goes out with this medium: she may have taken it back since it was read. */
async function stillGoesOut(tx: Transaction, creatorId: CreatorId, mediaAssetId: string): Promise<boolean> {
  const { rows } = await tx.execute(sql`
    select 1 from release_parts p
      join content_drops d on d.id = p.drop_id and d.state <> 'withdrawn'
      join content_drop_files f on f.drop_id = p.drop_id and (p.file_id is null or f.id = p.file_id)
     where p.creator_id = ${creatorId}::uuid and p.state = 'approved' and f.media_asset_id = ${mediaAssetId}::uuid
       and f.replaced_at is null and f.state in ('kept', 'duplicate')
     limit 1`);
  return rows.length > 0;
}

/** What goes into her vault at Reveal (ADR 0205, « rangement »), under the job's own policies. */
export function createShelfBook(db: Database, mediaRefusal: MediaRefusal): ShelfBook {
  const asJob = <T>(creatorId: CreatorId, run: (tx: Transaction) => Promise<T>): Promise<T> =>
    withTenantJob(db, creatorId, 'releases', run);
  return {
    missing: (creatorId, { releaseId, part, audience }, platformAccountId) =>
      asJob(creatorId, async (tx) => {
        const refusal = await mediaRefusal(tx, {
          dropId: part.dropId,
          fileId: part.fileId,
          isPublic: goesOutInPublic(audience, part.kind),
        });
        if (refusal !== null) return [];
        const { rows } = await tx.execute(sql`
          select f.media_asset_id as id, f.kind, f.place, r.day::text as day, r.title, w.name, w.step, w.reason, w.ref, w.since
            from (select x.*, row_number() over (order by x.position, x.id)::int as place
                    from content_drop_files x
                   where x.drop_id = ${part.dropId}::uuid and x.replaced_at is null and x.state in ('kept', 'duplicate')
                     and x.kind <> 'audio') f
            join releases r on r.id = ${releaseId}::uuid
            left join release_shelvings w
              on w.media_asset_id = f.media_asset_id and w.platform_account_id = ${platformAccountId}::uuid
           where (${part.fileId}::uuid is null or f.id = ${part.fileId}::uuid)
             and coalesce(w.step, 'waiting') not in ('kept', 'failed')
             and not exists (select 1 from media_platform_refs v
                              where v.media_asset_id = f.media_asset_id and v.removed_at is null
                                and v.platform_account_id = ${platformAccountId}::uuid)
           order by f.place`);
        return z
          .array(RowSchema)
          .parse(rows)
          .map((row) => ({
            mediaAssetId: row.id,
            kind: row.kind,
            name: row.name ?? shelfNameOf(row, row.place, row.kind),
            progress: progressOf(row),
          }));
      }),

    move: (creatorId, { mediaAssetId, name }, platformAccountId, from, to, now) =>
      asJob(creatorId, async (tx) => {
        const goesThere = to.step === 'sending' || to.step === 'adding';
        if (goesThere && !(await stillGoesOut(tx, creatorId, mediaAssetId))) return false;
        const set = {
          step: to.step,
          reason: to.step === 'failed' ? to.reason : null,
          ref: to.step === 'kept' ? to.ref : null,
          since: 'since' in to ? to.since : now,
          updatedAt: new Date(),
        };
        const key = and(eq(s.mediaAssetId, mediaAssetId), eq(s.platformAccountId, platformAccountId));
        // Two runs at once: the second waits for the first's row, and finds it moved.
        const [row] = await tx.select().from(s).where(key).for('update');
        if (row === undefined) {
          if (from.step !== 'waiting') return false;
          const added = await tx
            .insert(s)
            .values({ ...set, name, mediaAssetId, platformAccountId, creatorId })
            .onConflictDoNothing()
            .returning({ id: s.mediaAssetId });
          return added.length > 0;
        }
        if (row.step !== from.step) return false;
        if ('since' in from && row.since.getTime() !== from.since.getTime()) return false;
        await tx.update(s).set(set).where(key);
        return true;
      }),
  };
}
