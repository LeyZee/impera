import {
  ChannelPlannedPostIdSchema,
  CreatorIdSchema,
  type ChannelPlannedPost,
  type ChannelWeek,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { channelPostAsPublication, telegramPublications } from './publications';

/* An invented creator and her invented channel (ADR 0010). */
const CREATOR = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-000000000001');
const MEDIA = '0199f2a0-0000-7000-8000-0000000000a1';

function planned(extra: Partial<ChannelPlannedPost> = {}): ChannelPlannedPost {
  return {
    id: ChannelPlannedPostIdSchema.parse('0199f2a0-0000-7000-8000-00000000aa01'),
    creatorId: CREATOR,
    day: '2026-12-04',
    window: { from: 1140, until: 1260 },
    at: '2026-12-04T19:20:00.000Z',
    role: 'main',
    kind: 'main',
    theme: 'evening',
    draft: {
      kind: 'post',
      segments: [
        { text: 'Ce soir  je ', style: 'plain' },
        { text: 'teste', style: 'bold' },
      ],
      link: null,
      html: 'Ce soir je <b>teste</b>',
    },
    mediaId: MEDIA,
    why: null,
    repost: true,
    state: 'planned',
    locked: false,
    review: null,
    replacesId: null,
    reason: null,
    sentAt: null,
    ...extra,
  };
}

const week = (posts: ChannelPlannedPost[]): ChannelWeek => ({
  week: '2026-11-30',
  posts,
  reviewed: 0,
  total: posts.length,
  thumbnails: {
    [MEDIA]: {
      dropId: '0199f2a0-0000-7000-8000-0000000000b1',
      fileId: '0199f2a0-0000-7000-8000-0000000000c1',
    },
  },
});

describe('a post of her channel on the Publications screen (ADR 0179)', () => {
  it('reads unread while nobody put a hand on it, with its words, its picture and its reuse', () => {
    const post = planned();
    expect(channelPostAsPublication(post, week([post]))).toEqual({
      id: `telegram:${post.id}`,
      source: { kind: 'telegram_channel_post', postId: post.id },
      creatorId: CREATOR,
      network: 'telegram',
      kind: 'channel_post',
      at: post.at,
      day: '2026-12-04',
      state: 'to_review',
      text: 'Ce soir je teste',
      thumbnail: week([]).thumbnails[MEDIA],
      reused: true,
      reviewedBy: null,
      reason: null,
    });
  });

  it('reads read once validated, and says by whom', () => {
    const post = planned({
      review: { action: 'validated', byName: 'Charles', at: '2026-12-04T10:00:00.000Z' },
    });
    expect(channelPostAsPublication(post, week([post]))).toMatchObject({
      state: 'reviewed',
      reviewedBy: 'Charles',
    });
  });

  it('keeps the channel’s state once it left or failed, with its reason', () => {
    const post = planned({ state: 'failed', reason: 'Telegram a refusé le message', review: null });
    expect(channelPostAsPublication(post, week([post]))).toMatchObject({
      state: 'failed',
      reason: 'Telegram a refusé le message',
    });
  });

  it('shows a poll by its question, a text not written yet as none', () => {
    const poll = planned({
      kind: 'poll',
      draft: { kind: 'poll', question: 'Rouge ou noir ce soir ?', options: ['Rouge', 'Noir'] },
    });
    expect(channelPostAsPublication(poll, week([poll])).text).toBe('Rouge ou noir ce soir ?');
    const empty = planned({ draft: null, mediaId: null });
    expect(channelPostAsPublication(empty, week([empty]))).toMatchObject({ text: null, thumbnail: null });
  });

  it('gives no publication for a creator without a channel', async () => {
    const source = telegramPublications({ channelWeek: () => Promise.resolve(null) });
    await expect(source.week(CREATOR, '2026-11-30')).resolves.toEqual([]);
  });
});
