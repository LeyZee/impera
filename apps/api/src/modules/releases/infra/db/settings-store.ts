import { AuditEntryIdSchema, newId } from '@impera/contracts';
import { onCreatorList, schema, withTenantMember, type Database } from '@impera/db';

import { ReleaseForbidden } from '../../domain/errors';
import type { ReleaseSettingsStore } from '../../domain/ports';

import { settingsIn } from './release-book';

const { auditLog, releaseSettings } = schema;

/** The days and hours of her releases (ADR 0205 § 7): the person's right read in the base, the owner alone writes. */
export function createReleaseSettingsStore(db: Database): ReleaseSettingsStore {
  return {
    read: (actor, creatorId) =>
      withTenantMember(db, creatorId, actor.userId, async (tx, scope) => {
        if (scope !== 'owner' && scope !== 'agency') throw new ReleaseForbidden();
        if (scope === 'agency' && !(await onCreatorList(tx, actor.userId, creatorId)))
          throw new ReleaseForbidden();
        return settingsIn(tx, creatorId);
      }),

    write: (actor, creatorId, given) =>
      withTenantMember(db, creatorId, actor.userId, async (tx, scope) => {
        if (scope !== 'owner') throw new ReleaseForbidden();
        const settings = { ...given, days: given.days.toSorted((a, b) => a - b) };
        if (JSON.stringify(await settingsIn(tx, creatorId)) === JSON.stringify(settings)) return settings;
        const set = { ...settings, updatedBy: actor.userId, updatedAt: new Date() };
        await tx
          .insert(releaseSettings)
          .values({ creatorId, ...set })
          .onConflictDoUpdate({ target: releaseSettings.creatorId, set });
        await tx.insert(auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId: actor.userId,
          action: 'release_settings.save',
          entity: 'creator',
          entityId: creatorId,
          ip: actor.ip,
          details: { days: settings.days.length },
        });
        return settings;
      }),
  };
}
