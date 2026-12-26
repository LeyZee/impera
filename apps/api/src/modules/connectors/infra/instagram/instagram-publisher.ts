import { InstagramMediaRefSchema } from '@impera/contracts';
import { z } from 'zod';

import type { ContainerState, InstagramFile, InstagramPublisherOf } from '../../domain/instagram-publishing';

import { callInstagram, GRAPH, parsed, VERSION, type InstagramFetch } from './instagram-api';

/** Meta's ids are numbers, longer than a safe integer: kept as text. */
const IdSchema = z.object({ id: z.string().regex(/^\d{1,64}$/) });
const StateSchema = z.object({
  status_code: z.enum(['EXPIRED', 'ERROR', 'FINISHED', 'IN_PROGRESS', 'PUBLISHED']),
});
const LimitSchema = z.object({
  data: z
    .array(
      z.object({
        quota_usage: z.number().int().nonnegative(),
        config: z.object({ quota_total: z.number().int().nonnegative() }),
      }),
    )
    .min(1),
});

const STATES: Record<z.infer<typeof StateSchema>['status_code'], ContainerState> = {
  IN_PROGRESS: 'preparing',
  FINISHED: 'ready',
  PUBLISHED: 'published',
  ERROR: 'failed',
  EXPIRED: 'failed',
};

const addressOf = (file: InstagramFile): Record<string, string> =>
  file.type === 'video' ? { video_url: file.url } : { image_url: file.url };

/**
 * Publishing with Instagram Login (ADR 0057 § 1): a draft, its state, then `media_publish`. The token of a writing
 * travels in the body, never in an address.
 */
export function createInstagramPublisher(fetch: InstagramFetch): InstagramPublisherOf {
  return ({ accessToken, accountRef }) => {
    const account = `/${VERSION}/${encodeURIComponent(accountRef)}`;
    const read = (path: string, fields: string) => {
      const url = new URL(path, GRAPH);
      url.searchParams.set('fields', fields);
      url.searchParams.set('access_token', accessToken);
      return callInstagram(fetch, url, { method: 'GET' }, 'unavailable');
    };
    const write = async (edge: 'media' | 'media_publish', fields: Record<string, string>) => {
      const body = new URLSearchParams({ ...fields, access_token: accessToken });
      const url = new URL(`${account}/${edge}`, GRAPH);
      return parsed(IdSchema, await callInstagram(fetch, url, { method: 'POST', body }, 'refused')).id;
    };

    return {
      async publicationsLeft() {
        const [limit] = parsed(
          LimitSchema,
          await read(`${account}/content_publishing_limit`, 'quota_usage,config'),
        ).data;
        return limit === undefined ? 0 : Math.max(0, limit.config.quota_total - limit.quota_usage);
      },

      prepare(post) {
        const file = addressOf(post.file);
        if (post.kind === 'photo') return write('media', { ...file, caption: post.caption });
        if (post.kind === 'story') return write('media', { ...file, media_type: 'STORIES' });
        return write('media', { ...file, media_type: 'REELS', share_to_feed: 'true', caption: post.caption });
      },

      prepareCarouselFile: (file) =>
        write('media', {
          ...addressOf(file),
          is_carousel_item: 'true',
          ...(file.type === 'video' && { media_type: 'VIDEO' }),
        }),

      prepareCarousel: (files, caption) =>
        write('media', { media_type: 'CAROUSEL', children: files.join(','), caption }),

      async containerState(container) {
        const body = await read(`/${VERSION}/${encodeURIComponent(container)}`, 'status_code');
        return STATES[parsed(StateSchema, body).status_code];
      },

      publish: async (container) =>
        InstagramMediaRefSchema.parse(await write('media_publish', { creation_id: container })),
    };
  };
}
