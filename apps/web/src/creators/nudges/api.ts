import {
  NudgeDecisionsViewSchema,
  OutreachSettingSchema,
  type NudgeDecisionsView,
  type OutreachSetting,
} from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

const of = (creatorId: string): string => `/v1/creators/${encodeURIComponent(creatorId)}`;
export const outreachKey = (creatorId: string): readonly string[] => ['creators', creatorId, 'outreach'];
export const decisionsKey = (creatorId: string): readonly string[] => ['creators', creatorId, 'nudges-today'];

/** She looks at her fans once an hour, and a chatter may approve meanwhile. */
const DECISIONS_REFRESH_MS = 60_000;

/** `GET /v1/creators/:id/outreach` (owner): her round and her nudges, each `null` while never set. */
export function useOutreach(creatorId: string): UseQueryResult<OutreachSetting> {
  return useQuery({
    queryKey: outreachKey(creatorId),
    queryFn: async () => {
      const response = await fetch(`${of(creatorId)}/outreach`, { credentials: 'include' });
      if (!response.ok) throw new Error(`GET outreach: ${String(response.status)}`);
      return OutreachSettingSchema.parse(await response.json());
    },
  });
}

/** `PUT /v1/creators/:id/outreach` (owner): what the server now applies, `null` when it refused or was not reached. */
export async function saveOutreach(
  creatorId: string,
  setting: OutreachSetting,
): Promise<OutreachSetting | null> {
  try {
    const response = await fetch(`${of(creatorId)}/outreach`, {
      method: 'PUT',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(setting),
    });
    if (!response.ok) return null;
    const saved = OutreachSettingSchema.safeParse(await response.json());
    return saved.success ? saved.data : null;
  } catch {
    return null;
  }
}

/** `GET /v1/creators/:id/nudges/today` (owner): what she decided today, read only while her nudges are on. */
export function useNudgeDecisions(creatorId: string, on: boolean): UseQueryResult<NudgeDecisionsView> {
  return useQuery({
    queryKey: decisionsKey(creatorId),
    queryFn: async () => {
      const response = await fetch(`${of(creatorId)}/nudges/today`, { credentials: 'include' });
      if (!response.ok) throw new Error(`GET nudges/today: ${String(response.status)}`);
      return NudgeDecisionsViewSchema.parse(await response.json());
    },
    enabled: on,
    refetchInterval: DECISIONS_REFRESH_MS,
  });
}
