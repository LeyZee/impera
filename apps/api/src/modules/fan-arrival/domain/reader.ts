import type { CreatorId, CurrentUser } from '@impera/contracts';

/** The owner, or whoever has her on his list; the store then refuses a chatter (his team scope is his own). */
export function readsArrival(user: Pick<CurrentUser, 'role' | 'creatorIds'>, creatorId: CreatorId): boolean {
  return user.role === 'owner' || user.creatorIds.includes(creatorId);
}
