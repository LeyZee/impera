import { ourScriptRef, type CreatorId, type PreparedScriptId } from '@impera/contracts';

import {
  creationViewOf,
  mayAskCreation,
  nextRemovalMs,
  nextTryMs,
  RETIRE_MARGIN_MS,
  RETIRE_WAIT_MS,
  RUN_QUIET_MS,
  SETTLE_MARGIN_MS,
} from '../domain/creations';
import { platformDraftsOf } from '../domain/platform-drafts';
import type {
  ClaimedCreation,
  CreationStore,
  CreationTries,
  RunGoingOn,
  ScriptsAtPlatform,
} from '../domain/ports';
import { preparedScriptGaps } from '../domain/prepared-scripts';

import { changePreparedState, type ChangePreparedOutcome, type PreparedDeps } from './prepared-scripts';

/**
 * « Créer dans Reveal » (ADR 0161 § 13): a script in preparation created at the platform with the agency's key, by a
 * person's click, without ever being created twice; activated, replaced and taken back by a person too. Nothing here
 * sends a message.
 */
export interface CreationDeps extends PreparedDeps {
  readonly creations: CreationStore;
  readonly tries: CreationTries;
  readonly platform: ScriptsAtPlatform;
  readonly runGoingOn: RunGoingOn;
  /**
   * Whether Impera may write at the platform (`REVEAL_SCRIPT_CREATION`). Closed, no gesture asks for a creation, an
   * activation nor a removal, and the job makes no call: what was asked waits.
   */
  readonly open: boolean;
  readonly now: () => Date;
}

type TryDeps = Pick<CreationDeps, 'tries' | 'platform' | 'runGoingOn' | 'open' | 'now'>;

/** A try holds its creation this long at most: past it, the job takes it over. */
const LEASE_MS = 5 * 60_000;
const later = (now: Date, ms: number) => new Date(now.getTime() + ms);

type CreationOutcome =
  'done' | 'closed_at_platform' | 'conflict' | 'not_linked' | Exclude<ChangePreparedOutcome, 'updated'>;

/**
 * Asked by a person on the revision he saw, then tried at once: his answer says what the platform said. A script put
 * back to editing after its creation is made ready first, under the same check of what is missing.
 */
export async function askCreation(
  deps: CreationDeps,
  userId: string,
  creatorId: CreatorId,
  id: PreparedScriptId,
  basedOnRevision: number,
): Promise<CreationOutcome> {
  const current = await deps.store.one(creatorId, id, userId);
  if (current === null) return 'not_found';
  if (!deps.open) return 'closed_at_platform';
  if (current.state === 'matched') return 'closed';
  if (current.revision !== basedOnRevision) return 'stale';
  const view = creationViewOf(current, current.creations);
  if (!mayAskCreation(view)) return 'conflict';
  // Read again whatever its state: a media gone since « prêt » would only be refused by the platform.
  const limits = await deps.limitsOf(creatorId);
  if (preparedScriptGaps(current.content, current.vault, limits).length > 0) return 'gaps';
  if (!(await deps.platform.linked(current.platformAccountId))) return 'not_linked';
  let revision = basedOnRevision;
  if (current.state === 'editing') {
    const ready = await changePreparedState(deps, userId, creatorId, id, basedOnRevision, 'ready');
    if (ready !== 'updated') return ready;
    revision += 1;
  }
  const asked = await deps.creations.ask(creatorId, id, revision, userId, deps.now());
  if (asked.kind === 'busy') return 'conflict';
  if (asked.kind !== 'asked') return asked.kind;
  await settleCreation(deps, asked.id);
  return 'done';
}

/** The other gestures; a retry is tried at once, as the creation was. */
export async function moveCreation(
  deps: CreationDeps,
  userId: string,
  creatorId: CreatorId,
  id: PreparedScriptId,
  to: 'activate' | 'retire' | 'stop' | 'retry',
): Promise<CreationOutcome> {
  const current = await deps.store.one(creatorId, id, userId);
  if (current === null) return 'not_found';
  // « Je l'ai recopié » writes nothing there: it stays, so that nobody waits for a creation that will not come.
  if (!deps.open && to !== 'stop') return 'closed_at_platform';
  const view = creationViewOf(current, current.creations);
  // What Lyah would play must be what the screen shows.
  if (to === 'activate' && view?.state === 'created' && (view.changed || view.missing)) return 'conflict';
  const moved = await deps.creations.move(creatorId, id, to, userId, deps.now());
  if (moved === null) return 'conflict';
  if (to === 'retry') await settleCreation(deps, moved);
  return 'done';
}

