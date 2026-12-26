import type { CreatorId, NotificationOutcome, NotificationRequest } from '@impera/contracts';

import { camReminderDue, creatorNoticeRequest, ringsAtOnce } from '../domain/creator-notices';
import type { ChoicesStore, CreatorNoticeSource } from '../domain/ports';

export interface CreatorNoticesDeps {
  readonly notices: Pick<CreatorNoticeSource, 'between'>;
  readonly choices: Pick<ChoicesStore, 'get'>;
  /** Her first moment after `at`, as she chose it; null while she chose none (`creator-questions`). */
  readonly momentAfter: (creatorId: CreatorId, at: Date) => Promise<Date | null>;
  readonly notify: (request: NotificationRequest, at: Date) => Promise<NotificationOutcome>;
}

/**
 * How far back each run looks: the job runs every five minutes, so a run missed or a worker restarted loses nothing,
 * and what is seen twice rings once (one notification per account, reason and object).
 */
const CREATOR_NOTICES_LOOKBACK_MS = 30 * 60_000;

/**
 * `notifications.creator_notices` (trou 9 du 21/11): what cannot wait for a creator's moment is told to each of her
 * accounts, once; the rest is left to `notifyCreatorMoment`. Her reminder before a cam rings as long before as each
 * account chose. Returns what became of each notification.
 */
export async function notifyCreatorNotices(
  deps: CreatorNoticesDeps,
  at: Date,
): Promise<readonly NotificationOutcome[]> {
  const from = new Date(at.getTime() - CREATOR_NOTICES_LOOKBACK_MS);
  const outcomes: NotificationOutcome[] = [];
  for (const notice of await deps.notices.between(from, at)) {
    const { subject, timeZone } = notice;
    const mayWait = subject.kind === 'fan_order' || subject.kind === 'content_request';
    if (mayWait && !ringsAtOnce(notice, await deps.momentAfter(notice.creatorId, notice.since))) continue;
    for (const userId of notice.accounts) {
      if (subject.kind === 'cam_reminder') {
        const minutes = (await deps.choices.get(userId)).camReminderMinutes ?? subject.minutes;
        const cam = { startsAt: new Date(subject.startsAt), paidAt: subject.paidAt, minutes };
        if (!camReminderDue(cam, from, at)) continue;
      }
      outcomes.push(await deps.notify({ userId, ...creatorNoticeRequest(subject, at, timeZone) }, at));
    }
  }
  return outcomes;
}
