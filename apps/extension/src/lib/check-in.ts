import { ExtensionLinkTokenSchema, ShiftCheckInSchema, ShiftIdSchema } from '@impera/contracts';
import { z } from 'zod';

import type { Fetch } from './session';

/**
 * « Prendre mon poste » from the popup (Charles 06/12, « Oui aux trois », ADR 0109 amendement du 06/12): the CRM's own
 * check-in, sent by the service worker with the person's link, never the CRM's cookie. A second one answers the first
 * instant again (EQ-12).
 */

const TIMEOUT_MS = 8_000;

/**
 * - `taken`: on post, now or already;
 * - `report_due`: a report of a past shift is due first: the CRM opens on it;
 * - `too_early`: its window is not open yet;
 * - `unlinked`: no link in this browser, or it was removed in the CRM;
 * - `refused`: the shift is ended, gone or no longer his;
 * - `unreachable`: no answer.
 */
export const CheckInSentSchema = z.enum([
  'taken',
  'report_due',
  'too_early',
  'unlinked',
  'refused',
  'unreachable',
]);
export type CheckInSent = z.infer<typeof CheckInSentSchema>;
/** The service worker's answer to the popup. */
export const CheckedInSchema = z.object({ sent: CheckInSentSchema });

const RefusalSchema = z.object({ error: z.object({ code: z.string() }) });

export async function sendCheckIn(
  origin: string,
  token: string | null,
  shiftId: string,
  fetchFn: Fetch = fetch,
): Promise<CheckInSent> {
  const link = ExtensionLinkTokenSchema.safeParse(token);
  if (!link.success) return 'unlinked';
  const shift = ShiftIdSchema.safeParse(shiftId);
  if (!shift.success) return 'refused';
  let response: Response;
  try {
    response = await fetchFn(`${origin}/v1/scheduling/extension/shifts/${shift.data}/check-in`, {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      headers: { accept: 'application/json', 'x-extension-link': link.data },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return 'unreachable';
  }
  if (response.status === 401) return 'unlinked';
  if (response.status >= 500 || response.status === 429 || response.status === 408) return 'unreachable';
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return ShiftCheckInSchema.safeParse(body).success ? 'taken' : 'unreachable';
  const code = RefusalSchema.safeParse(body).data?.error.code;
  if (code === 'shift_check_in_feedback_due_conflict') return 'report_due';
  if (code === 'shift_check_in_early_conflict') return 'too_early';
  return 'refused';
}
