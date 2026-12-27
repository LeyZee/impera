import {
  JOB_MAX_ATTEMPTS,
  AuditEntryIdSchema,
  calendarDayAt,
  EventIdSchema,
  MediaAssetIdSchema,
  type DropFileState,
  ContentDropFileIdSchema,
  ContentDropSchema,
  ContentRequestIdSchema,
  ContentRequestSchema,
  DropCategorySchema,
  DropFileStateSchema,
  DropMediaKindSchema,
  SentDropCategorySchema,
  DropMimeSchema,
  DropStateSchema,
  kindOfMime,
  newId,
  replacementRefusal,
  RedoneDropSchema,
  REDOABLE_DROP_STATES,
  REDONE_SHOWN_DAYS,
  type ContentDrop,
  type ContentRequest,
  type CreateContentDropBody,
  type CreateContentRequestBody,
  type CreatorContent,
  type ReplaceDropFileBody,
  type DropCategory,
  ScriptMomentSchema,
  ShotMomentSchema,
  type ShotMoment,
} from '@impera/contracts';
import {
  and,
  eq,
  inArray,
  schema,
  sql,
  withCreatorAccount,
  withAdmin,
  withTenantMember,
  type Database,
  type Transaction,
} from '@impera/db';

import type { SentDrop } from '../../domain/drop-export';
import {
  dropRefusals,
  mayWithdraw,
  needsRequest,
  NOTHING_KEPT,
  requestAnswer,
  TAKES_BYTES_STATES,
  type RequestDrop,
} from '../../domain/drops';
import {
  ContentDropExportUnprocessable,
  ContentDropFileNotFound,
  ContentDropFileSettled,
  ContentDropFormatUnprocessable,
  ContentDropForbidden,
  ContentDropIdConflict,
  ContentDropNotFound,
  ContentDropRequestUnprocessable,
  ContentDropOrderUnprocessable,
  ContentDropReadyVideoUnprocessable,
  ContentDropScriptUnprocessable,
  ContentDropSettled,
  ContentRequestClosed,
  ContentRequestDueUnprocessable,
  ContentRequestIdConflict,
  ContentRequestNotFound,
  ContentRequestStructureUnprocessable,
  MediumErasedMeanwhile,
  EXPORT_SENTENCES,
} from '../../domain/errors';
import type {
  AgencyContentStore,
  CreatorContentStore,
  DropFileTarget,
  FileOutcome,
  AskedScript,
  IdeaContentRequest,
  SentScript,
  ScriptContentRequest,
  ReceiptStore,
  ScriptDropEntry,
  OrderTakesDrop,
  ReadyVideoLines,
} from '../../domain/ports';
import { keptUntil } from '../../domain/retention';
import {
  isRevealPublicCategory,
  publicOutputRefusal,
  type PublicOutputMedia,
} from '../../domain/reveal-plan';
import { shotMoment } from '../../domain/shot-moment';

import { enqueueDescription } from './description-queue';
import { enqueueThumbnail } from './thumbnail-queue';

/** No custom orders wired (tests): no type is offered and no order waits, so neither is dropped. */
const NO_SOURCES: DropSources = {
  readyVideos: () => Promise.resolve([]),
  orderTakesDrop: () => Promise.resolve(false),
};

const { auditLog, contentDropFiles, contentDrops, contentRequests } = schema;

type DropRow = typeof contentDrops.$inferSelect;
type FileRow = typeof contentDropFiles.$inferSelect;
type RequestRow = typeof contentRequests.$inferSelect;

/** How many of her latest drops a read returns: her screen shows the recent ones, the rest stays in the base. */
const DROPS_READ = 100;

/**
 * `rewards.evaluate_creator` for her, in the transaction of her gesture (ADR 0107 § 14, recette 16/11 CRE-06): the game
 * looks at once, so that a gain is revealed where she made it. One waiting run per creator, replaced by the next gesture
 * a few seconds later. The job is the game's (`wiring/rewards.ts`): only its name and attempts are shared, by the
 * contracts, as for every job a module asks of another.
 */
async function askHerGame(tx: Transaction, creatorId: string): Promise<void> {
  await tx.execute(
    sql`select public.enqueue_job(
      task => 'rewards.evaluate_creator',
      payload => ${JSON.stringify({ creatorId })}::jsonb,
      run_at => now() + interval '2 seconds',
      max_attempts => ${JOB_MAX_ATTEMPTS['rewards.evaluate_creator']}::int,
      job_key => ${`rewards.evaluate_creator:${creatorId}`},
      job_key_mode => 'replace'
    )`,
  );
}

/** The Postgres error behind a failed query (Drizzle wraps it as `cause`). */
export function pgErrorOf(error: unknown): { code: string; constraint: string | null } | null {
  for (let current = error; typeof current === 'object' && current !== null;) {
    if ('code' in current && typeof current.code === 'string') {
      const constraint =
        'constraint' in current && typeof current.constraint === 'string' ? current.constraint : null;
      return { code: current.code, constraint };
    }
    current = 'cause' in current ? current.cause : null;
  }
  return null;
}

const readsTeam = (scope: string): boolean => scope === 'owner' || scope === 'agency';

function dropOf(row: DropRow, files: readonly FileRow[]): ContentDrop {
  return ContentDropSchema.parse({
    id: row.id,
    category: row.category,
    correctedFrom: row.correctedFrom,
    sentence: row.sentence,
    state: row.state,
    blockedReason: row.blockedReason,
    requestId: row.requestId,
    files: files
      .filter((file) => file.dropId === row.id)
      .sort((a, b) => a.position - b.position)
      .map((file) => ({
        id: file.id,
        position: file.position,
        kind: file.kind,
        mime: file.mime,
        bytes: file.bytes,
        state: file.state,
        refusal: file.refusal,
        slotKey: file.slotKey,
        redo:
          file.redoSentence === null || file.redoAt === null
            ? null
            : { sentence: file.redoSentence, at: file.redoAt.toISOString() },
      })),
    scriptNumber: row.scriptNumber,
    exportedAt: row.exportedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  });
}

const UNANSWERED = { dropId: null, redo: null } as const;

function requestOf(row: RequestRow, answer: ReturnType<typeof requestAnswer>): ContentRequest {
  return ContentRequestSchema.parse({
    id: row.id,
    category: row.category,
    dueOn: row.dueOn,
    reason: row.reason,
    structureId: row.structureId,
    structureVersionId: row.structureVersionId,
    moment: row.moment,
    origin: row.origin,
    state: row.state,
    refusalReason: row.refusalReason,
    dropId: answer.dropId,
    redo: answer.redo === null ? null : { sentence: answer.redo.sentence, at: answer.redo.at.toISOString() },
    createdAt: row.createdAt.toISOString(),
  });
}

/** The live files of these drops: a file replaced in its slot (SC-02 lot b) is in no view and moves no drop. */
async function filesOf(tx: Transaction, dropIds: readonly string[]): Promise<FileRow[]> {
  if (dropIds.length === 0) return [];
  return tx
    .select()
    .from(contentDropFiles)
    .where(and(inArray(contentDropFiles.dropId, [...dropIds]), sql`${contentDropFiles.replacedAt} is null`));
}

export async function readDrop(tx: Transaction, dropId: string, lock = false): Promise<DropRow | undefined> {
  const query = tx.select().from(contentDrops).where(eq(contentDrops.id, dropId));
  const [row] = lock ? await query.for('update') : await query;
  return row;
}

/**
 * A request as the reader sees it; locked, through the update policy too, which hides a request the reader may no
 * longer change: read it unlocked first to tell « not there » from « closed ».
 */
export async function readRequest(
  tx: Transaction,
  requestId: string,
  lock = false,
): Promise<RequestRow | undefined> {
  const query = tx.select().from(contentRequests).where(eq(contentRequests.id, requestId));
  const [row] = lock ? await query.for('update') : await query;
  return row;
}

export async function viewOf(tx: Transaction, row: DropRow): Promise<ContentDrop> {
  return dropOf(row, await filesOf(tx, [row.id]));
}

/**
 * Her requests (oldest due first; `cancelled` only for the agency) and her latest drops not withdrawn, newest first.
 * What the policies show the reader, nothing more: her account or the team inside her.
 */
