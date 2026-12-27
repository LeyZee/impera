import {
  MorningBriefReadSchema,
  MorningBriefSettingsSchema,
  type MorningBrief,
  type MorningBriefSettings,
} from '@impera/contracts';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import { readJson, writeJson, type NotSaved } from '@/lib/settings-api';

/* « Ton point du matin » (ADR 0202): the brief the Dashboard shows, « C'est vu », and its setting. The owner's alone. */

const BRIEF_URL = '/v1/morning-brief';
const SEEN_URL = '/v1/morning-brief/seen';
const SETTINGS_URL = '/v1/morning-brief/settings';
const BRIEF_KEY = ['morning-brief', 'brief'] as const;
const SETTINGS_KEY = ['morning-brief', 'settings'] as const;

/** A Dashboard left open shows the brief at its hour, and completes it when the sales are read. */
const REFRESH_MS = 5 * 60_000;

/** Yesterday's brief; null while there is none to show, and for anyone but the owner. */
export function useMorningBrief(enabled: boolean): MorningBrief | null {
  const brief = useQuery({
    queryKey: BRIEF_KEY,
    queryFn: async () => MorningBriefReadSchema.parse(await readJson(BRIEF_URL)).brief,
    enabled,
    refetchInterval: REFRESH_MS,
    retry: 1,
  });
  return brief.data ?? null;
}

/** « C'est vu »: the card leaves this screen at once, and every other device at its next read. */
export function useSeen(): UseMutationResult<void, NotSaved, string> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (day) => {
      await writeJson(SEEN_URL, { day });
    },
    onSuccess: async () => {
      // A read already on its way would bring the card back.
      await client.cancelQueries({ queryKey: BRIEF_KEY });
      client.setQueryData(BRIEF_KEY, null);
    },
  });
}

export function useBriefSettings(): UseQueryResult<MorningBriefSettings> {
  return useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: async () => MorningBriefSettingsSchema.parse(await readJson(SETTINGS_URL)),
    retry: 1,
  });
}

/** Each choice saves at once; a refused one goes back to what the server holds. */
export function useSaveBriefSettings(): UseMutationResult<void, NotSaved, MorningBriefSettings> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (settings) => {
      await writeJson(SETTINGS_URL, settings);
    },
    onMutate: async (settings) => {
      await client.cancelQueries({ queryKey: SETTINGS_KEY });
      client.setQueryData(SETTINGS_KEY, settings);
    },
    onSettled: () => client.invalidateQueries({ queryKey: ['morning-brief'] }),
    // Two quick presses on the stepper reach the server in their order.
    scope: { id: 'morning-brief-settings' },
  });
}
