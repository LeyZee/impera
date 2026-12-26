import { randomUUID } from 'node:crypto';

import { JOB_MAX_ATTEMPTS, NOTIFICATION_REASONS, NotificationInboxItemSchema } from '@impera/contracts';
import { and, eq, inArray, schema, sql, withMember, type Database } from '@impera/db';

import { isCapped, sameNews } from '../../domain/policy';
import type { DeliveryRegistry, InboxReader } from '../../domain/ports';

const deliveries = schema.notificationDeliveries;

const CAPPED = NOTIFICATION_REASONS.filter(isCapped);
const SALE_BURST_WINDOW = '2 minutes';

/**
 * `notification_deliveries` as the account (`withMember`, RLS: its own rows). One account's notifications are decided
 * one at a time (an advisory lock on the account), so two at once never both pass a cap of one left.
 */
export function createDeliveryRegistry(db: Database): DeliveryRegistry {
  return {
    record(request, at, localDay, resolve) {
      return withMember(db, request.userId, async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${`notifications:${request.userId}`}, 0))`,
        );
        const [told] = await tx
          .select({ id: deliveries.id })
          .from(deliveries)
          .where(
            and(
              eq(deliveries.userId, request.userId),
              eq(deliveries.objectKey, request.objectKey),
              inArray(deliveries.reason, sameNews(request.reason)),
            ),
          )
          .limit(1);
        if (told !== undefined) return 'duplicate';
        const id = randomUUID();
        const inserted = await tx
          .insert(deliveries)
          .values({
            id,
            userId: request.userId,
            reason: request.reason,
            objectKey: request.objectKey,
            // Decided below, in this transaction: a row is never seen undecided.
            decision: 'silent',
            localDay,
            // Rewritten below too, with the words really sent.
            title: request.message.title,
            url: request.message.url,
            decidedAt: at,
          })
          .onConflictDoNothing({ target: [deliveries.userId, deliveries.reason, deliveries.objectKey] })
          .returning({ id: deliveries.id });
        if (inserted.length === 0) return 'duplicate';

        const [counts] = await tx
          .select({
            cappedRungToday: sql<number>`count(*) filter (
              where ${deliveries.decision} = 'rang'
                and ${deliveries.localDay} = ${localDay}
                and ${inArray(deliveries.reason, CAPPED)}
            )::int`,
            salesInBurstWindow: sql<number>`count(*) filter (
              where ${deliveries.reason} = 'sale'
                and ${deliveries.decision} in ('rang', 'grouped')
                and ${deliveries.decidedAt} > ${at}::timestamptz - ${SALE_BURST_WINDOW}::interval
                and ${deliveries.id} <> ${id}
            )::int`,
            saleRungToday: sql<boolean>`coalesce(bool_or(
              ${deliveries.reason} = 'sale'
                and ${deliveries.decision} = 'rang'
                and ${deliveries.localDay} = ${localDay}
            ), false)`,
          })
          .from(deliveries)
          .where(eq(deliveries.userId, request.userId));
        const resolved = resolve({
          cappedRungToday: counts?.cappedRungToday ?? 0,
          salesInBurstWindow: counts?.salesInBurstWindow ?? 0,
          saleRungToday: counts?.saleRungToday ?? false,
        });
        const { decision, message } = resolved;
        const stored = { ring: 'rang', hold: 'held', group: 'grouped', silent: 'silent' } as const;
        await tx
          .update(deliveries)
          .set({
            decision: stored[decision.action],
            holdUntil: decision.action === 'hold' ? decision.until : null,
            title: message.title,
            body: message.body ?? null,
            url: message.url,
          })
          .where(eq(deliveries.id, id));
        if (decision.action === 'hold') {
          // One recap per account at the end of its quiet hours: a later hold in the same night keeps the same job.
          await tx.execute(
            sql`select public.enqueue_job(
              task => 'notifications.recap',
              payload => ${JSON.stringify({ userId: request.userId })}::jsonb,
              run_at => ${decision.until.toISOString()}::timestamptz,
              max_attempts => ${JOB_MAX_ATTEMPTS['notifications.recap']}::int,
              job_key => ${`notifications.recap:${request.userId}`},
              job_key_mode => 'replace'
            )`,
          );
        }
        return resolved;
      });
    },
    async takeHeld(userId, at) {
      const taken = await withMember(db, userId, (tx) =>
        tx
          .update(deliveries)
          .set({ decision: 'recapped' })
          .where(
            and(
              eq(deliveries.userId, userId),
              eq(deliveries.decision, 'held'),
              sql`${deliveries.holdUntil} <= ${at}::timestamptz`,
            ),
          )
          .returning({ reason: deliveries.reason }),
      );
      return taken.filter((one) => one.reason !== 'sale').length;
    },
    async lastMoment(userId) {
      const [last] = await withMember(db, userId, (tx) =>
        tx
          .select({ at: deliveries.decidedAt })
          .from(deliveries)
          .where(
            and(
              eq(deliveries.userId, userId),
              eq(deliveries.reason, 'creator_moment'),
              eq(deliveries.decision, 'rang'),
            ),
          )
          .orderBy(sql`${deliveries.decidedAt} desc`)
          .limit(1),
      );
      return last?.at ?? null;
    },
    async rangAtOnce(userId, since) {
      const rows = await withMember(db, userId, (tx) =>
        tx
          .select({ key: deliveries.objectKey, at: deliveries.decidedAt })
          .from(deliveries)
          .where(
            and(
              eq(deliveries.userId, userId),
              inArray(deliveries.reason, ['creator_now', 'creator_tonight']),
              sql`${deliveries.decision} <> 'silent'`,
              sql`${deliveries.decidedAt} > ${since.toISOString()}::timestamptz`,
            ),
          ),
      );
      return new Map(rows.map((row) => [row.key, row.at]));
    },
  };
}

/** What never rang on its own: held for the quiet hours (then recapped), or kept silent past the daily cap. */
const QUIET_DECISIONS: ReadonlySet<string> = new Set(['held', 'recapped', 'silent']);

/** `notification_deliveries` read back for « Tes notifications », as the account (RLS: its own rows). */
export function createInboxReader(db: Database): InboxReader {
  return {
    async recent(userId, since, limit) {
      const rows = await withMember(db, userId, (tx) =>
        tx
          .select({
            id: deliveries.id,
            reason: deliveries.reason,
            title: deliveries.title,
            body: deliveries.body,
            url: deliveries.url,
            decision: deliveries.decision,
            decidedAt: deliveries.decidedAt,
          })
          .from(deliveries)
          .where(
            and(
              eq(deliveries.userId, userId),
              sql`${deliveries.decidedAt} >= ${since.toISOString()}::timestamptz`,
            ),
          )
          .orderBy(sql`${deliveries.decidedAt} desc`, sql`${deliveries.id} desc`)
          .limit(limit),
      );
      return rows.map((row) =>
        NotificationInboxItemSchema.parse({
          id: row.id,
          reason: row.reason,
          title: row.title,
          body: row.body,
          url: row.url,
          quiet: QUIET_DECISIONS.has(row.decision),
          grouped: row.decision === 'grouped',
          at: row.decidedAt.toISOString(),
        }),
      );
    },
  };
}
