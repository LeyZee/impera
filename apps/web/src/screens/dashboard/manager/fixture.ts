import { CalendarSchema, type Calendar } from '@impera/contracts';

export const ZONE = 'Europe/Paris';
export const id = (n: number): string => `01a17ff2-0000-7000-8000-${String(n).padStart(12, '0')}`;
export const [LINA, MAYA] = [id(1), id(2)] as const;
export const [UN, DEUX] = [id(11), id(12)] as const;
/** Tuesday 27 October 2026, in winter time: 20:40 in Paris. */
export const NOW = new Date('2026-10-27T19:40:00.000Z');
export const at = (hour: number): string =>
  new Date(Date.parse('2026-10-27T00:00:00+01:00') + hour * 3_600_000).toISOString();

const slots = [
  { name: 'Matin', startMinute: 120, endMinute: 600 },
  { name: 'Journée', startMinute: 600, endMinute: 1080 },
  { name: 'Soirée', startMinute: 1080, endMinute: 1320 },
  { name: 'Nuit', startMinute: 1320, endMinute: 120 },
];

export const shift = (memberId: string, creatorId: string, from: number, to: number): unknown => ({
  memberId,
  creatorId,
  startsAt: at(from),
  endsAt: at(to),
});

/** An invented agency of two creators, its créneaux 18 h to 22 h and 22 h to 2 h (ADR 0010). */
export function calendar(patch: Record<string, unknown> = {}, toFill: unknown[] = []): Calendar {
  const account = (n: number, creatorId: string, creatorName: string): unknown => ({
    id: id(n),
    creatorId,
    creatorName,
    platform: 'reveal',
    handle: `compte_${String(n)}`,
    archived: false,
  });
  return CalendarSchema.parse({
    view: 'agency',
    settings: {
      timeZone: ZONE,
      accessMarginMinutes: 15,
      versions: [{ id: null, effectiveAt: null, slots, seats: [] }],
    },
    creators: [
      { id: LINA, name: 'Lina', archived: false },
      { id: MAYA, name: 'Maya', archived: false },
    ],
    members: [
      { id: UN, displayName: 'Chatteur Un', color: null },
      { id: DEUX, displayName: 'Chatteur Deux', color: null },
    ],
    shifts: [shift(UN, LINA, 18, 22), shift(DEUX, LINA, 22, 26), shift(DEUX, MAYA, 22, 26)],
    agent: [],
    agency: {
      accounts: [account(21, LINA, 'Lina'), account(22, MAYA, 'Maya')],
      toFill,
      aiAlone: [],
      workload: [],
      coverage: [],
    },
    ...patch,
  });
}
