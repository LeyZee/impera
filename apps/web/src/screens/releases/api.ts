import {
  ApiErrorSchema,
  HerReleaseReviewAnswerSchema,
  HerReleaseSchema,
  HerReleasesSchema,
  ReleaseDaysListSchema,
  ReleaseReviewsSchema,
  ReleaseSchema,
  ReleaseSettingsSchema,
  ReleasesSchema,
  type EditReleasePartBody,
  type HerRelease,
  type HerReleaseReview,
  type CreatorId,
  type Release,
  type ReleaseDays,
  type ReleaseId,
  type ReleasePartKind,
  type ReleaseReview,
  type ReleaseSaying,
  type ReleaseSettings,
} from '@impera/contracts';
import { useQuery, useQueryClient, type QueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';
import type { z } from 'zod';

/**
 * Her releases (ADR 0205): `GET /v1/releases` for the owner and an active manager, `GET /v1/creator-space/releases` for
 * her, and the gestures of each. Every answer is parsed with the contract. Nothing here sends anything to Reveal.
 */

/** A gesture the server refused, in its own sentence (« Son heure n’est pas encore passée »). */
export class ReleaseRefused extends Error {}

const FAILED = 'Le serveur ne répond pas. Réessaie dans un instant : rien n’a changé.';

async function send<T>(url: string, schema: z.ZodType<T>, method = 'GET', body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      credentials: 'include',
      ...(body === undefined
        ? {}
        : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new ReleaseRefused(FAILED);
  }
  const answer: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const refusal = ApiErrorSchema.safeParse(answer);
    const said = refusal.success && response.status < 500 ? refusal.data.error.message : null;
    throw new ReleaseRefused(said === null ? FAILED : `${said}.`);
  }
  const parsed = schema.safeParse(answer);
  if (!parsed.success) throw new ReleaseRefused(FAILED);
  return parsed.data;
}

export const RELEASES_KEY = ['releases'] as const;
const DAYS_KEY = [...RELEASES_KEY, 'days'] as const;
const REVIEWS_KEY = [...RELEASES_KEY, 'reviews'] as const;
export const HER_RELEASES_KEY = ['creator-space', 'releases'] as const;

/** What passes its hour, or is taken back by her, changes with the minute: read again while the screen is open. */
const AGAIN_MS = 60_000;
/** What followed a release moves with the fans who write: no need to count them every minute. */
const REVIEW_AGAIN_MS = 10 * 60_000;

export function useReleases(enabled = true): UseQueryResult<Release[]> {
  return useQuery({
    queryKey: RELEASES_KEY,
    queryFn: async () => (await send('/v1/releases', ReleasesSchema)).releases,
    enabled,
    refetchInterval: AGAIN_MS,
    retry: 1,
    retryDelay: 400,
  });
}

/** Her days and hours, the next one to come and what it lacks: the server's to say (ADR 0205 § 7). */
export function useReleaseDays(): UseQueryResult<ReleaseDays[]> {
  return useQuery({
    // Under the releases: a gesture on one may free its day, or take it.
    queryKey: DAYS_KEY,
    queryFn: async () => (await send('/v1/release-days', ReleaseDaysListSchema)).creators,
    refetchInterval: AGAIN_MS,
    retry: 1,
    retryDelay: 400,
  });
}

/** What followed the last release of each creator in reach (ADR 0205 § 8). */
export function useReleaseReviews(): UseQueryResult<ReleaseReview[]> {
  return useQuery({
    queryKey: REVIEWS_KEY,
    queryFn: async () => (await send('/v1/release-reviews', ReleaseReviewsSchema)).reviews,
    refetchInterval: REVIEW_AGAIN_MS,
    retry: 1,
    retryDelay: 400,
  });
}

/** Hers: who wrote to her after it; `null` when there is nothing to say. */
export function useHerReleaseReview(): UseQueryResult<HerReleaseReview | null> {
  return useQuery({
    queryKey: [...HER_RELEASES_KEY, 'review'],
    queryFn: async () =>
      (await send('/v1/creator-space/release-review', HerReleaseReviewAnswerSchema)).review,
    refetchInterval: REVIEW_AGAIN_MS,
    retry: 1,
    retryDelay: 400,
  });
}

