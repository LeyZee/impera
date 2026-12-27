import {
  JOB_PAYLOADS,
  LanguageSchema,
  PlatformAccountIdSchema,
  ScriptStructureIdSchema,
  asPersonaV2,
  type CreatorId,
} from '@impera/contracts';
import type { LlmGateway } from '@impera/llm';

import { defineTask } from '../jobs';
import {
  fanScriptStock,
  playableFamiliesIn,
  playableScripts,
  scriptMeetsWish,
  scriptWriterPersona,
  touchesTerm,
  wishItemsKept,
  wishKeyOf,
  type AgentScriptView,
} from '../modules/agent';
import { PlatformReadUnavailable, salesFeedTimeZone, type ConnectorsModule } from '../modules/connectors';
import type { ContentDropsModule } from '../modules/content-drops';
import {
  scriptBuyersForJob,
  scriptRunGoingOn,
  scriptRunsForTeam,
  wishFansForTeam,
} from '../modules/conversations';
import type { PersonaModule } from '../modules/persona';
import {
  createFanWishRoutes,
  createGatewayTextsWriter,
  createScriptsModule,
  fanWishesBoard,
  type ScriptsModule,
} from '../modules/scripts';

import { agentScriptViewOf, familyOfScript } from './agent-scripts';
import type { WiredPersona } from './persona';
import { createScriptsAtPlatform } from './scripts-at-platform';
import type { Routes, Shared, TasksOf } from './shared';

type AskedScriptRow = Awaited<ReturnType<ContentDropsModule['scriptRequests']['last']>>;

export interface WiredScripts {
  readonly module: ScriptsModule;
  readonly tasks: TasksOf<'scripts'>;
  readonly routes: readonly Routes[];
}

/**
 * After the persona and her content: a structure is checked against her active persona's limits (ADR 0056 § 1), and
 * the script the cadence asks of her is a content request (SC-02, ADR 0056 § 2).
 */
