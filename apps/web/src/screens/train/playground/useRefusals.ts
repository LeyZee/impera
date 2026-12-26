import type { PlaygroundRefusals, Verdict } from '@impera/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { PlaygroundError, type PlaygroundClient, type PlaygroundErrorCode } from './client';
import type { Playground } from './usePlayground';

/** How often the screen asks for the answers under way: each takes about 20 s. */
const WRITING_POLL_MS = 2_000;

export interface RefusalsQuery {
  readonly view: PlaygroundRefusals | undefined;
  readonly busy: boolean;
  readonly error: PlaygroundErrorCode | undefined;
  replay(ids: readonly string[]): Promise<PlaygroundRefusals | null>;
  judge(id: string, verdict: Verdict): Promise<PlaygroundRefusals | null>;
  undo(id: string): Promise<PlaygroundRefusals | null>;
}

/** The refusals of who is played; the invented persona's are not kept (ADR 0103 § 7), nothing is asked for it. */
export function useRefusals(pg: Playground): RefusalsQuery {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PlaygroundErrorCode | undefined>(undefined);
  const played = pg.state?.persona.played ?? null;
  // A new rating may be a refusal, or a correction that changes her: asked again after each.
  const key = ['playground', 'refusals', played?.versionId, pg.state?.rate.rated, pg.state?.pending === null];
  const query = useQuery({
    queryKey: key,
    queryFn: () => pg.client.refusals(),
    enabled: played !== null,
    placeholderData: (previous) => (played === null ? undefined : previous),
    retry: false,
    refetchInterval: ({ state }) =>
      state.data?.refusals.some((r) => r.state === 'writing') === true ? WRITING_POLL_MS : false,
  });

  const run = async (
    call: (client: PlaygroundClient) => Promise<PlaygroundRefusals>,
  ): Promise<PlaygroundRefusals | null> => {
    setBusy(true);
    setError(undefined);
    try {
      // A read under way would put the list back as it was before this gesture.
      await queryClient.cancelQueries({ queryKey: key });
      const view = await call(pg.client);
      queryClient.setQueryData(key, view);
      // A verdict fills her bank, or empties it.
      void queryClient.invalidateQueries({ queryKey: ['playground', 'bank'] });
      return view;
    } catch (cause) {
      setError(cause instanceof PlaygroundError ? cause.code : 'failed');
      void query.refetch();
      return null;
    } finally {
      setBusy(false);
    }
  };

  return {
    view: played === null ? undefined : query.data,
    busy,
    error,
    replay: (ids) => run((client) => client.replayRefusals(ids)),
    judge: (id, verdict) => run((client) => client.judgeRefusal(id, verdict)),
    undo: (id) => run((client) => client.undoRefusal(id)),
  };
}
