import {
  ConversationDetailSchema,
  ConversationEventViewSchema,
  ConversationSummarySchema,
  DesireCurveSchema,
  FanFlagsViewSchema,
  FanKycViewSchema,
  FragileDismissalSchema,
  MessageViewSchema,
  SendingStopSchema,
  pageOf,
  TodosAcrossCreatorsSchema,
  type ConversationDetail,
  type ConversationEventView,
  type ConversationSummary,
  type DesirePoint,
  type FanFlagsView,
  type KycSlot,
  type MessageView,
  type SetFanFlagBody,
  type TodosAcrossCreators,
} from '@impera/contracts';
import { queryOptions } from '@tanstack/react-query';

import { flagError } from './flags-model';
import { decisionError, isOutdated, isStopped } from './reader-model';

const PageSchema = pageOf(ConversationSummarySchema);

/** The largest page `/v1/conversations` serves (api.md § Pagination). */
const LIMIT = 200;

export interface CreatorConversations {
  readonly items: readonly ConversationSummary[];
  /** More conversations exist past this page: the list says it shows the most recent ones only. */
  readonly hasMore: boolean;
}

/** The most recent conversations of one creator, as the API lists them (P0-05). */
export async function fetchConversations(creatorId: string): Promise<CreatorConversations> {
  const query = new URLSearchParams({ creatorId, limit: String(LIMIT) });
  const response = await fetch(`/v1/conversations?${query.toString()}`, { credentials: 'include' });
  if (!response.ok) throw new Error(`GET /v1/conversations: ${String(response.status)}`);
  const page = PageSchema.parse(await response.json());
  return { items: page.items, hasMore: page.nextCursor !== null };
}

const MessagesSchema = pageOf(MessageViewSchema);
const EventsSchema = pageOf(ConversationEventViewSchema);
/** The reader shows the latest part of a conversation; Reveal keeps the whole history. */
const READER_LIMIT = 100;

/** The conversation was not found for this creator (deleted, or another creator's): nothing to read again. */
export class ConversationGone extends Error {}

/**
 * The conversation is no longer open to this reader (403): a chatter whose shift ended, or who gave back the hand that
 * kept it in his list outside his shift (EQ-13). Read again at his next shift, never before.
 */
export class ConversationClosed extends Error {}

async function read<T>(path: string, query: URLSearchParams, parse: (body: unknown) => T): Promise<T> {
  const response = await fetch(`${path}?${query.toString()}`, { credentials: 'include' });
  if (response.status === 404) throw new ConversationGone(path);
  if (response.status === 403) throw new ConversationClosed(path);
  if (!response.ok) throw new Error(`GET ${path}: ${String(response.status)}`);
  return parse(await response.json());
}

/** Whether the emergency stop holds her messages (recette CHAT-07): said above the list, before any decision. */
export async function fetchSendingStop(creatorId: string): Promise<boolean> {
  const query = new URLSearchParams({ creatorId });
  const response = await fetch(`/v1/conversations/stop?${query.toString()}`, { credentials: 'include' });
  if (!response.ok) throw new Error(`GET /v1/conversations/stop: ${String(response.status)}`);
  return SendingStopSchema.parse(await response.json()).stopped;
}

export interface ConversationRead {
  readonly detail: ConversationDetail;
  /** Newest first, as the API pages them. */
  readonly messages: readonly MessageView[];
  /** Newest first. */
  readonly events: readonly ConversationEventView[];
  /** Older messages exist past this page. */
  readonly isPartial: boolean;
}

/** One conversation for the reader: its state and open drafts, its latest messages and what happened to it. */
export async function fetchConversation(
  creatorId: string,
  conversationId: string,
): Promise<ConversationRead> {
  const path = `/v1/conversations/${encodeURIComponent(conversationId)}`;
  const one = new URLSearchParams({ creatorId });
  const page = new URLSearchParams({ creatorId, limit: String(READER_LIMIT) });
  const [detail, messages, events] = await Promise.all([
    read(path, one, (body) => ConversationDetailSchema.parse(body)),
    read(`${path}/messages`, page, (body) => MessagesSchema.parse(body)),
    read(`${path}/events`, page, (body) => EventsSchema.parse(body)),
  ]);
  return {
    detail,
    messages: messages.items,
    events: events.items,
    isPartial: messages.nextCursor !== null,
  };
}

