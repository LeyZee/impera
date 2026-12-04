import {
  FanWishesBoardSchema,
  FanWishesSettingSchema,
  type FanWishesBoard,
  type FanWishesSetting,
} from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

export const fanWishesKey = (creatorId: string): readonly string[] => ['creators', creatorId, 'fan-wishes'];
export const fanWishesSettingKey = (creatorId: string): readonly string[] => [
  'creators',
  creatorId,
  'fan-wishes',
  'setting',
];
const boardPath = (creatorId: string): string => `/v1/creators/${encodeURIComponent(creatorId)}/fan-wishes`;
const settingPath = (creatorId: string): string => `${boardPath(creatorId)}/setting`;

/** `GET /v1/creators/:id/fan-wishes` (owner, active manager of her list): her board, off with nothing counted. */
export function useFanWishes(creatorId: string): UseQueryResult<FanWishesBoard> {
  return useQuery({
    queryKey: fanWishesKey(creatorId),
    queryFn: async (): Promise<FanWishesBoard> => {
      const response = await fetch(boardPath(creatorId), { credentials: 'include' });
      if (!response.ok) throw new Error(`GET fan-wishes: ${String(response.status)}`);
      return FanWishesBoardSchema.parse(await response.json());
    },
  });
}

/** `PUT /v1/creators/:id/fan-wishes/setting` (owner): the whole setting; `false` when refused or not reached. */
export async function saveFanWishesSetting(creatorId: string, setting: FanWishesSetting): Promise<boolean> {
  try {
    const response = await fetch(settingPath(creatorId), {
      method: 'PUT',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(FanWishesSettingSchema.parse(setting)),
    });
    return response.ok;
  } catch {
    return false;
  }
}
