import { DROP_CATEGORY_LABELS, type AgencySuggestion, type CreateSuggestionBody } from '@impera/contracts';

import { SuggestionGuarded } from '../domain/errors';
import type { AgencySuggestionStore, ShootGuard } from '../domain/ports';

export interface SuggestDeps {
  readonly store: Pick<AgencySuggestionStore, 'create'>;
  readonly guard: ShootGuard;
}

/**
 * « Proposer une tâche » (CR-05), and a shoot for a drop category with its reel sheet (ADR 0082 § 3). With a drop
 * category, what it is for says it when the agency wrote nothing, as an idea's does, and the suggestion is read by
 * the guards of an idea (her limits, « jamais de nu », the Instagram guard) before it enters her agenda. Without one,
 * nothing changes from before. `byAgent`: a connected agent wrote it (ADR 0105), which only the server says.
 */
export function suggestTask(
  deps: SuggestDeps,
  creatorId: string,
  userId: string,
  body: CreateSuggestionBody,
  now: Date,
  byAgent = false,
): Promise<AgencySuggestion> {
  const { dropCategory } = body;
  if (dropCategory === null)
    return deps.store.create(creatorId, userId, body, now, () => Promise.resolve(), byAgent);
  const purpose = body.purpose ?? `Pour : ${DROP_CATEGORY_LABELS[dropCategory]}`;
  const check = async (): Promise<void> => {
    const fault = await deps.guard(creatorId, {
      title: body.title,
      purpose,
      dropCategory,
      reelBrief: body.reelBrief,
    });
    if (fault !== null) throw new SuggestionGuarded(fault);
  };
  return deps.store.create(creatorId, userId, { ...body, purpose }, now, check, byAgent);
}
