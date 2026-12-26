import {
  AuditEntryIdSchema,
  CreatorIdSchema,
  ContentDropIdSchema,
  newId,
  ReleaseAudienceSchema,
  ReleaseIdSchema,
  ReleasePartKindSchema,
  ReleasePartStateSchema,
  ReleaseRemovalReasonSchema,
  ReleaseSendingFailureSchema,
  ReleaseSendingStepSchema,
  type CreatorId,
  type HerRelease,
  type HerReleasePart,
  type Release,
  type ReleaseAudience,
  type ReleaseId,
  type ReleasePart,
  type ReleasePartKind,
  type ReleaseSendingFailure,
} from '@impera/contracts';
import {
  and,
  creatorListOf,
  eq,
  onCreatorList,
  schema,
  sql,
  withCreatorAccount,
  withMember,
  withTenantMember,
  type Database,
  type Transaction,
} from '@impera/db';

import {
  ReleaseForbidden,
  ReleaseMediaRefused,
  ReleaseNotFound,
  ReleasePartBeingProgrammed,
  ReleasePartMoved,
} from '../../domain/errors';
import {
  approve,
  assertEditable,
  assertRewordable,
  byPartOrder,
  bySoonestOut,
  goesOutInPublic,
  isUnconfirmed,
  say,
  urgencyOf,
  withdraw,
  type PartChange,
  type PartStanding,
} from '../../domain/parts';
import type { AgencyReleases, HerReleasesStore, ReleaseActor } from '../../domain/ports';
import { isBeingProgrammed, mayBeThere, type Sending } from '../../domain/sending';

const r = schema.releases;
const p = schema.releaseParts;
const sent = schema.releaseSendings;

/** How far back the screens show a release that asks nothing more; one that still asks a gesture always shows. */
const SHOWN_DAYS = 30;

/** Why a media may not go out on Reveal, as the agency reads it; `null` when it may. Plugged by the composition root. */
export type MediaRefusal = (
  tx: Transaction,
  media: { readonly dropId: string; readonly fileId: string | null; readonly isPublic: boolean },
) => Promise<string | null>;

interface StoredPart extends PartStanding {
  readonly text: string;
  readonly dropId: string;
  readonly fileId: string | null;
  readonly herWords: string | null;
  readonly saidBy: string | null;
  readonly saidByName: string | null;
  readonly saidAt: Date | null;
  /** What Impera asked of Reveal for it; null while it asked nothing. */
  readonly sending: (Sending & { readonly reason: ReleaseSendingFailure | null }) | null;
}

export interface StoredRelease {
  readonly id: ReleaseId;
  readonly creatorId: CreatorId;
  readonly creatorName: string;
  readonly title: string;
  readonly audience: ReleaseAudience;
  readonly day: string;
  readonly context: string;
  readonly parts: readonly StoredPart[];
}

