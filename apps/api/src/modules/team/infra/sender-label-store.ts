import {
  PlatformSchema,
  SenderLabelLinkIdSchema,
  TeamMemberIdSchema,
  type SenderLabelTarget,
} from '@impera/contracts';
import { and, eq, inArray, schema, sql, withMember, withTenantMember, type Database } from '@impera/db';

import type { SenderLabelStore, StoredLabelLink } from '../application/sender-labels';

const { messages, platformAccounts, senderLabelLinks, teamMembers } = schema;

/** The most names one reading lists, the most recent first: a bound of the reading, not a rule. */
const LABELS_READ_MAX = 500;

/** What a link of the owner's says. */
export function targetOf(row: {
  readonly kind: string;
  readonly memberId: string | null;
}): SenderLabelTarget {
  if (row.kind === 'agent' || row.kind === 'none') return { kind: row.kind };
  return { kind: 'member', memberId: TeamMemberIdSchema.parse(row.memberId) };
}

/**
 * The names on messages and the owner's links of them (migration 0320). Her messages are read under her tenant, the
 * links under the owner's scope: the policies refuse anyone else, the store only asks.
 */
export function createDrizzleSenderLabelStore(db: Database): SenderLabelStore {
  return {
    async labels(userId, creatorId) {
      return withTenantMember(db, creatorId, userId, async (tx, scope) => {
        if (scope !== 'owner') return null;
        const lastAt = sql<Date>`max(${messages.platformCreatedAt})`;
        const rows = await tx
          .select({
            platform: platformAccounts.platform,
            senderLabel: messages.senderLabel,
            messages: sql<number>`count(*)::int`,
            lastAt,
          })
          .from(messages)
          .innerJoin(platformAccounts, eq(platformAccounts.id, messages.platformAccountId))
          .where(and(sql`${messages.senderLabel} is not null`, eq(messages.author, 'human')))
          .groupBy(platformAccounts.platform, messages.senderLabel)
          .orderBy(sql`${lastAt} desc`, messages.senderLabel)
          .limit(LABELS_READ_MAX);
        const seen = rows.flatMap((row) =>
          row.senderLabel === null
            ? []
            : [
                {
                  platform: PlatformSchema.parse(row.platform),
                  senderLabel: row.senderLabel,
                  messages: row.messages,
                  lastAt: new Date(row.lastAt),
                },
              ],
        );
        const names = [...new Set(seen.map((label) => label.senderLabel))];
        const linkRows =
          names.length === 0
            ? []
            : await tx.select().from(senderLabelLinks).where(inArray(senderLabelLinks.senderLabel, names));
        const links: StoredLabelLink[] = linkRows.map((row) => ({
          id: SenderLabelLinkIdSchema.parse(row.id),
          platform: PlatformSchema.parse(row.platform),
          senderLabel: row.senderLabel,
          target: targetOf(row),
        }));
        return { seen, links };
      });
    },

    async link(userId, body) {
      return withMember(db, userId, async (tx, scope) => {
        if (scope !== 'owner') return 'forbidden';
        if (body.target.kind === 'member') {
          const [member] = await tx
            .select({ id: teamMembers.id })
            .from(teamMembers)
            .where(eq(teamMembers.id, body.target.memberId));
          if (member === undefined) return 'member_not_found';
        }
        // Someone is named: the name is no longer set aside.
        if (body.target.kind !== 'none')
          await tx
            .delete(senderLabelLinks)
            .where(
              and(
                eq(senderLabelLinks.platform, body.platform),
                eq(senderLabelLinks.senderLabel, body.senderLabel),
                eq(senderLabelLinks.kind, 'none'),
              ),
            );
        await tx
          .insert(senderLabelLinks)
          .values({
            platform: body.platform,
            senderLabel: body.senderLabel,
            kind: body.target.kind,
            memberId: body.target.kind === 'member' ? body.target.memberId : null,
            linkedBy: userId,
          })
          .onConflictDoNothing();
        return 'linked';
      });
    },

    async unlink(userId, linkId) {
      return withMember(db, userId, async (tx, scope) => {
        if (scope !== 'owner') return 'forbidden';
        const removed = await tx
          .delete(senderLabelLinks)
          .where(eq(senderLabelLinks.id, linkId))
          .returning({ id: senderLabelLinks.id });
        return removed.length > 0 ? 'unlinked' : 'not_found';
      });
    },
  };
}