async function contentIn(tx: Transaction, forCreator: boolean): Promise<CreatorContent> {
  const drops = await tx
    .select()
    .from(contentDrops)
    .where(sql`${contentDrops.state} <> 'withdrawn'`)
    .orderBy(sql`${contentDrops.createdAt} desc`)
    .limit(DROPS_READ);
  const requests = await tx
    .select()
    .from(contentRequests)
    .where(forCreator ? sql`${contentRequests.state} <> 'cancelled'` : sql`true`)
    .orderBy(contentRequests.dueOn, contentRequests.createdAt);
  // The drops of each request, wherever they fall in the latest ones: the live one answers it, or the agency's
  // « À refaire » on the last one withdrawn says why it is hers again (trou 7 du 21/11).
  const answers = await tx
    .select({
      id: contentDrops.id,
      requestId: contentDrops.requestId,
      state: contentDrops.state,
      blockedReason: contentDrops.blockedReason,
      redoSentence: contentDrops.redoSentence,
      withdrawnAt: contentDrops.withdrawnAt,
      updatedAt: contentDrops.updatedAt,
    })
    .from(contentDrops)
    .where(sql`${contentDrops.requestId} is not null`);
  const dropsOf = new Map<string, RequestDrop[]>();
  for (const row of answers) {
    if (row.requestId === null) continue;
    const list = dropsOf.get(row.requestId) ?? [];
    list.push({ ...row, state: DropStateSchema.parse(row.state) });
    dropsOf.set(row.requestId, list);
  }
  // Her drops without a request the agency asked again lately: her screen says so, with its sentence.
  const redone = await tx
    .select({
      id: contentDrops.id,
      category: contentDrops.category,
      redoSentence: contentDrops.redoSentence,
      withdrawnAt: contentDrops.withdrawnAt,
    })
    .from(contentDrops)
    .where(
      // A fan's order asked again is said on the order itself.
      sql`${contentDrops.requestId} is null and ${contentDrops.customOrderId} is null
        and ${contentDrops.redoSentence} is not null
        and ${contentDrops.withdrawnAt} > now() - make_interval(days => ${REDONE_SHOWN_DAYS})`,
    )
    .orderBy(sql`${contentDrops.withdrawnAt} desc`);
  const files = await filesOf(
    tx,
    drops.map((row) => row.id),
  );
  return {
    requests: requests.map((row) => requestOf(row, requestAnswer(dropsOf.get(row.id) ?? []))),
    drops: drops.map((row) => dropOf(row, files)),
    redone: redone.flatMap((row) =>
      row.redoSentence === null || row.withdrawnAt === null
        ? []
        : [
            RedoneDropSchema.parse({
              dropId: row.id,
              category: row.category,
              redo: { sentence: row.redoSentence, at: row.withdrawnAt.toISOString() },
            }),
          ],
    ),
  };
}

/** The same drop as the one asked for: a replay of her phone, which answers it. */
function sameDrop(stored: ContentDrop, body: CreateContentDropBody): boolean {
  return (
    (stored.correctedFrom ?? stored.category) === body.category &&
    stored.sentence === body.sentence &&
    stored.requestId === body.requestId &&
    stored.files.length === body.files.length &&
    stored.files.every((file, index) => {
      const asked = body.files[index];
      return asked?.id === file.id && asked.mime === file.mime && asked.bytes === file.bytes;
    })
  );
}

/**
 * A video to sell carries a type the owner still offers, read from his grid; no other category carries one (ADR 0163
 * § 7). The grid is read outside her RLS, by the module that owns it: she never reads a price.
 */
async function typeChecked(
  body: CreateContentDropBody,
  creatorId: string,
  readyVideos: ReadyVideoLines,
): Promise<void> {
  if (body.category !== 'sale_video') {
    if (body.readyVideoId !== null)
      throw new ContentDropReadyVideoUnprocessable('Seule une vidéo à vendre porte un type');
    return;
  }
  if (body.readyVideoId === null) throw new ContentDropReadyVideoUnprocessable();
  const offered = (await readyVideos(creatorId)).some(
    (line) => line.id === body.readyVideoId && line.offered,
  );
  if (!offered) throw new ContentDropReadyVideoUnprocessable('Ce type de vidéo n’est plus proposé');
}

/** What a drop is checked against outside this module: the owner's types, and the fans' orders waiting for her. */
export interface DropSources {
  readonly readyVideos: ReadyVideoLines;
  readonly orderTakesDrop: OrderTakesDrop;
}

/**
 * A fan's order is answered by its own category, and that category answers nothing else (audit des workflows, 24/12): an
 * order of hers, to do now. That it is hers is held by the base too (`content_drops_custom_order_fk`).
 */
async function orderChecked(
  body: CreateContentDropBody,
  creatorId: string,
  orderTakesDrop: OrderTakesDrop,
): Promise<void> {
  if (body.category !== 'custom_order') {
    if (body.customOrderId !== null)
      throw new ContentDropOrderUnprocessable('Seule une commande d’un fan nomme sa commande');
    return;
  }
  if (body.customOrderId === null)
    throw new ContentDropOrderUnprocessable('Ouvre la commande du fan pour déposer ce qu’il attend');
  if (body.requestId !== null || !(await orderTakesDrop(creatorId, body.customOrderId)))
    throw new ContentDropOrderUnprocessable();
}

/**
 * A drop and its declared files, by her or by the agency for her (ADR 0044 § 1): its format checked first, a script
 * only from her open request of that category, a request answered once. A replay of the same drop answers it.
 */
async function dropIn(
  tx: Transaction,
  creatorId: string,
  userId: string,
  body: CreateContentDropBody,
  sources: DropSources,
): Promise<ContentDrop> {
  const known = await readDrop(tx, body.id);
  if (known !== undefined) {
    const stored = await viewOf(tx, known);
    if (
      !sameDrop(stored, body) ||
      known.readyVideoId !== body.readyVideoId ||
      known.customOrderId !== body.customOrderId
    )
      throw new ContentDropIdConflict();
    return stored;
  }
  const refusals = dropRefusals(body);
  if (refusals.length > 0) throw new ContentDropFormatUnprocessable(refusals);
  await typeChecked(body, creatorId, sources.readyVideos);
  await orderChecked(body, creatorId, sources.orderTakesDrop);
  if (needsRequest(body.category) && body.requestId === null) throw new ContentDropScriptUnprocessable();
  if (body.requestId !== null) {
    const request = await readRequest(tx, body.requestId);
    if (request === undefined) throw new ContentDropRequestUnprocessable('Cette demande n’existe pas');
    if (request.category !== body.category)
      throw new ContentDropRequestUnprocessable('Cette demande attend une autre catégorie');
    // Locked, so that her refusal and her drop never cross: the one that waits finds the other done.
    if (request.state !== 'open' || (await readRequest(tx, body.requestId, true)) === undefined)
      throw new ContentDropRequestUnprocessable();
    await nothingKeptGivesWay(tx, userId, eq(contentDrops.requestId, body.requestId));
  }
  if (body.customOrderId !== null)
    await nothingKeptGivesWay(tx, userId, eq(contentDrops.customOrderId, body.customOrderId));
  try {
    await tx.insert(contentDrops).values({
      id: body.id,
      creatorId,
      category: body.category,
      sentence: body.sentence,
      requestId: body.requestId,
      readyVideoId: body.readyVideoId,
      customOrderId: body.customOrderId,
      createdBy: userId,
    });
    await tx.insert(contentDropFiles).values(
      body.files.map((file, position) => ({
        id: file.id,
        creatorId,
        dropId: body.id,
        position,
        kind: kindOfMime(file.mime),
        mime: file.mime,
        bytes: file.bytes,
      })),
    );
  } catch (error) {
    const failure = pgErrorOf(error);
    if (failure?.code !== '23505') throw error;
    if (failure.constraint === 'content_drops_request_live_unique')
      throw new ContentDropRequestUnprocessable();
    if (failure.constraint === 'content_drops_custom_order_live_unique')
      throw new ContentDropOrderUnprocessable('Cette commande a déjà son dépôt');
    // An id another creator's drop or file holds, which this reader does not see.
    throw new ContentDropIdConflict();
  }
  const row = await readDrop(tx, body.id);
  if (row === undefined) throw new ContentDropNotFound();
  return viewOf(tx, row);
}

/**
 * A drop of this request, or of this fan's order, where nothing could be kept (blocked) no longer answers it (trou 7 du 21/11): her new drop for
 * it withdraws it first, with nothing to erase but its trace. Locked; a drop the job moved meanwhile is left as it is.
 */
export async function nothingKeptGivesWay(
  tx: Transaction,
  userId: string,
  answers: ReturnType<typeof eq>,
): Promise<void> {
  const [blocked] = await tx
    .select({ id: contentDrops.id })
    .from(contentDrops)
    .where(and(answers, eq(contentDrops.state, 'blocked')))
    .for('update');
  if (blocked === undefined) return;
  await tx
    .update(contentDrops)
    .set({ state: 'withdrawn', withdrawnAt: sql`now()`, withdrawnBy: userId, updatedAt: sql`now()` })
    .where(and(eq(contentDrops.id, blocked.id), eq(contentDrops.state, 'blocked')));
  await tx.insert(auditLog).values({
    id: newId(AuditEntryIdSchema),
    userId,
    action: 'content_drop.withdraw',
    entity: 'content_drop',
    entityId: blocked.id,
    details: { by: 'replaced', reason: 'nothing_kept' },
  });
}

