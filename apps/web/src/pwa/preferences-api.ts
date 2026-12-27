import {
  NotificationChoicesReadSchema,
  NotificationKindsSchema,
  NotificationPreferencesSchema,
  type NotificationChoices,
  type NotificationChoicesRead,
  type NotificationKinds,
  type NotificationPreferences,
} from '@impera/contracts';
import { useMutation, useQueryClient, type QueryKey, type UseMutationResult } from '@tanstack/react-query';

import { readJson, writeJson, type NotSaved } from '@/lib/settings-api';

/* What an account chose of its notifications: quiet hours and cap, and for a creator her sorts, her sales, her pause. */

const PREFERENCES_URL = '/v1/notifications/preferences';
const KINDS_URL = '/v1/notifications/kinds';
const CHOICES_URL = '/v1/notifications/choices';

export const preferencesQuery = {
  queryKey: ['notifications', 'preferences'],
  queryFn: async (): Promise<NotificationPreferences> =>
    NotificationPreferencesSchema.parse(await readJson(PREFERENCES_URL)),
} as const;

export const kindsQuery = {
  queryKey: ['notifications', 'kinds'],
  queryFn: async (): Promise<NotificationKinds> => NotificationKindsSchema.parse(await readJson(KINDS_URL)),
} as const;

export const choicesQuery = {
  queryKey: ['notifications', 'choices'],
  queryFn: async (): Promise<NotificationChoicesRead> =>
    NotificationChoicesReadSchema.parse(await readJson(CHOICES_URL)),
} as const;

/** A setting saved at each touch: shown at once, put back when it is refused. One save after the other, in order. */
function useSetting<Read, Written>(
  queryKey: QueryKey,
  show: (before: Read, written: Written) => Read,
  save: (written: Written) => Promise<Read>,
): UseMutationResult<Read, NotSaved, Written, { readonly before: Read | undefined }> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: save,
    onMutate: async (written) => {
      await client.cancelQueries({ queryKey });
      const before = client.getQueryData<Read>(queryKey);
      if (before !== undefined) client.setQueryData<Read>(queryKey, show(before, written));
      return { before };
    },
    onSuccess: (kept) => {
      client.setQueryData<Read>(queryKey, kept);
    },
    onError: (_error, _written, context) => {
      if (context?.before !== undefined) client.setQueryData<Read>(queryKey, context.before);
    },
    scope: { id: queryKey.join(' ') },
  });
}

export const useSavePreferences = (): UseMutationResult<
  NotificationPreferences,
  NotSaved,
  NotificationPreferences
> =>
  useSetting<NotificationPreferences, NotificationPreferences>(
    preferencesQuery.queryKey,
    (_before, written) => written,
    async (written) => NotificationPreferencesSchema.parse(await writeJson(PREFERENCES_URL, written)),
  );

export const useSaveKinds = (): UseMutationResult<NotificationKinds, NotSaved, NotificationKinds> =>
  useSetting<NotificationKinds, NotificationKinds>(
    kindsQuery.queryKey,
    (_before, written) => written,
    async (written) => NotificationKindsSchema.parse(await writeJson(KINDS_URL, written)),
  );

export const useSaveChoices = (): UseMutationResult<NotificationChoicesRead, NotSaved, NotificationChoices> =>
  useSetting<NotificationChoicesRead, NotificationChoices>(
    choicesQuery.queryKey,
    (before, written) => ({ ...before, ...written }),
    async (written) => NotificationChoicesReadSchema.parse(await writeJson(CHOICES_URL, written)),
  );

/** « Faire une pause », until an instant; null, « Reprendre ». */
export const usePause = (): UseMutationResult<NotificationChoicesRead, NotSaved, Date | null> =>
  useSetting<NotificationChoicesRead, Date | null>(
    choicesQuery.queryKey,
    (before, until) => ({ ...before, pausedUntil: until?.toISOString() ?? null }),
    async (until) =>
      NotificationChoicesReadSchema.parse(
        await writeJson('/v1/notifications/pause', { until: until?.toISOString() ?? null }),
      ),
  );
