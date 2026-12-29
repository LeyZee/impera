import type { CreatorId, MemberDepartureId, TeamMember, TeamMemberId, UserId } from '@impera/contracts';
import type { Database, Transaction } from '@impera/db';
import type { preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { createAnnouncementService } from './application/announcements';
import {
  createPeriodReviewService,
  NO_PERIOD_REVIEWS,
  type PeriodReviewSource,
} from './application/period-review';
import { createReviewService } from './application/review';
import { createSeenRemarkService } from './application/seen-remarks';
import { createSenderLabelService } from './application/sender-labels';
import { createTeamService, type InviteFromPlatform } from './application/team';
import { createWeeklySampleService, type WeeklySampleReader } from './application/weekly-sample';
import { calendarDayIn } from './domain/members';
import type {
  Actor,
  CreatorNames,
  CreatorRoster,
  InvitationLinkDirectory,
  PlatformRemovals,
  PendingExcerpts,
} from './domain/ports';
import { createDrizzleAnnouncementStore } from './infra/announcement-store';
import { createDrizzleDepartureCheck } from './infra/departure-check';
import { createDepartureStore } from './infra/departure-store';
import { createAnnouncementRoutes } from './infra/http/announcement-routes';
import { createDepartureRoutes } from './infra/http/departure-routes';
import { createPeriodReviewRoutes } from './infra/http/period-review-routes';
import { createReviewRoutes } from './infra/http/review-routes';
import { createTeamRoutes, type RequireRole } from './infra/http/routes';
import { createSenderLabelRoutes } from './infra/http/sender-label-routes';
import { createWeeklySampleRoutes } from './infra/http/weekly-sample-routes';
import { membersForPay, type MemberForPay } from './infra/pay-reads';
import { createDrizzleReviewStore } from './infra/review-store';
import { applyRolesUnscoped } from './infra/role-jobs';
import {
  createDrizzleSeenRemarkStore,
  createSentRemarkSource,
  type ReviewOffers,
} from './infra/seen-remark-store';
import { createDrizzleSenderLabelStore, writersForPay } from './infra/sender-label-store';
import {
  createDrizzleTeamInvites,
  createDrizzleTeamStore,
  type EnqueuePayRecalculation,
  type PlatformChatterLinks,
} from './infra/team-store';
import { createDrizzleWeeklySampleStore } from './infra/weekly-sample-store';

/** Until the agency has a setting of its own (ADR 0023 § Paie): where « today » is read for rates, roles and presets. */
const DEFAULT_AGENCY_TIME_ZONE = 'Europe/Paris';

/** Public entry point of the `team` module (ADR 0002). Other modules import this file only. */
export interface TeamModule {
  readonly name: 'team';
  /**
   * Mounted under `/v1` by the server: `/team/members` and `/team/commission-presets` (EQ-01), `/team/departures`
   * (ADR 0166); `recentLogin` guards every write of the owner (EQ-15).
   */
  routes(requireRole: RequireRole, recentLogin: preValidationAsyncHookHandler): FastifyPluginAsyncZod;
  /** Mounted under `/v1` by the server: `/team/announcements` (EQ-12), the owner's and the team's accounts. */
  announcementRoutes(requireRole: RequireRole): FastifyPluginAsyncZod;
  /**
   * Mounted under `/v1` by the server: `/team/review` (ADR 0170 §§ 12 to 14, 26 to 30, 42, 46), « Mon bilan », contests, the
   * owner's queue of what the code saw and his faults;
   * `/team/samples` (§ 33), the week's sample, its owner's queue and go; `/team/sender-labels` (§ 7), the owner's
   * links of the names on messages; `/team/review/periods` (§ 45), « Mon bilan » of a period.
   */
  reviewRoutes(requireRole: RequireRole): FastifyPluginAsyncZod;
  /**
   * What pay reads of the team (EQ-04), in pay's own transaction, given by the composition root: every member with
   * the rate in force on a day (pay's job on the admin connection, or a validation as its member).
   */
  readonly pay: {
    readonly members: (tx: Transaction, day: string) => Promise<MemberForPay[]>;
    /** Whom the owner's links give the names on messages to, for the proof of a sale (ADR 0101 § 32). */
    readonly writersOf: typeof writersForPay;
  };
  /**
   * The invitation of a member from a link proposal (ADR 0076 § 3), for `connectors`' route: given the link
   * writes of `connectors` by the composition root, it creates the member and links his account in one transaction,
   * as the owner or an active manager within his bounds (a chatter, a preset in force, creators of his own list).
   */
  invites(links: PlatformChatterLinks): {
    readonly fromPlatform: (actor: Actor, input: InviteFromPlatform) => Promise<TeamMember>;
  };
  readonly jobs: {
    /**
     * `team.apply_roles` (hourly): each record takes the role in force today, a role dated for today taking effect
     * for access; how many changed.
     */
    applyRoles(): Promise<number>;
    /**
     * `team.member_departure`, at the hour a departure ends (ADR 0166 § 2), in the name of the owner who set it or of an
     * owner in office:
     * whether it applied now (false when cancelled or already applied).
     */
    applyDeparture(id: MemberDepartureId, scheduledBy: UserId): Promise<boolean>;
    /**
     * `team.check_departures` (hourly, ADR 0166 § 8): each departure applied a day ago and more, without « Accès Reveal
     * retiré » and whose member Reveal's team list does not show removed, said once to the owners; how many were said.
     */
    checkDepartures(correlationId: string): Promise<number>;
    /**
     * `team.weekly_sample` for one chatter and creator (ADR 0170 § 33): draws the week, has each conversation read and
     * keeps it all, pending the owner's go; a week already kept is not kept twice. How many conversations were kept.
     */
    prepareWeeklySample(input: {
      readonly creatorId: CreatorId;
      readonly memberId: TeamMemberId;
      readonly weekStart: string;
    }): Promise<number>;
  };
}

export interface TeamDeps {
  /** Application role: the team's policies run through `withMember`. */
  readonly db: Database;
  /** Owner role, for `team.apply_roles`, which no account runs. */
  readonly adminDb: Database;
  /** The creators that exist, to refuse an unknown one in `creatorIds` (the `persona` module's directory). */
  readonly creators: CreatorRoster;
  /** The creators' names, for what an announcement says it is addressed to (the `persona` module's directory). */
  readonly creatorNames: CreatorNames;
  /** Each member's link out (EQ-10), for when it stops working. */
  readonly invitationLinks: InvitationLinkDirectory;
  /** Pay's `payroll.recalculate` for a period, which a new rate or role enqueues (the `payroll` module's, EQ-04). */
  readonly enqueuePayRecalculation: EnqueuePayRecalculation;
  /** The removals on a platform of members still in the team (ADR 0076 § 5), the `connectors` module's reading. */
  readonly platformRemovals: PlatformRemovals;
  /** What the code reads of the messages to see its remarks (ADR 0170 § 42), the `conversations` module's reading. */
  readonly reviewOffers: ReviewOffers;
  /** The messages a remark quotes, redrawn (ADR 0170 § 12), the `conversations` module's reading. */
  readonly remarkExcerpts: PendingExcerpts;
  /**
   * The draw and the reading of the week's sample (ADR 0170 § 33), the `agent` module's. Without it, no sample is
   * drawn.
   */
  readonly weeklySampleReader?: WeeklySampleReader;
  /**
   * The reviews of a period (ADR 0170 §§ 41 to 46), once the author of each message (lot 3) and the agent's reading
   * (lots 5 and 6) exist. Without it, none: « Mon bilan » says when the first one comes.
   */
  readonly periodReviews?: PeriodReviewSource;
  readonly now?: () => Date;
}

export function createTeamModule(deps: TeamDeps): TeamModule {
  const now = deps.now ?? (() => new Date());
  const service = createTeamService(
    createDrizzleTeamStore(deps.db, deps.enqueuePayRecalculation, now),
    deps.creators,
    deps.invitationLinks,
    { agencyTimeZone: DEFAULT_AGENCY_TIME_ZONE, now },
  );
  const reviews = createReviewService({
    store: createDrizzleReviewStore(deps.db),
    remarks: createSentRemarkSource(deps.db),
    excerpts: deps.remarkExcerpts,
    now,
  });
  const seen = createSeenRemarkService({
    store: createDrizzleSeenRemarkStore(deps.db, deps.reviewOffers),
    excerpts: deps.remarkExcerpts,
    now,
  });
  const samples = createWeeklySampleService({
    store: createDrizzleWeeklySampleStore(deps.db, deps.adminDb),
    excerpts: deps.remarkExcerpts,
    creatorNames: deps.creatorNames,
    ...(deps.weeklySampleReader === undefined ? {} : { reader: deps.weeklySampleReader }),
    now,
  });
  const periods = createPeriodReviewService(deps.periodReviews ?? NO_PERIOD_REVIEWS);
  const senderLabels = createSenderLabelService(createDrizzleSenderLabelStore(deps.db));
  const today = (at: Date): string => calendarDayIn(at, DEFAULT_AGENCY_TIME_ZONE);
  const departures = createDepartureStore(deps.db, deps.adminDb, now, today);
  const announcements = createAnnouncementService(
    createDrizzleAnnouncementStore(deps.db, now),
    deps.creatorNames,
  );
  return {
    name: 'team',
    announcementRoutes: (requireRole) => createAnnouncementRoutes(announcements, requireRole),
    reviewRoutes: (requireRole) => {
      const shifts = createReviewRoutes(reviews, seen, requireRole);
      const weekly = createWeeklySampleRoutes(samples, requireRole);
      const period = createPeriodReviewRoutes(periods, requireRole);
      const names = createSenderLabelRoutes(senderLabels, requireRole);
      return async (app) => {
        await app.register(shifts);
        await app.register(weekly);
        await app.register(period);
        await app.register(names);
      };
    },
    routes: (requireRole, recentLogin) => {
      const members = createTeamRoutes(service, requireRole, deps.platformRemovals, recentLogin);
      const leaving = createDepartureRoutes(departures, requireRole, recentLogin);
      return async (app) => {
        await app.register(members);
        await app.register(leaving);
      };
    },
    pay: { members: membersForPay, writersOf: writersForPay },
    invites: (links) => {
      const invites = createDrizzleTeamInvites(deps.db, links);
      return { fromPlatform: (actor, input) => service.inviteFromPlatform(actor, input, invites) };
    },
    jobs: {
      applyRoles: async () => (await applyRolesUnscoped(deps.adminDb, today(now()))).length,
      applyDeparture: (id, scheduledBy) => departures.apply(id, scheduledBy),
      checkDepartures: (correlationId) => createDrizzleDepartureCheck(deps.adminDb).run(now(), correlationId),
      prepareWeeklySample: (input) => samples.prepare(input),
    },
  };
}
