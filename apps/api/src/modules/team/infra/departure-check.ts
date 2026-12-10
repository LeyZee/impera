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
 * `team.check_departures` (ADR 0166 § 8), on the admin connection, which no account runs: the departures applied
 * `DEPARTURE_REVEAL_ALERT_HOURS` ago and more, not cancelled, without « Accès Reveal retiré » and not yet said; for each,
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
        const departures = await tx
          .select({
            id: teamMemberDepartures.id,
            memberId: teamMemberDepartures.memberId,
            appliedAt: teamMemberDepartures.appliedAt,
            cancelledAt: teamMemberDepartures.cancelledAt,
            revealRemovedAt: teamMemberDepartures.revealRemovedAt,
          })
          .from(teamMemberDepartures)
          .where(
            and(
              sql`${teamMemberDepartures.appliedAt} <= ${before}`,
              sql`${teamMemberDepartures.cancelledAt} is null`,
              sql`${teamMemberDepartures.revealRemovedAt} is null`,
              sql`not exists (select 1 from ${domainEvents} e where e.type = 'departure_reveal_open' and e.payload->>'departureId' = ${teamMemberDepartures.id}::text)`,
            ),
          )
          .orderBy(teamMemberDepartures.appliedAt);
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
          const reveal = departureRevealOpen(departure, accounts.get(departure.memberId) ?? [], now);
          if (reveal === null || departure.appliedAt === null) continue;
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
