import { z } from 'zod';

import type { PlatformSubscribersOf } from '../../domain/subscribers';

import { createRevealCrmClient, type RevealCrmOptions } from './client';

const PATH = '/v1/subscribers';
const TAKE = '100';

const instant = z.iso.datetime({ offset: true });

/**
 * Reveal's bot documentation (26/12/2026) names the list and not its fields: his id is asked for under the name every
 * other answer gives it, the date under the names Reveal uses for one. An answer without them is refused whole, never guessed.
 */
const SubscriberSchema = z
  .object({
    memberId: z.string().min(1),
    subscribedAt: instant.optional(),
    startedAt: instant.optional(),
    createdAt: instant.optional(),
  })
  .transform(({ memberId, subscribedAt, startedAt, createdAt }, context) => {
    const since = subscribedAt ?? startedAt ?? createdAt;
    if (since === undefined) {
      context.addIssue({ code: 'custom', message: 'no subscription date', path: ['subscribedAt'] });
      return z.NEVER;
    }
    return { platformFanId: memberId, subscribedAt: new Date(since) };
  });

const PageSchema = z.object({
  data: z.array(SubscriberSchema),
  pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
});

/** Her subscribers of now with the agency's key: read only. */
export function createRevealSubscribers(options: RevealCrmOptions): PlatformSubscribersOf {
  const { get } = createRevealCrmClient(options);

  return (modelId) => ({
    async page(after) {
      const read = await get(
        PATH,
        { modelId, status: 'active', take: TAKE, cursor: after ?? undefined },
        PageSchema,
      );
      if (!read.ok) return read;
      const { data, pageInfo } = read.value;
      if (pageInfo.hasNextPage && (pageInfo.endCursor === null || pageInfo.endCursor === after))
        return { ok: false, failure: { kind: 'unexpected_answer', detail: `${PATH}: pages without end` } };
      return {
        ok: true,
        value: { subscribers: data, next: pageInfo.hasNextPage ? pageInfo.endCursor : null },
      };
    },
  });
}
