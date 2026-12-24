import type { FollowUpPlan, UnitOfWork } from '../domain/ports';

/**
 * Her follow-ups at fixed hours step aside while Lyah judges when to write first (ADR 0208 § 3): the persona's delays
 * read as none, so none is scheduled, and one already scheduled is cancelled when its hour comes. A silent fan never
 * gets both; switched off, her nudges give the delays back.
 */
export function followUpsUnlessJudged(plan: FollowUpPlan, uow: UnitOfWork): FollowUpPlan {
  return {
    async delaysHours(creatorId) {
      const { nudges } = await uow.inTenant(creatorId, (tx) => tx.round.setting());
      return nudges?.enabled === true ? [] : plan.delaysHours(creatorId);
    },
  };
}
