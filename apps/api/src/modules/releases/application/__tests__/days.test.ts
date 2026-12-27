import { ContentDropIdSchema, CreatorIdSchema, newId } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type { PreparingStanding, ReleaseSession } from '../../domain/ports';
import { GIVEN_UP } from '../../domain/prepare';
import { releaseDays, type DaysDeps } from '../days';

const LINA = newId(CreatorIdSchema);
/** A Friday, on her calendar. */
const NOW = new Date('2026-11-20T10:00:00Z');
const session = (intensity: string): ReleaseSession => ({
  dropId: newId(ContentDropIdSchema),
  sentence: null,
  media: [{ fileId: newId(ContentDropIdSchema), kind: 'image', intensity, description: 'Une robe rouge.' }],
});
const SETTINGS = {
  days: [2, 6],
  storyMinute: 601,
  postMinute: 1111,
  massDmMinute: 1222,
  reviewDays: null,
  quietDays: null,
};

/** Invented creator, sessions and hours only (ADR 0010). */
async function read(
  sessions: readonly ReleaseSession[],
  standing: Partial<PreparingStanding> = {},
  persona = true,
  asked: string | null = null,
) {
  let looked = 0;
  const deps: DaysDeps = {
    settings: { inReach: () => Promise.resolve([LINA]) },
    book: {
      standing: () =>
        Promise.resolve({
          creatorName: 'Lina',
          timeZone: 'Europe/Paris',
          settings: SETTINGS,
          takenDays: new Set<string>(),
          releasedDrops: new Set<string>(),
          attempts: new Map(),
          previousTexts: [],
          ...standing,
        }),
    },
    sessions: () => {
      looked += 1;
      return Promise.resolve(sessions);
    },
    sessionAsked: (_, { from, before }) => Promise.resolve(asked !== null && asked >= from && asked < before),
    persona: () =>
      Promise.resolve(persona ? { creatorName: 'Lina', personaSheet: 'fiche', blocking: () => [] } : null),
  };
  const [days] = await releaseDays(deps, { userId: 'u1', ip: null }, NOW);
  return { ...days, looked };
}

describe('her days, as the screens read them', () => {
  it('names the next day without a release, and that a session is ready for it', async () => {
    expect(await read([session('soft')])).toMatchObject({
      creatorId: LINA,
      settings: SETTINGS,
      next: { day: '2026-11-21', lacks: null },
      prepared: false,
    });
    expect(await read([session('soft')], { takenDays: new Set(['2026-11-21']) })).toMatchObject({
      next: { day: '2026-11-24' },
      prepared: true,
    });
    expect(await read([session('soft')], { takenDays: new Set(['2026-11-19']) })).toMatchObject({
      prepared: false,
    });
  });

  it('says a session is missing when each one is out, given up or too bare', async () => {
    const [out, givenUp, waiting] = [session('soft'), session('soft'), session('soft')];
    const standing = {
      releasedDrops: new Set([out.dropId]),
      attempts: new Map([[givenUp.dropId, { tries: GIVEN_UP, triedAt: NOW }]]),
    };
    for (const sessions of [[], [out, givenUp], [session('explicit')]])
      expect((await read(sessions, standing)).next?.lacks).toBe('session');
    // Its second try is still to come: it may be ready for that day.
    const attempts = new Map([[waiting.dropId, { tries: 1, triedAt: NOW }]]);
    expect((await read([waiting], { attempts })).next?.lacks).toBeNull();
    expect((await read([waiting], {}, false)).next?.lacks).toBe('persona');
  });

  it('says one is already asked, so she is never asked twice for the same day (recette 24/12)', async () => {
    const lacks = async (asked: string) => (await read([], {}, true, asked)).next?.lacks;
    expect(await lacks('2026-11-20')).toBe('session_asked');
    // Overdue, or due too late for that day: another one may be asked.
    expect(await lacks('2026-11-19')).toBe('session');
    expect(await lacks('2026-11-21')).toBe('session');
    expect((await read([session('soft')], {}, true, '2026-11-20')).next?.lacks).toBeNull();
  });

  it('looks for no session when no day waits for one', async () => {
    const taken = new Set(['2026-11-21', '2026-11-24']);
    for (const standing of [
      { settings: null },
      { settings: { ...SETTINGS, days: [] } },
      { takenDays: taken },
    ])
      expect(await read([], standing)).toMatchObject({ next: null, looked: 0 });
  });
});
