import { FanMediaSightBodySchema, type FanMediaSightBody } from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

/**
 * `/v1/creators/:id/fan-media-sight` (ADR 0199), the owner's alone: whether Lyah looks at the photos and videos a fan
 * sends. Every answer is parsed with the contract: a shape the page does not expect reads as « Le serveur ne répond
 * pas », never as a guess.
 */

type MediaSightErrorKind = 'session_expired' | 'forbidden' | 'not_found' | 'unavailable';

const MEDIA_SIGHT_ERRORS: Readonly<Record<MediaSightErrorKind, string>> = {
  session_expired: 'Ta session a expiré. Reconnecte-toi.',
  forbidden: 'Seul le compte propriétaire règle ce que Lyah voit.',
  not_found: 'Cette créatrice n’existe plus.',
  unavailable: 'Le serveur ne répond pas. Réessaie dans un instant.',
};

class MediaSightError extends Error {
  readonly kind: MediaSightErrorKind;

  constructor(kind: MediaSightErrorKind, detail: string) {
    super(`${MEDIA_SIGHT_ERRORS[kind]} (${detail})`);
    this.name = 'MediaSightError';
    this.kind = kind;
  }
}

/** The sentence of a failed call; anything that is not a `MediaSightError` is the server not answering. */
export const mediaSightWords = (error: unknown): string =>
  MEDIA_SIGHT_ERRORS[error instanceof MediaSightError ? error.kind : 'unavailable'];

async function call(creatorId: string, init: RequestInit = {}): Promise<FanMediaSightBody> {
  const what = `${init.method ?? 'GET'} fan-media-sight`;
  let response: Response;
  try {
    response = await fetch(`/v1/creators/${encodeURIComponent(creatorId)}/fan-media-sight`, {
      credentials: 'include',
      ...init,
    });
  } catch {
    throw new MediaSightError('unavailable', `${what}: réseau`);
  }
  const detail = `${what}: ${String(response.status)}`;
  if (response.ok) {
    const setting = FanMediaSightBodySchema.safeParse(await response.json().catch(() => null));
    if (setting.success) return setting.data;
    throw new MediaSightError('unavailable', `${detail}, réponse inattendue`);
  }
  if (response.status === 401) throw new MediaSightError('session_expired', detail);
  if (response.status === 403) throw new MediaSightError('forbidden', detail);
  if (response.status === 404) throw new MediaSightError('not_found', detail);
  throw new MediaSightError('unavailable', detail);
}

export const mediaSightQueryKey = (creatorId: string): readonly string[] => [
  'creator-fan-media-sight',
  creatorId,
];

export function useMediaSight(creatorId: string): UseQueryResult<FanMediaSightBody> {
  return useQuery({
    queryKey: mediaSightQueryKey(creatorId),
    queryFn: () => call(creatorId),
    retry: 1,
    retryDelay: 400,
  });
}

/** Turns her sight on or off. Answers with it as stored. */
export const saveMediaSight = (creatorId: string, enabled: boolean): Promise<FanMediaSightBody> =>
  call(creatorId, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });
