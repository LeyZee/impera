import { z } from 'zod';

import { XApiError, type UploadState, type XFile, type XPublisherOf } from '../../domain/x-publishing';

/**
 * X's official API at her account's name (ADR 0177 § 1). The host is written here, never taken from a setting
 * (ADR 0113 § 2), a redirect is refused, and no address, token or answer is ever logged.
 */
const HOST = 'https://api.x.com';

const TIMEOUT_MS = 15_000;
/** A piece of a video takes longer to hand over than a question to answer. */
const UPLOAD_TIMEOUT_MS = 60_000;
/** Under the 8 MB X takes in one piece. */
const PIECE_BYTES = 4 * 1024 * 1024;
/** Her recent posts read to find one again: a day of hers fits many times. */
const RECENT = 20;

export type XFetch = (url: string, init: RequestInit) => Promise<Response>;

const IdSchema = z.object({ data: z.object({ id: z.string().regex(/^\d{1,19}$/) }) });
const ProcessingSchema = z.object({
  data: z.object({
    processing_info: z
      .object({ state: z.enum(['pending', 'in_progress', 'succeeded', 'failed']) })
      .optional(),
  }),
});
const PostsSchema = z.object({
  data: z.array(z.object({ id: z.string().regex(/^\d{1,19}$/), text: z.string() })).default([]),
});

const STATES: Record<'pending' | 'in_progress' | 'succeeded' | 'failed', UploadState> = {
  pending: 'preparing',
  in_progress: 'preparing',
  succeeded: 'ready',
  failed: 'failed',
};

function parsed<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) throw new XApiError('unavailable');
  return result.data;
}

/** A post as X gives it back: its signs escaped, the address of its media added at the end. */
function plain(text: string): string {
  return text
    .replace(/(\s*https:\/\/t\.co\/\w+)+$/u, '')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
    .normalize('NFC')
    .trim();
}

/** The file cut in pieces X takes, whatever the size our store reads it by. */
async function* pieces(file: XFile): AsyncGenerator<Uint8Array<ArrayBuffer>> {
  let piece = new Uint8Array(PIECE_BYTES);
  let filled = 0;
  for await (const chunk of file.read()) {
    let from = 0;
    while (from < chunk.length) {
      const taken = Math.min(PIECE_BYTES - filled, chunk.length - from);
      piece.set(chunk.subarray(from, from + taken), filled);
      filled += taken;
      from += taken;
      if (filled < PIECE_BYTES) continue;
      yield piece;
      piece = new Uint8Array(PIECE_BYTES);
      filled = 0;
    }
  }
  if (filled > 0) yield piece.slice(0, filled);
}

export function createXPublisher(fetch: XFetch): XPublisherOf {
  return ({ accessToken, accountRef }) => {
    async function call(path: string, init: RequestInit, timeout = TIMEOUT_MS): Promise<unknown> {
      const headers = new Headers(init.headers);
      headers.set('authorization', `Bearer ${accessToken}`);
      let response: Response;
      try {
        response = await fetch(new URL(path, HOST).toString(), {
          ...init,
          headers,
          redirect: 'error',
          signal: AbortSignal.timeout(timeout),
        });
      } catch {
        throw new XApiError('unavailable');
      }
      if (response.ok) {
        // Nothing to read behind a piece handed over; an answer we cannot read is refused where it is needed.
        return response.json().catch(() => null);
      }
      if (response.status === 401) throw new XApiError('unauthorized');
      if (response.status === 402) throw new XApiError('no_credit');
      if (response.status === 429) throw new XApiError('rate_limited');
      throw new XApiError(response.status >= 500 || response.status === 408 ? 'unavailable' : 'refused');
    }
    const json = (body: unknown): RequestInit => ({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

    return {
      async upload(file) {
        const upload = parsed(
          IdSchema,
          await call(
            '/2/media/upload/initialize',
            json({
              media_type: file.mediaType,
              total_bytes: file.bytes,
              media_category: file.mediaType === 'video/mp4' ? 'tweet_video' : 'tweet_image',
            }),
          ),
        ).data.id;
        let index = 0;
        for await (const piece of pieces(file)) {
          const body = new FormData();
          body.set('segment_index', String(index));
          body.set('media', new Blob([piece]));
          await call(`/2/media/upload/${upload}/append`, { method: 'POST', body }, UPLOAD_TIMEOUT_MS);
          index += 1;
        }
        await call(`/2/media/upload/${upload}/finalize`, { method: 'POST' });
        return upload;
      },

      async uploadState(upload) {
        const query = new URLSearchParams({ command: 'STATUS', media_id: upload });
        const { data } = parsed(
          ProcessingSchema,
          await call(`/2/media/upload?${query.toString()}`, { method: 'GET' }),
        );
        // An image has nothing to process.
        return data.processing_info === undefined ? 'ready' : STATES[data.processing_info.state];
      },

      async post(text, uploads) {
        const body = { text, ...(uploads.length > 0 && { media: { media_ids: uploads } }) };
        return parsed(IdSchema, await call('/2/tweets', json(body))).data.id;
      },

      async findPost(text, since) {
        const query = new URLSearchParams({
          max_results: String(RECENT),
          start_time: since.toISOString().replace(/\.\d+Z$/u, 'Z'),
        });
        const path = `/2/users/${encodeURIComponent(accountRef)}/tweets?${query.toString()}`;
        const { data } = parsed(PostsSchema, await call(path, { method: 'GET' }));
        return data.find((post) => plain(post.text) === plain(text))?.id ?? null;
      },
    };
  };
}
