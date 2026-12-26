import type { CreatorId, CurrentUser } from '@impera/contracts';

import { CreatorAccountForbidden, CreatorNotFollowed, QuestionsOffShift } from './errors';

/** Who asks her and reads what she said: exactly who reads her chatter sheet (ADR 0153). */
export function assertReads(
  user: Pick<CurrentUser, 'role' | 'creatorIds' | 'shiftCreatorIds' | 'routedCreatorIds'>,
  creatorId: CreatorId,
): void {
  if (user.role === 'creator') throw new CreatorAccountForbidden();
  if (
    user.role === 'owner' ||
    user.creatorIds.includes(creatorId) ||
    user.shiftCreatorIds.includes(creatorId)
  )
    return;
  if (user.routedCreatorIds.includes(creatorId)) throw new QuestionsOffShift();
  throw new CreatorNotFollowed();
}