async function withdrawIn(
  tx: Transaction,
  userId: string,
  dropId: string,
  by: 'creator' | 'agency',
  now: Date,
  redo: string | null = null,
): Promise<void> {
  const seen = await readDrop(tx, dropId);
  if (seen === undefined) throw new ContentDropNotFound();
  // Withdrawing twice is no error: her phone may replay it; « À refaire » replayed answers it too.
  if (seen.state === 'withdrawn') return;
  // A script the team copied into Reveal is out, as a published drop is (recette MED-08): withdrawn, its request would
  // reopen for her to shoot again and its originals would go within the hour.
  if (seen.exportedAt !== null || !mayWithdraw(DropStateSchema.parse(seen.state), by))
    throw new ContentDropSettled();
  // Locked through the update policy, which hides a drop the job scheduled meanwhile.
  const row = await readDrop(tx, dropId, true);
  if (row?.exportedAt !== null || !mayWithdraw(DropStateSchema.parse(row.state), by))
    throw new ContentDropSettled();
  await tx
    .update(contentDrops)
    .set({ state: 'withdrawn', withdrawnAt: now, withdrawnBy: userId, redoSentence: redo, updatedAt: now })
    .where(eq(contentDrops.id, dropId));
  await tx.insert(auditLog).values({
    id: newId(AuditEntryIdSchema),
    userId,
    action: redo === null ? 'content_drop.withdraw' : 'content_drop.redo',
    entity: 'content_drop',
    entityId: dropId,
    details: redo === null ? { by } : { by, sentence: redo },
  });
}

/** A file of a drop the reader sees, with the drop's state; a withdrawn drop is still found (its sender is told). */
async function fileTargetIn(tx: Transaction, dropId: string, fileId: string): Promise<DropFileTarget> {
  const drop = await readDrop(tx, dropId);
  if (drop === undefined) throw new ContentDropNotFound();
  const [file] = await tx
    .select()
    .from(contentDropFiles)
    .where(and(eq(contentDropFiles.id, fileId), eq(contentDropFiles.dropId, dropId)));
  // Replaced in its slot (SC-02 lot b): out of her script, its bytes no longer go up.
  if (file?.replacedAt !== null) throw new ContentDropFileNotFound();
  return {
    creatorId: drop.creatorId,
    dropId,
    fileId: ContentDropFileIdSchema.parse(fileId),
    mime: DropMimeSchema.parse(file.mime),
    bytes: file.bytes,
    fileState: DropFileStateSchema.parse(file.state),
    dropState: DropStateSchema.parse(drop.state),
    lengths:
      file.minSeconds === null || file.maxSeconds === null
        ? null
        : { minSeconds: file.minSeconds, maxSeconds: file.maxSeconds },
  };
}

/**
 * The receipt of a file whose bytes are whole, enqueued with the transaction (ADR 0006): one per file, the first one
 * kept (`preserve_run_at`). A file already past `awaiting` enqueues nothing; a drop that no longer sends refuses.
 */
async function markSentIn(
  tx: Transaction,
  dropId: string,
  fileId: string,
  correlationId: string,
): Promise<ContentDrop> {
  const target = await fileTargetIn(tx, dropId, fileId);
  if (target.fileState === 'awaiting') {
    if (!TAKES_BYTES_STATES.has(target.dropState)) throw new ContentDropFileSettled();
    await tx.execute(
      sql`select public.enqueue_job(
        task => 'content_drops.receive_file',
        payload => ${JSON.stringify({ creatorId: target.creatorId, fileId, correlationId })}::jsonb,
        max_attempts => ${JOB_MAX_ATTEMPTS['content_drops.receive_file']}::int,
        job_key => ${`content_drops.receive_file:${fileId}`},
        job_key_mode => 'preserve_run_at'
      )`,
    );
  }
  const drop = await readDrop(tx, dropId);
  if (drop === undefined) throw new ContentDropNotFound();
  return viewOf(tx, drop);
}

/**
 * A drop a medium of which may be asked again and replaced: received and not out, or a script already copied into
 * Reveal (Charles, 21/11: it is copied again once replaced, the AI waits for it).
 */
const mayRedo = (drop: DropRow): boolean =>
  REDOABLE_DROP_STATES.has(DropStateSchema.parse(drop.state)) &&
  (drop.exportedAt === null || drop.category === 'script');

/**
 * « À refaire » on one medium (trou 7 du 21/11, coffre), by the team's policies: a live file of a drop received and not
 * out. Replayed, the first sentence stays.
 */
async function redoFileIn(
  tx: Transaction,
  userId: string,
  dropId: string,
  fileId: string,
  sentence: string,
  now: Date,
): Promise<void> {
  const drop = await readDrop(tx, dropId);
  if (drop === undefined || drop.state === 'withdrawn') throw new ContentDropNotFound();
  // What a fan ordered is asked again whole, from his order: she answers it with one drop.
  if (drop.category === 'custom_order')
    throw new ContentDropOrderUnprocessable('Redemande-la en entier depuis sa commande');
  if (!mayRedo(drop)) throw new ContentDropSettled();
  const [file] = await tx
    .select()
    .from(contentDropFiles)
    .where(and(eq(contentDropFiles.id, fileId), eq(contentDropFiles.dropId, dropId)));
  if (file?.replacedAt !== null) throw new ContentDropFileNotFound();
  if (file.redoSentence !== null) return;
  // A medium still on its way has nothing to say yet.
  if (file.state === 'awaiting' || file.state === 'received') throw new ContentDropFileSettled();
  await tx
    .update(contentDropFiles)
    .set({ redoSentence: sentence, redoAt: now, redoBy: userId, updatedAt: now })
    .where(eq(contentDropFiles.id, fileId));
  await tx.insert(auditLog).values({
    id: newId(AuditEntryIdSchema),
    userId,
    action: 'content_drop_file.redo',
    entity: 'content_drop_file',
    entityId: fileId,
    details: { dropId, sentence },
  });
}

/**
 * The file she sends in place of a medium the team asked again, or of one refused (trou 7 du 21/11), by her own
 * policies (`creator_redo_replace`, `creator_redo_insert`, migration 0268): the old file keeps its row out of every view
 * (its medium goes as a withdrawn drop's), the new one takes its place and slot and waits for its bytes. The drop does
 * not move here: its receipt settles it again, and takes « Copié dans Reveal » off a script (`follow`). The same file
 * replayed answers the drop as it is.
 */
async function replaceFileIn(
  tx: Transaction,
  creatorId: string,
  userId: string,
  dropId: string,
  fileId: string,
  body: ReplaceDropFileBody,
  now: Date,
): Promise<ContentDrop> {
  const drop = await readDrop(tx, dropId);
  if (drop?.creatorId !== creatorId || drop.state === 'withdrawn') throw new ContentDropNotFound();
  const [old] = await tx
    .select()
    .from(contentDropFiles)
    .where(and(eq(contentDropFiles.id, fileId), eq(contentDropFiles.dropId, dropId)));
  if (old === undefined) throw new ContentDropFileNotFound();
  const [taken] = await tx.select().from(contentDropFiles).where(eq(contentDropFiles.id, body.id));
  if (taken !== undefined) {
    // Her phone replaying the same replacement: the drop as it is.
    if (taken.dropId === dropId && old.replacedAt !== null && taken.position === old.position) {
      if (taken.mime !== body.mime || taken.bytes !== body.bytes) throw new ContentDropIdConflict();
      return viewOf(tx, drop);
    }
    throw new ContentDropIdConflict();
  }
  if (old.replacedAt !== null) throw new ContentDropFileNotFound();
  if (!mayRedo(drop)) throw new ContentDropSettled();
  // Only what the team asked again, or what the cleaning refused: a kept medium is not swapped on a whim.
  if (old.redoSentence === null && old.state !== 'refused') throw new ContentDropFileSettled();
  const refusal = replacementRefusal(
    DropCategorySchema.parse(drop.category),
    { kind: DropMediaKindSchema.parse(old.kind), slotKey: old.slotKey },
    body,
  );
  if (refusal !== null) throw new ContentDropFormatUnprocessable([{ fileId: body.id, sentence: refusal }]);
  // Locked through her update policy: two replacements of one file run one after the other, the second finds it gone.
  const [locked] = await tx
    .select({ id: contentDropFiles.id })
    .from(contentDropFiles)
    .where(and(eq(contentDropFiles.id, old.id), sql`${contentDropFiles.replacedAt} is null`))
    .for('update');
  if (locked === undefined) throw new ContentDropFileNotFound();
  await tx
    .update(contentDropFiles)
    .set({ replacedAt: now, updatedAt: now })
    .where(eq(contentDropFiles.id, old.id));
  await tx.insert(contentDropFiles).values({
    id: body.id,
    creatorId,
    dropId,
    position: old.position,
    kind: kindOfMime(body.mime),
    mime: body.mime,
    bytes: body.bytes,
    slotKey: old.slotKey,
    minSeconds: old.minSeconds,
    maxSeconds: old.maxSeconds,
  });
  await tx.insert(auditLog).values({
    id: newId(AuditEntryIdSchema),
    userId,
    action: 'content_drop_file.replace',
    entity: 'content_drop_file',
    entityId: old.id,
    details: { dropId, by: body.id },
  });
  return viewOf(tx, drop);
}

