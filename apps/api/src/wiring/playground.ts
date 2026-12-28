import { CreatorIdSchema } from '@impera/contracts';

import type { AppLlm } from '../llm';
import type { ActivePersonaSource } from '../modules/agent';
import type { ConnectorsModule } from '../modules/connectors';
import type { PersonaModule } from '../modules/persona';
import {
  createDbCalibrationStore,
  createDbDesireMarkStore,
  createDbFanSimQuota,
  createDbReplayStore,
  createDbVoiceBankStore,
  createDbVoiceExampleBank,
  startPlaygroundModule,
  type PlaygroundModule,
} from '../modules/playground';
import type { ScriptsModule } from '../modules/scripts';
import { readWorkerLateSeconds } from '../readiness';

import { createPlaygroundScripts } from './playground-scripts';
import type { Routes, Shared } from './shared';

export interface WiredPlayground {
  /** Null in the worker, or when its persona cannot be read: the API starts without the playground and says why. */
  readonly module: PlaygroundModule | null;
  readonly routes: readonly Routes[];
}

export async function wirePlayground(
  shared: Shared,
  deps: {
    readonly llm: AppLlm;
    readonly persona: PersonaModule;
    readonly activePersona: ActivePersonaSource;
    readonly personaVersion: PersonaModule['versions']['version'];
    /** Her bio as the poll last read it (ADR 0154 § 7): her version played reads it as her real fans' drafts do. */
    readonly connectors: ConnectorsModule;
    /** Her native scripts: one of her versions played sells from them, as production would (ADR 0103 § 15). */
    readonly scripts: ScriptsModule;
    /** The persona file and the training folder, from the repository root (`composition-root.ts`). */
    readonly personaPath: string;
    readonly trainingDir: string;
    /** The worker serves no HTTP, so it starts no playground (its sessions live in the API's memory). */
    readonly enabled: boolean;
  },
): Promise<WiredPlayground> {
  const { logger, requireRole } = shared;
  const module = !deps.enabled
    ? null
    : await startPlaygroundModule({
        ...deps.llm.deps,
        gateway: deps.llm.gateway,
        // The ratings belong to the only creator there is; with several, the screen will have to choose.
        creatorId: async () => {
          const creators = await deps.persona.creators.list('all');
          return creators.length === 1 ? (creators[0]?.id ?? null) : null;
        },
        personaPath: deps.personaPath,
        trainingDir: deps.trainingDir,
        activePersona: deps.activePersona,
        personaVersion: deps.personaVersion,
        profileBioOf: (creatorId) => deps.connectors.profileBioOf(CreatorIdSchema.parse(creatorId)),
        desireMarks: createDbDesireMarkStore(shared.db),
        herScripts: createPlaygroundScripts(deps.scripts.reads),
        // Her bank, read as her drafts read it (ADR 0102 § 2).
        voiceExamplesOf: createDbVoiceExampleBank(shared.db),
        // The agency's base style, as her drafts read it (ADR 0173, audit du 27/11).
        baseStyleOf: () => deps.persona.agencyStyle.activeUnscoped(),
        bank: createDbVoiceBankStore(shared.db),
        replays: createDbReplayStore(shared.db),
        // Her natural form, to compare before her real fans (Charles 10/12/2026).
        naturalForm: shared.config.NATURAL_FORM === 'on',
        voiceLeads: shared.config.VOICE_LEADS === 'on',
        plainTalk: shared.config.PLAIN_TALK_PROMPT === 'on',
        // The age doubt as her real drafts read it (Charles 10/12/2026): fan-sim and the evals test the same levels.
        ageTwoLevels: shared.config.AGE_TWO_LEVELS === 'on',
        guardConfirm: shared.config.GUARD_CONFIRM === 'on',
        // The simulated fans on the server (ADR 0172, avenant du 10/12/2026): Charles's settings, the real fans first.
        fanSim: {
          reserveDailySlot: createDbFanSimQuota(shared.db),
          settings: () => ({
            reserveEur: shared.config.FAN_SIM_RESERVE_EUR ?? null,
            perDay: shared.config.FAN_SIM_PER_DAY ?? null,
          }),
          workerLateSeconds: () => readWorkerLateSeconds(shared.adminDb),
          // Its name only: a schema's or a model's error may quote the texts of the run (Sécurité, 10/12, point 4).
          onError: (error) => {
            logger.error(
              { errorName: error instanceof Error ? error.name : typeof error },
              'simulated fan operation failed',
            );
          },
        },
        // Her ratings live in the database with its backups (AGE-06); the old JSON lines are imported once, then renamed.
        ratings: createDbCalibrationStore(shared.db, async () =>
          (await deps.persona.creators.list('all')).map((creator) => creator.id),
        ),
        onImport: (result) => {
          if (result.read > 0)
            logger.info({ ratings: result }, 'playground ratings imported from the JSON lines');
        },
      }).catch((error: unknown) => {
        logger.warn({ err: error }, 'playground not started: persona unreadable');
        return null;
      });
  return {
    module,
    routes: module === null ? [] : [module.routes({ guard: requireRole('owner', 'operator') })],
  };
}
