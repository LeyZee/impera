import type { AgeClearedHolds, Clock, JobLogger, UnitOfWork } from '../../domain/ports';
import { AGE_CLEARED_RELEASE_REASON, ageMuted } from '../../domain/rules';
import { nextState } from '../../domain/state-machine';
import { appendEvent } from '../journal';

/** Conversations handed back per run: a confirmed age is rare, the next minute takes any rest. */
const RELEASE_BATCH = 100;

export interface ReleaseAgeClearedDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly holds: AgeClearedHolds;
}

/**
 * `conversation.release_age_cleared`, each minute (ADR 0178 § 3, recette L02-21): a « Fausse alerte » or an accepted
 * lift confirms his age, and the screen promises « La sourdine tombe, Lyah et les ventes reprennent ». The handoff for
 * his age that still holds his conversation is then handed back by the system, as a « Rendre la main » without a note.
 * Each conversation is its own transaction under its lock, where his limits and who holds it are read again: a doubt
 * raised meanwhile (`ageMuted`), « Bloquer et signaler » decided, or a person who took him since, and nothing is
 * written. A second run writes nothing.
 */
export function createReleaseAgeClearedJob({ uow, clock, holds }: ReleaseAgeClearedDeps) {
  return async (logger: JobLogger): Promise<void> => {
    let released = 0;
    for (const hold of await holds.list(RELEASE_BATCH)) {
      try {
        const done = await uow.inTenant(hold.creatorId, async (tx) => {
          const conversation = await tx.conversations.lock(hold.conversationId);
          if (conversation === null || !(await tx.conversations.isHeldForAge(conversation.id))) return false;
          const flags = await tx.gate.fanFlags(conversation);
          if (ageMuted(flags) || flags?.ageConfirmedAt === undefined) return false;
          if (nextState(conversation.state, 'release') === null) return false;
          await appendEvent(
            tx,
            conversation,
            {
              type: 'takeover_ended',
              payload: { conversationId: conversation.id, reason: AGE_CLEARED_RELEASE_REASON },
            },
            { actor: 'system', correlationId: `release_age_cleared:${conversation.id}`, at: clock.now() },
          );
          return true;
        });
        if (done) released += 1;
      } catch (error) {
        // One conversation that fails never holds the others back; the next minute takes it again.
        logger.warn(
          { conversationId: hold.conversationId, err: error },
          'conversation.release_age_cleared: a conversation failed',
        );
      }
    }
    if (released > 0) logger.info({ released }, 'conversation.release_age_cleared: handed back');
  };
}
