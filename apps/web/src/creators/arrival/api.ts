import {
  FanArrivalSchema,
  WelcomeAnswerSchema,
  WelcomeAtPlatformSchema,
  WelcomeMediaSchema,
  type CreatorId,
  type FanArrival,
  type NewArrivalTextBody,
  type WelcomeAnswer,
  type WelcomeAtPlatform,
  type WelcomeGestureBody,
  type WelcomeMedia,
} from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

export const arrivalKey = (creatorId: CreatorId) => ['creators', creatorId, 'arrival'] as const;

/** `GET /v1/creators/:id/arrival`: who writes back, her trial and her texts, the owner's and an active manager's. */
export function useArrival(creatorId: CreatorId): UseQueryResult<FanArrival> {
  return useQuery({
    queryKey: arrivalKey(creatorId),
    queryFn: async () => {
      const response = await fetch(`/v1/creators/${creatorId}/arrival`, { credentials: 'include' });
      if (!response.ok) throw new Error(`GET arrival: ${String(response.status)}`);
      return FanArrivalSchema.parse(await response.json());
    },
    retry: 1,
    retryDelay: 400,
  });
}

/** `POST …/arrival/texts`, each body under its own id: a replay writes nothing twice. `null`, refused or not reached. */
export async function saveArrivalTexts(
  creatorId: CreatorId,
  bodies: readonly NewArrivalTextBody[],
): Promise<FanArrival | null> {
  let last: FanArrival | null = null;
  try {
    for (const body of bodies) {
      const response = await fetch(`/v1/creators/${creatorId}/arrival/texts`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) return null;
      last = FanArrivalSchema.parse(await response.json());
    }
    return last;
  } catch {
    return null;
  }
}

export const welcomeKey = (creatorId: CreatorId) => ['creators', creatorId, 'arrival', 'welcome'] as const;
/** While an answer of Reveal is lost, the server reads it again at this pace. */
const CHECKING_MS = 5_000;

/** `GET …/arrival/welcome`: her welcome read at Reveal now. Read again by itself while an answer is lost. */
export function useWelcome(creatorId: CreatorId): UseQueryResult<WelcomeAtPlatform> {
  return useQuery({
    queryKey: welcomeKey(creatorId),
    queryFn: async () => {
      const response = await fetch(`/v1/creators/${creatorId}/arrival/welcome`, { credentials: 'include' });
      if (!response.ok) throw new Error(`GET welcome: ${String(response.status)}`);
      return WelcomeAtPlatformSchema.parse(await response.json());
    },
    retry: 1,
    retryDelay: 400,
    refetchInterval: ({ state }) =>
      state.data?.checking === true && state.data.access === 'ready' ? CHECKING_MS : false,
  });
}

/** `POST …/arrival/welcome`: one gesture, under its own id. `null`, the server refused it or did not answer. */
export async function askWelcome(
  creatorId: CreatorId,
  body: WelcomeGestureBody,
): Promise<WelcomeAnswer | null> {
  try {
    const response = await fetch(`/v1/creators/${creatorId}/arrival/welcome`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return response.ok ? WelcomeAnswerSchema.parse(await response.json()) : null;
  } catch {
    return null;
  }
}

/** `GET …/arrival/media`: her vault's media that are not for sale. */
export function useFreeMedia(creatorId: CreatorId): UseQueryResult<WelcomeMedia['media']> {
  return useQuery({
    queryKey: ['creators', creatorId, 'arrival', 'media'],
    queryFn: async () => {
      const response = await fetch(`/v1/creators/${creatorId}/arrival/media`, { credentials: 'include' });
      if (!response.ok) throw new Error(`GET arrival media: ${String(response.status)}`);
      return WelcomeMediaSchema.parse(await response.json()).media;
    },
    retry: 1,
    retryDelay: 400,
  });
}
