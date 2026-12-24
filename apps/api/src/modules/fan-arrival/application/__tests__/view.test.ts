import { CreatorIdSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type { ArrivalFacts } from '../../domain/ports';
import type { Arrival } from '../../domain/rate';
import type { TextVersion } from '../../domain/trial';
import { arrivalView } from '../view';

/* Invented figures and texts only (ADR 0010). */
const hers = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000c1');
const at = (day: string): Date => new Date(`${day}T12:00:00Z`);

const arrived = (day: string, wrote: boolean): Arrival => ({
  day,
  arrivedAt: at(day),
  wroteAt: wrote ? new Date(at(day).getTime() + 3_600_000) : null,
  touchedAt: null,
  answeredAt: null,
  welcomesBefore: 1,
});
const version = (day: string, slot: TextVersion['slot']): TextVersion => ({
  id: `0199f2a0-0000-7000-8000-0000000000${day.slice(-2)}`,
  slot,
  texts: ['Coucou toi'],
  media: 'none',
  mediaSeconds: null,
  delaySeconds: null,
  pasted: true,
  at: at(day),
});
const facts: ArrivalFacts = {
  timeZone: 'Europe/Paris',
  firstReadAt: at('2026-02-01'),
  versions: [version('2026-03-01', 'welcome_1'), version('2026-03-10', 'welcome_2')],
  seen: null,
  arrivals: [arrived('2026-03-05', false), arrived('2026-03-12', true), arrived('2026-03-13', false)],
  officialByDay: new Map(),
};

describe('the page of a new subscriber’s arrival', () => {
  it('says one rate only: while a trial is on the page, its own days are the large figure', () => {
    for (const now of ['2026-03-20', '2026-04-02']) {
      const page = arrivalView(hers, facts, at(now));
      expect(page.trial?.after).toMatchObject({ arrived: 2, wrote: 1 });
      expect(page.rate).toEqual(page.trial?.after);
    }
  });

  it('gives what the platform sends for the two slots it knows, an empty welcome being none', () => {
    const seen = { welcome: '', welcomeDelaySeconds: null, openers: ['Salut'], at: at('2026-03-20') };
    const { slots } = arrivalView(hers, { ...facts, seen }, at('2026-03-20'));
    expect(slots.map((one) => one.seen?.texts ?? null)).toEqual([null, ['Salut'], [], null, null]);
  });
});
