import {
  ageMutedOf,
  CUSTOM_DELAY_MINUTES_MAX,
  FanFlagsSchema,
  StoredCustomPriceGridSchema,
} from '@impera/contracts';
import { and, eq, inArray, schema, sql, withAdmin, type Database } from '@impera/db';

import { camReminderDue, type CreatorNotice, type CreatorNoticeSubject } from '../../domain/creator-notices';
import type { CreatorNoticeSource } from '../../domain/ports';

/**
 * What the agency asked of the creators not archived, by the job's role (`withAdmin`, as `creator-sales.ts`): the job
 * crosses every creator, and her accounts are out of reach of a tenant's path. Read only, a bounded window, and of each
 * row only what her phone says (no request's words, no proposition's title). Her accounts are the ones whose role is
 * `creator` and whose only creator is hers (one link per account since CR-02).
 */
/**
 * A fan she is never pushed towards (Sécurité, #1309): his age in real doubt or a « Bloquer et signaler » decided
 * (`ageMutedOf`; a weak signal alone keeps the reminder, Charles 10/12/2026), or « Ne plus lui écrire ». Flags the
 * contract cannot read mute him (fail closed).
 */
function mutedFan(flags: unknown): boolean {
  const read = FanFlagsSchema.safeParse(flags);
  return !read.success || ageMutedOf(flags) || read.data.doNotContact === true;
}

