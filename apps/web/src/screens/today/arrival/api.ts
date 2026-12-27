import { HerArrivalSchema, type HerArrival } from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import type { Outcome } from '@/screens/agenda/api';
import { send } from '@/screens/agenda/week-api';

export const HER_ARRIVAL_KEY = ['creator-space', 'arrival'] as const;

/** `GET /v1/creator-space/arrival`: what each new subscriber receives in her name. */
export function useHerArrival(): UseQueryResult<HerArrival> {
  return useQuery({
    queryKey: HER_ARRIVAL_KEY,
    queryFn: async () => {
      const response = await fetch('/v1/creator-space/arrival', { credentials: 'include' });
      if (!response.ok) throw new Error(`GET arrival: ${String(response.status)}`);
      return HerArrivalSchema.parse(await response.json());
    },
    retry: 1,
    retryDelay: 400,
  });
}

/** « J'ai relu »: the versions before her eyes, never one written since. */
export const sayReread = (ids: readonly string[]): Promise<Outcome<null>> =>
  send('POST', '/v1/creator-space/arrival/read', { ids });
