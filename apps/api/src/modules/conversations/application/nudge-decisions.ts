import {
  DEFAULT_AGENT_HOURS,
  followUpQuietAt,
  replyOpenAt,
  type CreatorId,
  type NudgeDecisionsView,
} from '@impera/contracts';

import type { Clock, HerHours, NudgeDecisionsReader, ReplyHours } from '../domain/ports';

import { herDayStart } from './nudge-chance';
import { DEFAULT_TIME_ZONE } from './time-waster';

const HOUR_MS = 3_600_000;
/** The minute of each hour her round goes by: the crontab's (`conversation.round`). */
export const ROUND_MINUTE = 10;
/** Her hours come round in a week: no opening within one, none is said. */
const LOOK_AHEAD_HOURS = 7 * 24;

/** The next round where she may look at whom to write to: open, out of her quiet hours. Pure. */
export function nextLook(now: Date, her: HerHours | null): Date | null {
  const hours = her?.hours ?? DEFAULT_AGENT_HOURS;
  const timeZone = her?.timeZone ?? DEFAULT_TIME_ZONE;
  const first = new Date(now);
  first.setUTCMinutes(ROUND_MINUTE, 0, 0);
  if (first <= now) first.setTime(first.getTime() + HOUR_MS);
  for (let ahead = 0; ahead < LOOK_AHEAD_HOURS; ahead += 1) {
    const at = new Date(first.getTime() + ahead * HOUR_MS);
    if (replyOpenAt(hours, timeZone, at, her?.exceptions ?? []) && !followUpQuietAt(hours, timeZone, at))
      return at;
  }
  return null;
}

/** « Ce qu'elle a décidé aujourd'hui » (ADR 0208), on her clock. */
export function createNudgeDecisions(deps: {
  readonly reader: NudgeDecisionsReader;
  readonly clock: Clock;
  readonly replyHours?: ReplyHours;
}): (creatorId: CreatorId) => Promise<NudgeDecisionsView> {
  return async (creatorId) => {
    const now = deps.clock.now();
    const her = (await deps.replyHours?.of(creatorId)) ?? null;
    const read = await deps.reader(creatorId, herDayStart(now, her?.timeZone ?? DEFAULT_TIME_ZONE));
    return { ...read, nextLookAt: nextLook(now, her)?.toISOString() ?? null };
  };
}
