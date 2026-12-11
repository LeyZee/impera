import { LyahOverviewSchema, type LyahOverview, type LyahPeriod } from '@impera/contracts';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

/** Lyah › Aperçu reloads at the pace of « Lyah aujourd'hui »: a minute. */
export const LYAH_OVERVIEW_REFRESH_MS = 60_000;

/** `GET /v1/lyah/overview?period=…`, the owner's alone, parsed with the strict contract. */
export function useLyahOverview(period: LyahPeriod): UseQueryResult<LyahOverview> {
  return useQuery({
    queryKey: ['lyah', 'overview', period],
    queryFn: async () => {
      const response = await fetch(`/v1/lyah/overview?period=${period}`, { credentials: 'include' });
      if (!response.ok) throw new Error(`GET /v1/lyah/overview: ${String(response.status)}`);
      return LyahOverviewSchema.parse(await response.json());
    },
    refetchInterval: LYAH_OVERVIEW_REFRESH_MS,
    placeholderData: keepPreviousData,
  });
}
