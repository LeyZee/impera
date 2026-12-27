import {
  NewReleaseSchema,
  newId,
  ReleaseIdSchema,
  ReleasePartKindSchema,
  ReleaseSettingsSchema,
  type CreatorId,
  type ReleaseSettings,
} from '@impera/contracts';
import { and, eq, schema, sql, withTenantJob, type Database, type Transaction } from '@impera/db';

import { byPartOrder, dropGone } from '../../domain/parts';
import type { ReleaseBook } from '../../domain/ports';

import { lockedRelease, write } from './release-store';

const r = schema.releases;
const p = schema.releaseParts;
const attempts = schema.releaseAttempts;
const settings = schema.releaseSettings;

/** Texts of hers the model reads back, never to write one again. */
const PREVIOUS_TEXTS = 12;

/** When her releases are prepared, in the caller's transaction, under its policies; `null` until the owner says. */
export async function settingsIn(tx: Transaction, creatorId: CreatorId): Promise<ReleaseSettings | null> {
  const [row] = await tx
    .select({
      days: settings.days,
      storyMinute: settings.storyMinute,
      postMinute: settings.postMinute,
      massDmMinute: settings.massDmMinute,
      reviewDays: settings.reviewDays,
      quietDays: settings.quietDays,
    })
    .from(settings)
    .where(eq(settings.creatorId, creatorId));
  return row === undefined ? null : ReleaseSettingsSchema.parse(row);
}

/** The releases under the code's own name: every read and write in one creator, by the policies of `releases`. */
export function createReleaseBook(db: Database): ReleaseBook {
  const asJob = <T>(creatorId: CreatorId, run: (tx: Transaction) => Promise<T>): Promise<T> =>
    withTenantJob(db, creatorId, 'releases', run);

  return {
    standing: (creatorId) =>
      asJob(creatorId, async (tx) => {
        const [creator] = await tx
          .select({ name: schema.creators.displayName, timeZone: schema.creators.timezone })
          .from(schema.creators)
          .where(eq(schema.creators.id, creatorId));
        if (creator === undefined) throw new Error('releases: the creator to prepare for is not there');
        const releases = await tx
          .select({
            dropId: r.sourceDropId,
            day: r.day,
            // A release all taken back or set aside leaves its day to another one.
            goesOut: sql<boolean>`exists (select 1 from ${p} due where due.release_id = ${r.id}
              and due.state not in ('removed', 'set_aside'))`,
          })
          .from(r)
          .where(eq(r.creatorId, creatorId));
        const tried = await tx
          .select({ dropId: attempts.dropId, tries: attempts.tries, triedAt: attempts.triedAt })
          .from(attempts)
          .where(eq(attempts.creatorId, creatorId));
        const texts = await tx
          .select({ text: p.text })
          .from(p)
          .where(eq(p.creatorId, creatorId))
          .orderBy(sql`${p.at} desc`, p.kind)
          .limit(PREVIOUS_TEXTS);
        return {
          creatorName: creator.name,
          timeZone: creator.timeZone,
          settings: await settingsIn(tx, creatorId),
          takenDays: new Set(releases.filter((one) => one.goesOut).map((one) => one.day)),
          releasedDrops: new Set(releases.map((one) => one.dropId)),
          attempts: new Map(tried.map(({ dropId, ...one }) => [dropId, one])),
          previousTexts: texts.map((one) => one.text),
        };
      }),

    noteTries: (creatorId, dropId, tries, now) =>
      asJob(creatorId, async (tx) => {
        await tx
          .insert(attempts)
          .values({ dropId, creatorId, tries, triedAt: now })
          .onConflictDoUpdate({ target: attempts.dropId, set: { tries, triedAt: now } });
      }),

    prepare: async (given) => {
      const release = NewReleaseSchema.parse(given);
      return asJob(release.creatorId, async (tx) => {
        const [written] = await tx
          .insert(r)
          .values({
            id: newId(ReleaseIdSchema),
            creatorId: release.creatorId,
            sourceDropId: release.sourceDropId,
            title: release.title,
            audience: release.audience,
            day: release.day,
            context: release.context,
          })
          .onConflictDoNothing({ target: [r.creatorId, r.sourceDropId] })
          .returning({ id: r.id });
        if (written === undefined) return false;
        await tx.insert(p).values(
          release.parts.map((part) => ({
            releaseId: written.id,
            creatorId: release.creatorId,
            kind: part.kind,
            at: new Date(part.at),
            text: part.text,
            dropId: part.media.dropId,
            fileId: part.media.fileId,
          })),
        );
        return true;
      });
    },

    dropsGoingOut: (creatorId) =>
      asJob(creatorId, async (tx) => {
        const rows = await tx
          .selectDistinct({ dropId: p.dropId })
          .from(p)
          .where(
            and(
              eq(p.creatorId, creatorId),
              sql`${p.state} <> 'removed' and ${p.removalReason} is distinct from 'withdrawn' and ${p.removalReason} is distinct from 'media_gone'`,
            ),
          );
        return rows.map((row) => row.dropId);
      }),

    dropGone: (creatorId, dropId, reason, now) =>
      asJob(creatorId, async (tx) => {
        const holding = await tx
          .selectDistinct({ id: p.releaseId })
          .from(p)
          .where(and(eq(p.creatorId, creatorId), eq(p.dropId, dropId)));
        let moved = 0;
        for (const { id } of holding) {
          const release = await lockedRelease(tx, creatorId, ReleaseIdSchema.parse(id));
          const changes = dropGone(
            release.parts.filter((part) => part.dropId === dropId),
            reason,
            now,
          );
          await write(tx, release, changes, { herWords: null });
          moved += changes.length;
        }
        return moved;
      }),

    dueRemovals: (creatorId) =>
      asJob(creatorId, async (tx) => {
        const rows = await tx
          .select({
            releaseId: r.id,
            creatorName: schema.creators.displayName,
            kind: p.kind,
            at: p.at,
            wasOnline: p.wasOnline,
            since: p.updatedAt,
          })
          .from(p)
          .innerJoin(r, eq(r.id, p.releaseId))
          .innerJoin(schema.creators, eq(schema.creators.id, r.creatorId))
          .where(and(eq(p.creatorId, creatorId), eq(p.state, 'removal_due')));
        return rows
          .map((row) => ({
            ...row,
            releaseId: ReleaseIdSchema.parse(row.releaseId),
            kind: ReleasePartKindSchema.parse(row.kind),
          }))
          .sort(byPartOrder);
      }),
  };
}
