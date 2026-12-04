import { CreatorIdSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type { PublicationsSource, SourcedPublication } from '../../domain/ports';
import { publicationsToday, publicationsWeek } from '../publications';

/* Invented creators (ADR 0010). */
const LEA = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-000000000001');
const NINA = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-000000000002');

const post = (creatorId: typeof LEA, at: string, state: SourcedPublication['state']): SourcedPublication => ({
  id: `telegram:${creatorId}:${at}`,
  source: { kind: 'telegram_channel_post', postId: '0199f2a0-0000-7000-8000-00000000aa01' },
  creatorId,
  network: 'telegram',
  kind: 'channel_post',
  at,
  day: at.slice(0, 10),
  state,
  text: null,
  thumbnail: null,
  reused: false,
  reviewedBy: null,
  reason: null,
});

function source(asked: string[]): PublicationsSource {
  return {
    network: 'telegram',
    week: (creatorId, monday) => {
      asked.push(`${creatorId}@${monday}`);
      return Promise.resolve(
        monday === '2026-11-30'
          ? [post(creatorId, '2026-12-04T19:00:00.000Z', creatorId === LEA ? 'to_review' : 'reviewed')]
          : [],
      );
    },
  };
}

const creators = () =>
  Promise.resolve([
    { id: LEA, name: 'Léa', timezone: 'Europe/Paris' },
    { id: NINA, name: 'Nina', timezone: 'Europe/Paris' },
  ]);

describe('publicationsToday', () => {
  it('reads each creator’s week through each source and names her', async () => {
    const asked: string[] = [];
    const view = await publicationsToday(
      { creators, sources: [source(asked)] },
      new Date('2026-12-04T17:00:00Z'),
    );
    expect(asked).toEqual([`${LEA}@2026-11-30`, `${NINA}@2026-11-30`]);
    expect(view.toReview.map((one) => one.creatorName)).toEqual(['Léa']);
    expect(view.upcoming.map((one) => one.creatorName)).toEqual(['Nina']);
    expect(view.verdict).toMatchObject({ tone: 'urgent', reason: 'leaves_soon_unread' });
  });

  it('says every network is not wired when no source is plugged', async () => {
    const view = await publicationsToday({ creators, sources: [] }, new Date('2026-12-04T17:00:00Z'));
    expect(view.toReview).toEqual([]);
    expect(view.networks.every((one) => !one.wired)).toBe(true);
    expect(view.verdict.tone).toBe('calm');
  });
});

describe('publicationsWeek', () => {
  it('names the week by its Monday, whatever day is asked', async () => {
    const asked: string[] = [];
    const week = await publicationsWeek({ creators, sources: [source(asked)] }, '2026-12-03');
    expect(week.week).toBe('2026-11-30');
    expect(week.publications).toHaveLength(2);
    expect(asked).toEqual([`${LEA}@2026-11-30`, `${NINA}@2026-11-30`]);
  });
});
