import { TimeWasterBodySchema, type TimeWasterInputBody, type TimeWasterSetting } from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

export const timeWasterKey = (creatorId: string): readonly string[] => ['creators', creatorId, 'time-waster'];
const path = (creatorId: string): string => `/v1/creators/${encodeURIComponent(creatorId)}/time-waster`;

/** `GET /v1/creators/:id/time-waster` (owner): her rule, `null` while nobody is ever a time waster. */
export function useTimeWaster(creatorId: string): UseQueryResult<TimeWasterSetting | null> {
  return useQuery({
    queryKey: timeWasterKey(creatorId),
    queryFn: async (): Promise<TimeWasterSetting | null> => {
      const response = await fetch(path(creatorId), { credentials: 'include' });
      if (!response.ok) throw new Error(`GET time-waster: ${String(response.status)}`);
      return TimeWasterBodySchema.parse(await response.json()).settings;
    },
  });
}

/** `PUT /v1/creators/:id/time-waster` (owner): her rule, `null` to remove it; `false` when refused or not reached. */
export async function saveTimeWaster(
  creatorId: string,
  settings: TimeWasterInputBody['settings'],
): Promise<boolean> {
  try {
    const response = await fetch(path(creatorId), {
      method: 'PUT',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ settings } satisfies TimeWasterInputBody),
    });
    return response.ok;
  } catch {
    return false;
  }
}
