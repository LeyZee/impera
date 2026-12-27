import { calendarDayAt, type ChatterWork, type TeamMemberId } from '@impera/contracts';

import { chatterWork, type ChatterWorkStore } from '../domain/chatter-periods';
import { ChatterWorkMemberNotFound } from '../domain/errors';
import type { Clock } from '../domain/ports';
import { SALES_FEED_TIME_ZONES } from '../domain/sale-days';

/** The one platform that counts a member's work today (`GET /v1/chatter-stats`). */
const PLATFORM = 'reveal';

export type ReadChatterWork = (userId: string, memberId: TeamMemberId | null) => Promise<ChatterWork>;

/** « Son travail dans Reveal » of one member (`null`: himself), for the one who asks; out of reach, he does not exist (404). */
export const createReadChatterWork =
  (store: ChatterWorkStore, clock: Clock): ReadChatterWork =>
  async (userId, memberId) => {
    const source = await store.source(userId, memberId, PLATFORM);
    if (source === null) throw new ChatterWorkMemberNotFound();
    const { self, linked } = source;
    if (linked === null) return { state: 'unlinked' };
    const today = calendarDayAt(clock.now(), SALES_FEED_TIME_ZONES[PLATFORM]);
    return chatterWork(linked.state, today, linked.read, { self, minCount: linked.minCount });
  };
