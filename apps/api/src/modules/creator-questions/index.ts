/** Public entry point of the `creator-questions` module (ADR 0210). Other modules import this file only. */
import type { CreatorId } from '@impera/contracts';
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { tick } from './application/tick';
import type { AwayRead, Notify, QuestionPhones, SheetLines, TicketsWaiting } from './domain/ports';
import { createDrizzleAgencyQuestionStore, createDrizzleQuestionRounds } from './infra/db/agency-store';
import { createDrizzleHerQuestionStore } from './infra/db/her-store';
import { createDrizzleTeamQuestionStore } from './infra/db/team-store';
import { createQuestionRoutes, type RequireRole } from './infra/http/routes';

export interface CreatorQuestionsModule {
  readonly name: 'creator-questions';
  /** Mounted under `/v1`: her team's, hers, and the agency's eye. */
  readonly routes: FastifyPluginAsyncZod;
  /** The first moment she chose after `at`, `null` while she chose none: a ticket (ADR 0211) waits for it too. */
  readonly momentAfter: (creatorId: CreatorId, at: Date) => Promise<Date | null>;
  /** The task of `creator_questions.tick`: her moments, and what drags. */
  readonly tick: (now: Date) => Promise<{ readonly rang: number; readonly late: number }>;
}

export interface CreatorQuestionsDeps {
  readonly db: Database;
  readonly requireRole: RequireRole;
  readonly allCreatorIds: () => Promise<readonly CreatorId[]>;
  /** She is away on that day (`creator-limits`): nothing is asked of her. */
  readonly away: AwayRead;
  /** What her sheet says to her team (`persona`, `creator-limits`). */
  readonly sheetLines: SheetLines;
  /** How many tickets for one fan wait on her too (`custom-orders`, ADR 0211): they ring at the same moments. */
  readonly ticketsWaiting: TicketsWaiting;
  /** Whose phone rings (`creator-messages`). */
  readonly phones: QuestionPhones;
  /** The `notifications` module's `notify`; `null` while push is off. */
  readonly notify: Notify | null;
  /** Tests only: another clock than the server's. */
  readonly clock?: () => Date;
}

export function createCreatorQuestionsModule(deps: CreatorQuestionsDeps): CreatorQuestionsModule {
  const { db, away } = deps;
  const rounds = createDrizzleQuestionRounds(db, away, deps.ticketsWaiting);
  return {
    name: 'creator-questions',
    routes: createQuestionRoutes({
      team: createDrizzleTeamQuestionStore(db, away, deps.sheetLines),
      hers: createDrizzleHerQuestionStore(db, away),
      agency: createDrizzleAgencyQuestionStore(db, away),
      requireRole: deps.requireRole,
      allCreatorIds: deps.allCreatorIds,
      clock: deps.clock ?? (() => new Date()),
    }),
    momentAfter: (creatorId, at) => rounds.momentAfter(creatorId, at),
    tick: (now) =>
      tick({ rounds, phones: deps.phones, notify: deps.notify, creators: deps.allCreatorIds }, now),
  };
}
