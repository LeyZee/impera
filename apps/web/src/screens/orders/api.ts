import {
  CreatorCustomOrderSchema,
  CreatorCustomOrdersSchema,
  type CamOutcomeBody,
  type CreatorCustomOrder,
  type CustomOrderId,
  type DecideCustomOrderBody,
} from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

/* Her fans' orders in her app (maquette « Commandes de fans », Charles 06/12/2026). The server holds the truth. */

const BASE = '/v1/creator-space/custom-orders';
export const HER_ORDERS_KEY = ['creator-space', 'custom-orders'] as const;

/**
 * `GET /v1/creator-space/custom-orders`: read again each minute, a request may arrive or be paid; often while
 * what she dropped for one is on its way, so that « En route » ends by itself.
 */
export function useHerOrders(): UseQueryResult<CreatorCustomOrder[]> {
  return useQuery({
    queryKey: HER_ORDERS_KEY,
    queryFn: async () => {
      const response = await fetch(BASE, { credentials: 'include' });
      if (!response.ok) throw new Error(`GET ${BASE}: ${String(response.status)}`);
      return CreatorCustomOrdersSchema.parse(await response.json()).orders;
    },
    refetchInterval: (query) =>
      query.state.data?.some((order) => order.drop?.ready === false) === true ? 5_000 : 60_000,
    retry: 1,
  });
}

/** Why her answer did not go: already answered elsewhere (409), or anything else. */
export class AnswerRefused extends Error {
  constructor(readonly kind: 'already' | 'failed') {
    super(kind);
  }
}

/** Her answer: yes at a price, or no; the order as it now stands. */
export async function decideHerOrder(
  id: CustomOrderId,
  body: DecideCustomOrderBody,
): Promise<CreatorCustomOrder> {
  const response = await fetch(`${BASE}/${id}/decision`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (response.status === 409) throw new AnswerRefused('already');
  if (!response.ok) throw new AnswerRefused('failed');
  return CreatorCustomOrderSchema.parse(await response.json());
}

/** « Le soir de la cam », once it has started: made, or he did not come; the order as it now stands. */
export async function sayCamOutcome(id: CustomOrderId, body: CamOutcomeBody): Promise<CreatorCustomOrder> {
  const response = await fetch(`${BASE}/${id}/cam-outcome`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (response.status === 409) throw new AnswerRefused('already');
  if (!response.ok) throw new AnswerRefused('failed');
  return CreatorCustomOrderSchema.parse(await response.json());
}

/** « Je n'y arriverai pas à temps »: the agency is told once; said again, nothing more. */
export async function sayLate(id: CustomOrderId): Promise<CreatorCustomOrder> {
  const response = await fetch(`${BASE}/${id}/late`, {
    method: 'POST',
    credentials: 'include',
  });
  if (response.status === 409) throw new AnswerRefused('already');
  if (!response.ok) throw new AnswerRefused('failed');
  return CreatorCustomOrderSchema.parse(await response.json());
}
