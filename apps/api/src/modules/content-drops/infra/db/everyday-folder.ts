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
interface EverydayOffer {
  readonly subjectId: EverydaySubjectId;
  readonly mediaAssetId: MediaAssetId;
  readonly kind: EverydayMedium;
  /** The factual description a person validated: data for a delimited block, never an instruction. */
  readonly shows: string;
}

/** Her folder for one fan: what he has not received, and how much of it he has. */
export interface EverydayForFan {
  /** One medium a subject, the oldest first. */
  readonly offers: readonly EverydayOffer[];
  /** Counted even once she took the photo back. */
  readonly received: { readonly inAll: number; readonly since: number };
}

interface OfferRow extends Record<string, unknown> {
  readonly subject_id: string;
  readonly media_asset_id: string;
  readonly kind: string;
  readonly shows: string;
  readonly storage_key: string;
  readonly mime: string;
  readonly bytes: string | number;
}

/**
 * The media of her folder this fan has not received yet (ADR 0203 § 7), the oldest first: in her folder still, the
 * original kept, dressed, the description validated.
 */
async function unsentOf(tx: Transaction, creatorId: CreatorId, fanId: FanId): Promise<readonly OfferRow[]> {
  const proven = sql.join(
    [...PROVEN_GIFT_INTENSITIES].map((intensity) => sql`${intensity}`),
    sql`, `,
  );
  const { rows } = await tx.execute<OfferRow>(sql`
    select d.everyday_subject_id as subject_id, f.media_asset_id,
           case f.kind when 'image' then 'photo' else f.kind end as kind,
           shown.content ->> 'factualDescription' as shows, ma.storage_key, ma.mime, ma.bytes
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
     where d.creator_id = ${creatorId}
       and d.category = 'everyday'
       and d.state = 'ready'
       and f.state in ('kept', 'duplicate')
       and f.replaced_at is null
       and f.redo_sentence is null
       and ma.erased_at is null
       and shown.content ->> 'intensity' in (${proven})
       and not exists (
         select 1 from media_sends s
          where s.creator_id = ${creatorId} and s.fan_id = ${fanId}
            and s.media_asset_id = f.media_asset_id
       )
     order by d.created_at, d.id
  `);
  return rows;
}

/**
 * Her folder as the agent's turn reads it for one fan, as the job that reads her dropped media. Whether one leaves, and
 * when, is decided elsewhere.
 */
export function everydayForFan(
  db: Database,
  ask: { readonly creatorId: CreatorId; readonly fanId: FanId; readonly since: Date },
): Promise<EverydayForFan> {
  return withTenantJob(db, ask.creatorId, 'drop_media', async (tx) => {
    const rows = await unsentOf(tx, ask.creatorId, ask.fanId);
    const { rows: counts } = await tx.execute<{ in_all: number; since: number }>(sql`
      select count(*)::int as in_all,
             (count(*) filter (where s.sent_at > ${ask.since.toISOString()}::timestamptz))::int as since
        from media_sends s
       where s.creator_id = ${ask.creatorId} and s.fan_id = ${ask.fanId} and s.price_minor is null
         and exists (
           select 1 from content_drop_files f join content_drops d on d.id = f.drop_id
            where f.media_asset_id = s.media_asset_id and d.category = 'everyday'
         )
    `);
    const first = rows.filter(
      (row, index) => rows.findIndex((other) => other.subject_id === row.subject_id) === index,
    );
    return {
      offers: first.map((row) => ({
        subjectId: EverydaySubjectIdSchema.parse(row.subject_id),
        mediaAssetId: MediaAssetIdSchema.parse(row.media_asset_id),
        kind: EverydayMediumSchema.parse(row.kind),
        shows: row.shows,
      })),
      received: { inAll: counts[0]?.in_all ?? 0, since: counts[0]?.since ?? 0 },
    };
  });
}

/** Where the original of one medium is kept, while it may still leave to this fan; `null` once it may not. */
export function everydayOriginalFor(
  db: Database,
  ask: { readonly creatorId: CreatorId; readonly fanId: FanId; readonly mediaAssetId: MediaAssetId },
): Promise<{
  readonly kind: EverydayMedium;
  readonly storageKey: string;
  readonly mime: string;
  readonly bytes: number;
} | null> {
  return withTenantJob(db, ask.creatorId, 'drop_media', async (tx) => {
    const row = (await unsentOf(tx, ask.creatorId, ask.fanId)).find(
      (one) => one.media_asset_id === ask.mediaAssetId,
    );
    return row === undefined
      ? null
      : {
          kind: EverydayMediumSchema.parse(row.kind),
          storageKey: row.storage_key,
          mime: row.mime,
          bytes: Number(row.bytes),
        };
  });
}
