/** Public entry point of the `creator-questions` module (ADR 0210). Other modules import this file only. */
import type { CreatorId } from '@impera/contracts';
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { tick } from './application/tick';
import type { AwayRead, Notify, QuestionPhones, RingMoment, SheetLines } from './domain/ports';
import { createDrizzleAgencyQuestionStore, createDrizzleQuestionRounds } from './infra/db/agency-store';
import { createDrizzleHerQuestionStore } from './infra/db/her-store';
import { createDrizzleTeamQuestionStore } from './infra/db/team-store';
import { createExtensionQuestionRoutes, type LinkUser } from './infra/http/extension-routes';
import { createQuestionRoutes, type RequireRole } from './infra/http/routes';

export interface CreatorQuestionsModule {
  readonly name: 'creator-questions';
  /** Mounted under `/v1`: her team's, hers, and the agency's eye. */
  readonly routes: FastifyPluginAsyncZod;
  /** The first moment she chose after `at`, `null` while she chose none: a ticket (ADR 0211) waits for it too. */
  readonly momentAfter: (creatorId: CreatorId, at: Date) => Promise<Date | null>;
  /** The team's gestures from the copilot's panel, with the person's extension link (ADR 0086). */
  readonly extensionRoutes: (linkUser: LinkUser) => FastifyPluginAsyncZod;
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
  /** Whose phone rings (`creator-messages`). */
  readonly phones: QuestionPhones;
  /** The `notifications` module's `notify`; `null` while push is off. */
  readonly notify: Notify | null;
  /** The `notifications` module's « Ton moment », with all else that waits on her; `null` with it. */
  readonly ringMoment: RingMoment | null;
  /** Tests only: another clock than the server's. */
  readonly clock?: () => Date;
}

export function createCreatorQuestionsModule(deps: CreatorQuestionsDeps): CreatorQuestionsModule {
  const { db, away } = deps;
  const clock = deps.clock ?? (() => new Date());
  const team = createDrizzleTeamQuestionStore(db, away, deps.sheetLines);
  const rounds = createDrizzleQuestionRounds(db, away);
  return {
    name: 'creator-questions',
    routes: createQuestionRoutes({
      team,
      hers: createDrizzleHerQuestionStore(db, away),
      agency: createDrizzleAgencyQuestionStore(db, away),
      requireRole: deps.requireRole,
      allCreatorIds: deps.allCreatorIds,
      clock,
    }),
    momentAfter: (creatorId, at) => rounds.momentAfter(creatorId, at),
    extensionRoutes: (linkUser) => createExtensionQuestionRoutes(team, linkUser, clock),
    tick: (now) =>
      tick(
        {
          rounds,
          phones: deps.phones,
          notify: deps.notify,
          ringMoment: deps.ringMoment,
          creators: deps.allCreatorIds,
        },
        now,
      ),
  };
}