export function createDrizzleCreatorContentStore(
  db: Database,
  sources: DropSources = NO_SOURCES,
): CreatorContentStore {
  return {
    replaceFile: (userId, dropId, fileId, body, now) =>
      withCreatorAccount(db, userId, (tx, creatorId) =>
        replaceFileIn(tx, creatorId, userId, dropId, fileId, body, now),
      ),
    content: (userId) => withCreatorAccount(db, userId, (tx) => contentIn(tx, true)),
    drop: (userId, body) =>
      withCreatorAccount(db, userId, (tx, creatorId) => dropIn(tx, creatorId, userId, body, sources)),
    withdraw: (userId, dropId, now) =>
      withCreatorAccount(db, userId, (tx) => withdrawIn(tx, userId, dropId, 'creator', now)),
    refuse: (userId, requestId, reason, now) =>
      withCreatorAccount(db, userId, async (tx) => {
        const request = await readRequest(tx, requestId);
        if (request === undefined) throw new ContentRequestNotFound();
        // The same refusal replayed is no error; any other closing is.
        if (request.state === 'refused') return;
        if (request.state !== 'open' || (await readRequest(tx, requestId, true)) === undefined)
          throw new ContentRequestClosed();
        const [answer] = await tx
          .select({ id: contentDrops.id })
          .from(contentDrops)
          .where(and(eq(contentDrops.requestId, requestId), sql`${contentDrops.state} <> 'withdrawn'`));
        if (answer !== undefined) throw new ContentRequestClosed();
        await tx
          .update(contentRequests)
          .set({ state: 'refused', refusalReason: reason, decidedAt: now, updatedAt: now })
          .where(eq(contentRequests.id, requestId));
      }),
    fileTarget: (userId, dropId, fileId) =>
      withCreatorAccount(db, userId, (tx) => fileTargetIn(tx, dropId, fileId)),
    markSent: (userId, dropId, fileId, correlationId) =>
      withCreatorAccount(db, userId, (tx) => markSentIn(tx, dropId, fileId, correlationId)),
  };
}

/** The states a sent script is whole in: every file settled, kept, a duplicate or refused (SC-03 c). */
const EXPORTABLE_STATES: ReadonlySet<string> = new Set(['ready', 'scheduled', 'published']);

/**
 * A sent script as its archive reads it, by the team's policies: its number, its request's frozen version, each live
 * file of a slot that the library keeps (a refused one has no medium, an empty slot no file). An original already
 * erased refuses the whole archive rather than leave a hole in it.
 */
async function sentScriptIn(tx: Transaction, dropId: string): Promise<SentScript> {
  const row = await readDrop(tx, dropId);
  if (row === undefined || row.state === 'withdrawn') throw new ContentDropNotFound();
  if (row.category !== 'script' || row.scriptNumber === null || row.requestId === null)
    throw new ContentDropExportUnprocessable('not_a_script');
  if (!EXPORTABLE_STATES.has(row.state)) throw new ContentDropExportUnprocessable('not_ready');
  const request = await readRequest(tx, row.requestId);
  if (request?.structureVersionId == null) throw new ContentDropExportUnprocessable('not_a_script');
  const files = await tx
    .select({
      slotKey: contentDropFiles.slotKey,
      storageKey: schema.mediaAssets.storageKey,
      mime: schema.mediaAssets.mime,
      bytes: schema.mediaAssets.bytes,
      erasedAt: schema.mediaAssets.erasedAt,
      // Its validated description for the sheet (SC-04 lot c4): never one a human has not read (ADR 0030 § 3).
      description: sql<string | null>`(
        select md.content->>'detailed' from media_descriptions md
         where md.media_asset_id = ${schema.mediaAssets.id} and md.validated_at is not null
           and md.content ? 'detailed'
         order by md.validated_at desc, md.created_at desc, md.id desc
         limit 1)`,
    })
    .from(contentDropFiles)
    .innerJoin(schema.mediaAssets, eq(schema.mediaAssets.id, contentDropFiles.mediaAssetId))
    .where(
      and(
        eq(contentDropFiles.dropId, dropId),
        sql`${contentDropFiles.replacedAt} is null`,
        sql`${contentDropFiles.slotKey} is not null`,
        inArray(contentDropFiles.state, ['kept', 'duplicate']),
      ),
    );
  if (files.some((file) => file.erasedAt !== null))
    throw new ContentDropExportUnprocessable('original_erased');
  if (await redoPendingIn(tx, dropId)) throw new ContentDropExportUnprocessable('redo_pending');
  return {
    scriptNumber: row.scriptNumber,
    versionId: request.structureVersionId,
    moment: request.moment === null ? null : ShotMomentSchema.parse(request.moment),
    files: files.flatMap((file) =>
      file.slotKey === null
        ? []
        : [
            {
              slotKey: file.slotKey,
              storageKey: file.storageKey,
              mime: file.mime,
              bytes: file.bytes,
              description: file.description,
            },
          ],
    ),
  };
}

/**
 * Whether a live medium of the drop waits for her replacement, or the one she sent in its place is not settled yet (trou 7
 * du 21/11): its archive waits too.
 */
async function redoPendingIn(tx: Transaction, dropId: string): Promise<boolean> {
  const [pending] = await tx
    .select({ id: contentDropFiles.id })
    .from(contentDropFiles)
    .where(
      and(
        eq(contentDropFiles.dropId, dropId),
        // Asked again, or sent in its place and not settled yet: the archive would miss it.
        sql`${contentDropFiles.replacedAt} is null
          and (${contentDropFiles.redoSentence} is not null or ${contentDropFiles.state} in ('awaiting', 'received'))`,
      ),
    )
    .limit(1);
  return pending !== undefined;
}

/** Her originals of a script go this long after its archive is confirmed copied into Reveal (ADR 0044 § 2). */
const AFTER_EXPORT_DAYS = 30;

/** « Copié dans Reveal » for a sent script (SC-03 c). */
async function confirmExportIn(
  tx: Transaction,
  userId: string,
  dropId: string,
  now: Date,
): Promise<ContentDrop> {
  const sent = await sentScriptIn(tx, dropId);
  return markExportedIn(tx, userId, dropId, now, { scriptNumber: sent.scriptNumber });
}

/**
 * Any other drop of hers as its archive reads it (recette créatrice 1), by the team's policies: its category, her word,
 * her day, and each live kept file in her order with its validated description. A script is refused (its archive is
 * in Scripts), and so is a drop not settled yet or one whose original is already erased.
 */
