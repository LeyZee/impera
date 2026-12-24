import {
  PublicationsTodaySchema,
  PublicationsWeekSchema,
  type Publication,
  type PublicationsToday,
  type PublicationsWeek,
} from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import type { z } from 'zod';

import { channelGesture } from '@/creators/telegram/week/api';

/**
 * Publications (ADR 0181): `GET /v1/publications` (À faire) and `GET /v1/publications/week?week=` (Semaine), the
 * owner's. Every answer is parsed with the contract. A gesture on a publication goes to its network's own route, named
 * by its `source`: the screen adds no route of its own.
 */

export class PublicationsError extends Error {
  constructor(detail: string) {
    super(`Les publications ne se lisent pas (${detail})`);
    this.name = 'PublicationsError';
  }
}

async function read<T>(url: string, schema: z.ZodType<T>): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { credentials: 'include' });
  } catch {
    throw new PublicationsError('réseau');
  }
  if (!response.ok) throw new PublicationsError(String(response.status));
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new PublicationsError('réponse inattendue');
  return parsed.data;
}

/** Every query of the screen starts with this key: a gesture refreshes them all. */
export const PUBLICATIONS_KEY = 'publications';

export function usePublicationsToday(): UseQueryResult<PublicationsToday> {
  return useQuery({
    queryKey: [PUBLICATIONS_KEY, 'today'],
    queryFn: () => read('/v1/publications', PublicationsTodaySchema),
    // What leaves soon changes with the hour: read again every minute while the screen is open.
    refetchInterval: 60_000,
    retry: 1,
    retryDelay: 400,
  });
}

/** One week's read, for a screen that reads several at once (Diffusion › Sources). */
export const publicationsWeekQuery = (
  week: string,
): {
  readonly queryKey: readonly string[];
  readonly queryFn: () => Promise<PublicationsWeek>;
  readonly retry: number;
  readonly retryDelay: number;
} => ({
  queryKey: [PUBLICATIONS_KEY, 'week', week],
  queryFn: () => read(`/v1/publications/week?week=${encodeURIComponent(week)}`, PublicationsWeekSchema),
  retry: 1,
  retryDelay: 400,
});

export function usePublicationsWeek(week: string): UseQueryResult<PublicationsWeek> {
  return useQuery(publicationsWeekQuery(week));
}

/** « Valider » on one publication, by its network's own route (her channel's review, ADR 0162 § 3.3). */
export async function validatePublication(publication: Publication): Promise<void> {
  // Her channel's post is the only source today; another network adds its case to `PublicationSource` and here.
  const { postId } = publication.source;
  await channelGesture(publication.creatorId, postId, { gesture: 'validate' });
}
