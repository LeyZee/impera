import { afterEach, describe, expect, it, vi } from 'vitest';

import { createHttpClient, PlaygroundError } from './client';
import { createDemoClient } from './demo';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function answer(status: number, body: unknown): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status }))),
  );
}

describe('the playground client', () => {
  it('says a refusal of the server is a refusal, not an outage (recette 28/10, G4)', async () => {
    answer(403, { error: { code: 'forbidden', message: 'Réservé au propriétaire.', details: {} } });
    const error: unknown = await createHttpClient()
      .state()
      .catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(PlaygroundError);
    expect(error).toMatchObject({ code: 'forbidden' });
  });

  it('still says a server error is a failure', async () => {
    answer(500, null);
    await expect(createHttpClient().state()).rejects.toMatchObject({ code: 'failed' });
  });

  it('blames the AI provider only on the server’s own word, and an unanswered server on the server (V-ETA-06)', async () => {
    answer(503, null);
    await expect(createHttpClient().state()).rejects.toMatchObject({ code: 'unreachable' });
    answer(503, {
      error: { code: 'llm_unavailable', message: 'Clé refusée.', details: {}, requestId: 'r1' },
    });
    await expect(createHttpClient().state()).rejects.toMatchObject({ code: 'llm_unavailable' });
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    await expect(createHttpClient().state()).rejects.toMatchObject({ code: 'unreachable' });
  });
});

describe('an answer whose request was cut', () => {
  /**
   * The POST is cut by the proxy; the state reads as `before` ahead of it, then each GET gives the next of `states`,
   * the last one again after.
   */
  async function cutThen(states: readonly object[], before: object = { pending: null }) {
    const demo = await createDemoClient().state();
    vi.useFakeTimers();
    let asked = 0;
    let isSent = false;
    const fetched = vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        isSent = true;
        return Promise.resolve(new Response(null, { status: 504 }));
      }
      const next = isSent ? states[Math.min(asked, states.length - 1)] : before;
      if (isSent) asked += 1;
      return Promise.resolve(new Response(JSON.stringify({ ...demo, ...next }), { status: 200 }));
    });
    vi.stubGlobal('fetch', fetched);
    const sent = createHttpClient()
      .send('Salut', [])
      .then(
        (state) => ({ state }),
        (error: unknown) => ({ error }),
      );
    await vi.runAllTimersAsync();
    return { result: await sent, posts: () => fetched.mock.calls.filter(([, i]) => i?.method === 'POST') };
  }
  const PENDING = {
    bubbles: ['Coucou toi'],
    isBlocked: false,
    violations: [],
    latencyMs: 95_000,
    costEur: 0.05,
    isFallback: false,
  };

  it('waits for the server to finish writing, and shows the answer without sending his message twice', async () => {
    const { result, posts } = await cutThen([{ isWriting: true }, { isWriting: true }, { pending: PENDING }]);
    expect(result).toMatchObject({ state: { pending: { bubbles: ['Coucou toi'] } } });
    expect(posts()).toHaveLength(1);
  });

  it('shows an answer finished between the cut and the first look', async () => {
    const { result } = await cutThen([{ pending: PENDING }]);
    expect(result).toMatchObject({ state: { pending: { bubbles: ['Coucou toi'] } } });
  });

  it('never takes the previous answer for the new one', async () => {
    const { result } = await cutThen([{ pending: PENDING }], { pending: PENDING });
    expect(result).toMatchObject({ error: { code: 'unreachable' } });
  });

  it('fails as before when the server writes nothing', async () => {
    const { result } = await cutThen([{ pending: null }]);
    expect(result).toMatchObject({ error: { code: 'unreachable' } });
  });

  it('fails when the writing ended with no answer', async () => {
    const { result } = await cutThen([{ isWriting: true }, { pending: null }]);
    expect(result).toMatchObject({ error: { code: 'unreachable' } });
  });
});
