import { JOB_PAYLOADS } from '@impera/contracts';

import { liveInvitationLinksUnscoped } from '../invitation-links';
import { defineTask } from '../jobs';
import type { ConnectorsModule } from '../modules/connectors';
import { offersForReview, reviewExcerpts } from '../modules/conversations';
import { enqueuePayRecalculation } from '../modules/payroll';
import type { PersonaModule } from '../modules/persona';
import { createTeamModule, type TeamModule } from '../modules/team';

import type { Routes, Shared, TasksOf } from './shared';

export interface WiredTeam {
  readonly module: TeamModule;
  readonly tasks: TasksOf<'team'>;
  readonly routes: readonly Routes[];
}

export function wireTeam(
  shared: Shared,
  deps: {
    readonly persona: PersonaModule;
    /** Its reading of the team's removals on a platform (ADR 0076 § 5). */
    readonly connectors: ConnectorsModule;
    /**
     * Tests set the team's clock here, to make a member leave on a day already past and read the fortnight of his
     * departure (EQ-14); the system's otherwise. A departure is the day it is said: nothing else ever back-dates one.
     */
    readonly now?: () => Date;
  },
): WiredTeam {
  const { db, adminDb, logger, requireRole } = shared;
  const module = createTeamModule({
    db,
    adminDb,
    creators: {
      existing: async (ids) => new Set((await deps.persona.creators.list(ids)).map((creator) => creator.id)),
    },
    creatorNames: async (ids) =>
      new Map((await deps.persona.creators.list(ids)).map((creator) => [creator.id, creator.displayName])),
    // The links' table is read through `withAdmin` only (EQ-10): the module gets this function, never the table.
    invitationLinks: { live: (memberIds) => liveInvitationLinksUnscoped(adminDb, memberIds) },
    enqueuePayRecalculation,
    reviewOffers: offersForReview,
    remarkExcerpts: (creatorId, messageIds) => reviewExcerpts(db, creatorId, messageIds),
    platformRemovals: (userId) => deps.connectors.teamRemovals(userId),
    ...(deps.now !== undefined && { now: deps.now }),
  });
  return {
    module,
    tasks: {
      'team.apply_roles': defineTask(
        'team.apply_roles',
        JOB_PAYLOADS['team.apply_roles'],
        logger,
        async (_payload, context) => {
          context.logger.info({ applied: await module.jobs.applyRoles() }, 'team: roles of the day applied');
        },
      ),
      'team.member_departure': defineTask(
        'team.member_departure',
        JOB_PAYLOADS['team.member_departure'],
        logger,
        async (payload, context) => {
          const applied = await module.jobs.applyDeparture(payload.departureId, payload.scheduledBy);
          context.logger.info({ departureId: payload.departureId, applied }, 'team: departure at its hour');
        },
      ),
      'team.check_departures': defineTask(
        'team.check_departures',
        JOB_PAYLOADS['team.check_departures'],
        logger,
        async (_payload, context) => {
          const said = await module.jobs.checkDepartures(`job:${context.jobId}`);
          context.logger.info({ said }, 'team: departures without their Reveal access removed');
        },
      ),
    },
    routes: [
      module.routes(requireRole, shared.recentLogin),
      module.announcementRoutes(requireRole),
      module.reviewRoutes(requireRole),
    ],
  };
}
