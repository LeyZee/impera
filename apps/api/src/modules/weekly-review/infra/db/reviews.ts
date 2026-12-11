import {
  OwnerWeeklyReviewSchema,
  UserIdSchema,
  type OwnerWeeklyReview,
  type UserId,
} from '@impera/contracts';
import { eq, schema, sql, withAdmin, withMember, type Database } from '@impera/db';

const { ownerWeeklyReviews: reviews, user } = schema;

/** The frozen weeks (ADR 0194 § 1, item 3, migration 0326): read and written as an owner, never updated. */
export interface WeeklyReviewArchive {
  /** The weeks frozen, the latest first. */
  weeks(userId: string): Promise<string[]>;
  /** A week's review, `null` while it is not computed. */
  week(userId: string, monday: string): Promise<OwnerWeeklyReview | null>;
  /** Freezes a week; a week already frozen is kept as it was (replay). */
  freeze(userId: string, review: OwnerWeeklyReview): Promise<void>;
  /** The oldest owner's account, whose member context the job reads and writes under; `null` without one. */
  firstOwner(): Promise<UserId | null>;
}

/** At most this many weeks listed: two years of Mondays. */
const WEEKS_MAX = 104;

export function createWeeklyReviewArchive(db: Database, adminDb: Database): WeeklyReviewArchive {
  return {
    weeks: (userId) =>
      withMember(db, userId, async (tx) =>
        (
          await tx
            .select({ week: reviews.week })
            .from(reviews)
            .orderBy(sql`${reviews.week} desc`)
            .limit(WEEKS_MAX)
        ).map((row) => row.week),
      ),
    week: (userId, monday) =>
      withMember(db, userId, async (tx) => {
        const [row] = await tx
          .select({ snapshot: reviews.snapshot })
          .from(reviews)
          .where(eq(reviews.week, monday));
        return row === undefined ? null : OwnerWeeklyReviewSchema.parse(row.snapshot);
      }),
    freeze: (userId, review) =>
      withMember(db, userId, async (tx) => {
        await tx
          .insert(reviews)
          .values({
            week: review.week,
            snapshot: OwnerWeeklyReviewSchema.parse(review),
            computedBy: userId,
            computedAt: new Date(review.computedAt),
          })
          .onConflictDoNothing({ target: reviews.week });
      }),
    // The one admin read: who the owners are, as the team's departures read it. Nothing of the review.
    firstOwner: async () => {
      const [owner] = await withAdmin(adminDb, (tx) =>
        tx.select({ id: user.id }).from(user).where(eq(user.role, 'owner')).orderBy(user.createdAt).limit(1),
      );
      return owner === undefined ? null : UserIdSchema.parse(owner.id);
    },
  };
}
