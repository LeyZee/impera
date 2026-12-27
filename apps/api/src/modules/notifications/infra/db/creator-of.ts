import { CreatorIdSchema, type CreatorId } from '@impera/contracts';
import { eq, schema, type Database } from '@impera/db';

/** The creator an account is linked to, when it is hers (role `creator`, one creator alone); null for anyone else. */
export async function creatorOfAccount(db: Database, userId: string): Promise<CreatorId | null> {
  const [account] = await db
    .select({ role: schema.user.role, creatorIds: schema.user.creatorIds })
    .from(schema.user)
    .where(eq(schema.user.id, userId));
  const [creatorId, ...others] = account?.creatorIds ?? [];
  return account?.role === 'creator' && creatorId !== undefined && others.length === 0
    ? CreatorIdSchema.parse(creatorId)
    : null;
}
