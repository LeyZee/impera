import { z } from 'zod';

import type { UploadState, XFile, XPublisherOf } from '../../domain/x-publishing';

import { callX, parsed, type XFetch } from './x-api';

/** Posting at her account's name (ADR 0177 § 1), over the calls of `x-api.ts`. */

/** A piece of a video takes longer to hand over than a question to answer. */
const UPLOAD_TIMEOUT_MS = 60_000;
/** Under the 8 MB X takes in one piece. */
const PIECE_BYTES = 4 * 1024 * 1024;
/** Her recent posts read to find one again: a day of hers fits many times. */
const RECENT = 20;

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
    const call = (path: string, init: RequestInit, timeout?: number) =>
      callX(fetch, `Bearer ${accessToken}`, path, init, timeout);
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
