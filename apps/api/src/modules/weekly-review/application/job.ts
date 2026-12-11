import type { OwnerReviewSettings, UserId } from '@impera/contracts';

import { weekToReview } from '../domain/week';
import type { WeeklyReviewArchive } from '../infra/db/reviews';

import { computeReview, type WeeklyReviewSources } from './compute';

/** What one run of `weekly_review.compute` did. */
export type WeeklyReviewRun =
  | { readonly kind: 'no_owner' }
  /** No hour of Monday set: a setting absent computes nothing (ADR 0194 § 2). */
  | { readonly kind: 'no_hour' }
  | { readonly kind: 'not_yet' }
  | { readonly kind: 'already'; readonly week: string }
  | { readonly kind: 'frozen'; readonly week: string; readonly failed: readonly string[] };

/**
 * `weekly_review.compute`, each hour (ADR 0194 § 1): once Monday's hour has come, the week just over is computed as
 * the oldest owner reads it, and frozen; a week already frozen is left as it was. Replayable.
 */
export async function runWeeklyReview(
  deps: {
    readonly archive: WeeklyReviewArchive;
    readonly settingsOf: (userId: UserId) => Promise<OwnerReviewSettings | null>;
    readonly sources: WeeklyReviewSources;
    readonly agencyTimeZone: () => Promise<string>;
  },
  now: Date,
  log: (part: string, error: unknown) => void,
): Promise<WeeklyReviewRun> {
  const owner = await deps.archive.firstOwner();
  if (owner === null) return { kind: 'no_owner' };
  const settings = await deps.settingsOf(owner);
  if (settings?.reviewHour === null || settings === null) return { kind: 'no_hour' };
  const timeZone = await deps.agencyTimeZone();
  const monday = weekToReview(now, timeZone, settings.reviewHour);
  if (monday === null) return { kind: 'not_yet' };
  if ((await deps.archive.week(owner, monday)) !== null) return { kind: 'already', week: monday };
  const failed: string[] = [];
  const review = await computeReview(
    deps.sources,
    {
      userId: owner,
      monday,
      timeZone,
      bounds: settings.basketBoundsMinor.length === 0 ? null : settings.basketBoundsMinor,
      now,
    },
    (part, error) => {
      failed.push(part);
      log(part, error);
    },
  );
  await deps.archive.freeze(owner, review);
  return { kind: 'frozen', week: monday, failed };
}
