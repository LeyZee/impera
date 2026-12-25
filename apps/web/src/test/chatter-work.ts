import { CreatorIdSchema, type ChatterWork, type ChatterWorkPeriod } from '@impera/contracts';

/** « Son travail dans Reveal » with invented figures, two invented creators (ADR 0010). */
export const NORA = CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000c1');
export const MAYA = CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000c2');

export const MONTH: ChatterWorkPeriod = {
  days: 30,
  from: '2026-11-24',
  to: '2026-12-23',
  buyers: { part: 36, whole: 180 },
  buyersChange: { kind: 'change', by: 5, before: 15 },
  buyersBefore: { part: 24, whole: 160 },
  ppv: { part: 27, whole: 90 },
  ppvChange: { kind: 'change', by: -4, before: 34 },
  ppvBefore: { part: 29, whole: 85 },
  reply: {
    kind: 'measured',
    seconds: 190,
    under5MinPct: 64,
    since: '2026-12-01',
    change: { kind: 'none' },
  },
  messages: { sent: 2940, fromScripts: 510 },
  creators: [
    { creatorId: NORA, buyers: { part: 25, whole: 113 }, ppv: { part: 19, whole: 58 } },
    { creatorId: MAYA, buyers: { part: 11, whole: 67 }, ppv: { part: 8, whole: 32 } },
  ],
};

export const WEEK: ChatterWorkPeriod = {
  ...MONTH,
  days: 7,
  from: '2026-12-17',
  buyers: { part: 11, whole: 50 },
  buyersChange: { kind: 'change', by: 4, before: 18 },
  buyersBefore: { part: 8, whole: 45 },
  ppv: { part: 9, whole: 24 },
  ppvChange: { kind: 'few' },
  ppvBefore: { part: 2, whole: 6 },
  reply: {
    kind: 'measured',
    seconds: 160,
    under5MinPct: 70,
    since: null,
    change: { kind: 'change', by: -50, before: 210 },
  },
  messages: { sent: 720, fromScripts: 130 },
  creators: [
    { creatorId: NORA, buyers: { part: 8, whole: 31 }, ppv: { part: 6, whole: 15 } },
    { creatorId: MAYA, buyers: { part: 3, whole: 19 }, ppv: { part: 3, whole: 9 } },
  ],
};

export const readWork = (over: Partial<ChatterWorkPeriod> = {}, failing = false): ChatterWork => ({
  state: 'read',
  readAt: '2026-12-24T03:07:00.000Z',
  failing,
  periods: [
    { ...WEEK, ...over, days: 7 },
    { ...MONTH, ...over, days: 30 },
  ],
});
