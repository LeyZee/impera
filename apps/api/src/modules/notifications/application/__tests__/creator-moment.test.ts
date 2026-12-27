import { CreatorIdSchema, type NotificationRequest } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type { HerWaiting } from '../../domain/ports';
import { notifyCreatorMoment } from '../creator-moment';

const at = (value: string) => new Date(value);
const NOW = at('2026-12-03T17:02:00Z');
const YESTERDAY = at('2026-12-02T17:01:00Z');

async function run({
  came = [],
  questions = [],
  last = YESTERDAY,
  rang = [],
}: {
  came?: HerWaiting['came'];
  questions?: Date[];
  last?: Date | null;
  rang?: [string, Date][];
}): Promise<NotificationRequest[]> {
  const asked: NotificationRequest[] = [];
  await notifyCreatorMoment(
    {
      notices: {
        waitingOn: () =>
          Promise.resolve({
            waiting: {
              redo: { photos: 0, videos: 0, contents: 0, ofOrders: false },
              requests: came.length,
              orders: 0,
              propositions: 0,
              week: null,
              answers: 0,
            },
            came,
          }),
      },
      registry: {
        lastMoment: () => Promise.resolve(last),
        rangAtOnce: () => Promise.resolve(new Map(rang)),
      },
      notify: (request) => {
        asked.push(request);
        return Promise.resolve('rang');
      },
    },
    {
      creatorId: CreatorIdSchema.parse('01900000-0000-7000-8000-000000000001'),
      key: 'moment-1',
      questions,
      phones: [{ userId: 'nora', timeZone: 'Europe/Paris' }],
    },
    NOW,
  );
  return asked;
}

describe('« Ton moment » rings once, for something new', () => {
  const old = { at: at('2026-12-02T09:00:00Z'), keys: [] };
  const today = { at: at('2026-12-03T09:00:00Z'), keys: ['content_request:r-1'] };

  it('stays silent when nothing came since the last one, whatever still waits', async () => {
    expect(await run({ came: [old], questions: [at('2026-12-02T17:00:00Z')] })).toEqual([]);
  });

  it('rings for something new, and counts what waited already with it', async () => {
    const [request, ...others] = await run({ came: [old, today] });
    expect(others).toEqual([]);
    expect(request).toMatchObject({
      reason: 'creator_moment',
      objectKey: 'moment-1',
      message: { body: 'Deux contenus demandés.' },
    });
    expect(await run({ questions: [at('2026-12-03T17:00:00Z')] })).toHaveLength(1);
  });

  it('never asks again what already rang on its own, unless it came again since', async () => {
    expect(await run({ came: [today], rang: [['content_request:r-1', at('2026-12-03T09:04:00Z')]] })).toEqual(
      [],
    );
    expect(
      await run({ came: [today], rang: [['content_request:r-1', at('2026-12-03T08:00:00Z')]] }),
    ).toHaveLength(1);
  });

  it('rings for all of it the first time', async () => {
    expect(await run({ came: [old], last: null })).toHaveLength(1);
  });
});
