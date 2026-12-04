import {
  CreatorRhythmViewSchema,
  WeekAdjustmentViewSchema,
  type CreatorId,
  type CreatorRhythm,
  type WeekAdjustment,
} from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

/*
 * Her to-do of content (onglet « Tournage », maquette validée le 03/12): her rhythm (`/v1/creators/:creatorId/rhythm`)
 * and one week of it changed for that week only (`/v1/creators/:creatorId/weeks/:week/adjustment`). The owner's; each
 * answer is parsed with the contract.
 */

export const rhythmKey = (creatorId: CreatorId) => ['creators', creatorId, 'rhythm'] as const;
export const adjustmentKey = (creatorId: CreatorId, week: string) =>
  ['creators', creatorId, 'week-adjustment', week] as const;

export function useRhythm(creatorId: CreatorId): UseQueryResult<CreatorRhythm | null> {
  return useQuery({
    queryKey: rhythmKey(creatorId),
    queryFn: async () => {
      const response = await fetch(`/v1/creators/${creatorId}/rhythm`, { credentials: 'include' });
      if (!response.ok) throw new Error(`GET rhythm: ${String(response.status)}`);
      return CreatorRhythmViewSchema.parse(await response.json()).rhythm;
    },
    retry: 1,
    retryDelay: 400,
  });
}

export function useWeekAdjustment(
  creatorId: CreatorId,
  week: string,
  enabled: boolean,
): UseQueryResult<WeekAdjustment | null> {
  return useQuery({
    queryKey: adjustmentKey(creatorId, week),
    queryFn: async () => {
      const response = await fetch(`/v1/creators/${creatorId}/weeks/${week}/adjustment`, {
        credentials: 'include',
      });
      if (!response.ok) throw new Error(`GET adjustment: ${String(response.status)}`);
      return WeekAdjustmentViewSchema.parse(await response.json()).adjustment;
    },
    enabled,
    retry: 1,
    retryDelay: 400,
  });
}

/** `PUT …/rhythm`: her whole rhythm; `null` when the server refused or did not answer (nothing changed). */
export async function putRhythm(creatorId: CreatorId, rhythm: CreatorRhythm): Promise<CreatorRhythm | null> {
  try {
    const response = await fetch(`/v1/creators/${creatorId}/rhythm`, {
      method: 'PUT',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rhythm }),
    });
    if (!response.ok) return null;
    return CreatorRhythmViewSchema.parse(await response.json()).rhythm;
  } catch {
    return null;
  }
}

/** `PUT …/weeks/:week/adjustment`: the whole adjustment, `null` to go back to her rhythm; `false` when refused. */
export async function putWeekAdjustment(
  creatorId: CreatorId,
  week: string,
  adjustment: WeekAdjustment | null,
): Promise<{ readonly adjustment: WeekAdjustment | null } | false> {
  try {
    const response = await fetch(`/v1/creators/${creatorId}/weeks/${week}/adjustment`, {
      method: 'PUT',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ adjustment }),
    });
    if (!response.ok) return false;
    return { adjustment: WeekAdjustmentViewSchema.parse(await response.json()).adjustment };
  } catch {
    return false;
  }
}

export const SAVE_FAILED = 'Le serveur ne répond pas : rien n’a changé. Réessaie dans un instant.';
