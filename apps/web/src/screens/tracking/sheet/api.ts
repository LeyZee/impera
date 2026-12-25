import { FanCardViewSchema, FanSalesViewSchema, type FanSales } from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import type { CardChange } from '../card/api';
import { cardError } from '../card/model';

/** A purchase comes with one of his messages: read again now and then, like the rest of the sheet. */
const REFRESH_MS = 30_000;

/** A server that refuses (403, 404) is not asked again until the reader opens him again. */
export class FanSalesRefused extends Error {}

const query = (creatorId: string): string => new URLSearchParams({ creatorId }).toString();

/** `GET /v1/fans/:id/sales`: what he buys; `null` when nothing of his money may guide who writes to him. */
async function fetchFanSales(creatorId: string, fanId: string): Promise<FanSales | null> {
  const response = await fetch(`/v1/fans/${encodeURIComponent(fanId)}/sales?${query(creatorId)}`, {
    credentials: 'include',
  });
  if (response.status === 403 || response.status === 404)
    throw new FanSalesRefused(`GET sales: ${String(response.status)}`);
  if (!response.ok) throw new Error(`GET sales: ${String(response.status)}`);
  return FanSalesViewSchema.parse(await response.json()).sales;
}

/** Never read for a creator (ADR 0063): `enabled` is false for her, and the server would refuse her. */
export function useFanSales(
  creatorId: string,
  fanId: string,
  enabled: boolean,
): UseQueryResult<FanSales | null> {
  return useQuery({
    queryKey: ['fan-sales', creatorId, fanId],
    queryFn: () => fetchFanSales(creatorId, fanId),
    enabled,
    retry: (failures, error) => !(error instanceof FanSalesRefused) && failures < 3,
    refetchInterval: (read) => (read.state.error instanceof FanSalesRefused ? false : REFRESH_MS),
  });
}

/** `POST /v1/fans/:id/card/notes`: a note the team leaves on him; answers his card. */
export async function addFanNote(creatorId: string, fanId: string, note: string): Promise<CardChange> {
  try {
    const response = await fetch(`/v1/fans/${encodeURIComponent(fanId)}/card/notes?${query(creatorId)}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ note }),
    });
    if (!response.ok) {
      const answer: unknown = await response.json().catch(() => null);
      return { ok: false, message: cardError(response.status, answer) };
    }
    return { ok: true, view: FanCardViewSchema.parse(await response.json()) };
  } catch {
    return { ok: false, message: cardError(0, null) };
  }
}
