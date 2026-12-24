import {
  EVERYDAY_SUBJECTS_READ_MAX,
  EverydayMediumSchema,
  EverydaySubjectIdSchema,
  EverydaySubjectStateSchema,
  FanIdSchema,
  newId,
  type CreatorId,
  type EverydayFolderMedium,
  type EverydaySubject,
  type NameEverydaySubjectBody,
  type EverydaySubjectId,
  type EverydaySubjects,
  type EverydaySubjectState,
  type FanId,
  type TeamEverydaySubjects,
} from '@impera/contracts';
import {
  and,
  eq,
  onCreatorList,
  schema,
  sql,
  withCreatorAccount,
  withTenantMember,
  type Database,
  type Transaction,
} from '@impera/db';

import { EverydayForbidden, EverydaySubjectNotFound } from '../../domain/errors';
import { sendingOf } from '../../domain/sending';
import {
  inHerOrder,
  labelKeyOf,
  mayOpen,
  OPENING_WINDOW_DAYS,
  type EverydayWish,
} from '../../domain/subjects';

import { settingsIn } from './settings-store';

const { everydaySubjects, everydayMentions } = schema;

/** What the agent's turn reads and writes, in its own transaction under her RLS: nothing here opens one. */
export interface EverydayTurnStore {
  /** Her subjects the brain may name, the latest spoken of first. */
  known(
    tx: Transaction,
    creatorId: CreatorId,
  ): Promise<readonly { readonly id: EverydaySubjectId; readonly label: string }[]>;
  /** A fan spoke of a subject: counted once per fan, the subject opened when it is new. Replayable. */
  note(
    tx: Transaction,
    entry: {
      readonly creatorId: CreatorId;
      readonly fanId: FanId;
      readonly wish: EverydayWish;
      readonly at: Date;
    },
  ): Promise<void>;
}

export interface EverydayStore {
  readonly turn: EverydayTurnStore;
  forCreator(userId: string): Promise<EverydaySubjects>;
  forTeam(creatorId: CreatorId, userId: string): Promise<TeamEverydaySubjects>;
  /** A subject she names herself, before its first photo: hers already said another way, that one answers. */
  name(userId: string, subject: NameEverydaySubjectBody, now: Date): Promise<EverydaySubject>;
  answer(
    userId: string,
    id: EverydaySubjectId,
    state: EverydaySubjectState,
    now: Date,
  ): Promise<EverydaySubject>;
}

/** Her folder by subject, in the caller's transaction (`content-drops`'s, plugged by the composition root). */
export type FolderIn = (
  tx: Transaction,
  creatorId: string,
) => Promise<readonly { readonly subjectId: string; readonly medium: EverydayFolderMedium }[]>;

const subjectOf = (
  row: typeof everydaySubjects.$inferSelect,
  folder: Awaited<ReturnType<FolderIn>>,
): EverydaySubject => ({
  id: EverydaySubjectIdSchema.parse(row.id),
  label: row.label,
  medium: EverydayMediumSchema.parse(row.medium),
  state: EverydaySubjectStateSchema.parse(row.state),
  fans: row.fans,
  firstMentionAt: row.createdAt.toISOString(),
  lastMentionAt: row.lastMentionAt.toISOString(),
  media: folder.filter((one) => one.subjectId === row.id).map((one) => one.medium),
});

async function subjectsIn(
  tx: Transaction,
  creatorId: string,
  folderIn: FolderIn,
): Promise<EverydaySubject[]> {
  const rows = await tx.select().from(everydaySubjects).where(eq(everydaySubjects.creatorId, creatorId));
  const folder = await folderIn(tx, creatorId);
  return inHerOrder(rows.map((row) => subjectOf(row, folder)));
}

/** What this fan opened lately, and what waits for her. The one who opened a subject spoke of it at its very first hour. */
async function openedIn(
  tx: Transaction,
  creatorId: CreatorId,
  fanId: FanId,
  at: Date,
): Promise<{ readonly byFan: number; readonly waiting: number }> {
  const since = new Date(at.getTime() - OPENING_WINDOW_DAYS * 86_400_000);
  const byFan = await tx
    .select({ id: everydaySubjects.id })
    .from(everydaySubjects)
    .innerJoin(
      everydayMentions,
      and(
        eq(everydayMentions.subjectId, everydaySubjects.id),
        eq(everydayMentions.at, everydaySubjects.createdAt),
      ),
    )
    .where(
      and(
        eq(everydaySubjects.creatorId, creatorId),
        eq(everydayMentions.fanId, fanId),
        sql`${everydaySubjects.createdAt} > ${since.toISOString()}::timestamptz`,
      ),
    );
  const waiting = await tx.$count(
    everydaySubjects,
    and(eq(everydaySubjects.creatorId, creatorId), eq(everydaySubjects.state, 'asked')),
  );
  return { byFan: byFan.length, waiting };
}

/**
 * The wish's subject: hers by its id, or the one of that name, opened when none is and one more may (`mayOpen`). `null`
 * for another creator's, and when nothing more opens.
 */
