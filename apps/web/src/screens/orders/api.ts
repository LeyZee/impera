import {
  CreatorCustomOrderSchema,
  CreatorCustomOrdersSchema,
  TicketSlotsSchema,
  type CamOutcomeBody,
  type CreatorCustomOrder,
  type CustomOrderId,
  type DecideCustomOrderBody,
  type TicketSlots,
} from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { z } from 'zod';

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

/** Why her answer did not go: already answered elsewhere, a cam's hour no longer free (both 409), or anything else. */
export class AnswerRefused extends Error {
  constructor(readonly kind: 'already' | 'hour' | 'failed') {
    super(kind);
  }
}

/** What she reads then. */
export const ANSWER_REFUSED: Readonly<Record<AnswerRefused['kind'], string>> = {
  already: 'Cette demande a déjà eu sa réponse.',
  hour: 'Cette heure n’est plus libre. Choisis-en une autre.',
  failed: 'Ta réponse n’est pas partie. Réessaie dans un instant.',
};

const RefusalSchema = z.object({ error: z.object({ code: z.string() }) });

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
  if (response.status === 409) {
    const said = RefusalSchema.safeParse(await response.json().catch(() => null));
    throw new AnswerRefused(
      said.success && said.data.error.code === 'custom_order_cam_time_conflict' ? 'hour' : 'already',
    );
  }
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

/**
 * `late`, « Je n'y arriverai pas à temps »: the agency is told once; said again, nothing more. `away`, « J'ai un
 * empêchement »: her cam's hour is freed and her team finds another one with him.
 */
export async function sayTrouble(id: CustomOrderId, trouble: 'late' | 'away'): Promise<CreatorCustomOrder> {
  const response = await fetch(`${BASE}/${id}/${trouble}`, {
    method: 'POST',
    credentials: 'include',
  });
  if (response.status === 409) throw new AnswerRefused('already');
  if (!response.ok) throw new AnswerRefused('failed');
  return CreatorCustomOrderSchema.parse(await response.json());
}

/** Her days where a cam that long fits, for « Une autre heure » on a ticket (ADR 0211). */
export function useHerSlots(minutes: number | null): UseQueryResult<TicketSlots> {
  return useQuery({
    queryKey: [...HER_ORDERS_KEY, 'slots', minutes],
    queryFn: async () => {
      const response = await fetch(`${BASE}/slots?minutes=${String(minutes)}`, { credentials: 'include' });
      if (!response.ok) throw new Error(`GET ${BASE}/slots: ${String(response.status)}`);
      return TicketSlotsSchema.parse(await response.json());
    },
    enabled: minutes !== null,
    retry: 1,
  });
}

/** « Il me manque une info »: asked once to whoever has the fan. */
export async function askInfo(id: CustomOrderId, question: string): Promise<void> {
  const response = await fetch(`${BASE}/${id}/info`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ question }),
  });
  if (response.status === 409) throw new AnswerRefused('already');
  if (!response.ok) throw new AnswerRefused('failed');
}