export function wireScripts(
  shared: Shared,
  deps: {
    readonly persona: PersonaModule;
    /** Her active persona with what she no longer does (`wirePersona`): nothing is written nor kept against it. */
    readonly activePersona: WiredPersona['activePersona'];
    readonly contentDrops: ContentDropsModule;
    /** The platform's scripts of an account (fiche vault-sync, `platformReads`), for the import (ADR 0099 § 1 time 2). */
    readonly connectors: Pick<ConnectorsModule, 'platformReads' | 'scriptsWriterOf'>;
    readonly cardFontsDir: string;
    /** The voice that writes a branch's texts (« Écrire les textes », ADR 0100). */
    readonly textsVoice: Pick<LlmGateway, 'writeScriptTexts'>;
    /** `REVEAL_SCRIPT_CREATION` is on: scripts may be created and taken away at Reveal. */
    readonly creationOpen: boolean;
    /** Tests only: another clock than the server's. */
    readonly now?: () => Date;
  },
): WiredScripts {
  /**
   * Her stock (ADR 0128 § 15): for each active buyer, the families of her playable scripts on his account in his
   * language still new to him; her playable families in the languages she speaks on all her accounts. Counts only,
   * never a fan. `null` (nothing counted, nothing asked) while no account of hers is linked or none of her scripts is
   * synchronised yet: an empty catalogue there says nothing of her stock.
   */
  const stockOf = async (
    creatorId: CreatorId,
    { floor, activeDays }: { readonly floor: number; readonly activeDays: number | null },
    now: Date,
  ) => {
    // No days typed by the owner: no buyer is active (rule 8 bis), only her playable scripts are counted.
    const since = new Date(now.getTime() - (activeDays ?? 0) * 86_400_000);
    const { accounts, buyers: found } = await scriptBuyersForJob(shared.db, creatorId, since);
    const buyers = activeDays === null ? [] : found;
    const catalogues = new Map<string, AgentScriptView[]>();
    const families = new Map<string, string>();
    let synchronised = 0;
    for (const account of accounts) {
      const scripts = await module.forJobs.accountScripts(creatorId, PlatformAccountIdSchema.parse(account));
      synchronised += scripts.length;
      catalogues.set(
        account,
        scripts.flatMap((script) => agentScriptViewOf(script) ?? []),
      );
      // A version replaced at the platform leaves her catalogue: what ran of it still spends the one after it.
      for (const script of scripts) families.set(script.ref, familyOfScript(script) ?? script.ref);
    }
    if (synchronised === 0) return null;
    // Her languages, in her order (ADR 0168); none known (no active persona): her scripts in any language count.
    const active = await deps.activePersona(creatorId);
    const spoken = active === null ? [] : asPersonaV2(active.persona).sheet.identity.spoken_languages;
    const short = buyers.filter((buyer) => {
      const language = LanguageSchema.safeParse(buyer.language);
      // A buyer of no known language is counted in her first language (French without one), as the agent answers him.
      const stock = fanScriptStock(catalogues.get(buyer.platformAccountId) ?? [], {
        played: new Set(buyer.played.flatMap((ref) => [ref, families.get(ref) ?? ref])),
        language: language.success ? language.data : (spoken[0] ?? 'french'),
      });
      return stock < floor;
    }).length;
    return {
      active: buyers.length,
      short,
      playable: playableFamiliesIn([...catalogues.values()].flat(), spoken),
    };
  };
  const asked = (last: AskedScriptRow | null) =>
    last === null ? null : { ...last, structureId: ScriptStructureIdSchema.parse(last.structureId) };
  const module = createScriptsModule({
    db: shared.db,
    adminDb: shared.adminDb,
    requireRole: shared.requireRole,
    ...(deps.now === undefined ? {} : { now: deps.now }),
    cardFontsDir: deps.cardFontsDir,
    creationOpen: deps.creationOpen,
    scriptTexts: {
      personaOf: async (creatorId) => {
        const active = await deps.activePersona(creatorId);
        return active === null ? null : scriptWriterPersona(active, (deps.now ?? (() => new Date()))());
      },
      scriptStyle: async () => (await deps.persona.agencyStyle.activeUnscoped())?.scriptStyle ?? '',
      write: createGatewayTextsWriter(deps.textsVoice),
    },
    limitsOf: async (creatorId) => {
      const active = await deps.activePersona(creatorId);
      // Her strict rules, wherever the format keeps them (ADR 0079 § 4).
      return active === null ? null : asPersonaV2(active.persona).agent.rules;
    },
    lightRiseFromOf: async (creatorId) => {
      const active = await deps.activePersona(creatorId);
      return active === null
        ? null
        : (asPersonaV2(active.persona).agent.strategies.script_launch.light_rise_from_step ?? null);
    },
    stockOf,
    requests: {
      ask: (request) => deps.contentDrops.scriptRequests.ask(request),
      last: async (creatorId) => asked(await deps.contentDrops.scriptRequests.last(creatorId)),
      awaiting: (creatorId) => deps.contentDrops.scriptRequests.awaiting(creatorId),
      lastFor: async (creatorId, userId) =>
        asked(await deps.contentDrops.scriptRequests.lastFor(creatorId, userId)),
    },
    platformScripts: {
      // No session usable now, or a connector that gives no scripts: the account is skipped, as it was. A platform
      // that did not answer throws, for the job's retry: nothing is deactivated on a failed read.
      source: async (account) => {
        try {
          return await deps.connectors.platformReads.scripts(account.id);
        } catch (error) {
          if (error instanceof PlatformReadUnavailable && error.reason !== 'failed') return null;
          throw error;
        }
      },
      dayZone: salesFeedTimeZone,
      // Her runs, for the performance of her scripts (ADR 0129, sous-lot 4c): read by the team, under her RLS.
      runsSince: (creatorId, userId, since) => scriptRunsForTeam(shared.db, creatorId, userId, since),
      creation: createScriptsAtPlatform(deps.connectors),
      runGoingOn: (creatorId, scriptRef, since) => scriptRunGoingOn(shared.db, creatorId, scriptRef, since),
    },
  });
  const now = deps.now ?? (() => new Date());
  /**
   * « Envies des fans » (Charles, 04/12/2026): her paying fans' card envies, forbidden themes left out, against her
   * playable scripts on all her accounts, read with the agent's words; her persona's limits refuse an envie as they
   * refuse a stage. Read under her RLS by her owner or an active manager of her list; `null` for anyone else.
   */
  const fanWishRoutes = createFanWishRoutes(
    (creatorId, userId, at) =>
      fanWishesBoard(
        async () => {
          const setting = await deps.persona.creators.fanWishes(creatorId);
          if (setting === null) return null;
          const read = await wishFansForTeam(shared.db, creatorId, userId, at);
          if (read === null) return null;
          const catalogue: AgentScriptView[] = [];
          for (const account of read.accounts) {
            const scripts = await module.forJobs.accountScripts(
              creatorId,
              PlatformAccountIdSchema.parse(account),
            );
            catalogue.push(...scripts.flatMap((script) => agentScriptViewOf(script) ?? []));
          }
          const active = await deps.activePersona(creatorId);
          const rules = active === null ? null : asPersonaV2(active.persona).agent.rules;
          const terms = rules === null ? [] : [...rules.never_do, ...rules.never_show, ...rules.disgusts];
          return {
            setting,
            fans: read.fans.map((fan) => ({ ...fan, ...wishItemsKept(fan) })),
            scripts: playableScripts(catalogue).map((script) => ({ ...script, ref: script.scriptRef })),
            refuses: (item) => terms.some((term) => touchesTerm(item, term)),
            reading: { keyOf: wishKeyOf, meets: scriptMeetsWish },
          };
        },
        creatorId,
        at,
      ),
    shared.requireRole,
  );
  return {
    module,
    tasks: {
      'scripts.ask_scripts': defineTask(
        'scripts.ask_scripts',
        JOB_PAYLOADS['scripts.ask_scripts'],
        shared.logger,
        async (_payload, context) => {
          const run = await module.jobs.askScripts(now(), (creatorId, error) => {
            context.logger.warn({ err: error, creatorId }, 'scripts: a creator’s script could not be asked');
          });
          context.logger.info(run, 'scripts: the scripts due asked');
        },
      ),
      'scripts.import_platform_scripts': defineTask(
        'scripts.import_platform_scripts',
        JOB_PAYLOADS['scripts.import_platform_scripts'],
        shared.logger,
        async (payload, context) => {
          const run = await module.jobs.importPlatformScripts(payload, now(), (error) => {
            context.logger.warn(
              { err: error, platformAccountId: payload.platformAccountId },
              'scripts: the scripts ready to copy could not be recognised; the next import retries',
            );
          });
          context.logger.info(
            { platformAccountId: payload.platformAccountId, ...run },
            'scripts: the native scripts imported',
          );
        },
      ),
      'scripts.settle_creations': defineTask(
        'scripts.settle_creations',
        JOB_PAYLOADS['scripts.settle_creations'],
        shared.logger,
        async (_payload, context) => {
          const run = await module.jobs.settleCreations((creationId, error) => {
            context.logger.warn(
              { err: error, creationId },
              'scripts: a creation at Reveal could not be settled',
            );
          });
          if (run.tried + run.failed > 0)
            context.logger.info(run, 'scripts: the creations at Reveal looked after');
        },
      ),
    },
    routes: [module.routes, module.platformScriptRoutes, module.preparedScriptRoutes, fanWishRoutes],
  };
}
