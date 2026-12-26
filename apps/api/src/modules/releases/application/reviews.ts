import type { ReleaseReview } from '@impera/contracts';

import type { ReleaseActor, ReleaseReviews, ReleaseSettingsStore } from '../domain/ports';

/** The last release of each creator in this person's reach, checked in the base, the latest first (ADR 0205 § 8). */
export async function releaseReviews(
  deps: {
    readonly settings: Pick<ReleaseSettingsStore, 'inReach'>;
    readonly reviews: Pick<ReleaseReviews, 'read'>;
  },
  actor: ReleaseActor,
  now: Date,
): Promise<ReleaseReview[]> {
  const found: ReleaseReview[] = [];
  for (const creatorId of await deps.settings.inReach(actor)) {
    const review = await deps.reviews.read(actor, creatorId, now);
    if (review !== null) found.push(review);
  }
  return found.toSorted((a, b) => b.endsAt.localeCompare(a.endsAt));
}
