import { z } from 'zod';

import type { SalesFeedResult } from '../../domain/sales-feed';

import { createRevealCrmClient, type RevealCrmOptions } from './client';

/** How many fans of a model are online now, by the bot's documentation of 26/12/2026. */
const ONLINE_FANS = '/v1/models/:id/online-fans';
/** A bound on one count, far above the fans online at once: past it the platform's pages do not end. */
const PAGES_MAX = 20;

/** Never seen filled: who he is stays unread, only that there is one. */
const FanSchema = z.looseObject({}).transform(() => null);
const PageSchema = z.object({
  data: z.array(FanSchema),
  /** Like Reveal's other lists; absent, the list came whole. */
  pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }).nullish(),
});

/**
 * The documentation names the route and not its answer: a bare list or Reveal's usual page, both counted. Any other
 * shape is said unexpected, and the quarter of an hour stays a hole.
 */
const AnswerSchema = z.union([
  z.array(FanSchema).transform((data) => ({ data, pageInfo: null })),
  PageSchema,
]);

export async function countRevealOnlineFans(
  options: RevealCrmOptions & { readonly modelId: string },
): Promise<SalesFeedResult<number>> {
  const { get } = createRevealCrmClient(options);
  const route = { template: ONLINE_FANS, id: options.modelId };
  let count = 0;
  let cursor: string | undefined;
  for (let page = 0; page < PAGES_MAX; page += 1) {
    const read = await get(route, { cursor }, AnswerSchema);
    if (!read.ok) return read;
    count += read.value.data.length;
    const { pageInfo } = read.value;
    if (pageInfo?.hasNextPage !== true) return { ok: true, value: count };
    if (pageInfo.endCursor === null) break;
    cursor = pageInfo.endCursor;
  }
  return { ok: false, failure: { kind: 'unexpected_answer', detail: `${ONLINE_FANS}: pages without end` } };
}
