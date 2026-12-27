import { describe, expect, it } from 'vitest';

import { XApiError, type XFile } from '../../../domain/x-publishing';
import { createXPublisher } from '../x-publisher';

const TOKEN = 'jeton-invente';
const MB = 1024 * 1024;

interface Asked {
  readonly url: URL;
  readonly init: RequestInit;
}

function publisher(answer: (asked: Asked) => Response) {
  const asked: Asked[] = [];
  const port = createXPublisher((url, init) => {
    const one = { url: new URL(url), init };
    asked.push(one);
    return Promise.resolve(answer(one));
  })({ accessToken: TOKEN, accountRef: '1000001' });
  return { port, asked };
}

function video(sizes: readonly number[]): XFile {
  return {
    mediaType: 'video/mp4',
    bytes: sizes.reduce((sum, size) => sum + size, 0),
    // eslint-disable-next-line @typescript-eslint/require-await -- a store's stream, in memory
    read: async function* () {
      for (const size of sizes) yield new Uint8Array(size);
    },
  };
}

describe('createXPublisher', () => {
  it('hands a video over in pieces X takes, whatever the store reads', async () => {
    const { port, asked } = publisher(({ url }) =>
      url.pathname.endsWith('/append')
        ? new Response(null, { status: 204 })
        : Response.json({ data: { id: '2000001' } }),
    );
    expect(await port.upload(video([3 * MB, 3 * MB, 3 * MB]))).toBe('2000001');
    expect(asked.map(({ url }) => url.pathname)).toEqual([
      '/2/media/upload/initialize',
      '/2/media/upload/2000001/append',
      '/2/media/upload/2000001/append',
      '/2/media/upload/2000001/append',
      '/2/media/upload/2000001/finalize',
    ]);
    const forms = asked.flatMap(({ init }) => (init.body instanceof FormData ? [init.body] : []));
    expect(forms.map((form) => form.get('segment_index'))).toEqual(['0', '1', '2']);
    const sizes = forms.map((form) => {
      const media = form.get('media');
      return media instanceof Blob ? media.size : 0;
    });
    expect(sizes).toEqual([4 * MB, 4 * MB, MB]);
  });

  it('reads whether a file is ready, an image having nothing to process', async () => {
    const state = (data: object) => publisher(() => Response.json({ data })).port.uploadState('2000001');
    expect(await state({ processing_info: { state: 'in_progress' } })).toBe('preparing');
    expect(await state({ processing_info: { state: 'succeeded' } })).toBe('ready');
    expect(await state({ processing_info: { state: 'failed' } })).toBe('failed');
    expect(await state({})).toBe('ready');
  });

  it('posts at her name, the token in the header only', async () => {
    const { port, asked } = publisher(() => Response.json({ data: { id: '3000001' } }, { status: 201 }));
    expect(await port.post('Une question inventée ?', ['2000001'])).toBe('3000001');
    const [call] = asked;
    expect(call?.url.toString()).toBe('https://api.x.com/2/tweets');
    expect(new Headers(call?.init.headers).get('authorization')).toBe(`Bearer ${TOKEN}`);
    expect(call?.init.body).toBe(
      JSON.stringify({ text: 'Une question inventée ?', media: { media_ids: ['2000001'] } }),
    );
  });

  it('finds a post again behind the address X adds and the signs it escapes', async () => {
    const { port, asked } = publisher(() =>
      Response.json({
        data: [
          { id: '3000002', text: 'Un autre' },
          { id: '3000001', text: 'Café &amp; pluie &lt;3 https://t.co/abc123' },
        ],
      }),
    );
    const since = new Date('2026-12-28T17:00:00.500Z');
    expect(await port.findPost('Café & pluie <3', since)).toBe('3000001');
    expect(await port.findPost('Jamais posté', since)).toBeNull();
    expect(asked[0]?.url.pathname).toBe('/2/users/1000001/tweets');
    expect(asked[0]?.url.searchParams.get('start_time')).toBe('2026-12-28T17:00:00Z');
    expect(await publisher(() => Response.json({ meta: {} })).port.findPost('Rien', since)).toBeNull();
  });

  it('tells a sure refusal from an answer it cannot trust', async () => {
    const kindOf = async (response: Response) => {
      const error: unknown = await publisher(() => response)
        .port.post('Texte', [])
        .catch((caught: unknown) => caught);
      if (!(error instanceof XApiError)) throw new Error('an XApiError was expected');
      return error.kind;
    };
    expect(await kindOf(Response.json({}, { status: 401 }))).toBe('unauthorized');
    expect(await kindOf(Response.json({}, { status: 402 }))).toBe('no_credit');
    expect(await kindOf(Response.json({}, { status: 403 }))).toBe('refused');
    expect(await kindOf(Response.json({}, { status: 429 }))).toBe('rate_limited');
    expect(await kindOf(Response.json({}, { status: 503 }))).toBe('unavailable');
    // X said yes with an answer we cannot read: it may well be public.
    expect(await kindOf(new Response('oui', { status: 201 }))).toBe('unavailable');
  });
});
