import {
  ApiErrorSchema,
  REAUTHENTICATION_ERROR_CODE,
  ViewAsOpenedSchema,
  ViewAsSettingsSchema,
  type ViewAsSettings,
} from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

/**
 * « Voir comme » (EQ-19), through the API: the view is the server's, tied to this session. The page keeps nothing of
 * it but what `/v1/session` says.
 */

const JSON_HEADERS = { 'content-type': 'application/json' };

export type ViewOutcome =
  | { readonly kind: 'ok' }
  /** The password and the code are asked again first (EQ-15). */
  | { readonly kind: 'reauth' }
  /** The server said no, in its own sentence. */
  | { readonly kind: 'refused'; readonly message: string }
  | { readonly kind: 'failed' };

async function refusalOf(response: Response): Promise<ViewOutcome> {
  const parsed = ApiErrorSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) return { kind: 'failed' };
  const { code, message } = parsed.data.error;
  if (code === REAUTHENTICATION_ERROR_CODE) return { kind: 'reauth' };
  return response.status === 403 || response.status === 404 || response.status === 409
    ? { kind: 'refused', message }
    : { kind: 'failed' };
}

/** `POST /v1/view-as`: opens the member's screen on this session. */
export async function openView(memberId: string): Promise<ViewOutcome> {
  try {
    const response = await fetch('/v1/view-as', {
      method: 'POST',
      credentials: 'include',
      headers: JSON_HEADERS,
      body: JSON.stringify({ memberId }),
    });
    if (!response.ok) return await refusalOf(response);
    ViewAsOpenedSchema.parse(await response.json());
    return { kind: 'ok' };
  } catch {
    return { kind: 'failed' };
  }
}

/** `DELETE /v1/view-as`: leaves the view. A view already over (its time, a rule) counts as left. */
export async function leaveView(): Promise<boolean> {
  try {
    const response = await fetch('/v1/view-as', { method: 'DELETE', credentials: 'include' });
    return response.ok || response.status === 404;
  } catch {
    return false;
  }
}

const SETTINGS_KEY = ['view-as', 'settings'] as const;

/** `GET /v1/view-as/settings` (owner): how long a view lasts. */
export function useViewAsSettings(): UseQueryResult<ViewAsSettings> {
  return useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: async () => {
      const response = await fetch('/v1/view-as/settings', { credentials: 'include' });
      if (!response.ok) throw new Error(`GET /v1/view-as/settings: ${String(response.status)}`);
      return ViewAsSettingsSchema.parse(await response.json());
    },
  });
}

export type SettingsOutcome =
  | { readonly kind: 'ok'; readonly value: ViewAsSettings }
  | { readonly kind: 'reauth' }
  | { readonly kind: 'failed' };

/** `PUT /v1/view-as/settings` (owner, recent sign-in). */
export async function saveViewAsSettings(minutes: number): Promise<SettingsOutcome> {
  try {
    const response = await fetch('/v1/view-as/settings', {
      method: 'PUT',
      credentials: 'include',
      headers: JSON_HEADERS,
      body: JSON.stringify({ minutes }),
    });
    if (response.ok) return { kind: 'ok', value: ViewAsSettingsSchema.parse(await response.json()) };
    const outcome = await refusalOf(response);
    return outcome.kind === 'reauth' ? outcome : { kind: 'failed' };
  } catch {
    return { kind: 'failed' };
  }
}
export const VIEW_AS_SETTINGS_KEY = SETTINGS_KEY;
