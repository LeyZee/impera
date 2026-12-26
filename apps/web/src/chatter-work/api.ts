import { ChatterWorkSchema, type ChatterWork } from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

/** « Son travail dans Reveal » of one member, or the session's own (`null`); the server decides who reads whom. */
export function useChatterWork(memberId: string | null): UseQueryResult<ChatterWork> {
  return useQuery({
    queryKey: ['team', 'platform-work', memberId],
    queryFn: async () => {
      const url =
        memberId === null
          ? '/v1/team/my-platform-work'
          : `/v1/team/members/${encodeURIComponent(memberId)}/platform-work`;
      const response = await fetch(url, { credentials: 'include' });
      if (!response.ok) throw new Error(`GET platform-work: ${String(response.status)}`);
      return ChatterWorkSchema.parse(await response.json());
    },
    retry: false,
  });
}
