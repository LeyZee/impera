import {
  ApiErrorSchema,
  InstagramAccountStatusSchema,
  InstagramAppStatusSchema,
  InstagramConsentSchema,
  InstagramRefusalBodySchema,
  REAUTHENTICATION_ERROR_CODE,
  refusalOf,
  type InstagramAccountStatus,
  type InstagramAppStatus,
  type InstagramRefusalKind,
} from '@impera/contracts';

import { ReauthRequired, ServicesError } from '@/settings/services/api';

/**
 * Her Instagram account read only (ADR 0120): the owner's routes under `/v1/settings/instagram`, her own under
 * `/v1/creator-space/instagram`, and the page Instagram sends back to. The application's secret goes up once; no
 * answer ever brings it back, nor a token.
 */

const APP = '/v1/settings/instagram';
const HERS = '/v1/creator-space/instagram';

/** Whose account: a creator's as the owner sees her, or the signed-in creator's own (`null`). */
export type Whose = string | null;

const accountPath = (whose: Whose): string =>
  whose === null ? HERS : `${APP}/creators/${encodeURIComponent(whose)}`;

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const what = `${init.method ?? 'GET'} ${path}`;
  let response: Response;
  try {
    response = await fetch(path, { credentials: 'include', ...init });
  } catch {
    throw new ServicesError('unavailable', `${what}: réseau`);
  }
  if (response.ok || response.status === 422) return response;
  const detail = `${what}: ${String(response.status)}`;
  if (response.status === 401) throw new ServicesError('session_expired', detail);
  if (response.status === 429) throw new ServicesError('rate_limited', detail);
  if (response.status === 403) {
    const body = ApiErrorSchema.safeParse(await response.json().catch(() => null));
    const code = body.success ? body.data.error.code : null;
    if (code === REAUTHENTICATION_ERROR_CODE) throw new ReauthRequired();
    if (code === 'role_forbidden') throw new ServicesError('forbidden', detail);
  }
  throw new ServicesError('unavailable', detail);
}

async function parsed<T>(response: Response, parse: (body: unknown) => T): Promise<T> {
  try {
    return parse(await response.json());
  } catch {
    throw new ServicesError('unavailable', `réponse inattendue (${String(response.status)})`);
  }
}

/** A refusal the server worded (422), or what was asked for. */
export type InstagramAnswer<T> =
  | { readonly ok: true; readonly value: T }
  | {
      readonly ok: false;
      readonly refusal: { readonly kind: InstagramRefusalKind; readonly message: string };
    };

const answer = <T>(response: Response, parse: (body: unknown) => T): Promise<InstagramAnswer<T>> =>
  parsed(response, (body): InstagramAnswer<T> =>
    response.status === 422
      ? { ok: false, refusal: refusalOf(InstagramRefusalBodySchema.parse(body)) }
      : { ok: true, value: parse(body) },
  );

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

export async function fetchInstagramApp(): Promise<InstagramAppStatus> {
  return parsed(await call(APP), (body) => InstagramAppStatusSchema.parse(body));
}

export async function saveInstagramApp(
  appId: string,
  secret: string,
): Promise<InstagramAnswer<InstagramAppStatus>> {
  const response = await call(`${APP}/app`, json('PUT', { appId, secret }));
  return answer(response, (body) => InstagramAppStatusSchema.parse(body));
}

export async function fetchInstagramAccount(whose: Whose): Promise<InstagramAccountStatus> {
  return parsed(await call(accountPath(whose)), (body) => InstagramAccountStatusSchema.parse(body));
}

/** The address of Instagram's consent page, to open in this window. */
export async function startInstagramConsent(whose: Whose): Promise<InstagramAnswer<string>> {
  const response = await call(`${accountPath(whose)}/connect`, { method: 'POST' });
  return answer(response, (body) => InstagramConsentSchema.parse(body).url);
}

export async function disconnectInstagram(whose: Whose): Promise<InstagramAccountStatus> {
  return parsed(await call(accountPath(whose), { method: 'DELETE' }), (body) =>
    InstagramAccountStatusSchema.parse(body),
  );
}

export async function completeInstagramConsent(
  code: string,
  state: string,
): Promise<InstagramAnswer<InstagramAccountStatus>> {
  const response = await call('/v1/instagram/callback', json('POST', { code, state }));
  return answer(response, (body) => InstagramAccountStatusSchema.parse(body));
}
