import {
  LyahCutsSchema,
  type LyahCutKind,
  type LyahCuts,
  type LyahCutVerdict,
  type LyahPeriod,
} from '@impera/contracts';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import { LYAH_OVERVIEW_REFRESH_MS } from '../overview/api';

/** `GET /v1/lyah/cuts?period=…` (ADR 0193 § 2), the owner's alone, parsed with the strict contract. */
export function useLyahCuts(period: LyahPeriod): UseQueryResult<LyahCuts> {
  return useQuery({
    queryKey: ['lyah', 'cuts', period],
    queryFn: async () => {
      const response = await fetch(`/v1/lyah/cuts?period=${period}`, { credentials: 'include' });
      if (!response.ok) throw new Error(`GET /v1/lyah/cuts: ${String(response.status)}`);
      return LyahCutsSchema.parse(await response.json());
    },
    refetchInterval: LYAH_OVERVIEW_REFRESH_MS,
    placeholderData: keepPreviousData,
  });
}

export interface CutVerdictInput {
  readonly kind: LyahCutKind;
  readonly id: string;
  readonly creatorId: string;
  readonly verdict: LyahCutVerdict;
}

/** « Coupure bête » / « Coupure juste »: added, the last one counts; the lists and counts are read again. */
export function useCutVerdict(): UseMutationResult<void, Error, CutVerdictInput> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ kind, id, creatorId, verdict }) => {
      const response = await fetch(`/v1/lyah/cuts/${kind}/${id}/verdict`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ creatorId, verdict }),
      });
      if (!response.ok) throw new Error(`PUT /v1/lyah/cuts verdict: ${String(response.status)}`);
    },
    onSettled: () => client.invalidateQueries({ queryKey: ['lyah', 'cuts'] }),
  });
}
