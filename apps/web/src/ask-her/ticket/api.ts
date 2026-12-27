import {
  ApiErrorSchema,
  MyTicketsSchema,
  TeamTicketSchema,
  TeamTicketsSchema,
  TicketHitSchema,
  TicketQuoteSchema,
  TicketSlotsSchema,
  type ConversationId,
  type CreatorId,
  type CustomOrderId,
  type MyTickets,
  type SendTicketBody,
  type TeamTicket,
  type TeamTickets,
  type TicketErrorCode,
  type TicketHit,
  type TicketQuote,
  type TicketQuoteQuery,
  type TicketSlots,
} from '@impera/contracts';
import {
  queryOptions,
  useQueries,
  useQuery,
  type QueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';

import { NOT_SENT } from '@/screens/agenda/api';

/** « Pour lui seul » (ADR 0211), her team's: `/v1/creators/:id/tickets`, parsed with the contract. */

const TICKETS_KEY = ['creator-tickets'] as const;
const base = (creatorId: CreatorId): string => `/v1/creators/${creatorId}/tickets`;

async function read<T>(url: string, parse: (json: unknown) => T): Promise<T> {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) throw new Error(`GET ${url.split('?')[0] ?? url}: ${String(response.status)}`);
  return parse(await response.json());
}

/** What is asked for this fan; read again while he waits, as her other answers. */
export function useTickets(
  creatorId: CreatorId,
  conversationId: ConversationId | null,
  enabled = true,
): UseQueryResult<TeamTickets> {
  return useQuery({
    queryKey: [...TICKETS_KEY, creatorId, conversationId],
    queryFn: () =>
      read(`${base(creatorId)}?conversationId=${encodeURIComponent(conversationId ?? '')}`, (json) =>
        TeamTicketsSchema.parse(json),
      ),
    enabled: enabled && conversationId !== null,
    retry: 1,
    refetchInterval: 60_000,
  });
}

const myTicketsQuery = (creatorId: CreatorId) =>
  queryOptions({
    queryKey: [...TICKETS_KEY, creatorId, 'mine'],
    queryFn: () => read(`${base(creatorId)}/mine`, (json) => MyTicketsSchema.parse(json)),
    retry: 1,
    refetchInterval: 60_000,
  });

/** His own, on his « Aujourd'hui ». */
export const useMyTickets = (creatorId: CreatorId, enabled: boolean): UseQueryResult<MyTickets> =>
  useQuery({ ...myTicketsQuery(creatorId), enabled });

/** The same, of several creators at once, in their order. */
export const useAllMyTickets = (creatorIds: readonly CreatorId[]): UseQueryResult<MyTickets>[] =>
  useQueries({ queries: creatorIds.map(myTicketsQuery) });

/** Where a cam that long really fits, read again each minute: another one may take it. */
export function useTicketSlots(
  creatorId: CreatorId,
  minutes: number | undefined,
): UseQueryResult<TicketSlots> {
  return useQuery({
    queryKey: [...TICKETS_KEY, creatorId, 'slots', minutes],
    queryFn: () =>
      read(`${base(creatorId)}/slots?minutes=${String(minutes)}`, (json) => TicketSlotsSchema.parse(json)),
    enabled: minutes !== undefined,
    retry: 1,
    refetchInterval: 60_000,
  });
}

/** What her grid says of it; `null` while the ticket does not say enough. */
export function useTicketQuote(
  creatorId: CreatorId,
  ask: TicketQuoteQuery | null,
): UseQueryResult<TicketQuote> {
  const query = new URLSearchParams(
    Object.entries(ask ?? {}).map(([key, value]): [string, string] => [key, String(value)]),
  ).toString();
  return useQuery({
    queryKey: [...TICKETS_KEY, creatorId, 'quote', query],
    queryFn: () => read(`${base(creatorId)}/quote?${query}`, (json) => TicketQuoteSchema.parse(json)),
    enabled: ask !== null,
    retry: 1,
    staleTime: 60_000,
  });
}

export const readTicketsAgain = (client: QueryClient): Promise<void> =>
  client.invalidateQueries({ queryKey: TICKETS_KEY });

/** Why a gesture did nothing. `hits`: the words the server found in her limits. */
export interface TicketRefusal {
  readonly code: string | null;
  readonly words: string;
  readonly hits: readonly TicketHit[];
}
export type TicketOutcome<T> =
  { readonly ok: true; readonly value: T } | ({ readonly ok: false } & TicketRefusal);

const REFUSED: Readonly<Record<TicketErrorCode, string>> = {
  ticket_not_found: 'Cette demande n’est plus là.',
  ticket_late_conflict: 'Elle la lirait après l’heure. Le reste est gardé, choisis un autre créneau.',
  ticket_slot_conflict: 'Ce créneau vient d’être pris. Le reste est gardé, choisis-en un autre.',
  ticket_limit_conflict: 'Une case touche à ses limites. Relis les cases en ambre.',
  ticket_declined_conflict: 'Elle ne fait pas ce genre-là.',
  ticket_waiting_conflict: 'Une demande de ce fan attend déjà sa réponse.',
  ticket_moved_conflict: 'La demande a changé entre-temps, relis-la.',
  ticket_fan_conflict: 'On n’écrit plus à ce fan.',
  ticket_shift_forbidden: 'Ses demandes s’ouvrent pendant ton shift.',
};
const isTicketCode = (code: string): code is TicketErrorCode => code in REFUSED;

async function post<T>(url: string, body: unknown, parse: (json: unknown) => T): Promise<TicketOutcome<T>> {
  const lost = (kind: 'offline' | 'failed'): TicketOutcome<T> => ({
    ok: false,
    code: null,
    words: NOT_SENT[kind],
    hits: [],
  });
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    return lost('offline');
  }
  try {
    if (response.ok)
      return { ok: true, value: parse(response.status === 204 ? null : await response.json()) };
    const refusal = ApiErrorSchema.safeParse(await response.json());
    if (response.status >= 500 || !refusal.success) return lost('failed');
    const { code, details } = refusal.data.error;
    const hits = TicketHitSchema.array().safeParse(details['hits']);
    return {
      ok: false,
      code,
      words: isTicketCode(code) ? REFUSED[code] : 'Ça n’a pas été pris. Réessaie dans un moment.',
      hits: hits.success ? hits.data : [],
    };
  } catch {
    return lost('failed');
  }
}

const ticket = (json: unknown): TeamTicket => TeamTicketSchema.parse(json);
export const sendTicket = (creatorId: CreatorId, body: SendTicketBody): Promise<TicketOutcome<TeamTicket>> =>
  post(base(creatorId), body, ticket);
export const answerInfo = (
  creatorId: CreatorId,
  id: CustomOrderId,
  answer: string,
): Promise<TicketOutcome<TeamTicket>> => post(`${base(creatorId)}/${id}/info`, { answer }, ticket);
/** Another hour, agreed with the fan, for a cam he has paid. */
export const rebookTicket = (
  creatorId: CreatorId,
  id: CustomOrderId,
  startsAt: string,
): Promise<TicketOutcome<TeamTicket>> => post(`${base(creatorId)}/${id}/hour`, { startsAt }, ticket);
export const withdrawTicket = (creatorId: CreatorId, id: CustomOrderId): Promise<TicketOutcome<null>> =>
  post(`${base(creatorId)}/${id}/withdraw`, {}, () => null);
