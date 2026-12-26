import { INSTAGRAM_CAPTION_MAX, InstagramMediaRefSchema, InstagramStoryRefSchema } from '@impera/contracts';
import type { InstagramMedia, InstagramMediaRef, LiveStory, MediaInsightNumbers } from '@impera/contracts';
import { z } from 'zod';

import {
  InstagramApiError,
  type InstagramAuth,
  type InstagramReaderOf,
} from '../../domain/instagram-account';

/**
 * Instagram's official API with Instagram Login (ADR 0120 § 1): the consent and the reading; `instagram-publisher.ts`
 * publishes. The hosts are written here, never taken from a setting (ADR 0120 § 3), a redirect is refused, and no address, token or answer is ever logged.
 */
const CONSENT_URL = 'https://www.instagram.com/oauth/authorize';
const CODE_URL = 'https://api.instagram.com/oauth/access_token';
export const GRAPH = 'https://graph.instagram.com';
export const VERSION = 'v26.0';

const TIMEOUT_MS = 15_000;
/** Meta's codes for a quota reached. */
const QUOTA_CODES = new Set([4, 17, 32, 613, 80002]);
/** Meta's code for a token it no longer accepts. */
const TOKEN_CODE = 190;

export type InstagramFetch = (url: string, init: RequestInit) => Promise<Response>;

const ErrorBodySchema = z.object({ error: z.object({ code: z.number().optional() }) });

export async function callInstagram(
  fetch: InstagramFetch,
  url: URL,
  init: RequestInit,
  refusal: 'refused' | 'media_unreadable' | 'unavailable',
): Promise<unknown> {
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(url.toString(), {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    body = await response.json();
  } catch {
    throw new InstagramApiError('unavailable');
  }
  if (response.ok) return body;
  const code = ErrorBodySchema.safeParse(body).data?.error.code;
  if (code === TOKEN_CODE) throw new InstagramApiError('unauthorized');
  if (response.status === 429 || (code !== undefined && QUOTA_CODES.has(code))) {
    throw new InstagramApiError('rate_limited');
  }
  throw new InstagramApiError(response.status >= 500 ? 'unavailable' : refusal);
}

export function parsed<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) throw new InstagramApiError('unavailable');
  return result.data;
}

/** Meta documents some answers as an object, others as `{ data: [object] }`: both are read. */
const first = (body: unknown): unknown => {
  const list = z.object({ data: z.array(z.unknown()).min(1) }).safeParse(body);
  return list.success ? list.data.data[0] : body;
};

const CodeTokenSchema = z.object({
  access_token: z.string().min(1),
  permissions: z.union([z.string(), z.array(z.string())]),
});
const LongTokenSchema = z.object({ access_token: z.string().min(1), expires_in: z.number().positive() });
const MeSchema = z.object({ user_id: z.string().min(1).max(64), username: z.string().min(1).max(64) });

export function createInstagramAuth(fetch: InstagramFetch, now: () => Date): InstagramAuth {
  const graph = (path: string, query: Record<string, string>) => {
    const url = new URL(path, GRAPH);
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
    return url;
  };
  const longLived = (body: unknown) => {
    const token = parsed(LongTokenSchema, body);
    return {
      accessToken: token.access_token,
      expiresAt: new Date(now().getTime() + token.expires_in * 1000),
    };
  };
  return {
    consentUrl({ appId, redirectUri, state, scopes }) {
      const url = new URL(CONSENT_URL);
      url.searchParams.set('client_id', appId);
      url.searchParams.set('redirect_uri', redirectUri);
      url.searchParams.set('response_type', 'code');
      url.searchParams.set('scope', scopes.join(','));
      url.searchParams.set('state', state);
      // She chooses the account she grants, even when another one is signed in on this device.
      url.searchParams.set('force_reauth', 'true');
      return url.toString();
    },

    async exchange({ appId, secret, redirectUri, code }) {
      const form = new URLSearchParams({
        client_id: appId,
        client_secret: secret,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
        code,
      });
      const short = parsed(
        CodeTokenSchema,
        first(await callInstagram(fetch, new URL(CODE_URL), { method: 'POST', body: form }, 'refused')),
      );
      const token = longLived(
        await callInstagram(
          fetch,
          graph('/access_token', {
            grant_type: 'ig_exchange_token',
            client_secret: secret,
            access_token: short.access_token,
          }),
          { method: 'GET' },
          'refused',
        ),
      );
      const me = parsed(
        MeSchema,
        first(
          await callInstagram(
            fetch,
            graph(`/${VERSION}/me`, { fields: 'user_id,username', access_token: token.accessToken }),
            { method: 'GET' },
            'refused',
          ),
        ),
      );
      const granted = Array.isArray(short.permissions) ? short.permissions : short.permissions.split(',');
      return {
        ...token,
        accountRef: me.user_id,
        username: me.username,
        granted: granted.map((scope) => scope.trim()).filter((scope) => scope !== ''),
      };
    },

    async refresh(accessToken) {
      return longLived(
        await callInstagram(
          fetch,
          graph('/refresh_access_token', { grant_type: 'ig_refresh_token', access_token: accessToken }),
          { method: 'GET' },
          'refused',
        ),
      );
    },
  };
}

const MediaListSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      media_type: z.enum(['IMAGE', 'VIDEO', 'CAROUSEL_ALBUM']),
      media_product_type: z.string().optional(),
      caption: z.string().optional(),
      timestamp: z.string(),
      permalink: z.string().optional(),
    }),
  ),
});
const InsightsSchema = z.object({
  data: z.array(z.object({ name: z.string(), values: z.array(z.object({ value: z.number() })).min(1) })),
});
const StoryListSchema = z.object({ data: z.array(z.object({ id: z.string(), timestamp: z.string() })) });

const MEDIA_METRICS = ['views', 'reach', 'likes', 'comments', 'shares', 'saved', 'reposts'];
/** Her media of the last two weeks fit in one page. */
const PAGE = 100;

function instant(timestamp: string): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) throw new InstagramApiError('unavailable');
  return date.toISOString();
}

function kindOf(media: z.infer<typeof MediaListSchema>['data'][number]): InstagramMedia['kind'] {
  if (media.media_type === 'CAROUSEL_ALBUM') return 'carousel';
  // Every video of an account is a Reel today.
  return media.media_type === 'VIDEO' || media.permalink?.includes('/reel/') === true ? 'reel' : 'photo';
}

export function createInstagramReader(fetch: InstagramFetch): InstagramReaderOf {
  return (accessToken, onCall) => {
    const kinds = new Map<InstagramMediaRef, InstagramMedia['kind']>();
    const get = (
      path: string,
      query: Record<string, string>,
      refusal: 'media_unreadable' | 'unavailable',
    ) => {
      const url = new URL(`/${VERSION}${path}`, GRAPH);
      for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
      url.searchParams.set('access_token', accessToken);
      onCall();
      return callInstagram(fetch, url, { method: 'GET' }, refusal);
    };
    const metrics = async (ref: string, names: readonly string[]) => {
      const body = parsed(
        InsightsSchema,
        await get(`/${encodeURIComponent(ref)}/insights`, { metric: names.join(',') }, 'media_unreadable'),
      );
      return new Map(body.data.map((metric) => [metric.name, metric.values[0]?.value]));
    };

    return {
      capabilities: { read: true, publish: false },

      async listMedia(since) {
        const body = parsed(
          MediaListSchema,
          await get(
            '/me/media',
            {
              fields: 'id,media_type,media_product_type,caption,timestamp,permalink',
              limit: String(PAGE),
            },
            'unavailable',
          ),
        );
        return body.data
          .filter((media) => media.media_product_type !== 'STORY')
          .map((media) => {
            const ref = InstagramMediaRefSchema.parse(media.id);
            const kind = kindOf(media);
            kinds.set(ref, kind);
            return {
              ref,
              kind,
              caption: media.caption?.slice(0, INSTAGRAM_CAPTION_MAX) ?? null,
              publishedAt: instant(media.timestamp),
            };
          })
          .filter((media) => Date.parse(media.publishedAt) >= since.getTime());
      },

      async readInsights(ref): Promise<MediaInsightNumbers> {
        const reel = kinds.get(ref) === 'reel';
        const read = await metrics(ref, reel ? [...MEDIA_METRICS, 'reels_skip_rate'] : MEDIA_METRICS);
        // A number Meta does not give is never made up as a zero.
        const need = (name: string): number => {
          const value = read.get(name);
          if (value === undefined) throw new InstagramApiError('media_unreadable');
          return value;
        };
        const skip = read.get('reels_skip_rate');
        return {
          views: need('views'),
          reach: need('reach'),
          likes: need('likes'),
          comments: need('comments'),
          shares: need('shares'),
          saves: need('saved'),
          reposts: read.get('reposts') ?? null,
          // Meta gives a percentage; we keep a part of one.
          skipRate: reel && skip !== undefined ? Math.min(1, Math.max(0, skip / 100)) : null,
        };
      },

      async listLiveStories() {
        const list = parsed(
          StoryListSchema,
          await get('/me/stories', { fields: 'id,timestamp' }, 'unavailable'),
        );
        const stories: LiveStory[] = [];
        for (const story of list.data) {
          try {
            const read = await metrics(story.id, ['views', 'reach']);
            const views = read.get('views');
            const reach = read.get('reach');
            if (views === undefined || reach === undefined) continue;
            stories.push({
              ref: InstagramStoryRefSchema.parse(story.id),
              publishedAt: instant(story.timestamp),
              views,
              reach,
            });
          } catch (error) {
            // Under five viewers Meta refuses the numbers of a story: it is left for the next reading.
            if (!(error instanceof InstagramApiError) || error.kind !== 'media_unreadable') throw error;
          }
        }
        return stories;
      },
    };
  };
}
