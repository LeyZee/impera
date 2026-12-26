import {
  PlatformSchema,
  SenderLabelLinkIdSchema,
  TeamMemberIdSchema,
  type Platform,
  type SenderLabelTarget,
  type TeamMemberId,
} from '@impera/contracts';
import {
  and,
  eq,
  inArray,
  schema,
  sql,
  withMember,
  withTenantMember,
  type Database,
  type Transaction,
} from '@impera/db';

import type { SenderLabelStore, StoredLabelLink } from '../application/sender-labels';
import { attributionOf } from '../domain/message-sender';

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

/** Whom a name is, as pay's proof of a sale says it (ADR 0101 § 32). */
type NamedWriter = { readonly kind: 'member'; readonly memberId: TeamMemberId } | { readonly kind: 'agent' };

/**
 * Whom the owner's links give each of these names to, in pay's own transaction (`withMember`): exactly one link names
 * it, or it is left out (ADR 0170 § 7). The policies give the links to the owner alone: any other reader gets none.
 */
export async function writersForPay(
  tx: Transaction,
  platform: Platform,
  senderLabels: readonly string[],
): Promise<Map<string, NamedWriter>> {
  const writers = new Map<string, NamedWriter>();
  if (senderLabels.length === 0) return writers;
  const rows = await tx
    .select()
    .from(senderLabelLinks)
    .where(
      and(eq(senderLabelLinks.platform, platform), inArray(senderLabelLinks.senderLabel, [...senderLabels])),
    );
  for (const label of senderLabels) {
    const named = attributionOf(rows.filter((row) => row.senderLabel === label).map(targetOf));
    if (named.kind === 'agent') writers.set(label, { kind: 'agent' });
    if (named.kind === 'chatter') writers.set(label, { kind: 'member', memberId: named.memberId });
  }
  return writers;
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
