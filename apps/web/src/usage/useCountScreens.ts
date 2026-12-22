import type { Me } from '@impera/contracts';
import { useQuery } from '@tanstack/react-query';
import { useRouterState } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';

import { countScreen, screenUsageQuery } from './api';
import { countedScreen } from './screens';

/** Whose screens are counted: the owner's, on his own account. Never in « Voir comme », which shows someone else's. */
const counts = (user: Me): boolean => user.role === 'owner' && user.viewAs === null;

/**
 * Counts each screen the owner opens (ADR 0201), once it is there. Only the route's pattern leaves the page, never the
 * address. A filter or a tab kept in the address opens no other screen. A failure is silent: it holds nothing back.
 */
export function useCountScreens(user: Me): void {
  const counted = counts(user);
  const settings = useQuery({ ...screenUsageQuery, enabled: counted, staleTime: Infinity });
  const enabled = counted && settings.data?.enabled === true;
  const pattern = useRouterState({
    select: (state) => (state.status === 'idle' ? (state.matches.at(-1)?.fullPath ?? null) : null),
  });
  const last = useRef<string | null>(null);
  useEffect(() => {
    // Off, or a page still loading: nothing. Turned on again, the screen open then is counted.
    if (!enabled) last.current = null;
    if (!enabled || pattern === null || pattern === last.current) return;
    last.current = pattern;
    const screen = countedScreen(pattern);
    if (screen !== null) countScreen(screen).catch(() => undefined);
  }, [enabled, pattern]);
}