/** The releases of the creator at hand that the policies show: one, or those the screens show now. */
export async function releasesOf(
  tx: Transaction,
  creatorId: string,
  which: { readonly id: ReleaseId } | { readonly shownAt: Date },
): Promise<StoredRelease[]> {
  const chosen =
    'id' in which
      ? eq(r.id, which.id)
      : sql`(${r.day} >= (${which.shownAt.toISOString()}::timestamptz)::date - ${SHOWN_DAYS}::int
          or exists (select 1 from ${p} due where due.release_id = ${r.id} and due.state in ('scheduled', 'removal_due')))`;
  const rows = await tx
    .select({
      id: r.id,
      creatorId: r.creatorId,
      creatorName: schema.creators.displayName,
      title: r.title,
      audience: r.audience,
      day: r.day,
      context: r.context,
      kind: p.kind,
      at: p.at,
      text: p.text,
      dropId: p.dropId,
      fileId: p.fileId,
      state: p.state,
      removalReason: p.removalReason,
      wasOnline: p.wasOnline,
      herWords: p.herWords,
      saidBy: p.saidBy,
      saidByName: schema.user.name,
      saidAt: p.saidAt,
      sending: {
        step: sent.step,
        reason: sent.reason,
        ref: sent.ref,
        at: sent.at,
        since: sent.since,
      },
    })
    .from(r)
    .innerJoin(p, eq(p.releaseId, r.id))
    .innerJoin(schema.creators, eq(schema.creators.id, r.creatorId))
    .leftJoin(schema.user, eq(schema.user.id, p.saidBy))
    .leftJoin(sent, and(eq(sent.releaseId, p.releaseId), eq(sent.kind, p.kind)))
    .where(and(eq(r.creatorId, creatorId), chosen));
  const found = new Map<string, StoredRelease & { readonly parts: StoredPart[] }>();
  for (const row of rows) {
    const release = found.get(row.id) ?? {
      id: ReleaseIdSchema.parse(row.id),
      creatorId: CreatorIdSchema.parse(row.creatorId),
      creatorName: row.creatorName,
      title: row.title,
      audience: ReleaseAudienceSchema.parse(row.audience),
      day: row.day,
      context: row.context,
      parts: [],
    };
    const sending =
      row.sending === null
        ? null
        : {
            ...row.sending,
            step: ReleaseSendingStepSchema.parse(row.sending.step),
            reason: ReleaseSendingFailureSchema.nullable().parse(row.sending.reason),
          };
    release.parts.push({
      kind: ReleasePartKindSchema.parse(row.kind),
      at: row.at,
      text: row.text,
      dropId: row.dropId,
      fileId: row.fileId,
      state: ReleasePartStateSchema.parse(row.state),
      removalReason: ReleaseRemovalReasonSchema.nullable().parse(row.removalReason),
      wasOnline: row.wasOnline,
      herWords: row.herWords,
      saidBy: row.saidBy,
      saidByName: row.saidByName,
      saidAt: row.saidAt,
      sending,
      sentByImpera: sending !== null && mayBeThere(sending, sending.reason),
    });
    found.set(row.id, release);
  }
  const releases = [...found.values()];
  for (const release of releases) release.parts.sort(byPartOrder);
  return releases;
}

/** One release of hers, its parts held until the transaction ends: two gestures at once come one after the other. */
export async function lockedRelease(
  tx: Transaction,
  creatorId: string,
  id: ReleaseId,
): Promise<StoredRelease> {
  await tx
    .select({ kind: p.kind })
    .from(p)
    .where(and(eq(p.releaseId, id), eq(p.creatorId, creatorId)))
    .orderBy(p.kind)
    .for('update');
  return oneRelease(tx, creatorId, id);
}

async function oneRelease(tx: Transaction, creatorId: string, id: ReleaseId): Promise<StoredRelease> {
  const [release] = await releasesOf(tx, creatorId, { id });
  if (release === undefined) throw new ReleaseNotFound();
  return release;
}

const partToRead = (part: StoredPart, now: Date): HerReleasePart => ({
  kind: part.kind,
  at: part.at.toISOString(),
  text: part.text,
  media: { dropId: ContentDropIdSchema.parse(part.dropId), fileId: part.fileId },
  state: part.state,
  unconfirmed: isUnconfirmed(part, now),
  removalReason: part.removalReason,
  wasOnline: part.wasOnline,
  // Whatever was ever put in Reveal is removed only once someone, or Impera, saw it deleted there (`withdraw`).
  deletedInReveal: part.state === 'removed' && (part.saidBy !== null || part.sending?.step === 'removed'),
  herWords: part.herWords,
});

const saidOf = (part: StoredPart, reader: string): ReleasePart['said'] =>
  part.saidBy === null || part.saidByName === null || part.saidAt === null
    ? null
    : { byName: part.saidByName, byYou: part.saidBy === reader, at: part.saidAt.toISOString() };

const toAgency = (release: StoredRelease, reader: string, now: Date): Release => ({
  ...release,
  parts: release.parts.map((part) => ({ ...partToRead(part, now), said: saidOf(part, reader) })),
});

const toHer = (release: StoredRelease, now: Date): HerRelease => ({
  id: release.id,
  title: release.title,
  audience: release.audience,
  day: release.day,
  parts: release.parts.map((part) => partToRead(part, now)),
});

/** Throws while Impera asks Reveal for this part: what it asked must stay what the agency reads. */
function assertNotBeingProgrammed(release: StoredRelease, kind: ReleasePartKind, now: Date): void {
  const sending = release.parts.find((part) => part.kind === kind)?.sending ?? null;
  if (sending !== null && isBeingProgrammed(sending, now)) throw new ReleasePartBeingProgrammed();
}

