import {
  ApiErrorSchema,
  ConversationDetailSchema,
  CopilotDraftViewSchema,
  FanCardViewSchema,
  FanFlagsViewSchema,
  FanPlatformNoteViewSchema,
  ToTalkSchema,
  type CopilotDraftView,
  type DesireBand,
  type FanCardView,
  type FanPlatformNoteView,
  type FanFlags,
  type ToTalk,
} from '@impera/contracts';

import type { Fetch } from '../session';

/**
 * What the panel reads from the CRM, with the CRM's session (ADR 0086 § 8): the conversation open in Reveal and its
 * draft every 5 s, where things stand with him and his card after. Nothing is written from here: the gestures go
 * through the service worker and the person's link (verdict.ts).
 */

const READ_TIMEOUT_MS = 6000;

export type DraftRead =
  | { readonly kind: 'view'; readonly view: CopilotDraftView }
  /** 403 `copilot_shift_forbidden`: a chatter out of his shift on her (ADR 0086 § 7). */
  | { readonly kind: 'off_shift' }
  /** 403: she is not one of his creators. */
  | { readonly kind: 'forbidden' }
  /** 409 `copilot_creator_conflict`: two of his creators have a conversation of that id. */
  | { readonly kind: 'conflict' }
  | { readonly kind: 'signed_out' }
  | { readonly kind: 'down' };

export type CardRead =
  /** `note`: what the team wrote on him on the platform; undefined when it could not be read this time. */
  | {
      readonly kind: 'card';
      readonly card: FanCardView;
      readonly note: FanPlatformNoteView | null | undefined;
    }
  | { readonly kind: 'forbidden' }
  | { readonly kind: 'down' };

async function getJson(fetchFn: Fetch, url: string): Promise<Response | null> {
  try {
    return await fetchFn(url, {
      credentials: 'include',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(READ_TIMEOUT_MS),
    });
  } catch {
    return null;
  }
}

async function codeOf(response: Response): Promise<string | null> {
  const parsed = ApiErrorSchema.safeParse(await response.json().catch(() => null));
  return parsed.success ? parsed.data.error.code : null;
}

export async function readDraftView(
  origin: string,
  platformConversationId: string,
  creatorId: string | null,
  fetchFn: Fetch = fetch,
): Promise<DraftRead> {
  const query = new URLSearchParams({ platform: 'reveal' });
  if (creatorId !== null) query.set('creatorId', creatorId);
  const response = await getJson(
    fetchFn,
    `${origin}/v1/copilot/conversations/${encodeURIComponent(platformConversationId)}/draft?${query.toString()}`,
  );
  if (response === null) return { kind: 'down' };
  if (response.status === 401) return { kind: 'signed_out' };
  if (response.status === 403)
    return (await codeOf(response)) === 'copilot_shift_forbidden'
      ? { kind: 'off_shift' }
      : { kind: 'forbidden' };
  if (response.status === 409) return { kind: 'conflict' };
  if (!response.ok) return { kind: 'down' };
  const view = CopilotDraftViewSchema.safeParse(await response.json().catch(() => null));
  return view.success ? { kind: 'view', view: view.data } : { kind: 'down' };
}

export async function readFanCard(
  origin: string,
  creatorId: string,
  fanId: string,
  fetchFn: Fetch = fetch,
): Promise<CardRead> {
  const his = `${origin}/v1/fans/${encodeURIComponent(fanId)}`;
  const query = new URLSearchParams({ creatorId }).toString();
  const [response, noteAnswer] = await Promise.all([
    getJson(fetchFn, `${his}/card?${query}`),
    getJson(fetchFn, `${his}/platform-note?${query}`),
  ]);
  if (response === null) return { kind: 'down' };
  if (response.status === 403 || response.status === 404) return { kind: 'forbidden' };
  if (!response.ok) return { kind: 'down' };
  const card = FanCardViewSchema.safeParse(await response.json().catch(() => null));
  if (!card.success) return { kind: 'down' };
  // A server of before has no such route: there is no note to read, and his card is shown all the same.
  if (noteAnswer?.status === 403 || noteAnswer?.status === 404)
    return { kind: 'card', card: card.data, note: null };
  const note = FanPlatformNoteViewSchema.safeParse(
    noteAnswer?.ok === true ? await noteAnswer.json().catch(() => null) : null,
  );
  return { kind: 'card', card: card.data, note: note.data };
}

/**
 * « Où on en est » (§ 3.1): his limits and his desire, and his name on the platform, so a chatter sees the panel shows
 * the conversation he has open (recette du 16/11, EXT-14). A part that cannot be read is said, never guessed.
 */
export interface StandingRead {
  readonly flags: FanFlags | 'unread';
  readonly band: DesireBand | null;
  readonly fanName: string | null;
}

export async function readStanding(
  origin: string,
  creatorId: string,
  conversationId: string,
  fanId: string,
  fetchFn: Fetch = fetch,
): Promise<StandingRead> {
  const query = new URLSearchParams({ creatorId }).toString();
  const [flagsAnswer, detailAnswer] = await Promise.all([
    getJson(fetchFn, `${origin}/v1/fans/${encodeURIComponent(fanId)}/flags?${query}`),
    getJson(fetchFn, `${origin}/v1/conversations/${encodeURIComponent(conversationId)}?${query}`),
  ]);
  const flags =
    flagsAnswer?.ok === true
      ? FanFlagsViewSchema.safeParse(await flagsAnswer.json().catch(() => null))
      : null;
  const detail =
    detailAnswer?.ok === true
      ? ConversationDetailSchema.safeParse(await detailAnswer.json().catch(() => null))
      : null;
  return {
    flags: flags?.success === true ? flags.data.flags : 'unread',
    band: detail?.success === true ? (detail.data.desire?.band ?? null) : null,
    fanName:
      detail?.success === true && detail.data.fanDisplayName.trim() !== ''
        ? detail.data.fanDisplayName
        : null,
  };
}

/**
 * « À qui parler maintenant » for her (maquette v4, « Ensuite »): who waits, in its order. Null when it cannot be read:
 * the foot then says nothing, it never guesses.
 */
export async function readToTalk(
  origin: string,
  creatorId: string,
  fetchFn: Fetch = fetch,
): Promise<ToTalk | null> {
  const query = new URLSearchParams({ creatorId }).toString();
  const response = await getJson(fetchFn, `${origin}/v1/conversations/to-talk?${query}`);
  if (response?.ok !== true) return null;
  const parsed = ToTalkSchema.safeParse(await response.json().catch(() => null));
  return parsed.success ? parsed.data : null;
}