/** What her next day lacks is the server's to say: read again once a session is asked of her. */
export const readDaysAgain = (client: QueryClient): Promise<void> =>
  client.invalidateQueries({ queryKey: DAYS_KEY });

export const saveReleaseSettings = (
  creatorId: CreatorId,
  settings: ReleaseSettings,
): Promise<ReleaseSettings> =>
  send(`/v1/creators/${creatorId}/release-settings`, ReleaseSettingsSchema, 'PUT', settings);

export function useHerReleases(): UseQueryResult<HerRelease[]> {
  return useQuery({
    queryKey: HER_RELEASES_KEY,
    queryFn: async () => (await send('/v1/creator-space/releases', HerReleasesSchema)).releases,
    refetchInterval: AGAIN_MS,
    retry: 1,
    retryDelay: 400,
  });
}

type Named = Pick<Release, 'id' | 'creatorId'>;
const agencyUrl = (release: Named): string => `/v1/creators/${release.creatorId}/releases/${release.id}`;

/** One yes: the parts that go out, the others set aside. */
export const approveRelease = (release: Named, parts: readonly ReleasePartKind[]): Promise<Release> =>
  send(`${agencyUrl(release)}/approve`, ReleaseSchema, 'POST', { parts });

export const editReleasePart = (
  release: Named,
  part: ReleasePartKind,
  edit: EditReleasePartBody,
): Promise<Release> => send(`${agencyUrl(release)}/parts/${part}`, ReleaseSchema, 'PATCH', edit);

/** What a person did or saw in Reveal. */
export const sayReleasePart = (
  release: Named,
  part: ReleasePartKind,
  said: ReleaseSaying,
): Promise<Release> => send(`${agencyUrl(release)}/parts/${part}/say`, ReleaseSchema, 'POST', { said });

const hersUrl = (id: ReleaseId, part: ReleasePartKind): string =>
  `/v1/creator-space/releases/${id}/parts/${part}`;

export const withdrawHerPart = (id: ReleaseId, part: ReleasePartKind): Promise<HerRelease> =>
  send(`${hersUrl(id, part)}/withdraw`, HerReleaseSchema, 'POST');

export const sendHerWords = (id: ReleaseId, part: ReleasePartKind, text: string): Promise<HerRelease> =>
  send(`${hersUrl(id, part)}/words`, HerReleaseSchema, 'POST', { text });

export interface Gesture<T> {
  readonly busy: boolean;
  /** Why the last one did not go through; null otherwise. */
  readonly refusal: string | null;
  /** Runs one gesture at a time; answers whether it went through. */
  readonly run: (gesture: () => Promise<T>) => Promise<boolean>;
}

function useGesture<T>(
  key: readonly string[],
  /** Shows what the server answered, before the gesture is said done. */
  show: (client: QueryClient, after: T) => Promise<void> | void,
): Gesture<T> {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const run = async (gesture: () => Promise<T>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setRefusal(null);
    try {
      await show(client, await gesture());
      return true;
    } catch (error) {
      setRefusal(error instanceof ReleaseRefused ? error.message : FAILED);
      return false;
    } finally {
      setBusy(false);
      void client.invalidateQueries({ queryKey: key });
    }
  };
  return { busy, refusal, run };
}

/** As the server answers it, at once; the whole list is then read again. */
function useListGesture<T extends { readonly id: ReleaseId }>(key: readonly string[]): Gesture<T> {
  return useGesture<T>(key, (client, after) => {
    client.setQueryData<T[]>(key, (list) => list?.map((one) => (one.id === after.id ? after : one)));
  });
}

export const useReleaseGesture = (): Gesture<Release> => useListGesture<Release>(RELEASES_KEY);
export const useHerReleaseGesture = (): Gesture<HerRelease> => useListGesture<HerRelease>(HER_RELEASES_KEY);
/** The day to come is the server's to say: read again before the dialog closes. */
export const useDaysGesture = (): Gesture<ReleaseSettings> =>
  useGesture<ReleaseSettings>(RELEASES_KEY, readDaysAgain);
