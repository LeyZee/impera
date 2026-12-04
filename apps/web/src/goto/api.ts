import { FAN_GOTO_MIN, FanGotoPageSchema, type FanGotoItem } from '@impera/contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

/** How long typing rests before the fans are asked: one request per word, not per letter. */
const SETTLE_MS = 200;

/** `GET /v1/fans/goto?q=`: a few fans per creator this account follows, within the rules of her fan list. */
async function fetchFans(q: string): Promise<FanGotoItem[]> {
  const response = await fetch(`/v1/fans/goto?${new URLSearchParams({ q }).toString()}`, {
    credentials: 'include',
  });
  if (!response.ok) throw new Error(`GET /v1/fans/goto: ${String(response.status)}`);
  return FanGotoPageSchema.parse(await response.json()).items;
}

/** The fans for what is typed, once it rests and reaches the server's minimum; empty otherwise. */
export function useGotoFans(typed: string): { readonly fans: FanGotoItem[]; readonly isLoading: boolean } {
  const [settled, setSettled] = useState(typed.trim());
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(typed.trim());
    }, SETTLE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [typed]);
  const enabled = settled.length >= FAN_GOTO_MIN;
  const found = useQuery({
    queryKey: ['goto', 'fans', settled],
    queryFn: () => fetchFans(settled),
    enabled,
    retry: false,
    staleTime: 30_000,
  });
  return { fans: enabled ? (found.data ?? []) : [], isLoading: enabled && found.isFetching };
}
