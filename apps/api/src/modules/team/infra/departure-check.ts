import {
  DEPARTURE_REVEAL_ALERT_HOURS,
  EVENT_PAYLOADS,
  EventIdSchema,
  MemberDepartureIdSchema,
  newId,
  TeamMemberIdSchema,
} from '@impera/contracts';
import { and, eq, inArray, schema, sql, withAdmin, type Database } from '@impera/db';

import { departureRevealOpen, type RevealAccountSeen } from '../domain/departures';

const {
  domainEvents,
  salesFeedChatterReviews: reviews,
  salesFeedChatters: chatters,
  teamMemberDepartures,
} = schema;

/**
 * `team.check_departures` (ADR 0166 § 8), on the service connection, through the restricted reader: the departures
 * applied `DEPARTURE_REVEAL_ALERT_HOURS` ago and more, not cancelled, without « Accès Reveal retiré » and not yet said; for each,
 * its member's accounts on Reveal's team list as the last reading saw them (ADR 0076 § 5). One `departure_reveal_open`
 * per departure (index `domain_events_departure_reveal_open_unique`), so a run again publishes nothing new. It writes
 * nothing but the outbox: the tick stays the owner's, dated and signed.
 */
export function createDrizzleDepartureCheck(adminDb: Database): {
  run(now: Date, correlationId: string): Promise<number>;
} {
  return {
    run: (now, correlationId) =>
      withAdmin(adminDb, async (tx) => {
        const before = new Date(now.getTime() - DEPARTURE_REVEAL_ALERT_HOURS * 3_600_000);
        // The service cannot read the underlying personnel table. The function only returns
        // applied, uncancelled departures without a removal tick or a previous alert.
        const departures = await tx
          .select({
            id: sql<string>`d.id`,
            memberId: sql<string>`d.member_id`,
            appliedAt: sql<Date>`d.applied_at`.mapWith(teamMemberDepartures.appliedAt),
          })
          .from(sql`departure_check.candidates(${before.toISOString()}::timestamptz) as d`)
          .orderBy(sql`d.applied_at, d.id`);
        if (departures.length === 0) return 0;
        const seen = await tx
          .select({
            memberId: chatters.memberId,
            read: sql<boolean>`${reviews.platformChatterId} is not null`,
            removed: sql<boolean>`coalesce(${reviews.platformRemovedAt} is not null or ${reviews.absentSince} is not null, false)`,
          })
          .from(chatters)
          .leftJoin(
            reviews,
            and(
              eq(reviews.platform, chatters.platform),
              eq(reviews.platformChatterId, chatters.platformChatterId),
            ),
          )
          .where(
            and(
              eq(chatters.platform, 'reveal'),
              inArray(chatters.memberId, [...new Set(departures.map((departure) => departure.memberId))]),
            ),
          );
        const accounts = new Map<string, RevealAccountSeen[]>();
        for (const row of seen) {
          if (row.memberId === null) continue;
          accounts.set(row.memberId, [...(accounts.get(row.memberId) ?? []), row]);
        }
        let published = 0;
        for (const departure of departures) {
          const reveal = departureRevealOpen(
            { appliedAt: departure.appliedAt, cancelledAt: null, revealRemovedAt: null },
            accounts.get(departure.memberId) ?? [],
            now,
          );
          if (reveal === null) continue;
          const rows = await tx
            .insert(domainEvents)
            .values({
              id: newId(EventIdSchema),
              creatorId: null,
              type: 'departure_reveal_open',
              payload: EVENT_PAYLOADS.departure_reveal_open.parse({
                departureId: MemberDepartureIdSchema.parse(departure.id),
                memberId: TeamMemberIdSchema.parse(departure.memberId),
                appliedAt: departure.appliedAt.toISOString(),
                reveal,
              }),
              actor: 'system',
              correlationId,
            })
            .onConflictDoNothing()
            .returning({ id: domainEvents.id });
          published += rows.length;
        }
        return published;
      }),
  };
}
