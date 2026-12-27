import { findCreatedScripts, type ConnectorsModule, type SalesFeedFailure } from '../modules/connectors';
import type { ScriptsAtPlatform } from '../modules/scripts';

type Held = Extract<Awaited<ReturnType<ScriptsAtPlatform['remove']>>, { kind: 'held' }>;

/** What a failed call means for a creation: a person changes the key, or the platform comes back by itself. */
function heldBy(failure: SalesFeedFailure): Held {
  return { kind: 'held', problem: failure.kind === 'refused' ? failure.errorKind : 'unreachable' };
}

/**
 * Our scripts created at the platform with the agency's key (ADR 0161 § 13), as the `scripts` module asks for them: the
 * `connectors` hold the key, read again at each call so that a new one is used at once.
 */
export function createScriptsAtPlatform(
  connectors: Pick<ConnectorsModule, 'scriptsWriterOf'>,
): ScriptsAtPlatform {
  return {
    linked: async (accountId) => (await connectors.scriptsWriterOf(accountId)).kind !== 'not_linked',

    async create(accountId, drafts) {
      const at = await connectors.scriptsWriterOf(accountId);
      if (at.kind !== 'ready') return { kind: 'held', problem: 'unauthorized' };
      const answer = await at.writer.create(at.platformModelId, drafts);
      switch (answer.kind) {
        case 'too_many':
          return { kind: 'refused', index: null, code: 'too_many' };
        case 'failed':
          // A refusal nobody can read is one all the same: asking again would not change it.
          return answer.failure.kind === 'unexpected_answer'
            ? { kind: 'refused', index: null, code: 'unknown' }
            : heldBy(answer.failure);
        case 'created':
        case 'refused':
        case 'unknown':
          return answer;
      }
    },

    async find(accountId, names, asked) {
      const at = await connectors.scriptsWriterOf(accountId);
      if (at.kind !== 'ready') return { kind: 'held', problem: 'unauthorized' };
      const listed = await at.writer.list(at.platformModelId);
      return listed.ok ? findCreatedScripts(names, listed.value, asked) : heldBy(listed.failure);
    },

    async remove(accountId, ref) {
      const at = await connectors.scriptsWriterOf(accountId);
      if (at.kind !== 'ready') return { kind: 'held', problem: 'unauthorized' };
      const removed = await at.writer.remove(at.platformModelId, ref);
      return removed.ok ? { kind: 'removed' } : heldBy(removed.failure);
    },
  };
}
