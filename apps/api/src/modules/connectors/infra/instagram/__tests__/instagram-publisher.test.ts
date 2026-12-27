import { describe, expect, it } from 'vitest';

import { InstagramApiError } from '../../../domain/instagram-account';
import { createInstagramPublisher } from '../instagram-publisher';

const TOKEN = 'jeton-invente';

function publisher(answer: unknown, status = 200) {
  const asked: { readonly url: URL; readonly method: string; readonly body: URLSearchParams | null }[] = [];
  const port = createInstagramPublisher((url, init) => {
    const body = init.body instanceof URLSearchParams ? init.body : null;
    asked.push({ url: new URL(url), method: init.method ?? 'GET', body });
    return Promise.resolve(Response.json(answer, { status }));
  })({ accessToken: TOKEN, accountRef: '17840000000000001' });
  return { port, asked };
}

describe('createInstagramPublisher', () => {
  it('prepares a Reel on her account, the token in the body and never in the address', async () => {
    const { port, asked } = publisher({ id: '18000000000000001' });
    const file = { type: 'video', url: 'https://files.example/reel.mp4' } as const;
    expect(await port.prepare({ kind: 'reel', file, caption: 'Légende' })).toBe('18000000000000001');
    const [call] = asked;
    expect(call?.url.toString()).toBe('https://graph.instagram.com/v26.0/17840000000000001/media');
    expect(Object.fromEntries(call?.body ?? [])).toEqual({
      media_type: 'REELS',
      video_url: file.url,
      share_to_feed: 'true',
      caption: 'Légende',
      access_token: TOKEN,
    });
  });

  it('prepares a story without words, and a carousel from its files', async () => {
    const { port, asked } = publisher({ id: '18000000000000002' });
    const image = { type: 'image', url: 'https://files.example/photo.jpg' } as const;
    await port.prepare({ kind: 'story', file: image });
    await port.prepareCarouselFile(image);
    await port.prepareCarousel(['1', '2'], 'Légende');
    const [story, item, group] = asked.map((call) => Object.fromEntries(call.body ?? []));
    expect(story).toEqual({ media_type: 'STORIES', image_url: image.url, access_token: TOKEN });
    expect(item).toEqual({ is_carousel_item: 'true', image_url: image.url, access_token: TOKEN });
    expect(group).toEqual({
      media_type: 'CAROUSEL',
      children: '1,2',
      caption: 'Légende',
      access_token: TOKEN,
    });
  });

  it('reads the quota left and the state of a draft', async () => {
    const limit = publisher({
      data: [{ quota_usage: 48, config: { quota_total: 50, quota_duration: 86400 } }],
    });
    expect(await limit.port.publicationsLeft()).toBe(2);
    for (const [status_code, state] of [
      ['IN_PROGRESS', 'preparing'],
      ['FINISHED', 'ready'],
      ['PUBLISHED', 'published'],
      ['EXPIRED', 'failed'],
      ['ERROR', 'failed'],
    ]) {
      expect(await publisher({ status_code }).port.containerState('1')).toBe(state);
    }
  });

  it('publishes a draft by its id', async () => {
    const { port, asked } = publisher({ id: '18000000000000003' });
    expect(await port.publish('18000000000000001')).toBe('18000000000000003');
    expect(asked[0]?.url.pathname).toBe('/v26.0/17840000000000001/media_publish');
    expect(asked[0]?.body?.get('creation_id')).toBe('18000000000000001');
  });

  it('tells a sure refusal from an answer it cannot trust, without its words nor the token', async () => {
    const kindOf = async (answer: unknown, status: number) => {
      const error: unknown = await publisher(answer, status)
        .port.publish('1')
        .catch((caught: unknown) => caught);
      if (!(error instanceof InstagramApiError)) throw new Error('an InstagramApiError was expected');
      expect(error.message).not.toContain(TOKEN);
      return error.kind;
    };
    expect(await kindOf({ error: { code: 190 } }, 400)).toBe('unauthorized');
    expect(await kindOf({ error: { code: 4 } }, 400)).toBe('rate_limited');
    expect(await kindOf({ error: { code: 9004 } }, 400)).toBe('refused');
    expect(await kindOf({ error: {} }, 503)).toBe('unavailable');
    // Meta said yes with an answer we cannot read: it may well be public.
    expect(await kindOf({}, 200)).toBe('unavailable');
  });
});
