import type { CreatorId, PlatformAccountId } from '@impera/contracts';
import { schema, withTenantJob, type Database } from '@impera/db';

import type { ReserveFolder } from '../../application/vault-folder';

/** The transaction is committed before the caller can make a remote request. */
export function folderReservations(
  db: Database,
  creatorId: CreatorId,
  platformAccountId: PlatformAccountId,
  modelId: string,
): ReserveFolder {
  return (name, parent) =>
    withTenantJob(db, creatorId, 'releases', async (tx) => {
      const inserted = await tx
        .insert(schema.releaseVaultFolders)
        .values({ creatorId, platformAccountId, modelId, parent: parent ?? '', name })
        .onConflictDoNothing()
        .returning({ name: schema.releaseVaultFolders.name });
      return inserted.length === 1;
    });
}
