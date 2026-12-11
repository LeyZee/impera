import { DropCategorySchema, type DropCategory } from '@impera/contracts';
import { and, eq, inArray, schema, sql, type Transaction } from '@impera/db';

const { contentDrops, contentRequests, scriptStructureVersions } = schema;

/** A drop that reached the agency and is not out yet: the stock a week counts on (ADR 0140 § 4). */
const IN_STOCK = ['received', 'ready', 'scheduled'] as const;
/** A drop that reached the agency, out or not: what her delivery counts (ADR 0140 § 25). */
const ARRIVED = ['received', 'ready', 'scheduled', 'published'] as const;
/** A script request is answered once a drop of it is on its way or arrived; a script still being filled is not. */
const ANSWERING = ['uploading', ...ARRIVED] as const;

/** A script asked of her and not answered yet, with the name of its structure as asked. */
interface OpenScriptRequest {
  readonly requestId: string;
  readonly name: string | null;
  readonly dueOn: string;
}

/** What her week is computed on (ADR 0140 § 4): her stock by category, her scripts asked due by `dueBy`, her last script. */
export interface WeekStockFacts {
  readonly stock: Readonly<Partial<Record<DropCategory, number>>>;
  readonly scripts: readonly OpenScriptRequest[];
  /** When her last script drop reached the agency; `null` when none ever did. */
  readonly lastScriptAt: Date | null;
}

/**
 * Her stock and her open script requests, as the week's job reads them: the module owns them, the week gets this
 * function through the module's `index.ts`, never the tables. On the admin connection, bounded to her; nothing written.
 */
export async function weekStockUnscoped(
  tx: Transaction,
  creatorId: string,
  dueBy: string,
): Promise<WeekStockFacts> {
  const counted = await tx
    .select({ category: contentDrops.category, count: sql<number>`count(*)::int` })
    .from(contentDrops)
    .where(
      and(
        eq(contentDrops.creatorId, creatorId),
        inArray(contentDrops.state, [...IN_STOCK]),
        sql`${contentDrops.exportedAt} is null`,
        // A drop with a medium asked again (« À refaire ») is not usable until replaced (audit du 03/12).
        sql`not exists (
          select 1 from content_drop_files f
           where f.drop_id = ${contentDrops.id} and f.replaced_at is null and f.redo_sentence is not null
        )`,
      ),
    )
    .groupBy(contentDrops.category);
  const stock: Partial<Record<DropCategory, number>> = {};
  for (const row of counted) stock[DropCategorySchema.parse(row.category)] = row.count;
  const open = await tx
    .select({
      requestId: contentRequests.id,
      name: scriptStructureVersions.name,
      dueOn: contentRequests.dueOn,
    })
    .from(contentRequests)
    .leftJoin(scriptStructureVersions, eq(scriptStructureVersions.id, contentRequests.structureVersionId))
    .where(
      and(
        eq(contentRequests.creatorId, creatorId),
        eq(contentRequests.category, 'script'),
        eq(contentRequests.state, 'open'),
        sql`${contentRequests.dueOn} <= ${dueBy}`,
        sql`not exists (
          select 1 from content_drops d
           where d.request_id = ${contentRequests.id} and d.state in ${sql.raw(`(${ANSWERING.map((state) => `'${state}'`).join(', ')})`)}
        )`,
      ),
    )
    .orderBy(contentRequests.dueOn, contentRequests.createdAt);
  const [last] = await tx
    .select({ at: sql<string | null>`max(${contentDrops.createdAt})` })
    .from(contentDrops)
    .where(
      and(
        eq(contentDrops.creatorId, creatorId),
        eq(contentDrops.category, 'script'),
        inArray(contentDrops.state, [...ARRIVED]),
      ),
    );
  const lastScriptAt = last?.at === null || last?.at === undefined ? null : new Date(last.at);
  return { stock, scripts: open, lastScriptAt };
}

/**
 * What of her delivery arrived (ADR 0140 § 25): her drops by category that reached the agency between two instants,
 * and which of `requestIds` a drop answers, whenever it came before `window.to`. Read in her own account, in her
 * request (her RLS).
 */
export async function weekArrivals(
  tx: Transaction,
  creatorId: string,
  window: { readonly from: Date; readonly to: Date },
  requestIds: readonly string[],
): Promise<{
  readonly byCategory: Readonly<Partial<Record<DropCategory, number>>>;
  readonly answered: ReadonlySet<string>;
}> {
  const counted = await tx
    .select({ category: contentDrops.category, count: sql<number>`count(*)::int` })
    .from(contentDrops)
    .where(
      and(
        eq(contentDrops.creatorId, creatorId),
        inArray(contentDrops.state, [...ARRIVED]),
        sql`${contentDrops.createdAt} >= ${window.from} and ${contentDrops.createdAt} < ${window.to}`,
      ),
    )
    .groupBy(contentDrops.category);
  const byCategory: Partial<Record<DropCategory, number>> = {};
  for (const row of counted) byCategory[DropCategorySchema.parse(row.category)] = row.count;
  const answered =
    requestIds.length === 0
      ? []
      : await tx
          .select({ requestId: contentDrops.requestId })
          .from(contentDrops)
          .where(
            and(
              eq(contentDrops.creatorId, creatorId),
              inArray(contentDrops.requestId, [...requestIds]),
              inArray(contentDrops.state, [...ARRIVED]),
              // Whenever it came before the window closes (ADR 0194 § 2, item 8: on time is read at her deadline).
              sql`${contentDrops.createdAt} < ${window.to}`,
            ),
          );
  return {
    byCategory,
    answered: new Set(answered.flatMap((row) => (row.requestId === null ? [] : [row.requestId]))),
  };
}

/**
 * Her video of the day (ADR 0140, avenant du 27/11): the feed's videos that reached the agency each day of a window, in
 * her zone, and those waiting in her coffre now (received, ready or scheduled, not exported). Read in the reader's own
 * account (her RLS, or her team's); nothing written.
 */
export async function feedVideoCover(
  tx: Transaction,
  creatorId: string,
  window: { readonly from: Date; readonly to: Date },
  timeZone: string,
): Promise<{ readonly byDay: ReadonlyMap<string, number>; readonly inStock: number }> {
  const days = await tx
    .select({
      day: sql<string>`to_char((${contentDrops.createdAt} at time zone ${timeZone})::date, 'YYYY-MM-DD')`,
      count: sql<number>`count(*)::int`,
    })
    .from(contentDrops)
    .where(
      and(
        eq(contentDrops.creatorId, creatorId),
        eq(contentDrops.category, 'feed_video'),
        inArray(contentDrops.state, [...ARRIVED]),
        sql`${contentDrops.createdAt} >= ${window.from} and ${contentDrops.createdAt} < ${window.to}`,
      ),
    )
    .groupBy(sql`1`);
  const [waiting] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(contentDrops)
    .where(
      and(
        eq(contentDrops.creatorId, creatorId),
        eq(contentDrops.category, 'feed_video'),
        inArray(contentDrops.state, [...IN_STOCK]),
        sql`${contentDrops.exportedAt} is null`,
      ),
    );
  return { byDay: new Map(days.map((row) => [row.day, row.count])), inStock: waiting?.count ?? 0 };
}
