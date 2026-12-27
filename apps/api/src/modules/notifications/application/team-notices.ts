import type { NotificationOutcome, NotificationRequest } from '@impera/contracts';

import type { TeamNoticeSource } from '../domain/ports';
import { teamNoticeRequests } from '../domain/team-notices';

export interface TeamNoticesDeps {
  readonly notices: TeamNoticeSource;
  readonly notify: (request: NotificationRequest, at: Date) => Promise<NotificationOutcome>;
}

/** How far back each run looks: a worker restarted loses nothing, and what is seen twice rings once. */
const TEAM_NOTICES_LOOKBACK_MS = 30 * 60_000;

/**
 * `notifications.team_notices` (EQ-12, audit du 24/12/2026): what a creator, a member or the agency did in the last
 * half hour is told to whoever has the next gesture, once per account and object. Returns what became of each one that
 * was not already told.
 */
export async function notifyTeamNotices(
  deps: TeamNoticesDeps,
  at: Date,
): Promise<readonly NotificationOutcome[]> {
  const notices = await deps.notices.between(new Date(at.getTime() - TEAM_NOTICES_LOOKBACK_MS), at);
  const outcomes: NotificationOutcome[] = [];
  for (const request of notices.flatMap(teamNoticeRequests)) outcomes.push(await deps.notify(request, at));
  return outcomes.filter((outcome) => outcome !== 'duplicate');
}
