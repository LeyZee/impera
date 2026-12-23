import type { CreatorTodo } from '@impera/contracts';
import { useQuery } from '@tanstack/react-query';
import { useRouteContext } from '@tanstack/react-router';
import type { JSX } from 'react';

import { todosAcrossQuery } from '@/screens/tracking/api';
import { railLabel, railOf } from '@/shell/nav';
import { Failure } from '@/shell/states';

/**
 * The fans who wait (grande recette 21/11, point 2): « À traiter » of every creator followed, read for « À toi »
 * (ADR 0188), the gravest then the longest waiting, as the server orders them. A read that fails says so: it must
 * never look like « nobody waits », since a possible minor may be among them (grande recette 04/12).
 */
export function useFansWaiting(opensTracking: boolean): {
  readonly fans: readonly CreatorTodo[];
  readonly unread: boolean;
  /** The queue is read: an empty one then means that nobody waits. */
  readonly read: boolean;
  readonly retry: () => void;
} {
  const query = useQuery({ ...todosAcrossQuery, enabled: opensTracking });
  return {
    fans: opensTracking ? (query.data?.items ?? []) : [],
    unread: opensTracking && query.isError && query.data === undefined,
    read: opensTracking && query.data !== undefined,
    retry: () => void query.refetch(),
  };
}

/** Said in place of the fans when their queue could not be read. */
export function FansUnread({ onRetry }: { onRetry: () => void }): JSX.Element {
  const { user } = useRouteContext({ from: '__root__' });
  return (
    <Failure title="Impossible de lire qui t’attend" onRetry={onRetry}>
      {`Ouvre ${railLabel(railOf(user), '/suivi')} ou réessaie dans un instant.`}
    </Failure>
  );
}
