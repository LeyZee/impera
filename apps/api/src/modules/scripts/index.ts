/** Public entry point of the `scripts` module (SC-01, ADR 0056). Other modules import this file only. */
import type {
  CreatorId,
  JobPayload,
  Platform,
  PlatformAccountId,
  ScriptStructureVersion,
  ScriptVariantLetter,
  ShotMoment,
} from '@impera/contracts';
import type { Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { askScripts, type AskScriptsRun } from './application/ask-scripts';
import { settleCreations, type SettleRun } from './application/creations';
export { fanWishesBoard } from './application/fan-wishes';
export { createFanWishRoutes } from './infra/http/fan-wish-routes';
import { importPlatformScripts, type ImportPlatformScriptsRun } from './application/import-platform-scripts';
import {
  creatorPlatformScripts,
  accountPlatformScriptsForJob,
  discountedPlatformScripts,
  platformScriptForJob,
  type PlatformScriptsReader,
  type PlatformScriptView,
} from './application/platform-script-reads';
import { creatorQueue, queuedDigest, type QueuedDigest, type ScriptsReader } from './application/reads';
import { creatorScriptPerformance } from './application/script-performance';
import { cardContent, cardSvg } from './domain/cards';
import type {
  DiscountedPlatformScript,
  LightRiseFromOf,
  LimitsOf,
  ScriptTextsPersonaOf,
  ScriptTextsWriter,
  StockOf,
  PlatformScriptSource,
  RasterizeCard,
  RunGoingOn,
  RunsSince,
  ScriptsAtPlatform,
  ScriptRequests,
  ScriptStructureStore,
} from './domain/ports';
import { createCardRasterizer } from './infra/card-rasterizer';
import { createDrizzleScriptBranchStore } from './infra/db/branch-store';
import { createDrizzleCadenceStore } from './infra/db/cadence-store';
import { createDrizzleCreationStore, createDrizzleCreationTries } from './infra/db/creation-store';
import { createDrizzleScriptIdentityReviewStore } from './infra/db/identity-store';
import { createImportQueue } from './infra/db/import-queue';
import {
  createDrizzlePlatformScriptImportStore,
  createDrizzlePlatformScriptReadStore,
} from './infra/db/platform-script-store';
import { createDrizzlePreparedScriptStore } from './infra/db/prepared-store';
import { createDrizzlePreparedRecognitionStore } from './infra/db/recognition-store';
import { createDrizzleScriptStructureStore } from './infra/db/structure-store';
import { createFrozenVersionReader, createRequestFreezer } from './infra/db/version-reader';
import { createPlatformScriptRoutes } from './infra/http/platform-script-routes';
import { createPreparedScriptRoutes } from './infra/http/prepared-routes';
import { createScriptRoutes, type RequireRole } from './infra/http/routes';

/** Her scripts' cadence in the caller's transaction (recette L08-B03): what her week (`creator-week`) reads. */
export { scriptCadenceDaysUnscoped } from './infra/db/cadence-store';

export interface ScriptsModule {
  readonly name: 'scripts';
  /** The agency's structures and each creator's queue; `freeze` is what a request (SC-02) will call. */
  readonly structures: ScriptStructureStore;
  /** A frozen version by its id, whoever reads it (SC-02 lot b): what her script drop shoots. `null` when not frozen. */
  frozenVersion(versionId: string): Promise<ScriptStructureVersion | null>;
  /**
   * A card of a frozen version, as the SVG her script shows (SC-02 lot b2): the same drawing as the library's, never
   * rasterised. `null` for a version not frozen, or a segment or series it does not have. `moment`, the one her request
   * fixed, is what the card says; `null` keeps the structure's.
   */
  frozenCard(
    versionId: string,
    segmentKey: string,
    variant: ScriptVariantLetter | null,
    moment: ShotMoment | null,
  ): Promise<string | null>;
  /**
   * A card of a frozen version as the folder's PNG (SC-03, ADR 0056 § 3): the `folder` format, rasterised, which goes
   * at `00` of its series in the script's folder. `null` like `frozenCard`.
   */
  frozenFolderCard(
    versionId: string,
    segmentKey: string,
    variant: ScriptVariantLetter | null,
    moment: ShotMoment | null,
  ): Promise<Uint8Array | null>;
  /** The latest version frozen for a script asked by hand (SC-02 lot b), by an owner or a manager; `null` when archived. */
  freezeForRequest(structureId: string, userId: string): Promise<string | null>;
  /**
   * The agency's reads of a creator's scripts, bounded by her id, who reads checked in `application/` (ADR 0026 § 1):
   * what the MCP server lists (ADR 0105 § 4, `scripts_list`). Her queue in order, names and sizes, never a step's text;
   * `null` for a creator who does not exist or a reader who may not read her queue.
   */
  readonly reads: {
    queue(creatorId: CreatorId, reader: ScriptsReader): Promise<readonly QueuedDigest[] | null>;
    /**
     * Her native scripts imported from the platform (ADR 0099 § 1 time 2), with their price warnings and what keeps each
     * from being offered; the owner and her active managers only. `null` for a reader who may not read her.
     */
    platformScripts(
      creatorId: CreatorId,
      reader: PlatformScriptsReader,
    ): Promise<readonly PlatformScriptView[] | null>;
    /**
     * Her active native scripts with a « Tarif réduit » on a step (recette 16/11, bloquer et alerter), the longest
     * waiting first, with how many steps and since which import: what « À traiter » warns of, in amber, until the
     * agency takes the discount off in Reveal. Light (no text, no media), the same rights as `platformScripts`.
     */
    discountedScripts(
      creatorId: CreatorId,
      reader: PlatformScriptsReader,
    ): Promise<readonly DiscountedPlatformScript[] | null>;
  };
  /**
   * Reads out of any person, as the service role: for a job only (ADR 0026 § 1). Never called with an id a request
   * gave, nor from a route: a person reads through `reads`.
   */
  readonly forJobs: {
    /**
     * One native script of hers, by an id the base gave the job: what a job of the agent reads before sending its step
     * (ADR 0111, the reward). `null` when it is not hers.
     */
    platformScript(creatorId: CreatorId, scriptId: string): Promise<PlatformScriptView | null>;
    /**
     * Her native scripts on one account, by the ids of the conversation the agent answers: what it decides a script on
     * for that fan (ADR 0098), the proposable ones and the others (their steps tell what he already received). Each
     * carries `ours`, the script of ours it is the recognised copy of (ADR 0161 § 5): only those may be offered.
     */
    accountScripts(
      creatorId: CreatorId,
      platformAccountId: PlatformAccountId,
    ): Promise<readonly PlatformScriptView[]>;
  };
  /** Mounted under `/v1` by the server: `/script-structures` (and their cards), each creator's `/script-queue` and `/script-cadence`. */
  readonly routes: FastifyPluginAsyncZod;
  /**
   * Mounted under `/v1` too: each creator's `/platform-scripts` (ADR 0099 § 1 time 2), and the validation or the hand
   * correction of a script's identity (SC-04 lot c8).
   */
  readonly platformScriptRoutes: FastifyPluginAsyncZod;
  /** Her scripts in preparation (ADR 0112 §§ 20-22): written in Impera, created in Reveal (ADR 0161 § 13) or copied. */
  readonly preparedScriptRoutes: FastifyPluginAsyncZod;
  /**
   * Queues the import of one account's native scripts, on the account's queue after its vault sync: what the owner's
   * « Synchroniser » asks too (`connectors.onVaultSyncAsked`, wired by the composition root). No cron.
   */
  askImport(request: JobPayload<'scripts.import_platform_scripts'>): Promise<void>;
  readonly jobs: {
    /**
     * `scripts.ask_scripts`, each hour (SC-02): the scripts due asked of each creator. Counts only; `onFailure` hears
     * each creator whose run failed, with its cause, for the log.
     */
    askScripts(now: Date, onFailure?: (creatorId: CreatorId, error: unknown) => void): Promise<AskScriptsRun>;
    /**
     * `scripts.import_platform_scripts` (ADR 0099 § 1 time 2): one account's native scripts mirrored from the
     * platform, asked with each vault sync (`askImport`). Counts only; a failed read throws, for the job's retry.
     * `onRecognitionFailed` hears a recognition that failed after the import was written, for the log.
     */
    importPlatformScripts(
      request: {
        readonly creatorId: CreatorId;
        readonly platformAccountId: PlatformAccountId;
        readonly correlationId: string;
      },
      now: Date,
      onRecognitionFailed?: (error: unknown) => void,
    ): Promise<ImportPlatformScriptsRun>;
    /**
     * `scripts.settle_creations` (ADR 0161 § 13): the creations at the platform left without an answer looked for, then
     * asked again when they are not there, and the scripts taken back deleted there once no fan is in them. Counts only.
     */
    settleCreations(onFailure?: (creationId: string, error: unknown) => void): Promise<SettleRun>;
  };
}

/** What the import of the native scripts reads, wired by the composition root. */
interface PlatformScriptPorts {
  /** `connectors`: the scripts the platform lists for an account; `null` when its connector reads none now. */
  readonly source: PlatformScriptSource;
  /** `connectors`: the zone of a platform's days, for the totals of its steps (ADR 0129 § 12); `null` for none. */
  readonly dayZone: (platform: Platform) => string | null;
  /** `conversations`: her runs started from a date, read by the team (ADR 0129, sous-lot 4c). */
  readonly runsSince: RunsSince;
  /** `connectors`: our scripts created there with the agency's key (ADR 0161 § 13). */
  readonly creation: ScriptsAtPlatform;
  /** `conversations`: whether a fan is in the middle of a script about to be taken away. */
  readonly runGoingOn: RunGoingOn;
}

/** Until the connectors' read is wired: no account reads any script, and no run is counted. */
const NO_PLATFORM_SCRIPTS: PlatformScriptPorts = {
  source: () => Promise.resolve(null),
  dayZone: () => null,
  runsSince: () => Promise.resolve([]),
  creation: {
    create: () => Promise.resolve({ kind: 'held', problem: 'unauthorized' }),
    find: () => Promise.resolve({ kind: 'held', problem: 'unauthorized' }),
    remove: () => Promise.resolve({ kind: 'held', problem: 'unauthorized' }),
    linked: () => Promise.resolve(false),
  },
  runGoingOn: () => Promise.resolve(true),
};

export interface ScriptsDeps {
  /** Application role: the library under the team's policies, the queue under her RLS too. */
  readonly db: Database;
  /** Owner role: the cadence's hourly job. */
  readonly adminDb: Database;
  /** The scripts asked of her (`content-drops`, wired by the composition root). */
  readonly requests: ScriptRequests;
  readonly requireRole: RequireRole;
  /** Her persona's limits (`persona`, wired by the composition root): what a stage may not touch. */
  readonly limitsOf: LimitsOf;
  /** Her staircase's light rise (`persona`, wired by the composition root); absent, the « ×2 » warning holds everywhere. */
  readonly lightRiseFromOf?: LightRiseFromOf;
  /** Her stock of scripts (ADR 0128 § C, wired by the composition root); absent, the cadence keeps its calendar only. */
  readonly stockOf?: StockOf;
  /** The folder of the card fonts (`infra/fonts`, copied beside `dist` in the image). */
  readonly cardFontsDir: string;
  /** Tests only: another rasteriser than ffmpeg's. */
  readonly rasterizeCard?: RasterizeCard;
  /**
   * « Écrire les textes » (ADR 0100, wired by the composition root): her voice from her active persona, the agency's
   * way of writing a script, and the gateway's voice. Absent, Lyah writes nothing (« indisponible »).
   */
  readonly scriptTexts?: {
    readonly personaOf: ScriptTextsPersonaOf;
    readonly scriptStyle: () => Promise<string>;
    readonly write: ScriptTextsWriter;
  };
  /** The platform's scripts; absent, the import reads nothing (see `NO_PLATFORM_SCRIPTS`). */
  readonly platformScripts?: PlatformScriptPorts;
  /** `REVEAL_SCRIPT_CREATION`: whether scripts may be created and taken away at the platform; absent, never. */
  readonly creationOpen?: boolean;
  /** Tests only: another clock than the server's, for the creations at the platform. */
  readonly now?: () => Date;
}

/** Without a writer wired: no persona, so the editor says Lyah cannot write yet, and nothing is called. */
const NO_SCRIPT_TEXTS: NonNullable<ScriptsDeps['scriptTexts']> = {
  personaOf: () => Promise.resolve(null),
  scriptStyle: () => Promise.resolve(''),
  write: () => Promise.resolve('failed'),
};

export function createScriptsModule(deps: ScriptsDeps): ScriptsModule {
  const structures = createDrizzleScriptStructureStore(deps.db);
  const cadences = createDrizzleCadenceStore(deps.db, deps.adminDb);
  const frozenVersion = createFrozenVersionReader(deps.adminDb);
  const rasterize = deps.rasterizeCard ?? createCardRasterizer(deps.cardFontsDir);
  const platform = deps.platformScripts ?? NO_PLATFORM_SCRIPTS;
  const lightRiseFromOf: LightRiseFromOf = deps.lightRiseFromOf ?? (() => Promise.resolve(null));
  const platformReads = {
    store: createDrizzlePlatformScriptReadStore(deps.db, deps.adminDb),
    lightRiseFromOf,
  };
  const creationTries = {
    tries: createDrizzleCreationTries(deps.adminDb),
    platform: platform.creation,
    runGoingOn: platform.runGoingOn,
    open: deps.creationOpen ?? false,
    now: deps.now ?? (() => new Date()),
  };
  const platformImports = createDrizzlePlatformScriptImportStore(deps.adminDb);
  return {
    name: 'scripts',
    structures,
    frozenVersion,
    frozenCard: async (versionId, segmentKey, variant, moment) => {
      const version = await frozenVersion(versionId);
      if (version === null) return null;
      const content = cardContent(version, segmentKey, variant === null ? { moment } : { variant, moment });
      return content === null ? null : cardSvg(content, 'card');
    },
    frozenFolderCard: async (versionId, segmentKey, variant, moment) => {
      const version = await frozenVersion(versionId);
      if (version === null) return null;
      const content = cardContent(version, segmentKey, variant === null ? { moment } : { variant, moment });
      return content === null ? null : rasterize(cardSvg(content, 'folder'));
    },
    freezeForRequest: createRequestFreezer(deps.adminDb),
    askImport: createImportQueue(deps.adminDb),
    reads: {
      queue: async (creatorId, reader) =>
        (await creatorQueue(structures, reader, creatorId))?.map(queuedDigest) ?? null,
      platformScripts: (creatorId, reader) => creatorPlatformScripts(platformReads, reader, creatorId),
      discountedScripts: (creatorId, reader) => discountedPlatformScripts(platformReads, reader, creatorId),
    },
    forJobs: {
      platformScript: (creatorId, scriptId) => platformScriptForJob(platformReads, creatorId, scriptId),
      accountScripts: (creatorId, platformAccountId) =>
        accountPlatformScriptsForJob(platformReads, creatorId, platformAccountId),
    },
    routes: createScriptRoutes(structures, deps.limitsOf, deps.requireRole, rasterize, {
      store: cadences,
      requests: deps.requests,
    }),
    platformScriptRoutes: createPlatformScriptRoutes(
      platformReads.store,
      createDrizzleScriptIdentityReviewStore(deps.db),
      createDrizzleScriptBranchStore(deps.db),
      deps.requireRole,
      (creatorId, reader, days) =>
        creatorScriptPerformance(
          { store: platformReads.store, dayZone: platform.dayZone, runsSince: platform.runsSince },
          reader,
          creatorId,
          days,
          new Date(),
        ),
    ),
    preparedScriptRoutes: createPreparedScriptRoutes(
      {
        store: createDrizzlePreparedScriptStore(deps.db),
        limitsOf: deps.limitsOf,
        lightRiseFromOf,
        creations: createDrizzleCreationStore(deps.db),
        ...creationTries,
      },
      deps.requireRole,
      deps.scriptTexts ?? NO_SCRIPT_TEXTS,
    ),
    jobs: {
      askScripts: (now, onFailure) =>
        askScripts(
          {
            cadences,
            requests: deps.requests,
            limitsOf: deps.limitsOf,
            ...(deps.stockOf === undefined ? {} : { stockOf: deps.stockOf }),
            ...(onFailure === undefined ? {} : { onFailure }),
          },
          now,
        ),
      importPlatformScripts: (request, now, onRecognitionFailed) =>
        importPlatformScripts(
          {
            store: platformImports,
            source: platform.source,
            createdScripts: (accountId) => creationTries.tries.ofAccount(accountId),
            dayZone: platform.dayZone,
            recognition: createDrizzlePreparedRecognitionStore(deps.adminDb),
            ...(onRecognitionFailed === undefined ? {} : { onRecognitionFailed }),
          },
          request,
          now,
        ),
      settleCreations: (onFailure) => settleCreations(creationTries, onFailure),
    },
  };
}

export { createGatewayTextsWriter } from './infra/gateway-texts-writer';
export { writeBranchTexts } from './application/branch-texts';
export type { ScriptsAtPlatform } from './domain/ports';