async function sentDropIn(tx: Transaction, dropId: string): Promise<SentDrop> {
  const row = await readDrop(tx, dropId);
  if (row === undefined || row.state === 'withdrawn') throw new ContentDropNotFound();
  if (row.category === 'script') throw new ContentDropExportUnprocessable('a_script');
  if (!EXPORTABLE_STATES.has(row.state)) throw new ContentDropExportUnprocessable('not_ready');
  const [creator] = await tx
    .select({ timezone: schema.creators.timezone })
    .from(schema.creators)
    .where(eq(schema.creators.id, row.creatorId));
  const files = await tx
    .select({
      kind: contentDropFiles.kind,
      storageKey: schema.mediaAssets.storageKey,
      mime: schema.mediaAssets.mime,
      bytes: schema.mediaAssets.bytes,
      erasedAt: schema.mediaAssets.erasedAt,
      description: sql<string | null>`(
        select md.content->>'detailed' from media_descriptions md
         where md.media_asset_id = ${schema.mediaAssets.id} and md.validated_at is not null
           and md.content ? 'detailed'
         order by md.validated_at desc, md.created_at desc, md.id desc
         limit 1)`,
      // « Un média de script n'est jamais gratuit » (ADR 0145 § 2): the plan leaves it out.
      inScript: schema.mediaInScript(sql`${schema.mediaAssets.id}`),
      durationMs: schema.mediaAssets.durationMs,
      // Each file sent before it at its place, set aside since (« À refaire », refused): its version.
      version: sql<number>`(
        select count(*)::int + 1 from content_drop_files earlier
         where earlier.drop_id = ${contentDropFiles.dropId} and earlier.position = ${contentDropFiles.position}
           and earlier.replaced_at is not null)`,
    })
    .from(contentDropFiles)
    .innerJoin(schema.mediaAssets, eq(schema.mediaAssets.id, contentDropFiles.mediaAssetId))
    .where(
      and(
        eq(contentDropFiles.dropId, dropId),
        sql`${contentDropFiles.replacedAt} is null`,
        inArray(contentDropFiles.state, ['kept', 'duplicate']),
      ),
    )
    .orderBy(contentDropFiles.position, contentDropFiles.id);
  if (files.some((file) => file.erasedAt !== null))
    throw new ContentDropExportUnprocessable('original_erased');
  if (await redoPendingIn(tx, dropId)) throw new ContentDropExportUnprocessable('redo_pending');
  const timezone = creator?.timezone ?? 'UTC';
  // Its rank among her drops of that category on that day of hers, withdrawn ones counted: a name never changes.
  // Compared to its own row in the base, never to a JS Date: the base keeps microseconds, a Date only milliseconds,
  // and the drop would then fall out of its own count.
  const [rank] = await tx
    .execute<{ rank: number }>(
      sql`
    select count(*)::int as rank from content_drops d
      join content_drops me on me.id = ${row.id}::uuid
     where d.creator_id = me.creator_id and d.category = me.category
       and (d.created_at at time zone ${timezone})::date = (me.created_at at time zone ${timezone})::date
       and (d.created_at, d.id) <= (me.created_at, me.id)
  `,
    )
    .then((result) => result.rows);
  return {
    category: SentDropCategorySchema.parse(row.category),
    createdAt: row.createdAt,
    dayRank: Math.max(1, rank?.rank ?? 1),
    // Her row is read under the same policies: the drop would not be either without it.
    timezone,
    sentence: row.sentence,
    files: files.map((file) => ({
      kind: DropMediaKindSchema.parse(file.kind),
      mime: file.mime,
      bytes: file.bytes,
      storageKey: file.storageKey,
      description: file.description,
      inScript: file.inScript,
      durationMs: file.durationMs,
      version: file.version,
    })),
  };
}

async function confirmDropExportIn(
  tx: Transaction,
  userId: string,
  dropId: string,
  now: Date,
): Promise<ContentDrop> {
  const sent = await sentDropIn(tx, dropId);
  // Sent to its fan, it closes with his order (`orderDropSentIn`), never beside it.
  if (sent.category === 'custom_order')
    throw new ContentDropOrderUnprocessable('Marque-la envoyée depuis sa commande');
  if (isRevealPublicCategory(sent.category)) {
    const refusal = publicOutputRefusal(await publicVisualsIn(tx, dropId));
    if (refusal !== null) throw new ContentDropExportUnprocessable(refusal);
  }
  return markExportedIn(tx, userId, dropId, now, { category: sent.category });
}

/**
 * Each live kept visual of a drop with its latest validated description's intensity (recette L08-B01): what the guard
 * of a public output reads. A vocal has no description and shows nothing: it is left out.
 */
async function publicVisualsIn(
  tx: Transaction,
  dropId: string,
  fileId: string | null = null,
): Promise<PublicOutputMedia[]> {
  const rows = await tx.execute<{ validated: boolean; intensity: string | null }>(sql`
    select shown.id is not null as validated, shown.content ->> 'intensity' as intensity
      from content_drop_files f
      left join lateral (
        select md.id, md.content from media_descriptions md
         where md.media_asset_id = f.media_asset_id and md.validated_at is not null
         order by md.validated_at desc, md.created_at desc, md.id desc
         limit 1
      ) shown on true
     where f.drop_id = ${dropId}::uuid and f.replaced_at is null
       and (${fileId}::uuid is null or f.id = ${fileId}::uuid)
       and f.state in ('kept', 'duplicate') and f.kind <> 'audio'`);
  return rows.rows.map((row) => ({ validated: row.validated, intensity: row.intensity }));
}

/**
 * Why a drop, or one file of it, may not go out on Reveal, in the sentence the agency reads; `null` when it may. It is
 * no longer there, or it goes out in public without a validated description that says it is soft enough. Read in the
 * caller's transaction, under its policies (a release, ADR 0205 § 5).
 */
export async function outgoingMediaRefusalIn(
  tx: Transaction,
  media: { readonly dropId: string; readonly fileId: string | null; readonly isPublic: boolean },
): Promise<string | null> {
  const live = await tx.execute(sql`
    select 1 from content_drop_files f join content_drops d on d.id = f.drop_id
     where f.drop_id = ${media.dropId}::uuid and d.state <> 'withdrawn' and f.replaced_at is null
       and (${media.fileId}::uuid is null or f.id = ${media.fileId}::uuid)
       and f.state in ('kept', 'duplicate')
     limit 1`);
  if (live.rows.length === 0) return 'Ce média n’est plus dans son dépôt : la sortie attend un autre média';
  if (!media.isPublic) return null;
  const refusal = publicOutputRefusal(await publicVisualsIn(tx, media.dropId, media.fileId));
  return refusal === null ? null : EXPORT_SENTENCES[refusal];
}

/**
 * The export confirmed, once: who and when on the drop, its audit line, and each original the drop kept, that no
 * other live drop of hers holds, brought forward to 30 days from now (never pushed back). Its job of the night takes
 * them as it takes the others (CR-06 c), with their notice before.
 */
async function markExportedIn(
  tx: Transaction,
  userId: string,
  dropId: string,
  now: Date,
  details: Readonly<Record<string, string | number>>,
): Promise<ContentDrop> {
  const row = await readDrop(tx, dropId, true);
  if (row === undefined) throw new ContentDropSettled();
  if (row.exportedAt !== null) return viewOf(tx, row);
  await tx
    .update(contentDrops)
    .set({ exportedAt: now, exportedBy: userId })
    .where(eq(contentDrops.id, dropId));
  const until = new Date(now.getTime() + AFTER_EXPORT_DAYS * 24 * 3600 * 1000);
  const shortened = await tx.execute<{ id: string }>(sql`
    update media_assets m set expires_at = ${until}
     where m.erased_at is null
       and (m.expires_at is null or m.expires_at > ${until})
       and m.id in (
         select f.media_asset_id from content_drop_files f
          where f.drop_id = ${dropId} and f.state = 'kept' and f.replaced_at is null
       )
       and not exists (
         select 1 from content_drop_files o join content_drops d on d.id = o.drop_id
          where o.media_asset_id = m.id and o.drop_id <> ${dropId} and o.replaced_at is null
            and d.state <> 'withdrawn'
       )
    returning m.id`);
  await tx.insert(auditLog).values({
    id: newId(AuditEntryIdSchema),
    userId,
    action: 'content_drop.export_confirmed',
    entity: 'content_drop',
    entityId: dropId,
    details: {
      ...details,
      originalsUntil: until.toISOString(),
      originals: shortened.rows.length,
    },
  });
  const updated = await readDrop(tx, dropId);
  if (updated === undefined) throw new ContentDropNotFound();
  return viewOf(tx, updated);
}

/**
 * « Marquer envoyée » on a fan's order: its live drop is out with it, in the caller's transaction and under its policies
 * (`custom-orders`), its originals then kept as any drop put out. Nothing when none is there, or it is out already.
 */
export async function orderDropSentIn(
  tx: Transaction,
  userId: string,
  orderId: string,
  now: Date,
): Promise<void> {
  const [live] = await tx
    .select({ id: contentDrops.id, state: contentDrops.state })
    .from(contentDrops)
    .where(and(eq(contentDrops.customOrderId, orderId), sql`${contentDrops.state} <> 'withdrawn'`));
  if (live === undefined || !EXPORTABLE_STATES.has(live.state)) return;
  await markExportedIn(tx, userId, live.id, now, { category: 'custom_order' });
}

