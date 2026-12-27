import { KycSlotSchema, type CreatorId, type KycSlot, type Language } from '@impera/contracts';
import type { Database } from '@impera/db';
import type { preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { createFansService, type FansService } from './application/fans';
import { createFanMemoryService, type FanMemoryService } from './application/memories';
import { factRetentionCutoff } from './domain/facts';
import { createAgeCasesReader } from './infra/age-cases-reader';
import { createDrizzleAudienceStore, type AudienceStore } from './infra/audience-store';
import { createDrizzleFactPurge } from './infra/fact-purge';
import { createDrizzleFactStore } from './infra/fact-store';
import { createFanListReader, type UsdRateMicrosOf } from './infra/fan-list-reader';
import { createFanSalesReader } from './infra/fan-sales-reader';
import { createDrizzleFanStore } from './infra/fan-store';
import { createDrizzleFlagStore } from './infra/flag-store';
import { createAgeRoutes } from './infra/http/age-routes';
import { createAudienceRoutes } from './infra/http/audience-routes';
import { createCardRoutes } from './infra/http/card-routes';
import { createExtensionAgeRoutes } from './infra/http/extension-age-routes';
import { createExtensionCardRoutes } from './infra/http/extension-card-routes';
import type { LinkUser } from './infra/http/extension-link';
import {
  createFlagRoutes,
  createKycRoutes,
  noFanAccess,
  type FanAccess,
  type RequireRole,
} from './infra/http/flag-routes';
import { createLanguageRoutes } from './infra/http/language-routes';
import { createListRoutes } from './infra/http/list-routes';
import { createSalesRoutes } from './infra/http/sales-routes';
import { createDrizzleMemoryStore } from './infra/memory-store';
import { createDrizzlePlatformNoteStore } from './infra/platform-note-store';
import { createDrizzlePresenceStore } from './infra/presence-store';

/** @public The evals read his card on the path a real read takes (`pnpm evals`, `evals/card`). */
export { proposalsOfRead, type ReadSource } from './domain/card-read';
export type { FactProposal } from './domain/facts';
export type { FlagBrake } from './domain/flags';
export { FIGURE_KEYS, fanFigures, type FigureKey } from './domain/figures';
export { checkedMemory, memoryLines, type MemorySource, type StoredMemory } from './domain/memories';
export { ageMutedSql } from './infra/age-muted';
export { blockedSql } from './infra/presence-store';
export { touchedOnlySql } from './infra/touched';

/** Public entry point of the `fans` module (ADR 0002). Other modules import this file only. */
export interface FansModule extends FansService, FanMemoryService {
  readonly name: 'fans';
  /** Her platform's lists and who the agency entrusts to the agent (ADR 0209): the poll writes, `conversations` asks. */
  readonly audience: AudienceStore;
  /** « Avec qui elle parle », the owner's (ADR 0209). */
  audienceRoutes(requireRole: RequireRole, recentLogin: preValidationAsyncHookHandler): FastifyPluginAsyncZod;
  readonly jobs: {
    /**
     * `fans.purge_facts`, daily: facts of fans not seen for a year are dropped (security.md), with her memories of them
     * and their threads (ADR 0198 § 8); returns how many facts.
     */
    purgeFacts(): Promise<number>;
  };
  /**
   * Mounted under `/v1` by the server: `/fans/:id/flags`, read by the dashboard and set by a chatter, and
   * `/fans/:id/card`, his card read and corrected (ADR 0085), `/fans/:id/sales`, what he buys, `/fans/:id/language`, his kept language with her active persona's languages (`personaLanguagesOf`, ADR 0168), and `/fans/:id/kyc`, what is left to learn among `kycSlotsOf` (her active persona's canvas lines, read at each
   * request; all of them when she has none, or without it). `fanAccess` (the `conversations` module) lets a member
   * whose scope is `self` read, never write, the sheet of a fan of a creator his window opens or of a conversation he
   * holds, each read in the audit log (ADR 0025). `/fans?creatorId=…`, every fan of a creator for the agency (ADR
   * 0124), his dollars brought to euros for the order at pay's last rate (`usdRateMicrosOf`, none without it), and
   * `/fans/waiting`, « À répondre » across every creator the reader follows (the owner's: `allCreatorIds`).
   */
  routes(
    requireRole: RequireRole,
    kycSlotsOf?: KycSlotsOf,
    fanAccess?: FanAccess,
    usdRateMicrosOf?: UsdRateMicrosOf,
    personaLanguagesOf?: PersonaLanguagesOf,
    allCreatorIds?: () => Promise<readonly CreatorId[]>,
  ): FastifyPluginAsyncZod;
  /**
   * The extension's door (Charles 06/12, « Oui aux trois »): `POST /fans/extension/:id/age-doubt`, the CRM's doubt on
   * his age with the person's extension link (ADR 0109, amendement du 06/12), the same right through `fanAccess`; and
   * `/fans/extension/:id/card/…`, his card corrected and a note of the team from the panel (ADR 0086, amendement du 25/12).
   */
  extensionRoutes(linkUser: LinkUser, fanAccess: FanAccess): FastifyPluginAsyncZod;
}

/** The languages her active persona speaks, in her order (ADR 0168); none without an active version. */
type PersonaLanguagesOf = (creatorId: CreatorId) => Promise<readonly Language[]>;

/** Her persona's canvas lines (P5-01), in her order; `null` when she has no active persona version. */
type KycSlotsOf = (creatorId: CreatorId) => Promise<readonly KycSlot[] | null>;

export interface FansDeps {
  /** Application role (RLS). */
  readonly db: Database;
  /** Owner role: the retention purge runs for every creator at once. */
  readonly adminDb: Database;
}

export function createFansModule(deps: FansDeps): FansModule {
  const purge = createDrizzleFactPurge(deps.adminDb);
  const flags = createDrizzleFlagStore(deps.db);
  const service = createFansService(
    createDrizzleFanStore(deps.db),
    createDrizzleFactStore(deps.db),
    flags,
    createDrizzlePlatformNoteStore(deps.db),
    createDrizzlePresenceStore(deps.db),
    undefined,
    createAgeCasesReader(deps.db),
  );
  const memories = createFanMemoryService(createDrizzleMemoryStore(deps.db), flags);
  const audience = createDrizzleAudienceStore(deps.db);
  return {
    name: 'fans',
    audience,
    audienceRoutes: (requireRole, recentLogin) => createAudienceRoutes(audience, requireRole, recentLogin),
    ...service,
    ...memories,
    routes:
      (
        requireRole,
        kycSlotsOf = () => Promise.resolve(null),
        fanAccess = noFanAccess,
        usdRateMicrosOf = () => Promise.resolve(null),
        personaLanguagesOf = () => Promise.resolve([]),
        allCreatorIds = () => Promise.resolve([]),
      ) =>
      async (app) => {
        await app.register(
          createListRoutes(createFanListReader(deps.db, usdRateMicrosOf), requireRole, allCreatorIds),
        );
        await app.register(createFlagRoutes(service, requireRole, undefined, fanAccess));
        await app.register(createAgeRoutes(service, requireRole, fanAccess));
        await app.register(createCardRoutes(service, requireRole, fanAccess));
        await app.register(createSalesRoutes(createFanSalesReader(deps.db), requireRole, fanAccess));
        await app.register(createLanguageRoutes(service, requireRole, personaLanguagesOf, fanAccess));
        await app.register(
          createKycRoutes(
            service,
            requireRole,
            async (creatorId) => (await kycSlotsOf(creatorId)) ?? KycSlotSchema.options,
            fanAccess,
          ),
        );
      },
    extensionRoutes: (linkUser, fanAccess) => async (app) => {
      await app.register(createExtensionAgeRoutes(service, linkUser, fanAccess));
      await app.register(createExtensionCardRoutes(service, linkUser, fanAccess));
    },
    jobs: { purgeFacts: () => purge.dropFactsOfFansLastSeenBefore(factRetentionCutoff(new Date())) },
  };
}
