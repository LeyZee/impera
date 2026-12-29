import { AuditEntryIdSchema, newId, type CreatorId } from '@impera/contracts';
import { schema, withTenantMember, type Database, type Transaction } from '@impera/db';

import { ReleaseForbidden } from '../../domain/errors';
import type { ReleaseActor, ReleasePublishingStore } from '../../domain/ports';

import { publishingIn } from './sending-book';

const { auditLog, releasePublishing } = schema;

/** What Impera may program at Reveal by itself (ADR 0205, avenant du 26/12 au soir): the owner's to read and write. */
export function createReleasePublishingStore(db: Database): ReleasePublishingStore {
  const asOwner = <T>(actor: ReleaseActor, creatorId: CreatorId, run: (tx: Transaction) => Promise<T>) =>
    withTenantMember(db, creatorId, actor.userId, (tx, scope) => {
      if (scope !== 'owner') throw new ReleaseForbidden();
      return run(tx);
    });
  return {
    read: (actor, creatorId) => asOwner(actor, creatorId, (tx) => publishingIn(tx, creatorId)),

    write: (actor, creatorId, publishing) =>
      asOwner(actor, creatorId, async (tx) => {
        const before = await publishingIn(tx, creatorId);
        const set = { ...publishing, updatedBy: actor.userId, updatedAt: new Date() };
        await tx
          .insert(releasePublishing)
          .values({ creatorId, ...set })
          .onConflictDoUpdate({ target: releasePublishing.creatorId, set });
        await tx.insert(auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId: actor.userId,
          action: 'release_publishing.save',
          entity: 'creator',
          entityId: creatorId,
          ip: actor.ip,
          details: { before, after: publishing },
        });
        return publishing;
      }),
  };
}