async function subjectFor(
  tx: Transaction,
  creatorId: CreatorId,
  fanId: FanId,
  wish: EverydayWish,
  at: Date,
): Promise<string | null> {
  if ('subjectId' in wish) {
    const [row] = await tx
      .select({ id: everydaySubjects.id })
      .from(everydaySubjects)
      .where(and(eq(everydaySubjects.id, wish.subjectId), eq(everydaySubjects.creatorId, creatorId)));
    return row?.id ?? null;
  }
  const labelKey = labelKeyOf(wish.label);
  const ofThatName = async () => {
    const [row] = await tx
      .select({ id: everydaySubjects.id })
      .from(everydaySubjects)
      .where(and(eq(everydaySubjects.creatorId, creatorId), eq(everydaySubjects.labelKey, labelKey)));
    return row?.id ?? null;
  };
  const known = await ofThatName();
  if (known !== null || !mayOpen(await openedIn(tx, creatorId, fanId, at))) return known;
  await tx
    .insert(everydaySubjects)
    .values({
      id: newId(EverydaySubjectIdSchema),
      creatorId,
      label: wish.label,
      labelKey,
      medium: wish.medium,
      lastMentionAt: at,
      createdAt: at,
    })
    .onConflictDoNothing({ target: [everydaySubjects.creatorId, everydaySubjects.labelKey] });
  // Read again: another fan's turn may have opened it meanwhile.
  return ofThatName();
}

const turnStore: EverydayTurnStore = {
  known: async (tx, creatorId) => {
    const rows = await tx
      .select({ id: everydaySubjects.id, label: everydaySubjects.label })
      .from(everydaySubjects)
      .where(eq(everydaySubjects.creatorId, creatorId))
      .orderBy(sql`${everydaySubjects.lastMentionAt} desc`, everydaySubjects.id)
      .limit(EVERYDAY_SUBJECTS_READ_MAX);
    return rows.map((row) => ({ id: EverydaySubjectIdSchema.parse(row.id), label: row.label }));
  },
  note: async (tx, { creatorId, fanId, wish, at }) => {
    const subjectId = await subjectFor(tx, creatorId, fanId, wish, at);
    if (subjectId === null) return;
    const first = await tx
      .insert(everydayMentions)
      .values({ subjectId, creatorId, fanId, at })
      .onConflictDoNothing()
      .returning({ subjectId: everydayMentions.subjectId });
    await tx
      .update(everydaySubjects)
      .set({
        fans: sql`${everydaySubjects.fans} + ${first.length}`,
        lastMentionAt: sql`greatest(${everydaySubjects.lastMentionAt}, ${at.toISOString()}::timestamptz)`,
      })
      .where(and(eq(everydaySubjects.id, subjectId), eq(everydaySubjects.creatorId, creatorId)));
  },
};

export function createDrizzleEverydayStore(db: Database, folderIn: FolderIn): EverydayStore {
  return {
    turn: turnStore,

    forCreator: (userId) =>
      withCreatorAccount(db, userId, async (tx, creatorId) => ({
        sending: sendingOf(await settingsIn(tx, creatorId)),
        subjects: await subjectsIn(tx, creatorId, folderIn),
      })),

    // The owner, and an active manager for the creators of his own list, as her coffre is read.
    forTeam: (creatorId, userId) =>
      withTenantMember(db, creatorId, userId, async (tx, scope) => {
        if (scope !== 'owner' && !(scope === 'agency' && (await onCreatorList(tx, userId, creatorId))))
          throw new EverydayForbidden();
        const mentions = await tx
          .select({
            subjectId: everydayMentions.subjectId,
            fanId: everydayMentions.fanId,
            fanName: schema.fans.displayName,
            at: everydayMentions.at,
          })
          .from(everydayMentions)
          .innerJoin(schema.fans, eq(schema.fans.id, everydayMentions.fanId))
          .where(eq(everydayMentions.creatorId, creatorId))
          .orderBy(sql`${everydayMentions.at} desc`);
        return {
          sending: sendingOf(await settingsIn(tx, creatorId)),
          subjects: (await subjectsIn(tx, creatorId, folderIn)).map((subject) => ({
            ...subject,
            mentions: mentions
              .filter((mention) => mention.subjectId === subject.id)
              .map(({ fanId, fanName, at }) => ({
                fanId: FanIdSchema.parse(fanId),
                fanName,
                at: at.toISOString(),
              })),
          })),
        };
      }),

    answer: (userId, id, state, now) =>
      withCreatorAccount(db, userId, async (tx, creatorId) => {
        const answered = state !== 'asked';
        const [row] = await tx
          .update(everydaySubjects)
          .set({ state, answeredAt: answered ? now : null, answeredBy: answered ? userId : null })
          .where(and(eq(everydaySubjects.id, id), eq(everydaySubjects.creatorId, creatorId)))
          .returning();
        if (row === undefined) throw new EverydaySubjectNotFound();
        return subjectOf(row, await folderIn(tx, creatorId));
      }),

    name: (userId, { label, medium }, now) =>
      withCreatorAccount(db, userId, async (tx, creatorId) => {
        const labelKey = labelKeyOf(label);
        await tx
          .insert(everydaySubjects)
          .values({
            id: newId(EverydaySubjectIdSchema),
            creatorId,
            label,
            labelKey,
            medium,
            state: 'accepted',
            answeredAt: now,
            answeredBy: userId,
            lastMentionAt: now,
            createdAt: now,
          })
          .onConflictDoNothing({ target: [everydaySubjects.creatorId, everydaySubjects.labelKey] });
        const [row] = await tx
          .select()
          .from(everydaySubjects)
          .where(and(eq(everydaySubjects.creatorId, creatorId), eq(everydaySubjects.labelKey, labelKey)));
        if (row === undefined) throw new EverydaySubjectNotFound();
        return subjectOf(row, await folderIn(tx, creatorId));
      }),
  };
}
