import type { KycSlot } from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { FanKycRefused, fanKycKey, fetchFanKyc } from './api';

/** A fact the agent learns comes with one of his messages: read again now and then, like the reader. */
const REFRESH_MS = 30_000;

/** A server that does not answer is asked again, three times; one that refuses (403, 404) is not. */
export const retryKyc = (failures: number, error: unknown): boolean =>
  !(error instanceof FanKycRefused) && failures < 3;

/** Read again every 30 s, unless the server refused: then never, until the reader opens him again. */
export const kycRefreshMs = (error: unknown): number | false =>
  error instanceof FanKycRefused ? false : REFRESH_MS;

/**
 * The canvas lines left, one read shared by the fan's sheet and its summary line. Never read for a creator (ADR 0023):
 * `enabled` is false for her, and the server would answer her 403.
 */
export function useFanKyc(
  creatorId: string,
  fanId: string,
  enabled: boolean,
): UseQueryResult<KycSlot[], unknown> {
  return useQuery({
    queryKey: fanKycKey(creatorId, fanId),
    queryFn: () => fetchFanKyc(creatorId, fanId),
    enabled,
    retry: retryKyc,
    refetchInterval: (q) => kycRefreshMs(q.state.error),
  });
}