/** `GET /v1/conversations/:id/desire`: his desire curve, one point per change of score, oldest first (P3-12). */
export async function fetchDesireCurve(
  creatorId: string,
  conversationId: string,
): Promise<readonly DesirePoint[]> {
  const path = `/v1/conversations/${encodeURIComponent(conversationId)}/desire`;
  const curve = await read(path, new URLSearchParams({ creatorId }), (body) => DesireCurveSchema.parse(body));
  return curve.points;
}

/**
 * A decision went through, or why not (the draft and the conversation stay as they were). `outdated`: it came too late
 * (decided elsewhere, moved on, gone), and what the reader shows must be read again. `stopped`: the emergency stop is
 * on, nothing leaves (CHAT-07).
 */
export type Decision =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly message: string;
      readonly outdated: boolean;
      readonly stopped?: boolean;
    };

async function command(
  creatorId: string,
  conversationId: string,
  action: string,
  body: Record<string, unknown> = {},
): Promise<Decision> {
  const query = new URLSearchParams({ creatorId });
  const path = `/v1/conversations/${encodeURIComponent(conversationId)}/${action}?${query.toString()}`;
  try {
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (response.status === 204) return { ok: true };
    const answer: unknown = await response.json().catch(() => null);
    return {
      ok: false,
      message: decisionError(response.status, answer),
      outdated: isOutdated(response.status, answer),
      stopped: isStopped(answer),
    };
  } catch {
    return { ok: false, message: decisionError(0, null), outdated: false };
  }
}

/**
 * The draft copied from Suivi to paste in Reveal by hand, when Impera may not send through her account (L03-23): it
 * stays pending, the message that leaves in Reveal settles it.
 */
export function placeDraft(
  creatorId: string,
  conversationId: string,
  draftId: string,
  edited: boolean,
): Promise<Decision> {
  return command(creatorId, conversationId, `drafts/${encodeURIComponent(draftId)}/placed`, { edited });
}

/** Sends the draft as written, or with the bubbles a person retouched (the hard guards read them again). */
export function approveDraft(
  creatorId: string,
  conversationId: string,
  draftId: string,
  bubbles?: readonly string[],
): Promise<Decision> {
  return command(
    creatorId,
    conversationId,
    `drafts/${encodeURIComponent(draftId)}/approve`,
    bubbles === undefined ? {} : { bubbles },
  );
}

/** Nothing leaves; the reason, when given, feeds the evals. */
export function rejectDraft(
  creatorId: string,
  conversationId: string,
  draftId: string,
  reason?: string,
): Promise<Decision> {
  return command(
    creatorId,
    conversationId,
    `drafts/${encodeURIComponent(draftId)}/reject`,
    reason === undefined ? {} : { reason },
  );
}

/** A person answers in Reveal from now on: the agent writes nothing more in this conversation. */
export function takeOver(creatorId: string, conversationId: string): Promise<Decision> {
  return command(creatorId, conversationId, 'takeover');
}

/**
 * The agent answers again from the fan's next message. The note, when given, is what the chatter wants the agent to
 * remember about the fan: the server keeps it as a fact the agent reads (`ReleaseBodySchema`, 300 characters).
 */
export function giveBack(creatorId: string, conversationId: string, note?: string): Promise<Decision> {
  return command(creatorId, conversationId, 'release', note === undefined ? {} : { note });
}

/**
 * « Annuler » of the cut just made (recette L08-C04): the hand goes back, and when the agent was answering a fan who
 * still waits, she answers him again; the server decides, any other case is a plain release.
 */
export function undoTakeOver(creatorId: string, conversationId: string): Promise<Decision> {
  return command(creatorId, conversationId, 'release', { undo: true });
}

const flagsPath = (creatorId: string, fanId: string): string =>
  `/v1/fans/${encodeURIComponent(fanId)}/flags?${new URLSearchParams({ creatorId }).toString()}`;

/** The server will not show this fan's limits to this person (403): asking again changes nothing. */
export class FanFlagsRefused extends Error {}

/**
 * `GET /v1/fans/:id/flags`: the fan's limits, as the policy reads them before any offer, and whether this person may
 * confirm his age once disputed (the owner or a manager, SUIVI-04).
 */
