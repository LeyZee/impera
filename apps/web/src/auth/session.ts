import {
  ACCOUNT_CLOSED_ERROR_CODE,
  ApiErrorSchema,
  UnkeptBackupCodesSchema,
  type UnkeptBackupCodes,
  DashboardSessionSchema,
  ReauthenticationStateSchema,
  SecondFactorSetupSchema,
  SignInAnswerSchema,
  type FirstSteps,
  type Me,
  type SecondFactorSetup,
} from '@impera/contracts';

/**
 * Dashboard session, through the API under `/v1` (proxied to the API in development, same origin in production
 * behind the reverse proxy): the cookie is `HttpOnly`, so the page never sees it and asks `/v1/me` instead.
 */

const JSON_HEADERS = { 'content-type': 'application/json' };

async function post(path: string, body: unknown): Promise<Response> {
  return fetch(path, {
    method: 'POST',
    credentials: 'include',
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  });
}

async function errorCodeOf(response: Response): Promise<string | null> {
  const parsed = ApiErrorSchema.safeParse(await response.json().catch(() => null));
  return parsed.success ? parsed.data.error.code : null;
}

/**
 * The recette sandbox (ADR 0075): the API says so on its answers (`x-impera-sandbox`), and the page wears the « Bac à
 * sable » badge of `shell/sandbox.css` on every screen, the sign-in included, for as long as it is open.
 */
export function markSandbox(response: Pick<Response, 'headers'>): void {
  if (typeof document === 'undefined' || response.headers.get('x-impera-sandbox') !== '1') return;
  document.documentElement.dataset['sandbox'] = '1';
}

export type CurrentSession =
  /** `firstSteps`: what the account still has to see once (its backup codes said kept, its welcome). */
  | { readonly kind: 'signed_in'; readonly user: Me; readonly firstSteps: FirstSteps }
  | { readonly kind: 'signed_out' }
  /** Signed in with the password, the second factor not active yet: the activation is the only screen (ADR 0046). */
  | { readonly kind: 'second_factor_required' };

/** The reverse proxy's own answers when the API behind it does not answer. */
const PROXY_STATUSES: ReadonlySet<number> = new Set([502, 503, 504]);

/**
 * The API answered the session's read with an error of its own (a 500, a 501…): it is up, something in it fails. Not
 * « ne répond pas », which is for an API that does not answer at all; a 502, 503 or 504 is the reverse proxy saying
 * just that (recette EXT-12).
 */
export class SessionServerError extends Error {
  constructor(readonly status: number) {
    super(`GET /v1/session: ${String(status)}`);
    this.name = 'SessionServerError';
  }
}

/**
 * The session as the app opens it: who is signed in, nobody, or an account that must activate its code first. Read
 * from `GET /v1/session`, which answers 200 in every case: a page opened without a session logs no failed request
 * (recette 05/11, SEC-13). Throws when the server does not answer, which is not the same as « no session ».
 */
export async function readSession(): Promise<CurrentSession> {
  const response = await fetch('/v1/session', { credentials: 'include' });
  markSandbox(response);
  if (response.status >= 500 && !PROXY_STATUSES.has(response.status))
    throw new SessionServerError(response.status);
  if (!response.ok) throw new Error(`GET /v1/session: ${String(response.status)}`);
  const answer = DashboardSessionSchema.parse(await response.json());
  return answer.state === 'signed_in'
    ? { kind: 'signed_in', user: answer.me, firstSteps: answer.firstSteps }
    : { kind: answer.state };
}

/** The signed-in user with his team role and scope (ADR 0024), or `null` when no session opens the dashboard. */
export async function fetchCurrentUser(): Promise<Me | null> {
  const session = await readSession();
  return session.kind === 'signed_in' ? session.user : null;
}

export type SignInResult =
  | 'ok'
  /** The password was right; the code of the authenticator app comes next (ADR 0046). */
  | 'code_required'
  | 'wrong_credentials'
  /** The right password of a member who left the agency: his account is closed (Charles, 04/12, L03-30). */
  | 'account_closed'
  | 'too_many_attempts'
  | 'unavailable';

export async function signIn(email: string, password: string): Promise<SignInResult> {
  const response = await post('/v1/auth/sign-in/email', { email, password });
  if (response.ok) {
    const answer = SignInAnswerSchema.safeParse(await response.json().catch(() => null));
    return answer.success && 'twoFactorRedirect' in answer.data ? 'code_required' : 'ok';
  }
  if (response.status === 401 || response.status === 400) return 'wrong_credentials';
  if (response.status === 429) return 'too_many_attempts';
  if (response.status === 403 && (await errorCodeOf(response)) === ACCOUNT_CLOSED_ERROR_CODE)
    return 'account_closed';
  return 'unavailable';
}

/**
 * A code as the server reads it (recette 05/11, SEC-08): spaces dropped, a dash typed or autocorrected as « – » or « — »
 * made a plain one, and a backup code typed without its dash given it back (`aB3dE9fGh1` → `aB3dE-9fGh1`). Letters keep
 * their case: the stored backup codes are compared as they were made.
 */
export function normalizeCode(raw: string): string {
  const code = raw.replace(/\s+/gu, '').replace(/[\u2010-\u2015\u2212_]/gu, '-');
  return /^[A-Za-z0-9]{10}$/u.test(code) && !/^\d+$/u.test(code)
    ? `${code.slice(0, 5)}-${code.slice(5)}`
    : code;
}

export type CodeResult =
  | 'ok'
  | 'wrong_code'
  /** The code step of the sign-in expired or ran out of tries: back to the password. */
  | 'expired'
  /** Ten wrong codes in a row: the account's code waits 15 minutes. */
  | 'locked'
  | 'too_many_attempts'
  | 'unavailable';

