import { EngagementMechanicSchema, type CreatorId, type EngagementMechanic } from '@impera/contracts';
import { and, eq, schema, sql, withTenant, type Database } from '@impera/db';

import type { MechanicsMemory } from '../../domain/ports';

const PLATFORM = 'instagram';

/**
 * The mechanics proposed for her Reels (ADR 0190 § 2), in `engagement_mechanics_used`, under the app role in her
 * creator. A row with a mechanic this code no longer knows keeps the ones it knows: the rotation never stops on it.
 * A replayed job records nothing more: one row per post (unique on creator, platform, subject).
 */
export function createMechanicsMemory(db: Database): MechanicsMemory {
  return {
    recent: (creatorId: CreatorId, limit: number) =>
      withTenant(db, creatorId, async (tx) => {
        const rows = await tx
          .select({ mechanics: schema.engagementMechanicsUsed.mechanics })
          .from(schema.engagementMechanicsUsed)
          .where(
            and(
              eq(schema.engagementMechanicsUsed.creatorId, creatorId),
              eq(schema.engagementMechanicsUsed.platform, PLATFORM),
            ),
          )
          .orderBy(
            sql`${schema.engagementMechanicsUsed.createdAt} desc, ${schema.engagementMechanicsUsed.id} desc`,
          )
          .limit(limit);
        return rows.map((row) =>
          row.mechanics.flatMap((value): EngagementMechanic[] => {
            const known = EngagementMechanicSchema.safeParse(value);
            return known.success ? [known.data] : [];
          }),
        );
      }),
    record: async (creatorId, subject, mechanics, at) => {
      if (mechanics.length === 0) return;
      await withTenant(db, creatorId, (tx) =>
        tx
          .insert(schema.engagementMechanicsUsed)
          .values({
            creatorId,
            platform: PLATFORM,
            subject,
            mechanics: [...mechanics],
            createdAt: at,
          })
          .onConflictDoNothing(),
      );
    },
  };
}
