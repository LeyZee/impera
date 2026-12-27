import {
  AGE_LIFT_REQUEST_MISSING,
  AGE_LIFT_REQUEST_STRONG,
  AGE_NOT_DISPUTED,
  AgeCasesSchema,
  ApiErrorSchema,
  FanFlagsViewSchema,
  MessagesAroundSchema,
  MINOR_REPORT_STEP,
  MINOR_REPORTED,
  type AgeCase,
  type FanFlagsView,
  type MessageView,
  type MinorReportBody,
} from '@impera/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { flagError } from '@/screens/tracking/flags-model';

export const ageCasesKey = (creatorId: string): readonly string[] => ['age-cases', creatorId];

/** `GET /v1/fans/age-cases`: the fans of one creator whose age waits on a person; `[]` for anyone else (403). */
async function fetchAgeCases(creatorId: string): Promise<AgeCase[]> {
  const response = await fetch(`/v1/fans/age-cases?${new URLSearchParams({ creatorId }).toString()}`, {
    credentials: 'include',
  });
  // Not one of his creators, or a chatter: nothing to decide, never an error.
  if (response.status === 403) return [];
  if (!response.ok) throw new Error(`GET age-cases: ${String(response.status)}`);
  return AgeCasesSchema.parse(await response.json()).cases;
}

/** The open case of one fan, read once the reader unfolds it; `undefined` when none is open for him. */
export function useAgeCase(
  creatorId: string,
  fanId: string,
  enabled: boolean,
): { readonly item: AgeCase | undefined; readonly read: boolean } {
  const query = useQuery({
    queryKey: ageCasesKey(creatorId),
    queryFn: () => fetchAgeCases(creatorId),
    enabled,
  });
  return { item: query.data?.find((one) => one.fanId === fanId), read: query.isFetched };
}

/**
 * After a gesture on his age: his limits as the server answered them, and every list that says who waits or who is cut
 * read again at once, so that his line never contradicts the banner beside it.
 */
export function useAgeSettled(creatorId: string): (view: FanFlagsView) => void {
  const client = useQueryClient();
  return useCallback(
    (view) => {
      client.setQueryData(['fan-flags', creatorId, view.fanId], view);
      for (const key of [
        ['conversation', creatorId],
        ['conversations', creatorId],
        ['fans'],
        ['fans-waiting'],
        ['dashboard'],
      ])
        void client.invalidateQueries({ queryKey: key });
    },
    [client, creatorId],
  );
}

/** His limits after the gesture, or what the screen says when it was refused (nothing changed). */
export type AgeChange =
  { readonly ok: true; readonly view: FanFlagsView } | { readonly ok: false; readonly message: string };

/** The refusals of ADR 0178, in the reader's words; the others as for any limit. */
export function ageError(status: number, body: unknown): string {
  const answer = ApiErrorSchema.safeParse(body);
  const code = answer.success ? answer.data.error.code : null;
  if (code === MINOR_REPORTED) return '« Bloquer et signaler » est déjà décidé pour lui : rien n’a changé.';
  if (code === AGE_NOT_DISPUTED) return 'Son âge n’est plus en doute : rien n’a changé.';
  if (code === AGE_LIFT_REQUEST_STRONG)
    return 'Une forte suspicion ne se lève pas sur demande : un manager ou un propriétaire tranche.';
  if (code === AGE_LIFT_REQUEST_MISSING) return 'Cette demande a déjà eu sa réponse.';
  if (code === MINOR_REPORT_STEP) return 'Cette étape vient après la décision : rien n’a changé.';
  return flagError(status, body);
}

async function post(creatorId: string, fanId: string, action: string, body: unknown): Promise<AgeChange> {
  const path = `/v1/fans/${encodeURIComponent(fanId)}/${action}?${new URLSearchParams({ creatorId }).toString()}`;
  try {
    const response = await fetch(path, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const answer: unknown = await response.json().catch(() => null);
    if (!response.ok) return { ok: false, message: ageError(response.status, answer) };
    return { ok: true, view: FanFlagsViewSchema.parse(answer) };
  } catch {
    return { ok: false, message: ageError(0, null) };
  }
}

/** « Bloquer et signaler », then « C'est bloqué », then « C'est envoyé »: each a person's gesture, kept. */
export const reportMinor = (
  creatorId: string,
  fanId: string,
  step: MinorReportBody['step'],
): Promise<AgeChange> => post(creatorId, fanId, 'minor-report', { step });

/** « Valider la levée » or « Refuser » on a chatter's request. */
export const decideLift = (creatorId: string, fanId: string, accept: boolean): Promise<AgeChange> =>
  post(creatorId, fanId, 'age-lift-request/decision', { accept });

/** A chatter's « Signaler un doute sur l'âge »: it cuts at once (scene 14). */
export const signalDoubt = (creatorId: string, fanId: string): Promise<AgeChange> =>
  post(creatorId, fanId, 'age-doubt', {});

/** A chatter's « Demander la levée », with his reason. */
export const requestLift = (creatorId: string, fanId: string, reason: string): Promise<AgeChange> =>
  post(creatorId, fanId, 'age-lift-request', { reason });

/** The server will not show this context (403, 404): asking again changes nothing. */
export class AroundRefused extends Error {}

/** `GET /v1/conversations/:id/messages/around`: the messages around the one that alerted, oldest first. */
export async function fetchAround(
  creatorId: string,
  conversationId: string,
  at: string,
): Promise<MessageView[]> {
  const query = new URLSearchParams({ creatorId, at });
  const response = await fetch(
    `/v1/conversations/${encodeURIComponent(conversationId)}/messages/around?${query.toString()}`,
    { credentials: 'include' },
  );
  if (response.status === 403 || response.status === 404) throw new AroundRefused(String(response.status));
  if (!response.ok) throw new Error(`GET around: ${String(response.status)}`);
  return MessagesAroundSchema.parse(await response.json()).items.toReversed();
}