/** `withTenantMember` for the owner and an active manager; a chatter is refused before any read. */
export function createDrizzleAgencyContentStore(
  db: Database,
  sources: DropSources = NO_SOURCES,
): AgencyContentStore {
  const asTeam = <T>(creatorId: string, userId: string, run: (tx: Transaction) => Promise<T>): Promise<T> =>
    withTenantMember(db, creatorId, userId, async (tx, scope) => {
      if (!readsTeam(scope)) throw new ContentDropForbidden();
      const [creator] = await tx
        .select({ id: schema.creators.id })
        .from(schema.creators)
        .where(eq(schema.creators.id, creatorId));
      if (creator === undefined) throw new ContentDropForbidden();
      return run(tx);
    });

  return {
    content: (creatorId, userId) => asTeam(creatorId, userId, (tx) => contentIn(tx, false)),
    drop: (creatorId, userId, body) =>
      asTeam(creatorId, userId, (tx) => dropIn(tx, creatorId, userId, body, sources)),
    withdraw: (creatorId, userId, dropId, now) =>
      asTeam(creatorId, userId, (tx) => withdrawIn(tx, userId, dropId, 'agency', now)),

    redo: (creatorId, userId, dropId, sentence, now) =>
      asTeam(creatorId, userId, (tx) => withdrawIn(tx, userId, dropId, 'agency', now, sentence)),
    redoFile: (creatorId, userId, dropId, fileId, sentence, now) =>
      asTeam(creatorId, userId, (tx) => redoFileIn(tx, userId, dropId, fileId, sentence, now)),
    correct: (creatorId, userId, dropId, category: DropCategory, now) =>
      asTeam(creatorId, userId, async (tx) => {
        const seen = await readDrop(tx, dropId);
        if (seen === undefined || seen.state === 'withdrawn') throw new ContentDropNotFound();
        if (seen.state === 'published') throw new ContentDropSettled();
        const row = await readDrop(tx, dropId, true);
        if (row === undefined) throw new ContentDropSettled();
        if (row.category === category) return viewOf(tx, row);
        // A drop that answers a request is of the request's category.
        if (row.requestId !== null)
          throw new ContentDropRequestUnprocessable(
            'Ce dépôt répond à une demande : il en garde la catégorie',
          );
        // A video to sell carries its type (ADR 0163 § 7): withdrawn and dropped again, never moved to another use.
        if (row.readyVideoId !== null)
          throw new ContentDropReadyVideoUnprocessable('Une vidéo à vendre garde sa catégorie');
        // Nor does a drop become one by a correction: it would have no type, so the AI could never sell it.
        if (category === 'sale_video')
          throw new ContentDropReadyVideoUnprocessable(
            'Une vidéo à vendre se dépose avec son type : retire ce dépôt et dépose-la à nouveau',
          );
        // Nor does what a fan ordered: it is his, whatever it shows.
        if (row.customOrderId !== null)
          throw new ContentDropOrderUnprocessable('Ce dépôt répond à la commande d’un fan');
        // Her own choice is kept; a correction back to it clears the mark.
        const herChoice = row.correctedFrom ?? row.category;
        const back = herChoice === category;
        if (needsRequest(category)) throw new ContentDropScriptUnprocessable();
        const files = await filesOf(tx, [row.id]);
        const refusals = dropRefusals({
          category,
          files: files.map((file) => ({
            id: ContentDropFileIdSchema.parse(file.id),
            mime: DropMimeSchema.parse(file.mime),
            bytes: file.bytes,
          })),
        });
        if (refusals.length > 0) throw new ContentDropFormatUnprocessable(refusals);
        await tx
          .update(contentDrops)
          .set({
            category,
            correctedFrom: back ? null : herChoice,
            correctedBy: back ? null : userId,
            correctedAt: back ? null : now,
            updatedAt: now,
          })
          .where(eq(contentDrops.id, dropId));
        await tx.insert(auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'content_drop.correct_category',
          entity: 'content_drop',
          entityId: dropId,
          details: { from: row.category, to: category },
        });
        const updated = await readDrop(tx, dropId);
        if (updated === undefined) throw new ContentDropNotFound();
        return viewOf(tx, updated);
      }),
    ask: (creatorId, userId, body: CreateContentRequestBody, freeze, now) =>
      asTeam(creatorId, userId, async (tx) => {
        const [known] = await tx.select().from(contentRequests).where(eq(contentRequests.id, body.id));
        if (known !== undefined) {
          const same =
            known.category === body.category &&
            known.dueOn === body.dueOn &&
            known.reason === body.reason &&
            known.structureId === body.structureId;
          if (!same) throw new ContentRequestIdConflict();
          return requestOf(known, UNANSWERED);
        }
        // Never for a day already past where she lives (recette MED-10): it would be late as it is born.
        const [creator] = await tx
          .select({ timezone: schema.creators.timezone })
          .from(schema.creators)
          .where(eq(schema.creators.id, creatorId));
        // `asTeam` has read her already: missing here, she is gone, and the request is refused like any other.
        if (creator === undefined) throw new ContentDropForbidden();
        if (body.dueOn < calendarDayAt(now, creator.timezone)) throw new ContentRequestDueUnprocessable();
        if (body.structureId !== null) {
          // The library's structure, read by the team's policy: not archived, kept for no other creator.
          const [structure] = await tx
            .select({
              reservedCreatorId: schema.scriptStructures.reservedCreatorId,
              archivedAt: schema.scriptStructures.archivedAt,
            })
            .from(schema.scriptStructures)
            .where(eq(schema.scriptStructures.id, body.structureId));
          const usable =
            structure?.archivedAt === null && (structure.reservedCreatorId ?? creatorId) === creatorId;
          if (!usable) throw new ContentRequestStructureUnprocessable();
        }
        // Checked hers first, then frozen (SC-02 lot b): the version she will shoot, whatever the library writes next.
        const versionId = body.structureId === null ? null : await freeze(body.structureId);
        if (body.structureId !== null && versionId === null) throw new ContentRequestStructureUnprocessable();
        try {
          await tx.insert(contentRequests).values({
            id: body.id,
            creatorId,
            category: body.category,
            dueOn: body.dueOn,
            reason: body.reason,
            structureId: body.structureId,
            structureVersionId: versionId,
            moment: versionId === null ? null : await momentIn(tx, versionId),
            origin: 'agency',
            createdBy: userId,
          });
        } catch (error) {
          const failure = pgErrorOf(error);
          if (failure?.code === '23505') throw new ContentRequestIdConflict();
          throw error;
        }
        const [row] = await tx.select().from(contentRequests).where(eq(contentRequests.id, body.id));
        if (row === undefined) throw new ContentRequestNotFound();
        return requestOf(row, UNANSWERED);
      }),
    cancel: (creatorId, userId, requestId, now) =>
      asTeam(creatorId, userId, async (tx) => {
        const request = await readRequest(tx, requestId);
        if (request === undefined) throw new ContentRequestNotFound();
        if (request.state === 'cancelled') return;
        if (request.state !== 'open' || (await readRequest(tx, requestId, true)) === undefined)
          throw new ContentRequestClosed();
        // Answered by a drop not withdrawn (her script begun, her files sent), it is no longer the agency's to cancel:
        // she would go on shooting a request gone (recette MED-07). Withdrawing that drop first reopens it.
        const [answer] = await tx
          .select({ id: contentDrops.id })
          .from(contentDrops)
          .where(and(eq(contentDrops.requestId, requestId), sql`${contentDrops.state} <> 'withdrawn'`));
        if (answer !== undefined) throw new ContentRequestClosed();
        await tx
          .update(contentRequests)
          .set({ state: 'cancelled', decidedAt: now, updatedAt: now })
          .where(eq(contentRequests.id, requestId));
      }),
    fileTarget: (creatorId, userId, dropId, fileId) =>
      asTeam(creatorId, userId, (tx) => fileTargetIn(tx, dropId, fileId)),
    markSent: (creatorId, userId, dropId, fileId, correlationId) =>
      asTeam(creatorId, userId, (tx) => markSentIn(tx, dropId, fileId, correlationId)),
    sentScript: (creatorId, userId, dropId) => asTeam(creatorId, userId, (tx) => sentScriptIn(tx, dropId)),
    confirmExport: (creatorId, userId, dropId, now) =>
      asTeam(creatorId, userId, (tx) => confirmExportIn(tx, userId, dropId, now)),
    sentDrop: (creatorId, userId, dropId) => asTeam(creatorId, userId, (tx) => sentDropIn(tx, dropId)),
    archiveOpened: (creatorId, userId, dropId) =>
      asTeam(creatorId, userId, async (tx) => {
        await tx.insert(auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId,
          action: 'content_drop.archive_opened',
          entity: 'content_drop',
          entityId: dropId,
          details: {},
        });
      }),
    confirmDropExport: (creatorId, userId, dropId, now) =>
      asTeam(creatorId, userId, (tx) => confirmDropExportIn(tx, userId, dropId, now)),
    dropsPage: (creatorId, userId, after, limit) =>
      asTeam(creatorId, userId, (tx) => dropsPageIn(tx, after, limit)),
    scriptDrops: (creatorId, userId) => asTeam(creatorId, userId, scriptDropsIn),
  };
}

