import {
  CreatorMorningReadSchema,
  CreatorMorningSettingsReadSchema,
  type CreatorMorning,
  type CreatorMorningSettings,
  type CreatorMorningSettingsRead,
} from '@impera/contracts';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import { readJson, writeJson, type NotSaved } from '@/lib/settings-api';

/* « Ton matin » (ADR 0202, avenant): yesterday as a creator reads it once, « C'est vu », and its hour. Hers alone. */

const MORNING_URL = '/v1/creator-space/morning';
const MORNING_KEY = ['her-morning', 'card'] as const;
const SETTINGS_KEY = ['her-morning', 'settings'] as const;

/** An app left open shows the card at its hour, and completes it when the sales are read. */
const REFRESH_MS = 5 * 60_000;

/**
 * Yesterday's card while it waits to be read; null once seen, before her hour, or while it is not read: the screen then
 * keeps its usual top. `pending` until the first answer, so that nothing is drawn twice.
 */
export function useHerMorning(): { readonly morning: CreatorMorning | null; readonly pending: boolean } {
  const read = useQuery({
    queryKey: MORNING_KEY,
    queryFn: async () => CreatorMorningReadSchema.parse(await readJson(MORNING_URL)).morning,
    refetchInterval: REFRESH_MS,
    retry: 1,
  });
  return { morning: read.data ?? null, pending: read.isPending && read.fetchStatus !== 'paused' };
}

/** « C'est vu »: the card leaves this screen at once, and every other device at its next read. */
export function useMorningSeen(): UseMutationResult<void, NotSaved, string> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (day) => {
      await writeJson(`${MORNING_URL}/seen`, { day });
    },
    onSuccess: async () => {
      // A read already on its way would bring the card back.
      await client.cancelQueries({ queryKey: MORNING_KEY });
      client.setQueryData(MORNING_KEY, null);
    },
  });
}

export function useMorningSettings(): UseQueryResult<CreatorMorningSettingsRead> {
  return useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: async () => CreatorMorningSettingsReadSchema.parse(await readJson(`${MORNING_URL}/settings`)),
    retry: 1,
  });
}

/** Each choice saves at once; a refused one goes back to what the server holds. */
export function useSaveMorningSettings(): UseMutationResult<void, NotSaved, CreatorMorningSettings> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (settings) => {
      await writeJson(`${MORNING_URL}/settings`, settings);
    },
    onMutate: async (settings) => {
      await client.cancelQueries({ queryKey: SETTINGS_KEY });
      client.setQueryData<CreatorMorningSettingsRead>(SETTINGS_KEY, (before) =>
        before === undefined ? before : { ...before, ...settings },
      );
    },
    onSettled: () => client.invalidateQueries({ queryKey: ['her-morning'] }),
    scope: { id: 'her-morning-settings' },
  });
}
