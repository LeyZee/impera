import { JOB_PAYLOADS } from '@impera/contracts';

import { defineTask } from '../jobs';
import { createFansModule, type FansModule } from '../modules/fans';

import type { Routes, Shared, TasksNamed } from './shared';

type KycSlotsOf = NonNullable<Parameters<FansModule['routes']>[1]>;
type FanAccess = NonNullable<Parameters<FansModule['routes']>[2]>;
type UsdRateMicrosOf = NonNullable<Parameters<FansModule['routes']>[3]>;
type PersonaLanguagesOf = NonNullable<Parameters<FansModule['routes']>[4]>;
type AllCreatorIds = NonNullable<Parameters<FansModule['routes']>[5]>;

export interface WiredFans {
  readonly module: FansModule;
  /** `fans.read_card` is the conversations' file's: his messages are read where they are kept (ADR 0085 § 7). */
  readonly tasks: TasksNamed<'fans.purge_facts'>;
  /**
   * Her canvas lines come from the agent, and who holds a fan's conversation and the trace of a chatter's reading from
   * `conversations`, and pay's dollar rate for the list of fans (ADR 0124) from `payroll`, her persona's languages (ADR 0168) from the agent, all wired after: the routes
   * are built once they exist.
   */
  routes(
    kycSlotsOf: KycSlotsOf,
    fanAccess: FanAccess,
    usdRateMicrosOf: UsdRateMicrosOf,
    personaLanguagesOf: PersonaLanguagesOf,
    allCreatorIds: AllCreatorIds,
  ): Routes;
}

export function wireFans(shared: Shared): WiredFans {
  const { db, adminDb, logger, requireRole } = shared;
  const module = createFansModule({ db, adminDb });
  return {
    module,
    tasks: {
      'fans.purge_facts': defineTask(
        'fans.purge_facts',
        JOB_PAYLOADS['fans.purge_facts'],
        logger,
        async (_payload, context) => {
          context.logger.info(
            { removed: await module.jobs.purgeFacts() },
            'fans: facts past retention dropped',
          );
        },
      ),
    },
    routes: (kycSlotsOf, fanAccess, usdRateMicrosOf, personaLanguagesOf, allCreatorIds) =>
      module.routes(requireRole, kycSlotsOf, fanAccess, usdRateMicrosOf, personaLanguagesOf, allCreatorIds),
  };
}
