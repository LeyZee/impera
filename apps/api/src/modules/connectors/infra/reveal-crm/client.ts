import type { z } from 'zod';

import type { SalesFeedFailure, SalesFeedResult } from '../../domain/sales-feed';

/** Reveal's CRM API (ADR 0050): `x-api-key`, an agency key, used on the server only. */
const REVEAL_CRM_BASE_URL = 'https://api.reveal.me';

const CALL_TIMEOUT_MS = 15_000;
/** A 429 without a readable `Retry-After`: one minute, the job's own pace. */
const DEFAULT_RETRY_AFTER_MS = 60_000;
/** However long the header says: past an hour, asking once more tells whether it still holds. */
const MAX_RETRY_AFTER_MS = 3_600_000;

/** `fetch`, narrowed to what the adapter uses, so a test can hand FakeReveal over. */
export type SalesFeedFetch = (
  url: string,
  init: {
    readonly method?: 'GET' | 'POST' | 'DELETE';
    readonly headers: Record<string, string>;
    readonly body?: string;
    /** Never followed: `x-api-key` is not a header `fetch` takes off when the answer leads to another host. */
    readonly redirect: 'error';
    readonly signal: AbortSignal;
  },
) => Promise<{
  readonly status: number;
  readonly headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

export interface RevealCrmOptions {
  readonly key: string;
  readonly fetch: SalesFeedFetch;
  readonly baseUrl?: string;
  readonly now?: () => Date;
}

/** One call's answer; a refusal keeps Reveal's body, for the routes that say in it what was refused. */
type RevealAnswer =
  | { readonly ok: true; readonly value: { readonly status: number; readonly body: string } }
  | { readonly ok: false; readonly failure: SalesFeedFailure; readonly body: string | null };

/** `Retry-After` in seconds or as an HTTP date. */
export function retryAfterMs(header: string | null, now: Date): number {
  if (header === null) return DEFAULT_RETRY_AFTER_MS;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0)
    return Math.min(Math.ceil(seconds * 1000), MAX_RETRY_AFTER_MS);
  const at = Date.parse(header);
  return Number.isNaN(at)
    ? DEFAULT_RETRY_AFTER_MS
    : Math.min(Math.max(0, at - now.getTime()), MAX_RETRY_AFTER_MS);
}

/** A route, or one with an id in it: `template` holds `:id`, and is all a failure ever names (it goes to the logs). */
export type RevealRoute = string | { readonly template: string; readonly id: string };

interface RevealCrmClient {
  readonly call: (
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    query: Record<string, string | undefined>,
    payload?: object,
    /** Beside the key's: `Idempotency-Key` on a message. */
    headers?: Readonly<Record<string, string>>,
  ) => Promise<RevealAnswer>;
  /** The same, its JSON read against a schema; a POST too, when its answer matters as a read's does. */
  readonly get: <S extends z.ZodType>(
    route: RevealRoute,
    query: Record<string, string | undefined>,
    schema: S,
    method?: 'GET' | 'POST',
    payload?: object,
  ) => Promise<SalesFeedResult<z.output<S>>>;
}

/** The calls every reader of Reveal's agency key shares: the header, the time limit, the failures. */
export function createRevealCrmClient(options: RevealCrmOptions): RevealCrmClient {
  const base = (options.baseUrl ?? REVEAL_CRM_BASE_URL).replace(/\/$/, '');
  const now = options.now ?? (() => new Date());

  async function call(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    query: Record<string, string | undefined>,
    payload?: object,
    headers: Readonly<Record<string, string>> = {},
  ): Promise<RevealAnswer> {
    const search = new URLSearchParams();
    for (const [name, value] of Object.entries(query)) if (value !== undefined) search.set(name, value);
    const url = `${base}${path}${search.size === 0 ? '' : `?${search.toString()}`}`;
    try {
      const response = await options.fetch(url, {
        method,
        headers: {
          ...headers,
          'x-api-key': options.key,
          accept: 'application/json',
          ...(payload === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
        redirect: 'error',
        signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
      });
      const body = await response.text();
      const failure = failureOf(response.status, response.headers.get('retry-after'));
      if (failure !== null) return { ok: false, failure, body };
      return { ok: true, value: { status: response.status, body } };
    } catch {
      return { ok: false, failure: { kind: 'unreachable' }, body: null };
    }
  }

  async function get<S extends z.ZodType>(
    route: RevealRoute,
    query: Record<string, string | undefined>,
    schema: S,
    method: 'GET' | 'POST' = 'GET',
    payload?: object,
  ): Promise<SalesFeedResult<z.output<S>>> {
    const template = typeof route === 'string' ? route : route.template;
    const path = typeof route === 'string' ? route : template.replace(':id', encodeURIComponent(route.id));
    const answer = await call(method, path, query, payload);
    if (!answer.ok) return { ok: false, failure: answer.failure };
    const body = answer.value.body;
    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      return { ok: false, failure: { kind: 'unexpected_answer', detail: `${template}: not JSON` } };
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      // The path of each issue only: never a value, which may be a fan's.
      const where = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
      return { ok: false, failure: { kind: 'unexpected_answer', detail: `${template}: ${where}` } };
    }
    return { ok: true, value: parsed.data };
  }

  function failureOf(status: number, retryAfter: string | null): SalesFeedFailure | null {
    if (status >= 200 && status < 300) return null;
    if (status === 401) return { kind: 'refused', errorKind: 'unauthorized' };
    if (status === 403) return { kind: 'refused', errorKind: 'missing_access' };
    if (status === 429) return { kind: 'rate_limited', retryAfterMs: retryAfterMs(retryAfter, now()) };
    if (status >= 500 || status === 408) return { kind: 'unreachable' };
    return { kind: 'unexpected_answer', detail: `HTTP ${String(status)}` };
  }

  return { call, get };
}