/** « Annuler ma modification »: the script says again what the platform holds. */
export async function undoChange(
  deps: CreationDeps,
  userId: string,
  creatorId: CreatorId,
  id: PreparedScriptId,
  basedOnRevision: number,
): Promise<CreationOutcome> {
  const current = await deps.store.one(creatorId, id, userId);
  if (current === null) return 'not_found';
  const created = current.creations.find((one) => one.status === 'created');
  if (created === undefined) return 'conflict';
  const outcome = await deps.store.update(
    creatorId,
    id,
    { basedOnRevision, content: created.content, state: 'editing' },
    userId,
  );
  if (outcome !== 'updated') return outcome;
  // Ready again when nothing is missing since; a media gone leaves it a draft that says so.
  const ready = await changePreparedState(deps, userId, creatorId, id, basedOnRevision + 1, 'ready');
  return ready === 'updated' || ready === 'gaps' ? 'done' : ready;
}

/**
 * One try of a creation. What may already exist there is looked for before anything is asked again, and asked again
 * only once the platform's list had the time to show it (`SETTLE_MARGIN_MS`): the same script is never created twice.
 */
async function settleCreation(deps: TryDeps, id: string): Promise<ClaimedCreation['status'] | null> {
  const claimed = await deps.tries.claim(id, deps.now(), later(deps.now(), LEASE_MS));
  if (claimed === null) return null;
  if (claimed.status === 'retiring') await release(deps, claimed);
  else await settleAsked(deps, claimed);
  return claimed.status;
}

async function settleAsked(deps: TryDeps, claimed: ClaimedCreation): Promise<void> {
  const { tries, platform } = deps;
  const drafts = platformDraftsOf(claimed.content);
  if (claimed.sentAt !== null) {
    const found = await platform.find(
      claimed.platformAccountId,
      drafts.map((draft) => draft.name),
      { at: claimed.sentAt, knownRefs: await tries.knownRefs(claimed.platformAccountId) },
    );
    const now = deps.now();
    const hold = (problem: Parameters<CreationTries['hold']>[1]) =>
      tries.hold(claimed, problem, { now, next: later(now, nextTryMs(problem)), exists: 'maybe' });
    if (found.kind === 'found') return tries.created(claimed, found.refs, now);
    if (found.kind === 'held') return hold(found.problem);
    if (found.kind === 'unclear') return hold('unclear');
    if (now.getTime() - claimed.sentAt.getTime() < SETTLE_MARGIN_MS) return hold('unconfirmed');
  }
  if (!(await tries.sending(claimed, deps.now()))) return;
  const answer = await platform.create(claimed.platformAccountId, drafts);
  const now = deps.now();
  switch (answer.kind) {
    case 'created':
      return tries.created(claimed, answer.refs, now);
    case 'refused':
      return tries.refuse(
        claimed,
        answer.index === null ? null : (drafts[answer.index]?.step ?? null),
        answer.code,
        now,
      );
    case 'held':
      // The key is a person's to change; the platform comes back by itself.
      return answer.problem === 'unreachable'
        ? tries.hold(claimed, 'unreachable', {
            now,
            next: later(now, nextTryMs('unreachable')),
            exists: 'no',
          })
        : tries.block(claimed, answer.problem, now);
    case 'unknown':
      return tries.hold(claimed, 'unconfirmed', {
        now,
        next: later(now, nextTryMs('unconfirmed')),
        exists: 'maybe',
      });
  }
}

/** Taken away from the platform once no fan is in the middle of it. */
async function release(deps: TryDeps, claimed: ClaimedCreation): Promise<void> {
  const now = deps.now();
  const { retiredAt } = claimed;
  if (retiredAt !== null && now.getTime() - retiredAt.getTime() < RETIRE_MARGIN_MS)
    return deps.tries.wait(claimed, later(retiredAt, RETIRE_MARGIN_MS));
  const since = later(now, -RUN_QUIET_MS);
  if (await deps.runGoingOn(claimed.creatorId, ourScriptRef(claimed.id), since))
    return deps.tries.wait(claimed, later(now, RETIRE_WAIT_MS));
  for (const ref of claimed.refs) {
    const removed = await deps.platform.remove(claimed.platformAccountId, ref);
    if (removed.kind === 'held')
      return deps.tries.hold(claimed, removed.problem, {
        now,
        next: later(now, nextRemovalMs(removed.problem, claimed.problemAt, now)),
        exists: 'maybe',
      });
  }
  await deps.tries.removed(claimed, deps.now());
}

export interface SettleRun {
  readonly tried: number;
  readonly failed: number;
}

/** `scripts.settle_creations`: every creation due, one after the other; one that fails never keeps the others. */
export async function settleCreations(
  deps: TryDeps,
  onFailure?: (creationId: string, error: unknown) => void,
): Promise<SettleRun> {
  if (!deps.open) return { tried: 0, failed: 0 };
  let tried = 0;
  let failed = 0;
  for (const id of await deps.tries.due(deps.now())) {
    try {
      if ((await settleCreation(deps, id)) !== null) tried += 1;
    } catch (error) {
      failed += 1;
      onFailure?.(id, error);
    }
  }
  return { tried, failed };
}
