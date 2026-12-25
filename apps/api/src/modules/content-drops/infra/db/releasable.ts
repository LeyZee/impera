import { ContentDropIdSchema, type ContentDropId } from '@impera/contracts';
import { and, eq, inArray, schema, sql, withTenantJob, type Database } from '@impera/db';
import { z } from 'zod';

const { contentDrops, contentRequests } = schema;

/** A photo or a video of a session, as its latest validated description tells it. Never the medium nor its address. */
interface ReleasableMedia {
  readonly fileId: string;
  readonly kind: 'image' | 'video';
  readonly intensity: string | null;
  readonly description: string;
}

export interface ReleasableSession {
  readonly dropId: ContentDropId;
  /** What she wrote with her drop: her own free text, a data for whoever reads it. */
  readonly sentence: string | null;
  readonly media: readonly ReleasableMedia[];
}

const MediaRowsSchema = z.array(
  z.strictObject({
    fileId: z.string(),
    kind: z.enum(['image', 'video']),
    intensity: z.string().nullable(),
    description: z.string(),
  }),
);

/**
 * Her boudoir sessions that may go out on Reveal (ADR 0205 § 7), the oldest first: ready, not copied there yet, every
 * photo and video still held, with a validated description and nothing asked again. Read in her creator under the app
 * role, as the jobs on her drops are (`drop_media`).
 */
export function releasableSessions(db: Database, creatorId: string): Promise<ReleasableSession[]> {
  return withTenantJob(db, creatorId, 'drop_media', async (tx) => {
    const { rows } = await tx.execute<{ id: string; sentence: string | null; media: unknown }>(sql`
      select d.id, d.sentence,
             jsonb_agg(jsonb_build_object(
               'fileId', f.id, 'kind', f.kind, 'intensity', shown.content ->> 'intensity',
               'description', coalesce(shown.content ->> 'detailed', shown.content ->> 'factualDescription')
             ) order by f.position, f.id) as media
        from content_drops d
        join content_drop_files f on f.drop_id = d.id and f.replaced_at is null and f.state <> 'refused'
        left join media_assets m on m.id = f.media_asset_id and m.erased_at is null
        left join lateral (
          select md.content from media_descriptions md
           where md.media_asset_id = m.id and md.validated_at is not null
           order by md.validated_at desc, md.created_at desc, md.id desc
           limit 1
        ) shown on true
       where d.creator_id = ${creatorId}::uuid and d.category = 'feed_shoot' and d.state = 'ready'
         and d.exported_at is null
       group by d.id
      having bool_and(f.state in ('kept', 'duplicate') and f.kind in ('image', 'video')
                      and f.redo_sentence is null and m.id is not null and shown.content is not null)
       order by d.created_at, d.id`);
    return rows.map((row) => ({
      dropId: ContentDropIdSchema.parse(row.id),
      sentence: row.sentence,
      media: MediaRowsSchema.parse(row.media),
    }));
  });
}

/**
 * Whether a boudoir session, whoever asked it, is still open for one of these days, with no ready drop answering it.
 * One whose day has passed says nothing: she may be asked again.
 */
export async function sessionAsked(
  db: Database,
  creatorId: string,
  due: { readonly from: string; readonly before: string },
): Promise<boolean> {
  const [row] = await withTenantJob(db, creatorId, 'drop_media', (tx) =>
    tx
      .select({ id: contentRequests.id })
      .from(contentRequests)
      .where(
        and(
          eq(contentRequests.creatorId, creatorId),
          eq(contentRequests.category, 'feed_shoot'),
          eq(contentRequests.state, 'open'),
          sql`${contentRequests.dueOn} >= ${due.from} and ${contentRequests.dueOn} < ${due.before}`,
          sql`not exists (select 1 from ${contentDrops} where ${contentDrops.requestId} = ${contentRequests.id}
            and ${contentDrops.state} in ('ready', 'scheduled', 'published'))`,
        ),
      )
      .limit(1),
  );
  return row !== undefined;
}

/** Of these drops of hers, those withdrawn, and whether she did it herself or the agency did. */
export async function withdrawnAmong(
  db: Database,
  creatorId: string,
  dropIds: readonly string[],
): Promise<{ readonly dropId: string; readonly byHer: boolean }[]> {
  if (dropIds.length === 0) return [];
  return withTenantJob(db, creatorId, 'drop_media', (tx) =>
    tx
      .select({
        dropId: contentDrops.id,
        byHer: sql<boolean>`coalesce(${schema.user.role} = 'creator', false)`,
      })
      .from(contentDrops)
      .leftJoin(schema.user, eq(schema.user.id, contentDrops.withdrawnBy))
      .where(
        and(
          eq(contentDrops.creatorId, creatorId),
          inArray(contentDrops.id, [...dropIds]),
          eq(contentDrops.state, 'withdrawn'),
        ),
      ),
  );
}
