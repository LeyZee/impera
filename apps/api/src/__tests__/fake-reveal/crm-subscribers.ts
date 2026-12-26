import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

/**
 * FakeReveal's subscribers (`/v1/subscribers`), invented (ADR 0010). Reveal's bot documentation of 2026-12-26 says who is
 * listed, by `status`, and that each comes with his conversation, his offer and what he spent; the names of the fields and
 * the paging are not in it, so chosen here as every other list has them.
 */
export interface FakeSubscriber {
  readonly memberId: string;
  readonly subscribedAt: string;
  /** Active when absent. */
  readonly expired?: boolean;
}

export interface FakeSubscribers {
  /** Her subscribers as they stand now. */
  set(modelId: string, subscribers: readonly FakeSubscriber[]): void;
  /** The next page asked from this one on gets no answer, or one of another shape. */
  breakAt(page: number, as: 'silent' | 'odd'): void;
  mend(): void;
}

const Query = z.object({
  modelId: z.string().min(1),
  status: z.enum(['active', 'expired', 'all']).default('active'),
  take: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().regex(/^\d+$/u).optional(),
});

export function createFakeSubscribers(
  app: FastifyInstance,
  world: { readonly inScope: (modelId: string) => boolean },
): FakeSubscribers {
  const byModel = new Map<string, readonly FakeSubscriber[]>();
  let broken: { page: number; as: 'silent' | 'odd' } | null = null;

  app.get('/v1/subscribers', (request, reply) => {
    const query = Query.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'invalid_query' });
    const { modelId, status, take, cursor } = query.data;
    if (!world.inScope(modelId)) return reply.code(403).send({ error: 'forbidden' });
    const from = Number(cursor ?? '0');
    if (broken !== null && from / take >= broken.page)
      return broken.as === 'odd' ? { data: [{ fan: 'x' }] } : reply.code(504).send({ message: 'timeout' });
    const items = (byModel.get(modelId) ?? []).filter(
      (one) => status === 'all' || (one.expired === true) === (status === 'expired'),
    );
    const to = from + take;
    return {
      data: items.slice(from, to).map((one) => ({
        memberId: one.memberId,
        conversationId: `conversation_${one.memberId}`,
        subscribedAt: one.subscribedAt,
        status: one.expired === true ? 'expired' : 'active',
        offer: null,
        totalSpent: 0,
      })),
      pageInfo: { hasNextPage: to < items.length, endCursor: to < items.length ? String(to) : null },
    };
  });

  return {
    set: (modelId, subscribers) => void byModel.set(modelId, subscribers),
    breakAt(page, as) {
      broken = { page, as };
    },
    mend() {
      broken = null;
    },
  };
}
