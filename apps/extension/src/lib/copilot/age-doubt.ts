import {
  CreatorIdSchema,
  ExtensionLinkTokenSchema,
  FanFlagsViewSchema,
  FanIdSchema,
} from '@impera/contracts';
import { z } from 'zod';

import type { Fetch } from '../session';

/**
 * « Doute sur son âge » from the panel (Charles 06/12, « Oui aux trois », ADR 0109 amendement du 06/12): the CRM's own
 * doubt, which cuts everything for him at once, sent by the service worker with the person's link, never the CRM's
 * cookie. Nothing goes to Reveal.
 */

const TIMEOUT_MS = 8_000;

/** Panel → service worker: the panel never reads the link. */
export const AgeDoubtFromPanelSchema = z.strictObject({
  type: z.literal('panel/age-doubt'),
  creatorId: CreatorIdSchema,
  fanId: FanIdSchema,
});
export type AgeDoubtFromPanel = z.infer<typeof AgeDoubtFromPanelSchema>;

/** `sent`: cut; `unlinked`: link it in the popup; `refused`: not his to say (off shift); `unreachable`: no answer. */
export const AgeDoubtSentSchema = z.enum(['sent', 'unlinked', 'refused', 'unreachable']);
export type AgeDoubtSent = z.infer<typeof AgeDoubtSentSchema>;

export async function sendAgeDoubt(
  origin: string,
  token: string | null,
  ask: Omit<AgeDoubtFromPanel, 'type'>,
  fetchFn: Fetch = fetch,
): Promise<AgeDoubtSent> {
  const link = ExtensionLinkTokenSchema.safeParse(token);
  if (!link.success) return 'unlinked';
  const query = new URLSearchParams({ creatorId: ask.creatorId });
  let response: Response;
  try {
    response = await fetchFn(`${origin}/v1/fans/extension/${ask.fanId}/age-doubt?${query.toString()}`, {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'x-extension-link': link.data,
      },
      body: '{}',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return 'unreachable';
  }
  if (response.status === 401) return 'unlinked';
  if (response.status >= 500 || response.status === 429 || response.status === 408) return 'unreachable';
  if (!response.ok) return 'refused';
  return FanFlagsViewSchema.safeParse(await response.json().catch(() => null)).success
    ? 'sent'
    : 'unreachable';
}
