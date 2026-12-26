import {
  calendarDayAt,
  type CreatorId,
  type NotificationOutcome,
  type NotificationRequest,
} from '@impera/contracts';

import { creatorMomentWords } from '../domain/creator-moment';
import type { CreatorNoticeSource, DeliveryRegistry } from '../domain/ports';

/** One of her moments, come now. */
export interface CreatorMoment {
  readonly creatorId: CreatorId;
  /** Names the moment: once per account, however often the job runs around it. */
  readonly key: string;
  /** When each question of her team that waits now reached her (`creator-questions`). */
  readonly questions: readonly Date[];
  readonly phones: readonly { readonly userId: string; readonly timeZone: string }[];
}

export interface CreatorMomentDeps {
  readonly notices: Pick<CreatorNoticeSource, 'waitingOn'>;
  readonly registry: Pick<DeliveryRegistry, 'lastMoment' | 'rangAtOnce'>;
  readonly notify: (request: NotificationRequest, at: Date) => Promise<NotificationOutcome>;
}

/**
 * « Ton moment »: one notification for all that waits on her, at the hour she chose. Nothing when nothing came since the
 * last one, whatever still waits: her app keeps it. What came while she was away or on a pause is new when she is back.
 */
export async function notifyCreatorMoment(
  deps: CreatorMomentDeps,
  { creatorId, key, questions, phones }: CreatorMoment,
  at: Date,
): Promise<readonly NotificationOutcome[]> {
  const outcomes: NotificationOutcome[] = [];
  for (const { userId, timeZone } of phones) {
    const since = (await deps.registry.lastMoment(userId)) ?? new Date(0);
    const [{ waiting, came }, rang] = await Promise.all([
      deps.notices.waitingOn(creatorId, since, at),
      deps.registry.rangAtOnce(userId, since),
    ]);
    const isNew = came.some(
      (one) =>
        one.at > since &&
        !one.keys.some((ringKey) => {
          const rangAt = rang.get(ringKey);
          return rangAt !== undefined && rangAt >= one.at;
        }),
    );
    if (!isNew && !questions.some((reachedAt) => reachedAt > since)) continue;
    const words = creatorMomentWords(
      { ...waiting, questions: questions.length },
      calendarDayAt(at, timeZone),
    );
    if (words === null) continue;
    outcomes.push(
      await deps.notify({ userId, reason: 'creator_moment', objectKey: key, timeZone, ...words }, at),
    );
  }
  return outcomes;
}
