import {
  ContentDropIdSchema,
  CreatorIdSchema,
  newId,
  type NewRelease,
  type ReleaseTexts,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type {
  OwnersNotice,
  PrepareDeps,
  PreparingStanding,
  ReleaseSession,
  WritingRequest,
} from '../../domain/ports';
import { prepareNext } from '../prepare';

const LINA = newId(CreatorIdSchema);
const NOW = new Date('2026-11-20T10:00:00Z');
const session = (intensity = 'soft'): ReleaseSession => ({
  dropId: newId(ContentDropIdSchema),
  sentence: 'Tournée ce matin',
  media: [
    { fileId: newId(ContentDropIdSchema), kind: 'image', intensity, description: 'Une robe rouge.' },
    { fileId: newId(ContentDropIdSchema), kind: 'image', intensity: 'suggestive', description: 'De dos.' },
  ],
});
const GOOD: ReleaseTexts = {
  title: 'la robe rouge',
  context: 'Une robe rouge.',
  story: 'Robe rouge ou jean troué ?',
  post: 'Tu devines ce que je faisais juste avant ?',
  massDm: 'Coucou toi, tu la voyais plus longue ?',
};
const BAD: ReleaseTexts = { ...GOOD, massDm: 'Coucou vous, robe ou jean ?' };

/** Invented creator, sessions, hours and texts only (ADR 0010). */
function world(
  sessions: readonly ReleaseSession[],
  answers: readonly (ReleaseTexts | 'budget' | 'unavailable' | 'failed')[],
  standing: Partial<PreparingStanding> = {},
) {
  const asked: WritingRequest[] = [];
  const written: NewRelease[] = [];
  const told: OwnersNotice[] = [];
  const attempts = new Map(standing.attempts);
  const queue = [...answers];
  const deps: PrepareDeps = {
    book: {
      standing: () =>
        Promise.resolve({
          creatorName: 'Lina',
          timeZone: 'Europe/Paris',
          settings: {
            days: [6],
            storyMinute: 601,
            postMinute: 1111,
            massDmMinute: 1222,
            reviewDays: null,
            quietDays: null,
          },
          takenDays: new Set<string>(),
          releasedDrops: new Set<string>(),
          previousTexts: [],
          ...standing,
          attempts,
        }),
      noteTries: (_creator, dropId, tries, triedAt) => {
        attempts.set(dropId, { tries, triedAt });
        return Promise.resolve();
      },
      prepare: (release) => {
        written.push(release);
        return Promise.resolve(true);
      },
    },
    sessions: () => Promise.resolve(sessions),
    persona: () => Promise.resolve({ creatorName: 'Lina', personaSheet: 'fiche', blocking: () => [] }),
    writer: {
      write: (request) => {
        asked.push(request);
        return Promise.resolve(queue.shift() ?? 'failed');
      },
    },
    mechanics: {
      charmEvery: 4,
      random: () => 0.5,
      recent: () => Promise.resolve([['charm']]),
      record: () => Promise.resolve(),
    },
    tellOwners: (notice) => {
      told.push(notice);
      return Promise.resolve();
    },
  };
  const run = (now = NOW, more: Partial<PrepareDeps> = {}) => prepareNext({ ...deps, ...more }, LINA, now);
  return { run, asked, written, told, attempts };
}

describe('a session becomes a release (ADR 0205 § 7)', () => {
  it('takes the oldest without one, the whole session in the post, one photo in each other part', async () => {
    const [done, next] = [session(), session()];
    const { run, written, asked } = world([done, next], [GOOD], { releasedDrops: new Set([done.dropId]) });
    expect(await run()).toBe('prepared');
    expect(written).toEqual([
      {
        creatorId: LINA,
        sourceDropId: next.dropId,
        title: GOOD.title,
        context: GOOD.context,
        audience: 'fans',
        day: '2026-11-21',
        parts: [
          {
            kind: 'story',
            at: '2026-11-21T09:01:00.000Z',
            text: GOOD.story,
            media: { dropId: next.dropId, fileId: next.media[0]?.fileId },
          },
          {
            kind: 'post',
            at: '2026-11-21T17:31:00.000Z',
            text: GOOD.post,
            media: { dropId: next.dropId, fileId: null },
          },
          {
            kind: 'mass_dm',
            at: '2026-11-21T19:22:00.000Z',
            text: GOOD.massDm,
            media: { dropId: next.dropId, fileId: next.media[1]?.fileId },
          },
        ],
      },
    ]);
    expect(asked[0]?.mechanics.story).not.toBe(asked[0]?.mechanics.post);
  });

  it('asks nothing of the model without a day, with a full week, without a session or a persona', async () => {
    const off = world([session()], [GOOD], { settings: null });
    expect(await off.run()).toBe('off');
    const full = world([session()], [GOOD], { takenDays: new Set(['2026-11-21']) });
    expect(await full.run()).toBe('full');
    expect(await world([], [GOOD]).run()).toBe('nothing');
    const nobody = world([session()], [GOOD]);
    expect(await nobody.run(NOW, { persona: () => Promise.resolve(null) })).toBe('no_persona');
    for (const one of [off, full, nobody]) expect([one.asked, one.attempts.size]).toEqual([[], 0]);
  });

  it('rewrites once, told which rule refused', async () => {
    const { run, asked, written } = world([session()], [BAD, GOOD]);
    expect(await run()).toBe('prepared');
    expect(asked.map((request) => request.refusedBy)).toEqual([[], ['mass_dm_to_a_group']]);
    expect(written).toHaveLength(1);
  });

  it('gives up after two tries hours apart: four calls at most, then the owners are told', async () => {
    const { run, asked, told, written } = world([session()], [BAD, BAD, BAD, BAD, GOOD]);
    expect(await run()).toBe('refused');
    expect(told).toEqual([]);
    expect(await run()).toBe('nothing');
    expect(await run(new Date(NOW.getTime() + 7 * 3_600_000))).toBe('refused');
    expect(told.map((notice) => notice.message.body)).toEqual([
      'Chez Lina. Prépare-la à la main dans Reveal',
    ]);
    expect(await run(new Date(NOW.getTime() + 13 * 3_600_000))).toBe('nothing');
    expect([asked.length, written.length]).toEqual([4, 0]);
  });

  it('does not count a run the day’s budget stopped', async () => {
    const one = session();
    const { run, attempts } = world([one], ['budget', GOOD]);
    expect(await run()).toBe('budget');
    expect(attempts.get(one.dropId)?.tries).toBe(0);
    expect(await run()).toBe('prepared');
  });

  it('does not count a run no model answered, however long the outage (recette 24/12)', async () => {
    const one = session();
    const { run, told, attempts } = world([one], ['unavailable', 'unavailable', 'unavailable', GOOD]);
    for (let outage = 0; outage < 3; outage += 1) expect(await run()).toBe('unavailable');
    expect(attempts.get(one.dropId)?.tries).toBe(0);
    expect(told).toEqual([]);
    expect(await run()).toBe('prepared');
  });

  it('counts the run when the first answer was paid, even if its rewrite finds no model', async () => {
    const one = session();
    const { run, attempts } = world([one], [BAD, 'unavailable']);
    expect(await run()).toBe('refused');
    expect(attempts.get(one.dropId)?.tries).toBe(1);
  });

  it('never prepares a session that shows more than suggestive: told once, the next one takes its turn', async () => {
    const { run, asked, told } = world([session('explicit'), session()], [GOOD]);
    expect(await run()).toBe('unfit');
    expect([asked.length, told.length]).toEqual([0, 1]);
    expect(await run()).toBe('prepared');
    expect(told).toHaveLength(1);
  });
});
