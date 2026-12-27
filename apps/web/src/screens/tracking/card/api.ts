import {
  fanCardAfter,
  fanCardError,
  fanCardWithNote,
  FanCardViewSchema,
  FanPlatformNoteViewSchema,
  type FanCardField,
  type FanCardView,
  type FanPlatformNoteView,
  type FanSheetCard,
  type RetractFanCardOtherBody,
  type SetFanCardFieldBody,
} from '@impera/contracts';
import { useQuery, useQueryClient, type QueryClient, type UseQueryResult } from '@tanstack/react-query';

/** The card fills as the AI reads his messages: read again now and then, like the rest of the sheet. */
const REFRESH_MS = 30_000;

/** A server that refuses (403, 404) is not asked again until the reader opens him again. */
export class FanCardRefused extends Error {}

const cardPath = (creatorId: string, fanId: string, field?: FanCardField): string =>
  `/v1/fans/${encodeURIComponent(fanId)}/card${field === undefined ? '' : `/${field}`}?${new URLSearchParams({ creatorId }).toString()}`;

/**
 * What the team wrote on him on the platform (ADR 0018, avenant du 25/12). Null when the server refuses or has no such
 * route, undefined when it could not be read: his card is shown all the same.
 */
async function fetchPlatformNote(
  creatorId: string,
  fanId: string,
): Promise<FanPlatformNoteView | null | undefined> {
  try {
    const response = await fetch(
      `/v1/fans/${encodeURIComponent(fanId)}/platform-note?${new URLSearchParams({ creatorId }).toString()}`,
      { credentials: 'include' },
    );
    if (response.status === 403 || response.status === 404) return null;
    if (!response.ok) return undefined;
    return FanPlatformNoteViewSchema.safeParse(await response.json()).data;
  } catch {
    return undefined;
  }
}

/** `GET /v1/fans/:id/card` (ADR 0085 § 10). */
async function fetchFanCard(creatorId: string, fanId: string): Promise<FanCardView> {
  const response = await fetch(cardPath(creatorId, fanId), { credentials: 'include' });
  if (response.status === 403 || response.status === 404)
    throw new FanCardRefused(`GET card: ${String(response.status)}`);
  if (!response.ok) throw new Error(`GET card: ${String(response.status)}`);
  return FanCardViewSchema.parse(await response.json());
}

const fanCardKey = (creatorId: string, fanId: string): readonly string[] => ['fan-card', creatorId, fanId];

/** His card as the server gives it back once changed; `field`: the one just written, settled in the note too. */
export function keepFanCard(
  client: QueryClient,
  { creatorId, fanId }: { readonly creatorId: string; readonly fanId: string },
  view: FanCardView,
  field: FanCardField | null = null,
): void {
  client.setQueryData<FanSheetCard>(fanCardKey(creatorId, fanId), (before) =>
    fanCardAfter(before, view, field),
  );
}

/** His card, never read for a creator (ADR 0063): `enabled` is false for her, and the server would refuse her. */
export function useFanCard(creatorId: string, fanId: string, enabled: boolean): UseQueryResult<FanSheetCard> {
  const client = useQueryClient();
  const queryKey = fanCardKey(creatorId, fanId);
  return useQuery({
    queryKey,
    queryFn: async () => {
      const [view, note] = await Promise.all([
        fetchFanCard(creatorId, fanId),
        fetchPlatformNote(creatorId, fanId),
      ]);
      return fanCardWithNote(view, note, client.getQueryData<FanSheetCard>(queryKey));
    },
    enabled,
    retry: (failures, error) => !(error instanceof FanCardRefused) && failures < 3,
    refetchInterval: (query) => (query.state.error instanceof FanCardRefused ? false : REFRESH_MS),
  });
}

/** His card after a change, or why it was refused (nothing was written). */
export type CardChange =
  { readonly ok: true; readonly view: FanCardView } | { readonly ok: false; readonly message: string };

/** `PUT /v1/fans/:id/card/:field` (§ 6): a chatter writes, keeps or clears a field in one gesture. */
export async function setFanCardField(
  creatorId: string,
  fanId: string,
  field: FanCardField,
  body: SetFanCardFieldBody,
): Promise<CardChange> {
  try {
    const response = await fetch(cardPath(creatorId, fanId, field), {
      method: 'PUT',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const answer: unknown = await response.json().catch(() => null);
      return { ok: false, message: fanCardError(response.status, answer) };
    }
    return { ok: true, view: FanCardViewSchema.parse(await response.json()) };
  } catch {
    return { ok: false, message: fanCardError(0, null) };
  }
}

/**
 * `POST /v1/fans/:id/card/others/retract` (trou béant 17): a line of « Autres » leaves his card, in the reader's name.
 * Nothing is deleted; the AI no longer reads it.
 */
export async function retractFanCardOther(
  creatorId: string,
  fanId: string,
  body: RetractFanCardOtherBody,
): Promise<CardChange> {
  try {
    const response = await fetch(
      `/v1/fans/${encodeURIComponent(fanId)}/card/others/retract?${new URLSearchParams({ creatorId }).toString()}`,
      {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      },
    );
    if (!response.ok) {
      const answer: unknown = await response.json().catch(() => null);
      return { ok: false, message: fanCardError(response.status, answer) };
    }
    return { ok: true, view: FanCardViewSchema.parse(await response.json()) };
  } catch {
    return { ok: false, message: fanCardError(0, null) };
  }
}
