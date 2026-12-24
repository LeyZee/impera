import { CreatorIdSchema, type CreatorId, type StoredPersona } from '@impera/contracts';

import { sampleReplyFaults } from '../modules/agent';
import type { CreatorLimitsModule } from '../modules/creator-limits';
import { createPersonaModule, withStopped, type PersonaModule } from '../modules/persona';

import type { Routes, Shared } from './shared';

export interface WiredPersona {
  readonly module: PersonaModule;
  /**
   * Her active persona version, the one the owner activates in Créatrices › Persona: the agent writes with it, and
   * « Tester » an alert reads her phrase with it (ADR 0010, 0022; recette G4, M13). Read at each call, under RLS, with
   * what she said she no longer does added to what she never does (Charles 24/12/2026): a read that fails throws, so
   * nobody writes in her name without her limits.
   */
  readonly activePersona: (creatorId: string) => ReturnType<PersonaModule['versions']['active']>;
  /** One of her versions, active or not, with the same limits: what the trainer talks to is what fans would get. */
  readonly personaVersion: PersonaModule['versions']['version'];
  /** The ids of every creator not archived (ADR 0071 § 2), read as the system: the owner's « À traiter ». */
  readonly allCreatorIds: () => Promise<readonly CreatorId[]>;
  readonly routes: readonly Routes[];
}

export function wirePersona(
  shared: Shared,
  deps: { readonly creatorLimits: CreatorLimitsModule },
): WiredPersona {
  const module = createPersonaModule({
    db: shared.db,
    adminDb: shared.adminDb,
    requireRole: shared.requireRole,
    recentLogin: shared.recentLogin,
    // An example the voice imitates never teaches what a hard guard blocks (P5-01).
    sampleReplyFaults,
  });
  const limited = async <V extends { readonly persona: StoredPersona }>(
    creatorId: CreatorId,
    version: V | null,
  ): Promise<V | null> => {
    if (version === null) return null;
    const stops = await deps.creatorLimits.reads.creatorNoLongerDoes(creatorId);
    return {
      ...version,
      persona: withStopped(
        version.persona,
        stops.map((stop) => stop.what),
      ),
    };
  };
  return {
    module,
    activePersona: async (id) => {
      const creatorId = CreatorIdSchema.parse(id);
      return limited(creatorId, await module.versions.active(creatorId));
    },
    personaVersion: async (creatorId, versionId) =>
      limited(creatorId, await module.versions.version(creatorId, versionId)),
    allCreatorIds: async () => (await module.creators.unarchived('all')).map((creator) => creator.id),
    routes: [module.routes],
  };
}
