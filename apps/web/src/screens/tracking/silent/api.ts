import { SilentFansSchema, type SilentFans, type SilentGroup } from '@impera/contracts';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

/** Every list of those who never wrote, whatever is asked of it. */
export const SILENT_KEY = ['silent-fans'] as const;

const REFRESH_MS = 30_000;

export interface SilentAsked {
  /** `null`, every creator the reader follows. */
  readonly creatorId: string | null;
  readonly q: string;
  /** How many lines of each group. */
  readonly shown: Readonly<Record<SilentGroup, number>>;
}

/** `GET /v1/fans/silent`: the subscribers who never wrote, group by group. */
export function useSilentFans({ creatorId, q, shown }: SilentAsked): UseQueryResult<SilentFans> {
  return useQuery({
    queryKey: [...SILENT_KEY, creatorId, q, shown],
    queryFn: async () => {
      const query = new URLSearchParams({
        ...(creatorId !== null && { creatorId }),
        ...(q !== '' && { q }),
        ...Object.fromEntries(Object.entries(shown).map(([group, lines]) => [group, String(lines)])),
      });
      const response = await fetch(`/v1/fans/silent?${query.toString()}`, { credentials: 'include' });
      if (!response.ok) throw new Error(`GET silent fans: ${String(response.status)}`);
      return SilentFansSchema.parse(await response.json());
    },
    refetchInterval: REFRESH_MS,
    placeholderData: keepPreviousData,
  });
}