export async function fetchFanFlags(creatorId: string, fanId: string): Promise<FanFlagsView> {
  const response = await fetch(flagsPath(creatorId, fanId), { credentials: 'include' });
  if (response.status === 403) throw new FanFlagsRefused(`GET flags: ${String(response.status)}`);
  if (!response.ok) throw new Error(`GET flags: ${String(response.status)}`);
  return FanFlagsViewSchema.parse(await response.json());
}

/** The server will not tell what is left to learn about this fan (403 or 404): asking again changes nothing. */
export class FanKycRefused extends Error {}

/** The key of what is left to learn about him, refreshed as soon as his card is written (recette 11/11). */
export const fanKycKey = (creatorId: string, fanId: string): readonly string[] => [
  'fan-kyc',
  creatorId,
  fanId,
];

/** `GET /v1/fans/:id/kyc` (P5-01): the canvas lines she has still to learn about him, in her persona's order. */
export async function fetchFanKyc(creatorId: string, fanId: string): Promise<KycSlot[]> {
  const path = `/v1/fans/${encodeURIComponent(fanId)}/kyc?${new URLSearchParams({ creatorId }).toString()}`;
  const response = await fetch(path, { credentials: 'include' });
  if (response.status === 403 || response.status === 404)
    throw new FanKycRefused(`GET kyc: ${String(response.status)}`);
  if (!response.ok) throw new Error(`GET kyc: ${String(response.status)}`);
  return FanKycViewSchema.parse(await response.json()).toLearn;
}

/** His limits after a change, or why it was refused (they stay as they were). */
export type FlagChange =
  { readonly ok: true; readonly view: FanFlagsView } | { readonly ok: false; readonly message: string };

/** `PUT /v1/fans/:id/flags`: a person sets or lifts one limit; the server dates an age confirmation and a freeze. */
export async function setFanFlag(
  creatorId: string,
  fanId: string,
  body: SetFanFlagBody,
): Promise<FlagChange> {
  try {
    const response = await fetch(flagsPath(creatorId, fanId), {
      method: 'PUT',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const answer: unknown = await response.json().catch(() => null);
      return { ok: false, message: flagError(response.status, answer) };
    }
    return { ok: true, view: FanFlagsViewSchema.parse(await response.json()) };
  } catch {
    return { ok: false, message: flagError(0, null) };
  }
}

/**
 * `POST /v1/fans/:id/fragile/dismiss` (ADR 0085 § 9, lot b2): « Écarter » on the AI's proposal to mark him « fragile ».
 * `null` once set aside, or what the screen says when it was not.
 */
export async function dismissFragile(creatorId: string, fanId: string): Promise<string | null> {
  try {
    const response = await fetch(
      `/v1/fans/${encodeURIComponent(fanId)}/fragile/dismiss?${new URLSearchParams({ creatorId }).toString()}`,
      { method: 'POST', credentials: 'include' },
    );
    if (!response.ok) {
      const answer: unknown = await response.json().catch(() => null);
      return flagError(response.status, answer);
    }
    FragileDismissalSchema.parse(await response.json());
    return null;
  } catch {
    return flagError(0, null);
  }
}

/**
 * `GET /v1/dashboard/todos` (SUIVI-09): « À traiter » of every creator this person follows, the gravest first across
 * them, each line naming its creator.
 */
export async function fetchTodosAcross(): Promise<TodosAcrossCreators> {
  const response = await fetch('/v1/dashboard/todos', { credentials: 'include' });
  if (!response.ok) throw new Error(`GET /v1/dashboard/todos: ${String(response.status)}`);
  return TodosAcrossCreatorsSchema.parse(await response.json());
}

/**
 * « À traiter » as Suivi and Aujourd'hui read it: one key, one cadence, so both show the same queue. Under
 * ['dashboard'], so a decision in the reader, which reads the Dashboard again, reads this queue again too.
 */
export const todosAcrossQuery = queryOptions({
  queryKey: ['dashboard', 'todos-across'],
  queryFn: fetchTodosAcross,
  refetchInterval: 30_000,
});

/**
 * « Il va mieux » (ADR 0088 § 7): the owner or an active manager closes his care mode. His sales stay frozen and
 * nothing explicit, as his limits say, until a person lifts them.
 */
export function closeCare(creatorId: string, conversationId: string): Promise<Decision> {
  return command(creatorId, conversationId, 'care/close');
}
