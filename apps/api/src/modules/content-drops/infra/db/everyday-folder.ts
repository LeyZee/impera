import {
  ContentDropFileIdSchema,
  ContentDropIdSchema,
  EverydayMediumSchema,
  EverydaySubjectIdSchema,
  MediaAssetIdSchema,
  type CreatorId,
  type EverydayFolderMedium,
  type EverydayMedium,
  type EverydayMediumState,
  type EverydaySubjectId,
  type FanId,
  type MediaAssetId,
} from '@impera/contracts';
import { sql, withTenantJob, type Database, type Transaction } from '@impera/db';

import { PROVEN_GIFT_INTENSITIES } from '../../domain/reserved';

/** A medium of her everyday folder and the subject it was dropped under. */
export interface EverydayFolderRow {
  readonly subjectId: string;
  readonly medium: EverydayFolderMedium;
}

/** Dressed is proven by its description, once a person of the agency validated it, as a gift is (ADR 0163 § 7). */
function stateOf(row: {
  readonly arrived: boolean;
  readonly described: boolean;
  readonly validated: boolean;
  readonly intensity: string | null;
}): EverydayMediumState {
  if (!row.arrived || !row.described) return 'pending';
  if (row.intensity === null || !PROVEN_GIFT_INTENSITIES.has(row.intensity)) return 'not_everyday';
  return row.validated ? 'ready' : 'to_validate';
}

/**
 * Her everyday folder (ADR 0203): each photo or video she dropped under a subject and has not taken back, the newest
 * first. On the caller's transaction, under its reader's RLS: hers in her account, her team's inside her.
 */
export async function everydayFolderIn(
  tx: Transaction,
  creatorId: string,
): Promise<readonly EverydayFolderRow[]> {
  const { rows } = await tx.execute<{
    subject_id: string;
    drop_id: string;
    file_id: string;
    kind: string;
    arrived: boolean;
    described: boolean;
    validated: boolean;
    intensity: string | null;
    sent_to: number;
    dropped_at: string | Date;
  }>(sql`
    select d.everyday_subject_id as subject_id, d.id as drop_id, f.id as file_id,
           case f.kind when 'image' then 'photo' else f.kind end as kind,
           (d.state = 'ready' and f.state in ('kept', 'duplicate')) as arrived,
           shown.id is not null as described, shown.validated_at is not null as validated,
           shown.content ->> 'intensity' as intensity,
           (select count(distinct s.fan_id)::int from media_sends s
             where s.creator_id = d.creator_id and s.media_asset_id = f.media_asset_id) as sent_to,
           d.created_at as dropped_at
      from content_drops d
      join content_drop_files f on f.drop_id = d.id and f.replaced_at is null
      left join lateral (
        select md.id, md.validated_at, md.content
          from media_descriptions md
         where md.media_asset_id = f.media_asset_id
         order by (md.validated_at is not null) desc, coalesce(md.validated_at, md.created_at) desc
         limit 1
      ) shown on true
     where d.creator_id = ${creatorId}
       and d.category = 'everyday'
       and d.state in ('uploading', 'received', 'ready')
       and f.redo_sentence is null
     order by d.created_at desc, d.id
  `);
  return rows.map((row) => ({
    subjectId: row.subject_id,
    medium: {
      dropId: ContentDropIdSchema.parse(row.drop_id),
      fileId: ContentDropFileIdSchema.parse(row.file_id),
      kind: EverydayMediumSchema.parse(row.kind),
      state: stateOf(row),
      sentTo: row.sent_to,
      droppedAt: new Date(row.dropped_at).toISOString(),
    },
  }));
}

/** A photo or a video of her folder Lyah may offer this fan, with what it shows. */
export interface EverydayOffer {
  readonly subjectId: EverydaySubjectId;
  readonly mediaAssetId: MediaAssetId;
  readonly kind: EverydayMedium;
  /** The factual description a person validated: data for a delimited block, never an instruction. */
  readonly shows: string;
}

/**
 * What of her folder this fan has not received yet, one medium a subject, the oldest first (ADR 0203 § 7): in her
 * folder still, its original kept, dressed, its description validated. As the job that reads her dropped media. Whether
 * one leaves, and when, is the agent's to decide.
 */
export function everydayOffersFor(
  db: Database,
  ask: { readonly creatorId: CreatorId; readonly fanId: FanId },
): Promise<readonly EverydayOffer[]> {
  const proven = sql.join(
    [...PROVEN_GIFT_INTENSITIES].map((intensity) => sql`${intensity}`),
    sql`, `,
  );
  return withTenantJob(db, ask.creatorId, 'drop_media', async (tx) => {
    const { rows } = await tx.execute<{
      subject_id: string;
      media_asset_id: string;
      kind: string;
      shows: string;
    }>(sql`
      select distinct on (d.everyday_subject_id)
             d.everyday_subject_id as subject_id, f.media_asset_id,
             case f.kind when 'image' then 'photo' else f.kind end as kind,
             shown.content ->> 'factualDescription' as shows
        from content_drops d
        join content_drop_files f on f.drop_id = d.id
        join media_assets ma on ma.id = f.media_asset_id
        join lateral (
          select md.content
            from media_descriptions md
           where md.media_asset_id = f.media_asset_id and md.validated_at is not null
           order by md.validated_at desc
           limit 1
        ) shown on true
       where d.creator_id = ${ask.creatorId}
         and d.category = 'everyday'
         and d.state = 'ready'
         and f.state in ('kept', 'duplicate')
         and f.replaced_at is null
         and f.redo_sentence is null
         and ma.erased_at is null
         and shown.content ->> 'intensity' in (${proven})
         and not exists (
           select 1 from media_sends s
            where s.creator_id = ${ask.creatorId} and s.fan_id = ${ask.fanId}
              and s.media_asset_id = f.media_asset_id
         )
       order by d.everyday_subject_id, d.created_at, d.id
    `);
    return rows.map((row) => ({
      subjectId: EverydaySubjectIdSchema.parse(row.subject_id),
      mediaAssetId: MediaAssetIdSchema.parse(row.media_asset_id),
      kind: EverydayMediumSchema.parse(row.kind),
      shows: row.shows,
    }));
  });
}
