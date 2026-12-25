import { CreatorIdSchema, PlatformSchema } from '@impera/contracts';
import { and, eq, memberInReach, schema, sql, withMember, type Database } from '@impera/db';

import type { ChatterWorkStore } from '../../domain/chatter-periods';

const {
  platformChatterAccountPeriods: accountPeriods,
  platformChatterPeriods: periods,
  salesFeedChatters,
  salesFeedCursors,
  schedulingSettings,
  teamMembers,
} = schema;

/**
 * « Son travail dans Reveal » read as the one who asks (`withMember`): the owner any member, an active manager a chatter
 * within his reach (`memberInReach`), anyone else himself alone. The policies of the two tables then keep a manager to
 * the creators of his list and a member to his own rows.
 */
export function createDrizzleChatterWorkStore(db: Database): ChatterWorkStore {
  return {
    source: (userId, asked, platform) =>
      withMember(db, userId, async (tx, scope) => {
        const [member] = await tx
          .select({ id: teamMembers.id, userId: teamMembers.userId, teamRole: teamMembers.teamRole })
          .from(teamMembers)
          .where(asked === null ? eq(teamMembers.userId, userId) : eq(teamMembers.id, asked));
        if (member === undefined) return null;
        const memberId = member.id;
        const self = member.userId === userId;
        const manages =
          scope === 'agency' && member.teamRole === 'chatter' && (await memberInReach(tx, userId, memberId));
        if (!self && scope !== 'owner' && !manages) return null;

        // The latest link when the platform holds two accounts of his: the one he works with now.
        const [link] = await tx
          .select({ platformChatterId: salesFeedChatters.platformChatterId })
          .from(salesFeedChatters)
          .where(and(eq(salesFeedChatters.platform, platform), eq(salesFeedChatters.memberId, memberId)))
          .orderBy(sql`${salesFeedChatters.linkVersionAt} desc`)
          .limit(1);
        if (link === undefined) return { self, linked: null };

        const [state] = await tx
          .select({
            to: salesFeedCursors.chatterPeriodsTo,
            readAt: salesFeedCursors.chatterPeriodsReadAt,
            complete: salesFeedCursors.chatterPeriodsComplete,
            failedAt: salesFeedCursors.chatterPeriodsFailedAt,
          })
          .from(salesFeedCursors)
          .where(eq(salesFeedCursors.platform, platform));
        const totals = await tx
          .select()
          .from(periods)
          .where(and(eq(periods.platform, platform), eq(periods.platformChatterId, link.platformChatterId)));
        const accounts = await tx
          .select()
          .from(accountPeriods)
          .where(
            and(
              eq(accountPeriods.platform, platform),
              eq(accountPeriods.platformChatterId, link.platformChatterId),
            ),
          )
          .orderBy(accountPeriods.creatorId);
        const [settings] = await tx
          .select({ minCount: schedulingSettings.chatterWorkMinCount })
          .from(schedulingSettings);
        // A manager's total is hidden from him by its policy as soon as it covers a creator he does not follow.
        const seesTotal = totals.some((row) => !row.before && row.toDay === state?.to);
        return {
          self,
          linked: {
            state: state ?? { to: null, readAt: null, complete: false, failedAt: null },
            minCount: settings?.minCount ?? null,
            read: {
              totals: totals.map((row) => ({ ...row, platform: PlatformSchema.parse(row.platform) })),
              accounts: accounts.map((row) => ({
                ...row,
                platform: PlatformSchema.parse(row.platform),
                creatorId: CreatorIdSchema.parse(row.creatorId),
              })),
              partial: !self && scope === 'agency' && !seesTotal,
            },
          },
        };
      }),
  };
}
