import {
  ScriptPerformanceListSchema,
  type CreatorId,
  type ScriptPerformanceDays,
  type ScriptPerformanceList,
} from '@impera/contracts';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

/** `GET /v1/creators/:id/platform-scripts/performance?days=` (owner, her managers): what each script brings. */
export function useScriptResults(
  creatorId: CreatorId,
  days: ScriptPerformanceDays,
): UseQueryResult<ScriptPerformanceList> {
  return useQuery({
    queryKey: ['creators', creatorId, 'script-results', days],
    queryFn: async () => {
      const response = await fetch(
        `/v1/creators/${creatorId}/platform-scripts/performance?days=${String(days)}`,
        { credentials: 'include' },
      );
      if (!response.ok) throw new Error(`GET script performance: ${String(response.status)}`);
      return ScriptPerformanceListSchema.parse(await response.json());
    },
    placeholderData: keepPreviousData,
    retry: 1,
  });
}