/** Writes the parts a gesture moved, each from the state it was read in. */
export async function write(
  tx: Transaction,
  release: StoredRelease,
  changes: readonly PartChange[],
  set: Partial<typeof p.$inferInsert> = {},
): Promise<void> {
  for (const change of changes) {
    const written = await tx
      .update(p)
      .set({
        ...set,
        state: change.state,
        removalReason: change.removalReason,
        wasOnline: change.wasOnline,
        updatedAt: sql`now()`,
      })
      .where(
        and(
          eq(p.releaseId, release.id),
          eq(p.creatorId, release.creatorId),
          eq(p.kind, change.kind),
          eq(p.state, change.from),
        ),
      )
      .returning({ kind: p.kind });
    if (written.length === 0) throw new ReleasePartMoved();
  }
}

/** The audit line of a gesture: which parts went where, never a text. */
async function audit(
  tx: Transaction,
  actor: ReleaseActor,
  action: 'release.approve' | 'release.edit' | 'release.say' | 'release.withdraw',
  release: StoredRelease,
  details: Readonly<Record<string, unknown>>,
): Promise<void> {
  await tx.insert(schema.auditLog).values({
    id: newId(AuditEntryIdSchema),
    userId: actor.userId,
    action,
    entity: 'release',
    entityId: release.id,
    ip: actor.ip,
    details: { creatorId: release.creatorId, ...details },
  });
}

const movesOf = (changes: readonly PartChange[]) =>
  changes.map((change) => ({ part: change.kind, from: change.from, to: change.state }));

/** The agency's gestures, each in the creator at hand, the person's right read in the base. */
export function createAgencyReleases(db: Database, mediaRefusal: MediaRefusal): AgencyReleases {
  const inReach = <T>(
    actor: ReleaseActor,
    creatorId: CreatorId,
    fn: (tx: Transaction) => Promise<T>,
  ): Promise<T> =>
    withTenantMember(db, creatorId, actor.userId, async (tx, scope) => {
      if (scope !== 'owner' && scope !== 'agency') throw new ReleaseForbidden();
      if (scope === 'agency' && !(await onCreatorList(tx, actor.userId, creatorId)))
        throw new ReleaseForbidden();
      return fn(tx);
    });

  /** What goes out is still there, and soft enough for whoever sees it. */
  const assertMedia = async (tx: Transaction, release: StoredRelease, kinds: readonly ReleasePartKind[]) => {
    for (const part of release.parts) {
      if (!kinds.includes(part.kind)) continue;
      const refusal = await mediaRefusal(tx, {
        dropId: part.dropId,
        fileId: part.fileId,
        isPublic: goesOutInPublic(release.audience, part.kind),
      });
      if (refusal !== null) throw new ReleaseMediaRefused(refusal);
    }
  };

  const read = async (tx: Transaction, actor: ReleaseActor, creatorId: CreatorId, id: ReleaseId, now: Date) =>
    toAgency(await oneRelease(tx, creatorId, id), actor.userId, now);

  return {
    list: (actor, now) =>
      withMember(db, actor.userId, async (tx, scope) => {
        if (scope !== 'owner' && scope !== 'agency') throw new ReleaseForbidden();
        const live = await tx
          .select({ id: schema.creators.id })
          .from(schema.creators)
          .where(sql`${schema.creators.archivedAt} is null`);
        const list = scope === 'owner' ? null : new Set(await creatorListOf(tx, actor.userId));
        const releases: StoredRelease[] = [];
        for (const creator of live) {
          if (list !== null && !list.has(creator.id)) continue;
          // The policies ask for the creator at hand: named one after the other, local to this transaction.
          await tx.execute(sql`select set_config('app.creator_id', ${creator.id}, true)`);
          releases.push(...(await releasesOf(tx, creator.id, { shownAt: now })));
        }
        const soonest = bySoonestOut(now);
        return releases
          .sort(
            (a, b) =>
              urgencyOf(a.parts, now) - urgencyOf(b.parts, now) ||
              soonest(a.parts, b.parts) ||
              a.id.localeCompare(b.id),
          )
          .map((release) => toAgency(release, actor.userId, now));
      }),

    approve: (actor, creatorId, id, parts, now) =>
      inReach(actor, creatorId, async (tx) => {
        const release = await lockedRelease(tx, creatorId, id);
        const changes = approve(release.audience, release.parts, parts, now);
        await assertMedia(tx, release, parts);
        await write(tx, release, changes);
        await audit(tx, actor, 'release.approve', release, { moves: movesOf(changes) });
        return read(tx, actor, creatorId, id, now);
      }),

    editContext: (actor, creatorId, id, context, now) =>
      inReach(actor, creatorId, async (tx) => {
        const release = await lockedRelease(tx, creatorId, id);
        await tx
          .update(r)
          .set({ context, updatedAt: sql`now()` })
          .where(and(eq(r.id, id), eq(r.creatorId, creatorId)));
        await audit(tx, actor, 'release.edit', release, { fields: ['context'] });
        return read(tx, actor, creatorId, id, now);
      }),

    editPart: (actor, creatorId, id, kind, edit, now) =>
      inReach(actor, creatorId, async (tx) => {
        const release = await lockedRelease(tx, creatorId, id);
        assertNotBeingProgrammed(release, kind, now);
        const at = edit.at === undefined ? null : new Date(edit.at);
        assertEditable(release.audience, release.parts, kind, { text: edit.text !== undefined, at }, now);
        await tx
          .update(p)
          .set({
            ...(edit.text !== undefined && { text: edit.text, herWords: null }),
            ...(at !== null && { at }),
            updatedAt: sql`now()`,
          })
          .where(and(eq(p.releaseId, id), eq(p.creatorId, creatorId), eq(p.kind, kind)));
        await audit(tx, actor, 'release.edit', release, {
          part: kind,
          fields: [...(edit.text !== undefined ? ['text'] : []), ...(at !== null ? ['at'] : [])],
        });
        return read(tx, actor, creatorId, id, now);
      }),

    say: (actor, creatorId, id, kind, said, now) =>
      inReach(actor, creatorId, async (tx) => {
        const release = await lockedRelease(tx, creatorId, id);
        if (said === 'scheduled') assertNotBeingProgrammed(release, kind, now);
        const changes = say(release.audience, release.parts, kind, said, now);
        // Her drop may have been taken back since the yes.
        if (said === 'scheduled') await assertMedia(tx, release, [kind]);
        // Signed on the part the person spoke of; the Mass DM it brings down was not said by anyone.
        await write(
          tx,
          release,
          changes.filter((change) => change.kind === kind),
          { saidBy: actor.userId, saidAt: now },
        );
        await write(
          tx,
          release,
          changes.filter((change) => change.kind !== kind),
        );
        // Deleted there by a person: Impera looks for it no more.
        if (said === 'removed' && release.parts.some((part) => part.kind === kind && part.sentByImpera))
          await tx
            .update(sent)
            .set({ step: 'removed', reason: null, since: now, updatedAt: sql`now()` })
            .where(and(eq(sent.releaseId, id), eq(sent.creatorId, creatorId), eq(sent.kind, kind)));
        await audit(tx, actor, 'release.say', release, { said, moves: movesOf(changes) });
        return read(tx, actor, creatorId, id, now);
      }),
  };
}

