import { newId, PlatformAccountIdSchema, ShiftIdSchema, TeamMemberIdSchema } from '@impera/contracts';
import { schema, type Database } from '@impera/db';

/**
 * Gives an agency account its place in the team (Charles, 04/12/2026: an account with no team record reads no
 * creator). A manager by default: the creators of his list, as the tests that only need « a member of hers » expect.
 * Invented names only.
 */
export async function giveTeamPlace(
  adminDb: Database,
  userId: string,
  teamRole: 'manager' | 'chatter' = 'manager',
): Promise<string> {
  const id = newId(TeamMemberIdSchema);
  await adminDb.insert(schema.teamMembers).values({
    id,
    userId,
    teamRole,
    firstName: 'Prénom',
    lastName: 'Inventé',
    displayName: `membre ${id.slice(0, 8)}`,
    country: 'BJ',
    timeZone: 'Africa/Porto-Novo',
    joinedOn: '2026-10-01',
  });
  return id;
}

/**
 * Puts a chatter on shift on one of her accounts now (an hour ago to in two hours): his shift is what opens her to
 * him (ADR 0025). Makes the account when none is given. `by` is any account, the shift's author.
 */
export async function putOnShift(
  adminDb: Database,
  input: { memberId: string; creatorId: string; by: string; platformAccountId?: string },
): Promise<void> {
  let accountId = input.platformAccountId;
  if (accountId === undefined) {
    accountId = newId(PlatformAccountIdSchema);
    await adminDb.insert(schema.platformAccounts).values({
      id: accountId,
      creatorId: input.creatorId,
      platform: 'reveal',
      handle: `shift-${accountId.slice(0, 8)}`,
    });
  }
  const minute = 60_000;
  const start = new Date(Math.floor(Date.now() / minute) * minute - 60 * minute);
  await adminDb.insert(schema.shifts).values({
    id: newId(ShiftIdSchema),
    creatorId: input.creatorId,
    platformAccountId: accountId,
    memberId: input.memberId,
    startsAt: start,
    endsAt: new Date(start.getTime() + 180 * minute),
    createdBy: input.by,
    updatedBy: input.by,
  });
}
