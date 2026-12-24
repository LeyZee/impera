import {
  ApiErrorSchema,
  FanSourcesReadSchema,
  type FanBoost,
  type FanBoostBody,
  type FanSourceHoursBody,
  type FanSourceLink,
  type FanSourceSettingsPatch,
  type FanSourceSpan,
  type FanSourcesRead,
  type Publication,
  type TrackingLinkPlacement,
} from '@impera/contracts';
import {
  keepPreviousData,
  useQueries,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useState } from 'react';

import { mondayOf } from '@/scheduling/time';
import { publicationsWeekQuery } from '@/screens/publications/api';

/**
 * `/v1/creators/:id/fan-sources` (ADR 0206): what each source brings her, and what the owner notes beside it. Every
 * answer is parsed with the contract: a shape the screen does not expect reads as the server not answering.
 */

const UNAVAILABLE = 'Le serveur ne répond pas. Réessaie dans un instant.';

const path = (creatorId: string): string => `/v1/creators/${encodeURIComponent(creatorId)}/fan-sources`;
const queryKey = (creatorId: string): readonly string[] => ['fan-sources', creatorId];

export function useFanSources(creatorId: string, days: FanSourceSpan): UseQueryResult<FanSourcesRead> {
  return useQuery({
    queryKey: [...queryKey(creatorId), days],
    queryFn: async () => {
      const response = await fetch(`${path(creatorId)}?days=${String(days)}`, { credentials: 'include' });
      if (!response.ok) throw new Error(`GET fan-sources: ${String(response.status)}`);
      return FanSourcesReadSchema.parse(await response.json());
    },
    // Another span keeps the one on screen until it is there.
    placeholderData: keepPreviousData,
    refetchInterval: 5 * 60_000,
    retry: 1,
    retryDelay: 400,
  });
}

/** What went out under her name over these days, whatever the network; nothing where it does not read. */
export function usePublished(creatorId: string, days: readonly string[]): readonly Publication[] {
  const weeks = [...new Set(days.map(mondayOf))];
  return useQueries({
    queries: weeks.map(publicationsWeekQuery),
    combine: (results) =>
      results
        .flatMap(({ data }) => data?.publications ?? [])
        .filter((one) => one.creatorId === creatorId && one.state === 'sent'),
  });
}

const REFUSALS: Readonly<Record<string, string>> = {
  fan_sources_day_unprocessable: 'Ce jour n’est pas encore arrivé.',
  fan_boosts_full_conflict: 'Tu as noté le nombre maximal de boosts.',
  fan_boost_not_found: 'Ce boost n’existe plus : recharge la page.',
  tracking_link_not_found: 'Ce lien de suivi n’existe plus : recharge la page.',
};

async function refusalIn(response: Response): Promise<string> {
  if (response.status === 401) return 'Ta session a expiré. Reconnecte-toi.';
  const error = ApiErrorSchema.safeParse(await response.json().catch(() => null));
  return (error.success ? REFUSALS[error.data.error.code] : undefined) ?? UNAVAILABLE;
}

export interface Writing {
  readonly busy: boolean;
  /** Why the last write did not happen, in words. */
  readonly refusal: string | null;
  /** True once written and read again. */
  readonly hours: (hours: FanSourceHoursBody['hours']) => Promise<boolean>;
  readonly settings: (patch: FanSourceSettingsPatch) => Promise<boolean>;
  readonly boost: (id: FanBoost['id'], boost: FanBoostBody) => Promise<boolean>;
  readonly removeBoost: (id: FanBoost['id']) => Promise<boolean>;
  readonly place: (link: FanSourceLink, placement: TrackingLinkPlacement | null) => Promise<boolean>;
}

/** What the owner notes: his hours, his boosts, where a link is placed. */
export function useWriting(creatorId: string): Writing {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const send = async (method: string, to: string, body?: unknown): Promise<boolean> => {
    setBusy(true);
    setRefusal(null);
    try {
      const response = await fetch(`${path(creatorId)}/${to}`, {
        method,
        credentials: 'include',
        ...(body !== undefined && {
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      });
      if (!response.ok) {
        setRefusal(await refusalIn(response));
        return false;
      }
      await client.invalidateQueries({ queryKey: queryKey(creatorId) });
      return true;
    } catch {
      setRefusal(UNAVAILABLE);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return {
    busy,
    refusal,
    hours: (hours) => send('PUT', 'hours', { hours }),
    settings: (patch) => send('PATCH', 'settings', patch),
    boost: (id, boost) => send('PUT', `boosts/${encodeURIComponent(id)}`, boost),
    removeBoost: (id) => send('DELETE', `boosts/${encodeURIComponent(id)}`),
    place: ({ platform, platformLinkId }, placement) =>
      send('PUT', `links/${platform}/${encodeURIComponent(platformLinkId)}`, { placement }),
  };
}
