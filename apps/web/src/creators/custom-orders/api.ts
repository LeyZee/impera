import {
  CamTimeRefusalSchema,
  CustomOrderListSchema,
  CustomOrderViewSchema,
  type AdvanceCustomOrderBody,
  type AgreeCamTimeBody,
  type CamTimeRefusal,
  type CreatorId,
  type CustomOrderId,
  type CustomOrderView,
  type DecideCustomOrderBody,
} from '@impera/contracts';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { z } from 'zod';

/**
 * `/v1/creators/:id/custom-orders` (ADR 0159 § A.3): read by the owner and an active manager who follows her; her
 * answer and each step entered by the owner alone. Every answer is parsed with the contract: a shape the page does not
 * expect reads as « Le serveur ne répond pas », never as a guess.
 */

export type CustomOrdersErrorKind =
  'session_expired' | 'forbidden' | 'not_found' | 'conflict' | 'refused' | 'unavailable';

export const CUSTOM_ORDERS_ERRORS: Readonly<Record<CustomOrdersErrorKind, string>> = {
  session_expired: 'Ta session a expiré. Reconnecte-toi, puis recommence : rien n’a été enregistré.',
  forbidden: 'Seul le compte propriétaire répond pour elle.',
  not_found: 'Cette commande n’existe plus.',
  conflict: 'Cette commande a déjà changé entre-temps. La liste est rechargée : rien n’a été enregistré.',
  refused: 'Ce prix ne passe pas : au moins 1 €. Rien n’a été enregistré.',
  unavailable: 'Le serveur ne répond pas. Réessaie dans un instant : rien n’a été enregistré.',
};

/** Why the server kept no agreed hour, in the words of the form. */
const CAM_TIME_ERRORS: Readonly<Record<CamTimeRefusal, string>> = {
  past: 'Cette heure est déjà passée.',
  taken: 'Une autre de ses cams est déjà à cette heure.',
  away: 'Elle est absente ce jour-là.',
  paused: 'Cette cam est en pause : plus personne n’écrit à ce fan.',
  minutes_unknown: 'Dis combien de minutes dure cette cam.',
};

export class CustomOrdersError extends Error {
  readonly kind: CustomOrdersErrorKind;
  readonly camTime: CamTimeRefusal | null;

  constructor(kind: CustomOrdersErrorKind, detail: string, camTime: CamTimeRefusal | null = null) {
    super(`${CUSTOM_ORDERS_ERRORS[kind]} (${detail})`);
    this.name = 'CustomOrdersError';
    this.kind = kind;
    this.camTime = camTime;
  }
}

export const customOrdersErrorKind = (error: unknown): CustomOrdersErrorKind =>
  error instanceof CustomOrdersError ? error.kind : 'unavailable';

/** The server read the hour and refused it: the same one again would be refused again, unlike a network failure. */
export const refusesCamTime = (error: unknown): boolean =>
  error instanceof CustomOrdersError && error.camTime !== null;

/** What a refused gesture says on the card. */
export const customOrdersProblem = (error: unknown): string =>
  error instanceof CustomOrdersError && error.camTime !== null
    ? CAM_TIME_ERRORS[error.camTime]
    : CUSTOM_ORDERS_ERRORS[customOrdersErrorKind(error)];

const CamTimeConflictSchema = z.object({
  error: z.object({ details: z.object({ why: CamTimeRefusalSchema }) }),
});

const base = (creatorId: CreatorId): string => `/v1/creators/${encodeURIComponent(creatorId)}/custom-orders`;

async function call(url: string, what: string, init: RequestInit = {}): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { credentials: 'include', ...init });
  } catch {
    throw new CustomOrdersError('unavailable', `${what}: réseau`);
  }
  const detail = `${what}: ${String(response.status)}`;
  if (response.status === 401) throw new CustomOrdersError('session_expired', detail);
  if (response.status === 403) throw new CustomOrdersError('forbidden', detail);
  if (response.status === 404) throw new CustomOrdersError('not_found', detail);
  if (response.status === 409) {
    const body = CamTimeConflictSchema.safeParse(await response.json().catch(() => null));
    throw new CustomOrdersError('conflict', detail, body.success ? body.data.error.details.why : null);
  }
  if (response.status === 400) throw new CustomOrdersError('refused', detail);
  if (!response.ok) throw new CustomOrdersError('unavailable', detail);
  return response.json().catch(() => null);
}

export type CustomOrdersScope = 'active' | 'all';

export const customOrdersQueryKey = (creatorId: CreatorId): readonly string[] => ['custom-orders', creatorId];

/** Her orders as the server lists them, for the hook below and for the Dashboard, which reads every creator's. */
export async function fetchCustomOrders(
  creatorId: CreatorId,
  scope: CustomOrdersScope,
): Promise<readonly CustomOrderView[]> {
  const what = 'GET custom-orders';
  const list = CustomOrderListSchema.safeParse(await call(`${base(creatorId)}?scope=${scope}`, what));
  if (list.success) return list.data.orders;
  throw new CustomOrdersError('unavailable', `${what}: réponse inattendue`);
}

/** Her orders, newest first: `active` until delivered, or `all`. `enabled` false reads nothing. */
export function useCustomOrders(
  creatorId: CreatorId,
  scope: CustomOrdersScope,
  enabled = true,
): UseQueryResult<readonly CustomOrderView[]> {
  return useQuery({
    queryKey: [...customOrdersQueryKey(creatorId), scope],
    enabled,
    queryFn: () => fetchCustomOrders(creatorId, scope),
    retry: 1,
    retryDelay: 400,
  });
}

async function post(
  creatorId: CreatorId,
  orderId: CustomOrderId,
  step: 'decision' | 'advance' | 'cam-time' | 'undo-deposit',
  body: DecideCustomOrderBody | AdvanceCustomOrderBody | AgreeCamTimeBody | Record<string, never>,
): Promise<CustomOrderView> {
  const what = `POST custom-orders/${step}`;
  const view = CustomOrderViewSchema.safeParse(
    await call(`${base(creatorId)}/${encodeURIComponent(orderId)}/${step}`, what, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
  if (view.success) return view.data;
  throw new CustomOrdersError('unavailable', `${what}: réponse inattendue`);
}

/** Her yes at a price, or her no. */
export const decideCustomOrder = (
  creatorId: CreatorId,
  orderId: CustomOrderId,
  body: DecideCustomOrderBody,
): Promise<CustomOrderView> => post(creatorId, orderId, 'decision', body);

/** The next step: deposit received, delivered, cancelled. */
export const advanceCustomOrder = (
  creatorId: CreatorId,
  orderId: CustomOrderId,
  body: AdvanceCustomOrderBody,
): Promise<CustomOrderView> => post(creatorId, orderId, 'advance', body);

/** « Ce n'était pas ça »: the tip the code took for this order's payment was not; the order waits for it again. */
export const undoDeposit = (creatorId: CreatorId, orderId: CustomOrderId): Promise<CustomOrderView> =>
  post(creatorId, orderId, 'undo-deposit', {});

/** « Heure convenue »: a paid cam set, or moved, to the hour agreed with him and with her. */
export const agreeCamTime = (
  creatorId: CreatorId,
  orderId: CustomOrderId,
  body: AgreeCamTimeBody,
): Promise<CustomOrderView> => post(creatorId, orderId, 'cam-time', body);
