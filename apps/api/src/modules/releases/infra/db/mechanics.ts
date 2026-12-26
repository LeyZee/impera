import { CHARM_EVERY_BOUNDS, EngagementMechanicSchema, type EngagementMechanic } from '@impera/contracts';
import { and, eq, schema, sql, withTenant, type Database } from '@impera/db';

import type { ReleaseMechanics } from '../../domain/ports';

const used = schema.engagementMechanicsUsed;
const PLATFORM = 'reveal';

/**
 * The hooks of her last releases (ADR 0190 § 2), in the rotation's table, under the app role in her creator. One row a
 * release; a hook this code no longer knows is left out.
 */
export function createReleaseMechanics(db: Database): ReleaseMechanics {
  return {
    charmEvery: CHARM_EVERY_BOUNDS.default,
    random: Math.random,
    recent: (creatorId) =>
      withTenant(db, creatorId, async (tx) => {
        const rows = await tx
          .select({ mechanics: used.mechanics })
          .from(used)
          .where(and(eq(used.creatorId, creatorId), eq(used.platform, PLATFORM)))
          .orderBy(sql`${used.createdAt} desc, ${used.id} desc`)
          .limit(CHARM_EVERY_BOUNDS.max);
        return rows.map((row) =>
          row.mechanics.flatMap((value): EngagementMechanic[] => {
            const known = EngagementMechanicSchema.safeParse(value);
            return known.success ? [known.data] : [];
          }),
        );
      }),
    record: async (creatorId, dropId, { post, story }, now) => {
      await withTenant(db, creatorId, (tx) =>
        tx
          .insert(used)
          .values({
            creatorId,
            platform: PLATFORM,
            subject: `release:${dropId}`,
            mechanics: story === null ? [post] : [post, story],
            createdAt: now,
          })
          .onConflictDoNothing(),
      );
    },
  };
}
