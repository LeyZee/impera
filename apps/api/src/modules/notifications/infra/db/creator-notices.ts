import {
  ageMutedOf,
  calendarDayAt,
  CreatorIdSchema,
  CUSTOM_DELAY_MINUTES_MAX,
  CustomFormatSchema,
  CustomOrderStateSchema,
  CustomTicketSchema,
  FanFlagsSchema,
  infoWanted,
  isPerMinute,
  StoredCustomPriceGridSchema,
  type CreatorId,
  type CustomOrderDelays,
} from '@impera/contracts';
import { and, eq, inArray, schema, sql, withAdmin, type Database, type Transaction } from '@impera/db';

import { herShareBps } from '../../../custom-orders';
import { deliverByOf } from '../../../custom-orders/pure';
import { addDays } from '../../../scheduling/pure';
import {
  creatorNoticeKey,
  type CreatorNotice,
  type CreatorNoticeSubject,
} from '../../domain/creator-notices';
import type { CreatorNoticeSource } from '../../domain/ports';

const requests = schema.contentRequests;
const suggestions = schema.creatorSuggestions;
const weeks = schema.creatorWeeks;
const orders = schema.customOrders;
const creators = schema.creators;
const drops = schema.contentDrops;
const files = schema.contentDropFiles;
const messages = schema.creatorMessages;
const events = schema.domainEvents;

const HOUR_MS = 3_600_000;
/** What is only told, never settled (an answer read, a drop sent back whole), stops being news after a week. */
const NEWS_MS = 7 * 24 * HOUR_MS;

/**
 * A fan she is never pushed towards (Sécurité, #1309): his age in real doubt or a « Bloquer et signaler » decided
 * (`ageMutedOf`; a weak signal alone keeps the reminder, Charles 10/12/2026), or « Ne plus lui écrire ». Flags the
 * contract cannot read mute him (fail closed).
 */
function mutedFan(flags: unknown): boolean {
  const read = FanFlagsSchema.safeParse(flags);
  return !read.success || ageMutedOf(flags) || read.data.doNotContact === true;
}

/** The owner's delays for each creator, from her grid in force; none for a creator without one, or unreadable. */
async function delaysOf(
  tx: Transaction,
  creatorIds: readonly string[],
): Promise<ReadonlyMap<string, CustomOrderDelays>> {
  if (creatorIds.length === 0) return new Map();
  const grids = await tx
    .selectDistinctOn([schema.customPriceGrids.creatorId], {
      creatorId: schema.customPriceGrids.creatorId,
      grid: schema.customPriceGrids.grid,
    })
    .from(schema.customPriceGrids)
    .where(inArray(schema.customPriceGrids.creatorId, [...new Set(creatorIds)]))
    .orderBy(schema.customPriceGrids.creatorId, sql`${schema.customPriceGrids.version} desc`);
  return new Map(
    grids.flatMap((row) => {
      const grid = StoredCustomPriceGridSchema.safeParse(row.grid);
      return grid.success ? [[row.creatorId, grid.data.delays] as const] : [];
    }),
  );
}

/** Before when she answers an order that moved at `updatedAt`; null while no delay is typed. */
const answerByOf = (updatedAt: Date, delays: CustomOrderDelays | undefined): Date | null => {
  const hours = delays?.answerHours ?? null;
  return hours === null ? null : new Date(updatedAt.getTime() + hours * HOUR_MS);
};

/** Nothing of hers answers this request yet. */
const notDropped = sql`not exists (
  select 1 from ${drops} d where d.request_id = ${requests.id} and d.state <> 'withdrawn'
)`;

/**
 * What a creator's phone tells her, read by the job's role (`withAdmin`, as `creator-sales.ts`): the job crosses every
 * creator, and her accounts are out of reach of a tenant's path. Read only, and of each row only what her phone says: no
 * request's words, no proposition's title, no fan's name. Her accounts are the ones whose role is `creator` and whose
 * only creator is hers (one link per account since CR-02).
 */
