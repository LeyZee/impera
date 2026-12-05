import {
  BurnedFansSettingViewSchema,
  type BurnedFansSetting,
  type BurnedFansSettingView,
} from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

export const burnSettingKey = (creatorId: string): readonly string[] => [
  'creators',
  creatorId,
  'burned-fans-setting',
];
const path = (creatorId: string): string =>
  `/v1/creators/${encodeURIComponent(creatorId)}/burned-fans-setting`;

/** `GET /v1/creators/:id/burned-fans-setting` (owner): her « fans brûlés » rule, `null` while never set. */
export function useBurnSetting(creatorId: string): UseQueryResult<BurnedFansSettingView> {
  return useQuery({
    queryKey: burnSettingKey(creatorId),
    queryFn: async (): Promise<BurnedFansSettingView> => {
      const response = await fetch(path(creatorId), { credentials: 'include' });
      if (!response.ok) throw new Error(`GET burned-fans-setting: ${String(response.status)}`);
      return BurnedFansSettingViewSchema.parse(await response.json());
    },
  });
}

/** `PUT /v1/creators/:id/burned-fans-setting` (owner): the four numbers; `false` when refused or not reached. */
export async function saveBurnSetting(creatorId: string, setting: BurnedFansSetting): Promise<boolean> {
  try {
    const response = await fetch(path(creatorId), {
      method: 'PUT',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(setting),
    });
    return response.ok;
  } catch {
    return false;
  }
}