/**
 * Her drops not withdrawn, newest first, past the drop `after` (its time and id, read in the same rows the policies
 * show): an `after` she does not have matches nothing, so the page is empty.
 */
async function dropsPageIn(tx: Transaction, after: string | null, limit: number): Promise<ContentDrop[]> {
  const past =
    after === null
      ? sql`true`
      : sql`(${contentDrops.createdAt}, ${contentDrops.id}) < (select d.created_at, d.id from content_drops d where d.id = ${after}::uuid)`;
  const rows = await tx
    .select()
    .from(contentDrops)
    .where(and(sql`${contentDrops.state} <> 'withdrawn'`, past))
    .orderBy(sql`${contentDrops.createdAt} desc, ${contentDrops.id} desc`)
    .limit(limit);
  const files = await filesOf(
    tx,
    rows.map((row) => row.id),
  );
  return rows.map((row) => dropOf(row, files));
}

/** Her script drops not withdrawn, newest first, with what their request fixed. */
async function scriptDropsIn(tx: Transaction): Promise<ScriptDropEntry[]> {
  const rows = await tx
    .select({ drop: contentDrops, request: contentRequests })
    .from(contentDrops)
    .innerJoin(contentRequests, eq(contentRequests.id, contentDrops.requestId))
    .where(and(eq(contentDrops.category, 'script'), sql`${contentDrops.state} <> 'withdrawn'`))
    .orderBy(sql`${contentDrops.createdAt} desc, ${contentDrops.id} desc`);
  return rows.map(({ drop, request }) => ({
    dropId: drop.id,
    scriptNumber: drop.scriptNumber,
    state: DropStateSchema.parse(drop.state),
    exportedAt: drop.exportedAt,
    createdAt: drop.createdAt,
    dueOn: request.dueOn,
    versionId: request.structureVersionId,
    moment: request.moment === null ? null : ShotMomentSchema.parse(request.moment),
  }));
}

/** The drop's sentence when none of its files could be kept (ADR 0055 § 6: blocked, in amber, with its reason). */

/** The states each outcome moves a file from: a file already past them is left as it is (a replayed job). */
const MOVES_FROM: Readonly<Record<FileOutcome['state'], readonly DropFileState[]>> = {
  received: ['awaiting'],
  refused: ['awaiting', 'received'],
  kept: ['received'],
};

/**
 * A request born of an idea of the trend watch (VEI-01 d2), written by its job under the owner's role: origin `idea`,
 * no author (`content_requests_author_check`), under the idea's own id, so that a replay writes nothing more.
 */
export async function requestFromIdea(adminDb: Database, request: IdeaContentRequest): Promise<void> {
  await withAdmin(adminDb, async (tx) => {
    await tx
      .insert(contentRequests)
      .values({
        id: request.id,
        creatorId: request.creatorId,
        category: request.category,
        dueOn: request.dueOn,
        reason: request.reason,
        structureId: null,
        origin: 'idea',
        createdBy: null,
      })
      .onConflictDoNothing({ target: contentRequests.id });
  });
}

/**
 * The moment the script asked of her is shot as (SC-03): its frozen version's own, « jour et nuit » kept as such since
 * the agency aims for polyvalent scripts (Charles, 10/12; no more alternance).
 */
async function momentIn(tx: Transaction, versionId: string): Promise<ShotMoment> {
  const [version] = await tx
    .select({ moment: schema.scriptStructureVersions.moment })
    .from(schema.scriptStructureVersions)
    .where(eq(schema.scriptStructureVersions.id, versionId));
  if (version === undefined) throw new ContentRequestStructureUnprocessable();
  return shotMoment(ScriptMomentSchema.parse(version.moment));
}

/**
 * The script the cadence asks of her (SC-02, ADR 0056 § 2), written by `scripts.ask_scripts` under the owner's role:
 * origin `cadence`, no author, with the version frozen for it. One per due day (`content_requests_cadence_unique`): a
 * replay writes nothing more. Origin `stock` when her stock ran low (ADR 0128 § 16): the job asks it only while no
 * script asked of her waits (`awaitingScript`), so a replay finds that one and asks nothing.
 */
export async function requestScript(adminDb: Database, request: ScriptContentRequest): Promise<void> {
  await withAdmin(adminDb, async (tx) => {
    await tx
      .insert(contentRequests)
      .values({
        id: newId(ContentRequestIdSchema),
        creatorId: request.creatorId,
        category: 'script',
        dueOn: request.dueOn,
        reason: request.reason,
        structureId: request.structureId,
        structureVersionId: request.structureVersionId,
        moment: await momentIn(tx, request.structureVersionId),
        origin: request.origin ?? 'cadence',
        createdBy: null,
      })
      .onConflictDoNothing();
  });
}

async function lastScriptIn(tx: Transaction, creatorId: string): Promise<AskedScript | null> {
  const [row] = await tx
    .select({
      dueOn: contentRequests.dueOn,
      structureId: contentRequests.structureId,
      createdAt: contentRequests.createdAt,
    })
    .from(contentRequests)
    // A script asked for her stock starts the calendar again (ADR 0128 § 16): the next is due `days` after it.
    .where(
      and(eq(contentRequests.creatorId, creatorId), inArray(contentRequests.origin, ['cadence', 'stock'])),
    )
    .orderBy(sql`${contentRequests.dueOn} desc`)
    .limit(1);
  if (row?.structureId == null) return null;
  return { dueOn: row.dueOn, structureId: row.structureId, askedAt: row.createdAt };
}

/**
 * Whether a script asked of her, whoever asked it, is still open with nothing dropped for it (ADR 0128 § 16): a drop
 * she is still filling answers nothing yet, one withdrawn or blocked opens it again. For the hourly job.
 */
export async function awaitingScript(adminDb: Database, creatorId: string): Promise<boolean> {
  return withAdmin(adminDb, async (tx) => {
    const [row] = await tx
      .select({ id: contentRequests.id })
      .from(contentRequests)
      .where(
        and(
          eq(contentRequests.creatorId, creatorId),
          eq(contentRequests.category, 'script'),
          eq(contentRequests.state, 'open'),
          sql`not exists (select 1 from ${contentDrops} where ${contentDrops.requestId} = ${contentRequests.id}
            and ${contentDrops.state} not in ('filling', 'blocked', 'withdrawn'))`,
        ),
      )
      .limit(1);
    return row !== undefined;
  });
}

/** Her last script asked by the cadence or for her stock, whatever became of it; `null` before the first. For the hourly job. */
export async function lastScriptRequest(adminDb: Database, creatorId: string): Promise<AskedScript | null> {
  return withAdmin(adminDb, (tx) => lastScriptIn(tx, creatorId));
}

/**
 * The same, read for a member of her team under row-level security (`withTenantMember`): the owner or an active
 * manager; `null` for anyone else, who reads no request of hers (audit RLS, 06/11).
 */
export async function lastScriptRequestFor(
  db: Database,
  creatorId: string,
  userId: string,
): Promise<AskedScript | null> {
  return withTenantMember(db, creatorId, userId, (tx, scope) =>
    readsTeam(scope) ? lastScriptIn(tx, creatorId) : Promise.resolve(null),
  );
}

/** Where conversions pass one at a time (ADR 0070 § 4): a long one never takes the whole machine. */
const CONVERSION_QUEUE = 'content_drops:convert';

/**
 * The drop follows its live files, as the admin role, the drop locked by the caller: received with
 * `content_drop_received` once none waits for its bytes (and `content_drops.drop_received` for a drop answering a
 * request), then ready when every file is settled and one was kept, blocked when all were refused; settled again the
 * same way once the medium she sent in place of another (`settled`, the file the receipt just settled) is. A drop still
 * being filled (SC-02 lot b) moves only once she sends it.
 */