export function createCreatorNoticeSource(adminDb: Database): CreatorNoticeSource {
  // One door for every read of this file (the service-role ceiling counts it once).
  const admin = <T>(fn: (tx: Transaction) => Promise<T>): Promise<T> => withAdmin(adminDb, fn);
  return {
    between: (from, to) =>
      admin(async (tx) => {
        // The window: after `from`, at or before `to`.
        const after = from.toISOString();
        const until = to.toISOString();
        const open = sql`${creators.archivedAt} is null`;
        const orderColumns = {
          id: orders.id,
          creatorId: orders.creatorId,
          timeZone: creators.timezone,
          updatedAt: orders.updatedAt,
        };
        const asked = await tx
          .select({
            id: requests.id,
            creatorId: requests.creatorId,
            dueOn: requests.dueOn,
            timeZone: creators.timezone,
            since: requests.createdAt,
          })
          .from(requests)
          .innerJoin(creators, eq(creators.id, requests.creatorId))
          .where(
            and(
              open,
              eq(requests.state, 'open'),
              notDropped,
              sql`${requests.createdAt} > ${after}::timestamptz and ${requests.createdAt} <= ${until}::timestamptz`,
            ),
          )
          .orderBy(requests.createdAt, requests.id);

        // Her orders that moved in the window: to answer, just paid, or cancelled with their appointment still to come.
        // Moved again, one is seen again, and rings nothing twice (its key is the order's).
        const moved = await tx
          .select({
            ...orderColumns,
            state: orders.state,
            format: orders.format,
            ticketed: sql<boolean>`${orders.ticket} is not null`,
            priceMinor: orders.priceMinor,
            depositMinor: orders.depositMinor,
            decidedAt: orders.decidedAt,
            camStartsAt: orders.camStartsAt,
            shareBps: herShareBps,
            fanFlags: schema.fans.flags,
          })
          .from(orders)
          .innerJoin(creators, eq(creators.id, orders.creatorId))
          .innerJoin(schema.fans, eq(schema.fans.id, orders.fanId))
          .where(
            and(
              open,
              inArray(orders.state, ['awaiting_creator', 'deposit_paid', 'cancelled']),
              sql`${orders.updatedAt} > ${after}::timestamptz and ${orders.updatedAt} <= ${until}::timestamptz`,
            ),
          )
          .orderBy(orders.updatedAt, orders.id);

        // Appointments the system freed (« Mettre en pause », Charles 18/12/2026): she learns nothing of him, only that
        // she has nothing to prepare.
        const freed = await tx
          .select({
            creatorId: events.creatorId,
            timeZone: creators.timezone,
            since: events.createdAt,
            orderId: sql<string>`${events.payload}->>'orderId'`,
            startsAt: sql<string>`${events.payload}->>'startsAt'`,
          })
          .from(events)
          .innerJoin(creators, eq(creators.id, events.creatorId))
          .where(
            and(
              open,
              eq(events.type, 'custom_order_held'),
              sql`${events.payload}->>'why' = 'paused' and ${events.payload}->>'startsAt' is not null`,
              sql`${events.createdAt} > ${after}::timestamptz and ${events.createdAt} <= ${until}::timestamptz`,
            ),
          )
          .orderBy(events.createdAt, events.id);

        // Her paid cams to come (« Rappel avant la cam », 18/12/2026), at most the longest reminder away: each account
        // chooses how long before it rings, so the reader keeps the ones that are due.
        const comingCams = await tx
          .select({ ...orderColumns, startsAt: orders.camStartsAt, fanFlags: schema.fans.flags })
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
        const delays = await delaysOf(
          tx,
          [...moved, ...comingCams].map((order) => order.creatorId),
        );

        const orderSubject = (row: (typeof moved)[number]): CreatorNoticeSubject | null => {
          if (row.state === 'awaiting_creator')
            // A ticket (ADR 0211) is told by whoever sends it, or at her moment.
            return row.ticketed
              ? null
              : {
                  kind: 'fan_order',
                  orderId: row.id,
                  answerBy: answerByOf(row.updatedAt, delays.get(row.creatorId)),
                  tonight: false,
                };
          if (row.state === 'cancelled')
            return row.camStartsAt === null || row.camStartsAt <= to
              ? null
              : { kind: 'cam_cancelled', orderId: row.id, startsAt: row.camStartsAt.toISOString() };
          // Never towards a fan out of reach, as her reminder.
          if (mutedFan(row.fanFlags)) return null;
          const format = CustomFormatSchema.nullable().parse(row.format);
          const live = format !== null && isPerMinute(format);
          const sendBy = deliverByOf(
            { ...row, format, state: CustomOrderStateSchema.parse(row.state) },
            delays.get(row.creatorId)?.deliveryDays ?? null,
          );
          return {
            kind: 'order_paid',
            orderId: row.id,
            share:
              row.priceMinor === null || row.shareBps === null
                ? null
                : {
                    // To the euro, as her orders say it: her part is read on her latest sales.
                    minor: Math.round((row.priceMinor * row.shareBps) / 1_000_000) * 100,
                    whole: row.depositMinor === row.priceMinor,
                  },
            sendBy: sendBy === null ? null : calendarDayAt(sendBy, row.timeZone),
            live: live ? { startsAt: row.camStartsAt } : null,
          };
        };

        const found: Omit<CreatorNotice, 'accounts'>[] = [
          ...asked.map((row) => ({
            creatorId: CreatorIdSchema.parse(row.creatorId),
            timeZone: row.timeZone,
            since: row.since,
            subject: { kind: 'content_request' as const, requestId: row.id, dueOn: row.dueOn },
          })),
          ...moved.flatMap((row) => {
            const subject = orderSubject(row);
            return subject === null
              ? []
              : [
                  {
                    creatorId: CreatorIdSchema.parse(row.creatorId),
                    timeZone: row.timeZone,
                    since: row.updatedAt,
                    subject,
                  },
                ];
          }),
          ...freed
            .filter((row) => new Date(row.startsAt) > to)
            .map((row) => ({
              creatorId: CreatorIdSchema.parse(row.creatorId),
              timeZone: row.timeZone,
              since: row.since,
              subject: { kind: 'cam_cancelled' as const, orderId: row.orderId, startsAt: row.startsAt },
            })),
          ...comingCams.flatMap((row) =>
            row.startsAt === null || mutedFan(row.fanFlags)
              ? []
              : [
                  {
                    creatorId: CreatorIdSchema.parse(row.creatorId),
                    timeZone: row.timeZone,
                    since: row.updatedAt,
                    subject: {
                      kind: 'cam_reminder' as const,
                      orderId: row.id,
                      startsAt: row.startsAt.toISOString(),
                      paidAt: row.updatedAt,
                      minutes: delays.get(row.creatorId)?.camReminderMinutes ?? null,
                    },
                  },
                ],
          ),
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
        return found.map((one): CreatorNotice => ({ ...one, accounts: accountsOf.get(one.creatorId) ?? [] }));
      }),

    waitingOn: (creatorId, since, at) => admin((tx) => waitingOn(tx, creatorId, since, at)),
  };
}

/** What waits on her at `at`, each kind counted under her `creator_id` alone. */
async function waitingOn(
  tx: Transaction,
  creatorId: CreatorId,
  since: Date,
  at: Date,
): ReturnType<CreatorNoticeSource['waitingOn']> {
  const news = new Date(Math.max(since.getTime(), at.getTime() - NEWS_MS)).toISOString();
  const [creator] = await tx
    .select({ timeZone: creators.timezone })
    .from(creators)
    .where(eq(creators.id, creatorId));
  const timeZone = creator?.timeZone ?? 'Europe/Paris';
  const today = calendarDayAt(at, timeZone);

  // Sent back whole since the last moment, or by files she has not replaced yet.
  const redone = await tx
    .select({
      dropId: drops.id,
      requestId: drops.requestId,
      orderId: drops.customOrderId,
      kind: files.kind,
      at: sql<Date>`coalesce(${files.redoAt}, ${drops.withdrawnAt})`.mapWith(drops.withdrawnAt),
    })
    .from(drops)
    .innerJoin(files, and(eq(files.dropId, drops.id), sql`${files.replacedAt} is null`))
    .where(
      and(
        eq(drops.creatorId, creatorId),
        sql`(${drops.redoSentence} is not null and ${drops.withdrawnAt} > ${news}::timestamptz
             or ${files.redoSentence} is not null and ${drops.state} in ('received', 'ready', 'blocked'))`,
      ),
    );
  const redoRequests = new Set(redone.flatMap(({ requestId }) => (requestId === null ? [] : [requestId])));
  const asked = (
    await tx
      .select({ id: requests.id, since: requests.createdAt })
      .from(requests)
      .where(and(eq(requests.creatorId, creatorId), eq(requests.state, 'open'), notDropped))
  ).filter((request) => !redoRequests.has(request.id));
  const answering = (
    await tx
      .select({ id: orders.id, ticket: orders.ticket, since: orders.updatedAt })
      .from(orders)
      .where(and(eq(orders.creatorId, creatorId), eq(orders.state, 'awaiting_creator')))
  ).flatMap((order) => {
    const ticket = order.ticket === null ? null : CustomTicketSchema.safeParse(order.ticket);
    // One she asked something about waits on the team, not on her.
    if (ticket !== null && (!ticket.success || infoWanted(ticket.data) !== null)) return [];
    return [{ ...order, infos: ticket?.data.infos.length ?? 0 }];
  });
  const proposed = await tx
    .select({ since: suggestions.createdAt })
    .from(suggestions)
    .where(
      and(
        eq(suggestions.creatorId, creatorId),
        eq(suggestions.origin, 'agency'),
        sql`${suggestions.weekRole} is null`,
        eq(suggestions.state, 'suggested'),
        sql`(${suggestions.day} is null or ${suggestions.day} >= ${today}::date)`,
      ),
    );
  const [validated] = await tx
    .select({ week: weeks.week, since: weeks.validatedAt })
    .from(weeks)
    .where(
      and(
        eq(weeks.creatorId, creatorId),
        eq(weeks.state, 'validated'),
        sql`${weeks.week} > ${addDays(today, -7)}::date`,
      ),
    )
    .orderBy(weeks.week)
    .limit(1);
  const answered = await tx
    .select({ since: messages.answeredAt })
    .from(messages)
    .where(and(eq(messages.creatorId, creatorId), sql`${messages.answeredAt} > ${news}::timestamptz`));

  const came = [
    ...asked.map((one) => ({ at: one.since, keys: [creatorNoticeKey.request(one.id)] })),
    ...answering.map((one) => ({
      at: one.since,
      keys: [creatorNoticeKey.order(one.id), creatorNoticeKey.info(one.id, one.infos)],
    })),
    ...[...redone.map((one) => one.at), ...proposed.map((one) => one.since)].map((when) => ({
      at: when,
      keys: [],
    })),
    ...[validated, ...answered].flatMap((one) =>
      one === undefined || one.since === null ? [] : [{ at: one.since, keys: [] }],
    ),
  ];
  const onlyOf = (kind: string): number => {
    return redone.every((one) => one.kind === kind) ? redone.length : 0;
  };
  const [photos, videos] = [onlyOf('image'), onlyOf('video')];
  return {
    waiting: {
      redo: {
        photos,
        videos,
        contents: photos + videos > 0 ? 0 : redone.length,
        ofOrders: redone.every((one) => one.orderId !== null),
      },
      requests: asked.length,
      orders: answering.length,
      propositions: proposed.length,
      week: validated?.week ?? null,
      answers: answered.length,
    },
    came,
  };
}
