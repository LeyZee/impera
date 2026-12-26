import { CreatorIdSchema, type FansOnline, type FansOnlineDay } from '@impera/contracts';

/* Invented creator and figures: no real data. */

export const NORA = CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000a1');

/** 10 fans online all day, `most` at `hour`. */
export const dayOf = (most: number, hour = 21, more: Partial<FansOnlineDay> = {}): FansOnlineDay => ({
  hours: Array.from({ length: 24 }, (_, at) => (at === hour ? most : 10)),
  clear: true,
  ...more,
});

export const onlineOf = (more: Partial<FansOnline> = {}): FansOnline => ({
  creatorId: NORA,
  timeZone: 'Europe/Paris',
  since: '2026-11-02',
  answersOn: null,
  stoppedOn: null,
  refused: false,
  weeks: 4,
  days: [dayOf(29), dayOf(32), dayOf(31), dayOf(34), dayOf(38, 22), dayOf(41, 22), dayOf(48)],
  ...more,
});