/** Hers, through her own account. */
export function createHerReleases(db: Database): HerReleasesStore {
  return {
    list: (userId, now) =>
      withCreatorAccount(db, userId, async (tx, creatorId) => {
        const soonest = bySoonestOut(now);
        return (await releasesOf(tx, creatorId, { shownAt: now }))
          .sort((a, b) => soonest(a.parts, b.parts) || a.id.localeCompare(b.id))
          .map((release) => toHer(release, now));
      }),

    withdraw: (actor, id, kind, now) =>
      withCreatorAccount(db, actor.userId, async (tx, creatorId) => {
        const release = await lockedRelease(tx, creatorId, id);
        const changes = withdraw(release.audience, release.parts, kind, now);
        await write(tx, release, changes, { herWords: null });
        if (changes.length > 0)
          await audit(tx, actor, 'release.withdraw', release, { moves: movesOf(changes) });
        return toHer(await oneRelease(tx, creatorId, id), now);
      }),

    propose: (actor, id, kind, words, now) =>
      withCreatorAccount(db, actor.userId, async (tx, creatorId) => {
        const release = await lockedRelease(tx, creatorId, id);
        assertRewordable(release.parts, kind);
        await tx
          .update(p)
          .set({ herWords: words, updatedAt: sql`now()` })
          .where(and(eq(p.releaseId, id), eq(p.creatorId, creatorId), eq(p.kind, kind)));
        return toHer(await oneRelease(tx, creatorId, id), now);
      }),
  };
}
