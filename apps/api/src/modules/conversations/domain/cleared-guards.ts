import type { GuardCode } from '@impera/contracts';

import type { Draft } from './ports';

/**
 * What a second look cleared on a draft (`GUARD_CONFIRM`, avenant du 10/12/2026 à l'ADR 0193) still holds at approval
 * only for her bubbles as the engine wrote them, to the character: a changed word, a bubble added, removed or moved,
 * and the bubbles are read whole. Whether a code may be cleared at all (never a hard line) is the agent's guard's.
 */
export function clearedAtApproval(
  draft: Pick<Draft, 'bubbles' | 'cleared'>,
  bubbles: readonly string[],
): readonly GuardCode[] | undefined {
  if (draft.cleared === undefined || draft.cleared.length === 0) return undefined;
  const same =
    bubbles.length === draft.bubbles.length &&
    bubbles.every((bubble, index) => bubble === draft.bubbles[index]);
  return same ? draft.cleared : undefined;
}
