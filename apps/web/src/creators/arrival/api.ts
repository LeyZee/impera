import {
  FanArrivalSchema,
  type CreatorId,
  type FanArrival,
  type NewArrivalTextBody,
} from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

export const arrivalKey = (creatorId: CreatorId) => ['creators', creatorId, 'arrival'] as const;

/** `GET /v1/creators/:id/arrival`: who writes back, her trial and her texts, the owner's and an active manager's. */
export function useArrival(creatorId: CreatorId): UseQueryResult<FanArrival> {
  return useQuery({
    queryKey: arrivalKey(creatorId),
    queryFn: async () => {
      const response = await fetch(`/v1/creators/${creatorId}/arrival`, { credentials: 'include' });
      if (!response.ok) throw new Error(`GET arrival: ${String(response.status)}`);
      return FanArrivalSchema.parse(await response.json());
    },
    retry: 1,
    retryDelay: 400,
  });
}

/** `POST …/arrival/texts`, each body under its own id: a replay writes nothing twice. `null`, refused or not reached. */
export async function saveArrivalTexts(
  creatorId: CreatorId,
  bodies: readonly NewArrivalTextBody[],
): Promise<FanArrival | null> {
  let last: FanArrival | null = null;
  try {
    for (const body of bodies) {
      const response = await fetch(`/v1/creators/${creatorId}/arrival/texts`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) return null;
      last = FanArrivalSchema.parse(await response.json());
    }
    return last;
  } catch {
    return null;
  }
}