export async function follow(
  tx: Transaction,
  drop: DropRow,
  settled: string | null,
  now: Date,
  correlationId: string,
): Promise<void> {
  const states = (await filesOf(tx, [drop.id])).map((one) => one.state);
  let state = drop.state;
  if (state === 'uploading' && !states.includes('awaiting')) {
    state = 'received';
    await tx.update(contentDrops).set({ state, updatedAt: now }).where(eq(contentDrops.id, drop.id));
    // In the same transaction, once per drop: the drop was locked and still sending.
    await tx.insert(schema.domainEvents).values({
      id: newId(EventIdSchema),
      creatorId: drop.creatorId,
      type: 'content_drop_received',
      payload: { dropId: drop.id, requestId: drop.requestId },
      actor: 'system',
      correlationId,
      createdAt: now,
    });
    // Her game looks at once, so that a gain is revealed where she dropped (ADR 0107 § 14, recette 16/11 CRE-06).
    await askHerGame(tx, drop.creatorId);
    // A drop answering a request: the trend watch moves the idea that asked it (VEI-01 d3).
    if (drop.requestId !== null)
      await tx.execute(
        sql`select public.enqueue_job(
          task => 'content_drops.drop_received',
          payload => ${JSON.stringify({ creatorId: drop.creatorId, dropId: drop.id, requestId: drop.requestId })}::jsonb,
          max_attempts => ${JOB_MAX_ATTEMPTS['content_drops.drop_received']}::int,
          job_key => ${`content_drops.drop_received:${drop.id}`}
        )`,
      );
  }
  if (SETTLES_AGAIN.has(state) && !states.includes('awaiting') && !states.includes('received')) {
    const kept = states.some((one) => one === 'kept' || one === 'duplicate');
    // A script copied into Reveal whose replaced medium is settled is to copy again: « Copié dans Reveal » starts over,
    // which only the server's role may say (`guard_content_drop_export`, migration 0268).
    const reset =
      drop.exportedAt !== null &&
      drop.category === 'script' &&
      settled !== null &&
      (await isReplacement(tx, settled));
    if (reset) await tx.execute(sql`select set_config('app.export_reset', 'on', true)`);
    await tx
      .update(contentDrops)
      .set({
        ...(kept
          ? { state: 'ready', blockedReason: null }
          : { state: 'blocked', blockedReason: NOTHING_KEPT }),
        ...(reset ? { exportedAt: null, exportedBy: null } : {}),
        updatedAt: now,
      })
      .where(eq(contentDrops.id, drop.id));
  }
}

/**
 * The states a drop is settled from again once no file waits: received the first time, ready or blocked when she sent a
 * medium in place of one (trou 7 du 21/11).
 */
const SETTLES_AGAIN: ReadonlySet<string> = new Set(['received', 'ready', 'blocked']);

/**
 * A file sent in place of one asked again or refused (trou 7 du 21/11): the same drop holds such a replaced file at its
 * place, as her insert policy wants it. A file she swapped while filling a script is not one.
 */
async function isReplacement(tx: Transaction, fileId: string): Promise<boolean> {
  const [file] = await tx.select().from(contentDropFiles).where(eq(contentDropFiles.id, fileId));
  if (file === undefined) return false;
  const [old] = await tx
    .select({ id: contentDropFiles.id })
    .from(contentDropFiles)
    .where(
      and(
        eq(contentDropFiles.dropId, file.dropId),
        eq(contentDropFiles.position, file.position),
        sql`${contentDropFiles.slotKey} is not distinct from ${file.slotKey}`,
        sql`${contentDropFiles.replacedAt} is not null`,
        sql`(${contentDropFiles.redoSentence} is not null or ${contentDropFiles.state} = 'refused')`,
      ),
    )
    .limit(1);
  return old !== undefined;
}

/**
 * The receipt job's side, as the admin role (`withAdmin`): the states of a drop move by the job only (0108's trigger
 * refuses them to the team, her policies to her).
 */
export function createDrizzleReceiptStore(adminDb: Database): ReceiptStore {
  return {
    pending: (fileId) =>
      withAdmin(adminDb, async (tx) => {
        const [file] = await tx.select().from(contentDropFiles).where(eq(contentDropFiles.id, fileId));
        if (file === undefined) return null;
        const drop = await readDrop(tx, file.dropId);
        if (drop === undefined) return null;
        return {
          ...(await fileTargetIn(tx, file.dropId, fileId)),
          category: DropCategorySchema.parse(drop.category),
        };
      }),
    knownMedia: (creatorId, sha256) =>
      withAdmin(adminDb, async (tx) => {
        const [known] = await tx
          .select({ id: schema.mediaAssets.id })
          .from(schema.mediaAssets)
          .where(
            and(
              eq(schema.mediaAssets.creatorId, creatorId),
              eq(schema.mediaAssets.sha256, sha256),
              // Erased (CR-06 c), its bytes are no longer held: they are written again.
              sql`${schema.mediaAssets.erasedAt} is null`,
            ),
          );
        return known?.id ?? null;
      }),
    settle: (fileId, outcome, now, correlationId) =>
      withAdmin(adminDb, async (tx) => {
        const [seen] = await tx.select().from(contentDropFiles).where(eq(contentDropFiles.id, fileId));
        if (seen === undefined) return;
        // The drop first, as every writer of its files does: two receipts of one drop run one after the other.
        const drop = await readDrop(tx, seen.dropId, true);
        if (drop === undefined || drop.state === 'withdrawn') return;
        const [file] = await tx
          .select()
          .from(contentDropFiles)
          .where(eq(contentDropFiles.id, fileId))
          .for('update');
        if (file === undefined || !MOVES_FROM[outcome.state].includes(DropFileStateSchema.parse(file.state)))
          return;
        if (outcome.state === 'kept') {
          const { media } = outcome;
          // Kept a year from today while no exit is planned (CR-06 c, ADR 0055 § 7).
          const until = keptUntil(now);
          // Her library holds each fingerprint once (ADR 0030 § 1): a file she already gave is a duplicate.
          const inserted = await tx
            .insert(schema.mediaAssets)
            .values({
              id: newId(MediaAssetIdSchema),
              creatorId: drop.creatorId,
              kind: media.kind,
              origin: 'creator',
              storageKey: media.storageKey,
              mime: media.mime,
              bytes: media.bytes,
              durationMs: media.durationMs,
              sha256: media.sha256,
              expiresAt: until,
            })
            .onConflictDoNothing()
            .returning({ id: schema.mediaAssets.id });
          const [known] = await tx
            .select({ id: schema.mediaAssets.id, erasedAt: schema.mediaAssets.erasedAt })
            .from(schema.mediaAssets)
            .where(
              and(
                eq(schema.mediaAssets.creatorId, drop.creatorId),
                eq(schema.mediaAssets.sha256, media.sha256),
              ),
            )
            .for('update');
          if (known === undefined) throw new Error(`media ${media.sha256} neither inserted nor found`);
          // Given again, it is a new drop: its original is held a year from today. Erased already, the bytes this
          // job just wrote under its key are its original again, and this file the one that kept it.
          const revived = inserted.length === 0 && known.erasedAt !== null;
          // Erased after this job found it held: the bytes it skipped are gone, the retry writes them again.
          if (revived && !media.uploaded)
            throw new MediumErasedMeanwhile(`media ${known.id} erased meanwhile`);
          // A medium of her library that came another way than a drop (no date) is left as it is.
          if (inserted.length === 0)
            await tx
              .update(schema.mediaAssets)
              .set({
                expiresAt: sql`case when ${schema.mediaAssets.expiresAt} is null then null
                  else greatest(${schema.mediaAssets.expiresAt}, ${until}) end`,
                ...(revived ? { erasedAt: null, storageKey: media.storageKey } : {}),
              })
              .where(eq(schema.mediaAssets.id, known.id));
          // A new medium of hers is described once (ADR 0083 § 1); a voice note has its transcription elsewhere. Each
          // photo and video gets its reduced picture for the agency's screen (SC-04 lot c4), whatever her switch.
          if (inserted.length > 0 && media.kind !== 'audio') {
            const job = { creatorId: drop.creatorId, mediaAssetId: known.id, correlationId };
            // What a fan ordered is his alone: no model reads it, nothing is ever proposed from it.
            if (drop.category !== 'custom_order') await enqueueDescription(tx, job, null);
            await enqueueThumbnail(tx, job, null);
          }
          await tx
            .update(contentDropFiles)
            .set({
              state: inserted.length > 0 || revived ? 'kept' : 'duplicate',
              mediaAssetId: known.id,
              updatedAt: now,
            })
            .where(eq(contentDropFiles.id, fileId));
        } else {
          await tx
            .update(contentDropFiles)
            .set({
              state: outcome.state,
              refusal: outcome.state === 'refused' ? outcome.refusal : null,
              updatedAt: now,
            })
            .where(eq(contentDropFiles.id, fileId));
        }

        await follow(tx, drop, fileId, now, correlationId);
      }),

    enqueue: (task, file, correlationId, runAt) =>
      withAdmin(adminDb, async (tx) => {
        await tx.execute(
          sql`select public.enqueue_job(
            task => ${task},
            payload => ${JSON.stringify({ creatorId: file.creatorId, fileId: file.fileId, correlationId })}::jsonb,
            queue_name => ${task === 'content_drops.convert_file' ? CONVERSION_QUEUE : null}::text,
            run_at => ${runAt === null ? null : runAt.toISOString()}::timestamptz,
            max_attempts => ${JOB_MAX_ATTEMPTS[task]}::int,
            job_key => ${`${task}:${file.fileId}`},
            job_key_mode => 'replace'
          )`,
        );
      }),
  };
}