function codeResultOf(status: number, code: string | null): CodeResult {
  if (code === 'second_factor_unauthenticated') return 'wrong_code';
  if (code === 'second_factor_challenge_unauthenticated') return 'expired';
  if (code === 'second_factor_limited') return 'locked';
  if (code === 'request_invalid' || (code === null && status === 400)) return 'wrong_code';
  if (status === 429) return 'too_many_attempts';
  return 'unavailable';
}

/**
 * The code of a sign-in: the authenticator's 6 digits, or a backup code (used up). `trustDevice` spares this browser
 * the code for 30 days, never before a sensitive action.
 */
export async function verifySignInCode(
  code: string,
  options: { readonly backup: boolean; readonly trustDevice: boolean },
): Promise<CodeResult> {
  const path = options.backup ? '/v1/auth/two-factor/verify-backup-code' : '/v1/auth/two-factor/verify-totp';
  const response = await post(path, { code: normalizeCode(code), trustDevice: options.trustDevice });
  if (response.ok) return 'ok';
  return codeResultOf(response.status, await errorCodeOf(response));
}

export type ActivationStart =
  | { readonly kind: 'ok'; readonly setup: SecondFactorSetup }
  | {
      readonly kind:
        | 'wrong_password'
        /** Asked without the password on a session that proved it too long ago: the page asks for it. */
        | 'password_needed'
        | 'session_expired'
        | 'too_many_attempts'
        | 'unavailable';
    };

/**
 * The activation, first step: answers the secret and the ten backup codes, the same ones until a first code confirms
 * them. The password is left out when none is at hand: the server takes a session that has just proven it, and says
 * `password_needed` otherwise.
 */
export async function startActivation(password?: string): Promise<ActivationStart> {
  const response = await post('/v1/auth/two-factor/enable', password === undefined ? {} : { password });
  if (response.ok) {
    const setup = SecondFactorSetupSchema.safeParse(await response.json().catch(() => null));
    return setup.success ? { kind: 'ok', setup: setup.data } : { kind: 'unavailable' };
  }
  const code = await errorCodeOf(response);
  if (code === 'password_unauthenticated') return { kind: 'wrong_password' };
  if (code === 'password_missing_forbidden') return { kind: 'password_needed' };
  if (response.status === 401) return { kind: 'session_expired' };
  if (response.status === 429) return { kind: 'too_many_attempts' };
  return { kind: 'unavailable' };
}

/** Says a first step done (the backup codes kept, the welcome seen): kept on the account, whatever the device. */
export async function markFirstStep(step: 'codes-kept' | 'welcomed'): Promise<boolean> {
  const response = await post(`/v1/me/first-steps/${step}`, {}).catch(() => null);
  return response?.ok === true;
}

/**
 * The backup codes of the activation once more, after a reload closed their screen before they were said kept. `null`
 * when the server no longer shows them (said kept, or the activation is more than a few minutes old).
 */
export async function unkeptBackupCodes(): Promise<UnkeptBackupCodes | null> {
  const response = await post('/v1/me/first-steps/backup-codes', {}).catch(() => null);
  if (response?.ok !== true) return null;
  const answer = UnkeptBackupCodesSchema.safeParse(await response.json().catch(() => null));
  return answer.success ? answer.data : null;
}

/** The activation, second step: the first code from the app. Right, the account's code is active. */
export async function confirmActivation(code: string): Promise<CodeResult> {
  const response = await post('/v1/auth/two-factor/verify-totp', { code: normalizeCode(code) });
  if (response.ok) return 'ok';
  return codeResultOf(response.status, await errorCodeOf(response));
}

export type ReauthenticateResult =
  | 'ok'
  /** A wrong password or a wrong code: the server does not tell which. */
  | 'wrong_credentials'
  | 'too_many_attempts'
  | 'unavailable'
  /** No session at all: only the sign-in page can help. */
  | 'session_expired';

/** The password and a code, before a sensitive action (ADR 0046 § 3): the action can be retried for 10 minutes. */
export async function reauthenticate(password: string, code: string): Promise<ReauthenticateResult> {
  const response = await post('/v1/auth/reauthenticate', { password, code: normalizeCode(code) });
  if (response.ok) return 'ok';
  const error = await errorCodeOf(response);
  if (error === 'reauthentication_unauthenticated' || error === 'request_invalid') return 'wrong_credentials';
  if (response.status === 401) return 'session_expired';
  if (response.status === 429) return 'too_many_attempts';
  return 'unavailable';
}

/**
 * Whether this session's confirmation still holds `forMs` from now (recette navigation PARC-02): read before a gesture
 * that waits (a hold's countdown), so the password and the code are asked at the click. Unknown counts as not held: the
 * prompt shows once too often rather than a refusal after the countdown.
 */
export async function confirmationHolds(forMs: number, now: Date = new Date()): Promise<boolean> {
  const response = await fetch('/v1/auth/reauthenticate', { credentials: 'include' }).catch(() => null);
  if (!response?.ok) return false;
  const parsed = ReauthenticationStateSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success || parsed.data.confirmedUntil === null) return false;
  return new Date(parsed.data.confirmedUntil).getTime() - now.getTime() >= forMs;
}

/** Throws when the server did not close the session (no answer, or a refusal): the screen must say so. */
export async function signOut(): Promise<void> {
  const response = await post('/v1/auth/sign-out', {});
  if (!response.ok) throw new Error(`POST /v1/auth/sign-out: ${String(response.status)}`);
}
