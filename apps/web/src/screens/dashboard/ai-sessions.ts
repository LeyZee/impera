import { AiSessionListSchema, type AiSession } from '@impera/contracts';
import { queryOptions, useQuery } from '@tanstack/react-query';

/** A session's expiry moves by the hour: reading it again every five minutes is plenty. */
const REFRESH_MS = 300_000;

/**
 * `GET /v1/settings/ai-sessions`, owner only (audit métier, robustesse, 06/12): each AI account's session and when its
 * token dies, for « À faire ». Parsed with the contract; a failure says nothing rather than a wrong alarm.
 */
export const aiSessionsQuery = queryOptions({
  queryKey: ['ai-sessions'],
  queryFn: async (): Promise<AiSession[]> => {
    const response = await fetch('/v1/settings/ai-sessions', { credentials: 'include' });
    if (!response.ok) throw new Error(`GET /v1/settings/ai-sessions: ${String(response.status)}`);
    return AiSessionListSchema.parse(await response.json()).sessions;
  },
  retry: 1,
});

/** The AI sessions, read for the owner only; undefined until it answers, or while it fails. */
export function useAiSessions(enabled: boolean): readonly AiSession[] | undefined {
  return useQuery({ ...aiSessionsQuery, enabled, refetchInterval: REFRESH_MS }).data;
}
