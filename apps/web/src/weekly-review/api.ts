import {
  ApiErrorSchema,
  OwnerPrioritiesSchema,
  OwnerReviewSettingsReadSchema,
  OwnerWeeklyReviewSchema,
  OwnerWeeklyReviewWeeksSchema,
  type OwnerPriority,
  type OwnerPriorityOutcome,
  type OwnerReviewSettings,
  type OwnerWeeklyReview,
} from '@impera/contracts';
import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

/*
 * « Ta semaine » reads its frozen weeks, his priorities and his settings (ADR 0194), the owner's alone as the server
 * serves them. A frozen week never changes: it is read once and kept.
 */

const OFFLINE = 'Impera ne répond pas. Vérifie ta connexion et réessaie.';

/** A refusal said in French: the server's sentence, or the connection's. */
export class NotSaved extends Error {}

async function read<T>(url: string, parse: (body: unknown) => T): Promise<T> {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) throw new Error(`GET ${url}: ${String(response.status)}`);
  return parse(await response.json());
}

async function write(url: string, body: unknown): Promise<unknown> {
  const response = await fetch(url, {
    method: 'PUT',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (response === null) throw new NotSaved(OFFLINE);
  if (response.ok) return response.json().catch(() => null);
  const error = ApiErrorSchema.safeParse(await response.json().catch(() => null));
  throw new NotSaved(error.success ? error.data.error.message : 'Ce n’est pas enregistré. Réessaie.');
}

const WEEKS_KEY = ['weekly-review', 'weeks'] as const;
const weekKey = (week: string) => ['weekly-review', 'week', week] as const;
const prioritiesKey = (week: string) => ['weekly-review', 'priorities', week] as const;
const SETTINGS_KEY = ['weekly-review', 'settings'] as const;

/** His frozen weeks, the latest first; `enabled` false for anyone but the owner. */
export function useReviewWeeks(enabled = true): UseQueryResult<string[]> {
  return useQuery({
    queryKey: WEEKS_KEY,
    queryFn: () => read('/v1/weekly-review/weeks', (body) => OwnerWeeklyReviewWeeksSchema.parse(body).weeks),
    enabled,
    retry: 1,
  });
}

const reviewQuery = (week: string) => ({
  queryKey: weekKey(week),
  queryFn: () =>
    read(`/v1/weekly-review/weeks/${encodeURIComponent(week)}`, (body) =>
      OwnerWeeklyReviewSchema.parse(body),
    ),
  // Frozen: never read again while the screen is open.
  staleTime: Number.POSITIVE_INFINITY,
  retry: 1,
});

/** One frozen week. */
export function useWeekReview(week: string | null): UseQueryResult<OwnerWeeklyReview> {
  return useQuery({ ...reviewQuery(week ?? ''), enabled: week !== null });
}

/** The weeks under « 8 semaines face à l'objectif », oldest first: each one read once, as the week's own. */
export function useWeekReviews(weeks: readonly string[]): readonly (OwnerWeeklyReview | undefined)[] {
  return useQueries({ queries: weeks.map((week) => reviewQuery(week)) }).map((one) => one.data);
}

export function usePriorities(week: string): UseQueryResult<OwnerPriority[]> {
  return useQuery({
    queryKey: prioritiesKey(week),
    queryFn: () =>
      read(
        `/v1/weekly-review/priorities?week=${encodeURIComponent(week)}`,
        (body) => OwnerPrioritiesSchema.parse(body).priorities,
      ),
    retry: 1,
  });
}

export function useReviewSettings(enabled = true): UseQueryResult<OwnerReviewSettings | null> {
  return useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: () =>
      read('/v1/weekly-review/settings', (body) => OwnerReviewSettingsReadSchema.parse(body).settings),
    enabled,
    retry: 1,
  });
}

/** `PUT /v1/weekly-review/priorities/:week`: the list he wants, in order; replayable. */
export function useSavePriorities(
  week: string,
): UseMutationResult<unknown, NotSaved, readonly { readonly id: string; readonly text: string }[]> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (priorities) =>
      write(`/v1/weekly-review/priorities/${encodeURIComponent(week)}`, { priorities }),
    onSuccess: () => client.invalidateQueries({ queryKey: prioritiesKey(week) }),
  });
}

/** « Fait » or « Pas fait » on one of last week's. */
export function useAnswerPriority(
  week: string,
): UseMutationResult<unknown, NotSaved, { readonly id: string; readonly outcome: OwnerPriorityOutcome }> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, outcome }) =>
      write(`/v1/weekly-review/priorities/${encodeURIComponent(week)}/${encodeURIComponent(id)}/outcome`, {
        outcome,
      }),
    onSuccess: () => client.invalidateQueries({ queryKey: prioritiesKey(week) }),
  });
}

export function useSaveSettings(): UseMutationResult<unknown, NotSaved, OwnerReviewSettings> {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (settings) => write('/v1/weekly-review/settings', settings),
    onSuccess: () => client.invalidateQueries({ queryKey: SETTINGS_KEY }),
  });
}