export function createCreatorNoticeSource(adminDb: Database): CreatorNoticeSource {
  const requests = schema.contentRequests;
  const suggestions = schema.creatorSuggestions;
  const weeks = schema.creatorWeeks;
  const orders = schema.customOrders;
  const creators = schema.creators;
  const drops = schema.contentDrops;
  const files = schema.contentDropFiles;
  return {
    between: (from, to) =>
      withAdmin(adminDb, async (tx) => {
        // The window: after `from`, at or before `to`.
        const after = from.toISOString();
        const until = to.toISOString();
        const open = sql`${creators.archivedAt} is null`;
        const asked = await tx
          .select({
            id: requests.id,
            creatorId: requests.creatorId,
            category: requests.category,
            dueOn: requests.dueOn,
            timeZone: creators.timezone,
          })
          .from(requests)
          .innerJoin(creators, eq(creators.id, requests.creatorId))
          .where(
            and(
              open,
              eq(requests.state, 'open'),
              sql`${requests.createdAt} > ${after}::timestamptz and ${requests.createdAt} <= ${until}::timestamptz`,
            ),
          )
          .orderBy(requests.createdAt, requests.id);
        const proposed = await tx
          .select({ id: suggestions.id, creatorId: suggestions.creatorId, timeZone: creators.timezone })
          .from(suggestions)
          .innerJoin(creators, eq(creators.id, suggestions.creatorId))
          .where(
            and(
              open,
              eq(suggestions.origin, 'agency'),
              sql`${suggestions.weekRole} is null`,
              eq(suggestions.state, 'suggested'),
              sql`${suggestions.createdAt} > ${after}::timestamptz and ${suggestions.createdAt} <= ${until}::timestamptz`,
            ),
          )
          .orderBy(suggestions.createdAt, suggestions.id);
        const validated = await tx
          .select({ week: weeks.week, creatorId: weeks.creatorId, timeZone: creators.timezone })
          .from(weeks)
          .innerJoin(creators, eq(creators.id, weeks.creatorId))
          .where(
            and(
              open,
              eq(weeks.state, 'validated'),
              sql`${weeks.validatedAt} > ${after}::timestamptz and ${weeks.validatedAt} <= ${until}::timestamptz`,
            ),
          )
          .orderBy(weeks.validatedAt, weeks.id);

        // A fan's order whose card is ready for her answer (audit du 06/12, point 1): its last move falls in the window.
        // Moved again while it waits, it is seen again, and rings nothing twice (its key is the order's).
        const awaiting = await tx
          .select({ id: orders.id, creatorId: orders.creatorId, timeZone: creators.timezone })
          .from(orders)
          .innerJoin(creators, eq(creators.id, orders.creatorId))
          .where(
            and(
              open,
              eq(orders.state, 'awaiting_creator'),
              // A ticket (ADR 0211) is told by whoever sends it, or at the moments she chose.
              sql`${orders.ticket} is null`,
              sql`${orders.updatedAt} > ${after}::timestamptz and ${orders.updatedAt} <= ${until}::timestamptz`,
            ),
          )
          .orderBy(orders.updatedAt, orders.id);

        // What a fan just paid (audit du 24/12/2026): hers to do. Never towards a fan out of reach, as her reminder.
        const paid = await tx
          .select({
            id: orders.id,
            creatorId: orders.creatorId,
            timeZone: creators.timezone,
            fanFlags: schema.fans.flags,
          })
          .from(orders)
          .innerJoin(creators, eq(creators.id, orders.creatorId))
          .innerJoin(schema.fans, eq(schema.fans.id, orders.fanId))
          .where(
            and(
              open,
              eq(orders.state, 'deposit_paid'),
              sql`${orders.updatedAt} > ${after}::timestamptz and ${orders.updatedAt} <= ${until}::timestamptz`,
            ),
          )
          .orderBy(orders.updatedAt, orders.id);

        // « À refaire »: a whole drop sent back, or files of one she can still replace.
        const redo = await tx
          .selectDistinct({
            id: drops.id,
            orderId: drops.customOrderId,
            creatorId: drops.creatorId,
            timeZone: creators.timezone,
            day: sql<string>`(coalesce(${files.redoAt}, ${drops.withdrawnAt}) at time zone ${creators.timezone})::date::text`,
          })
          .from(drops)
          .innerJoin(creators, eq(creators.id, drops.creatorId))
          .leftJoin(
            files,
            and(
              eq(files.dropId, drops.id),
              sql`${files.redoSentence} is not null`,
              sql`${files.replacedAt} is null`,
            ),
          )
          .where(
            and(
              open,
              sql`(${drops.redoSentence} is not null and ${drops.withdrawnAt} > ${after}::timestamptz and ${drops.withdrawnAt} <= ${until}::timestamptz
                   or ${files.redoAt} > ${after}::timestamptz and ${files.redoAt} <= ${until}::timestamptz)`,
            ),
          )
          .orderBy(drops.id);

        // Her paid cams about to start (« Rappel avant la cam », 18/12/2026): a slot booked with his payment, starting
        // after the window and at most the longest reminder away; her minutes are read from her grid in force.
        const comingCams = await tx
          .select({
            id: orders.id,
            creatorId: orders.creatorId,
            timeZone: creators.timezone,
            startsAt: orders.camStartsAt,
            paidAt: orders.updatedAt,
            fanFlags: schema.fans.flags,
          })
          .from(orders)
          .innerJoin(creators, eq(creators.id, orders.creatorId))
          .innerJoin(schema.fans, eq(schema.fans.id, orders.fanId))
          .where(
            and(
              open,
              eq(orders.state, 'deposit_paid'),
              sql`${orders.camStartsAt} > ${until}::timestamptz`,
              sql`${orders.camStartsAt} <= ${until}::timestamptz + make_interval(mins => ${CUSTOM_DELAY_MINUTES_MAX})`,
            ),
          )
          .orderBy(orders.camStartsAt, orders.id);
        const camCreators = [...new Set(comingCams.map((cam) => cam.creatorId))];
        const grids =
          camCreators.length === 0
            ? []
            : await tx
                .selectDistinctOn([schema.customPriceGrids.creatorId], {
                  creatorId: schema.customPriceGrids.creatorId,
                  grid: schema.customPriceGrids.grid,
                })
                .from(schema.customPriceGrids)
                .where(inArray(schema.customPriceGrids.creatorId, camCreators))
                .orderBy(schema.customPriceGrids.creatorId, sql`${schema.customPriceGrids.version} desc`);
        const reminderOf = new Map(
          grids.map((row) => {
            const grid = StoredCustomPriceGridSchema.safeParse(row.grid);
            return [row.creatorId, grid.success ? grid.data.delays.camReminderMinutes : null] as const;
          }),
        );
        const reminded = comingCams.flatMap((cam) =>
          cam.startsAt !== null &&
          !mutedFan(cam.fanFlags) &&
          camReminderDue(
            { startsAt: cam.startsAt, paidAt: cam.paidAt, minutes: reminderOf.get(cam.creatorId) ?? null },
            from,
            to,
          )
            ? [{ ...cam, startsAt: cam.startsAt }]
            : [],
        );

        const found: { creatorId: string; timeZone: string; subject: CreatorNoticeSubject }[] = [
          ...asked.map((row) => ({
            creatorId: row.creatorId,
            timeZone: row.timeZone,
            subject: {
              kind: 'content_request' as const,
              requestId: row.id,
              script: row.category === 'script',
              dueOn: row.dueOn,
            },
          })),
          ...proposed.map((row) => ({
            creatorId: row.creatorId,
            timeZone: row.timeZone,
            subject: { kind: 'proposition' as const, suggestionId: row.id },
          })),
          ...validated.map((row) => ({
            creatorId: row.creatorId,
            timeZone: row.timeZone,
            subject: { kind: 'week' as const, week: row.week },
          })),
          ...awaiting.map((row) => ({
            creatorId: row.creatorId,
            timeZone: row.timeZone,
            subject: { kind: 'fan_order' as const, orderId: row.id },
          })),
          ...paid
            .filter((row) => !mutedFan(row.fanFlags))
            .map((row) => ({
              creatorId: row.creatorId,
              timeZone: row.timeZone,
              subject: { kind: 'order_paid' as const, orderId: row.id },
            })),
          ...redo.map((row) => ({
            creatorId: row.creatorId,
            timeZone: row.timeZone,
            subject: {
              kind: 'drop_redo' as const,
              dropId: row.id,
              day: row.day,
              isOrder: row.orderId !== null,
            },
          })),
          ...reminded.map((row) => ({
            creatorId: row.creatorId,
            timeZone: row.timeZone,
            subject: { kind: 'cam_reminder' as const, orderId: row.id, startsAt: row.startsAt.toISOString() },
          })),
        ];
        if (found.length === 0) return [];
        const creatorIds = [...new Set(found.map((one) => one.creatorId))];
        const linked = await tx
          .select({ id: schema.user.id, creatorIds: schema.user.creatorIds })
          .from(schema.user)
          .where(and(eq(schema.user.role, 'creator'), inArray(sql`${schema.user.creatorIds}[1]`, creatorIds)))
          .orderBy(schema.user.id);
        const accountsOf = new Map<string, string[]>();
        for (const account of linked) {
          const creatorId = account.creatorIds[0];
          if (creatorId === undefined) continue;
          accountsOf.set(creatorId, [...(accountsOf.get(creatorId) ?? []), account.id]);
        }
        return found.map((one): CreatorNotice => ({
          subject: one.subject,
          timeZone: one.timeZone,
          accounts: accountsOf.get(one.creatorId) ?? [],
        }));
      }),
  };
}
