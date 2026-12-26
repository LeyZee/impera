import type { SalesFeedFetch } from './client';

/** Reveal's documentation of 26/12/2026: 300 calls a minute for a key, whatever it calls. */
const WINDOW_MS = 60_000;
/** What the background may take of them: the rest is left to the answers to fans. */
const BACKGROUND_CALLS = 200;

/** `reply`: an answer to a fan depends on it. `background`: it can wait a minute (sales, statistics, notes, polls). */
export type KeyCallUse = 'reply' | 'background';

/**
 * The calls of one key shared between its uses (ADR 0213 § 21): the background is told to wait, as the platform itself
 * would tell it, before it takes the calls an answer needs. An answer is never held here: the platform alone refuses it,
 * and each reader then waits as it always did. Counted in this process only, where the reads and the sends are both made.
 */
export function createKeyPace(
  fetch: SalesFeedFetch,
  now: () => Date = () => new Date(),
): (use: KeyCallUse) => SalesFeedFetch {
  /** By key, the instants of its calls of the last minute, in order. */
  const callsOf = new Map<string, number[]>();
  return (use) => async (url, init) => {
    const key = init.headers['x-api-key'] ?? '';
    const at = now().getTime();
    const calls = (callsOf.get(key) ?? []).filter((call) => call > at - WINDOW_MS);
    callsOf.set(key, calls);
    // « En train d'écrire » is a courtesy: it never takes the place of a message.
    if (use === 'background' || url.endsWith('/typing')) {
      const waitMs = untilRoom(calls, at);
      if (waitMs > 0) return waitAnswer(waitMs);
    }
    calls.push(at);
    return fetch(url, init);
  };
}

/** How long before the background has a call to take; 0 when it has one. */
function untilRoom(calls: readonly number[], at: number): number {
  const oldest = calls.at(-BACKGROUND_CALLS);
  return oldest === undefined ? 0 : oldest + WINDOW_MS - at;
}

/** Our own « wait », in the form the readers of the key already understand. */
function waitAnswer(waitMs: number): Awaited<ReturnType<SalesFeedFetch>> {
  const seconds = String(Math.ceil(waitMs / 1000));
  return {
    status: 429,
    headers: { get: (name) => (name.toLowerCase() === 'retry-after' ? seconds : null) },
    text: () => Promise.resolve(''),
  };
}
