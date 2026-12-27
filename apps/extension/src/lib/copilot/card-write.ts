import {
  AddFanNoteBodySchema,
  CreatorIdSchema,
  ExtensionLinkTokenSchema,
  FanCardFieldSchema,
  FanCardViewSchema,
  FanIdSchema,
  SetFanCardFieldBodySchema,
  fanCardError,
} from '@impera/contracts';
import { z } from 'zod';

import type { Fetch } from '../session';

/**
 * A field of his sheet, or a note, written from the panel (« ok maquette » of 25/12/2026, ADR 0086 § 8): the CRM's own
 * writing, in the name of the person, sent by the service worker with their link, never the CRM's cookie. Nothing goes
 * to Reveal.
 */

const TIMEOUT_MS = 8_000;

/** Panel → service worker: the panel never reads the link. */
export const CardFromPanelSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('panel/card-field'),
    creatorId: CreatorIdSchema,
    fanId: FanIdSchema,
    field: FanCardFieldSchema,
    body: SetFanCardFieldBodySchema,
  }),
  z.strictObject({
    type: z.literal('panel/card-note'),
    creatorId: CreatorIdSchema,
    fanId: FanIdSchema,
    body: AddFanNoteBodySchema,
  }),
]);
export type CardFromPanel = z.infer<typeof CardFromPanelSchema>;

/** `written`: his sheet as it now is; `unlinked`: link it in the popup; `refused`: why, in a person's words. */
export const CardWrittenSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('written'), card: FanCardViewSchema }),
  z.object({ kind: z.literal('unlinked') }),
  z.object({ kind: z.literal('refused'), message: z.string() }),
]);
export type CardWritten = z.infer<typeof CardWrittenSchema>;

/** No answer, or one that cannot be read: said as the CRM says it. */
export const CARD_UNREACHABLE: CardWritten = { kind: 'refused', message: fanCardError(503, null) };

export async function sendCardWrite(
  origin: string,
  token: string | null,
  ask: CardFromPanel,
  fetchFn: Fetch = fetch,
): Promise<CardWritten> {
  const link = ExtensionLinkTokenSchema.safeParse(token);
  if (!link.success) return { kind: 'unlinked' };
  const place = ask.type === 'panel/card-note' ? 'notes' : ask.field;
  const query = new URLSearchParams({ creatorId: ask.creatorId }).toString();
  let response: Response;
  try {
    response = await fetchFn(`${origin}/v1/fans/extension/${ask.fanId}/card/${place}?${query}`, {
      method: ask.type === 'panel/card-note' ? 'POST' : 'PUT',
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'x-extension-link': link.data,
      },
      body: JSON.stringify(ask.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return CARD_UNREACHABLE;
  }
  if (response.status === 401) return { kind: 'unlinked' };
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) return { kind: 'refused', message: fanCardError(response.status, body) };
  const card = FanCardViewSchema.safeParse(body);
  return card.success ? { kind: 'written', card: card.data } : CARD_UNREACHABLE;
}
