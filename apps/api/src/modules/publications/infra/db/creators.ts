import { CreatorIdSchema } from '@impera/contracts';
import { schema, sql, withAdmin, type Database } from '@impera/db';

import type { PublishingCreators } from '../../domain/ports';

/** Every creator not archived, by name: whose publications the screen shows (the owner's, read as admin). */
export function createPublishingCreators(adminDb: Database): PublishingCreators {
  return () =>
    withAdmin(adminDb, async (tx) =>
      (
        await tx
          .select({
            id: schema.creators.id,
            name: schema.creators.displayName,
            timezone: schema.creators.timezone,
          })
          .from(schema.creators)
          .where(sql`${schema.creators.archivedAt} is null`)
          .orderBy(schema.creators.displayName, schema.creators.id)
      ).map((row) => ({ id: CreatorIdSchema.parse(row.id), name: row.name, timezone: row.timezone })),
    );
}
