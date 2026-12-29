import { FansOnlineSchema, type CreatorId, type FansOnline } from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

/** `GET /v1/creators/:id/fans-online`: her fans online by day and hour, the owner's and an active manager's. */
export function useFansOnline(creatorId: CreatorId): UseQueryResult<FansOnline> {
  return useQuery({
    queryKey: ['creators', creatorId, 'fans-online'],
    queryFn: async () => {
      const response = await fetch(`/v1/creators/${creatorId}/fans-online`, { credentials: 'include' });
      if (!response.ok) throw new Error(`GET fans-online: ${String(response.status)}`);
      return FansOnlineSchema.parse(await response.json());
    },
    retry: 1,
    retryDelay: 400,
  });
}
