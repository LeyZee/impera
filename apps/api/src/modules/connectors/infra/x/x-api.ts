import type { z } from 'zod';

import { XApiError } from '../../domain/x-publishing';

/**
 * X's official API (ADR 0177 § 1). The host is written here, never taken from a setting (ADR 0113 § 2), a redirect
 * is refused, and no address, token or answer is ever logged.
 */
const HOST = 'https://api.x.com';

const TIMEOUT_MS = 15_000;

export type XFetch = (url: string, init: RequestInit) => Promise<Response>;

export async function callX(
  fetch: XFetch,
  authorization: string,
  path: string,
  init: RequestInit,
  timeout = TIMEOUT_MS,
): Promise<unknown> {
  const headers = new Headers(init.headers);
  headers.set('authorization', authorization);
  let response: Response;
  try {
    response = await fetch(new URL(path, HOST).toString(), {
      ...init,
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(timeout),
    });
  } catch {
    throw new XApiError('unavailable');
  }
  if (response.ok) {
    // Nothing to read behind a piece handed over; an answer we cannot read is refused where it is needed.
    return response.json().catch(() => null);
  }
  if (response.status === 401) throw new XApiError('unauthorized');
  if (response.status === 402) throw new XApiError('no_credit');
  if (response.status === 429) throw new XApiError('rate_limited');
  throw new XApiError(response.status >= 500 || response.status === 408 ? 'unavailable' : 'refused');
}

export function parsed<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) throw new XApiError('unavailable');
  return result.data;
}
