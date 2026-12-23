import { describe, expect, it } from 'vitest';

import { composeAhead } from '../compose-ahead';

/** A clock that only moves when she waits; the answer comes at `readyAt`, the usual wait ends at `until`. */
function turn(input: { readyAt: number; until: number; wroteAgainAt?: number }) {
  let now = 0;
  let abandoned: AbortSignal | undefined;
  let answer: (text: string) => void = () => undefined;
  const promise = new Promise<string>((resolve) => {
    answer = resolve;
  });
  const run = composeAhead({
    compose: (signal) => {
      abandoned = signal;
      return promise;
    },
    stands: () => Promise.resolve(input.wroteAgainAt === undefined || now < input.wroteAgainAt),
    waitLeftMs: () => Math.max(0, input.until - now),
    wait: async (ms) => {
      // The other side of the race is the answer: the clock stops when it comes.
      now += ms;
      if (now >= input.readyAt) answer('réponse');
      await new Promise((next) => {
        setImmediate(next);
      });
    },
  });
  return run.then((result) => ({ result, at: now, isAbandoned: abandoned?.aborted === true }));
}

describe('composeAhead', () => {
  it('holds an answer ready early until the usual wait is over', async () => {
    const ended = await turn({ readyAt: 9_000, until: 30_000 });
    expect(ended.result).toBe('réponse');
    expect(ended.at).toBeGreaterThanOrEqual(30_000);
    expect(ended.at).toBeLessThan(36_000);
  });

  it('gives a late answer at once', async () => {
    const ended = await turn({ readyAt: 48_000, until: 30_000 });
    expect(ended).toMatchObject({ result: 'réponse', isAbandoned: false });
    expect(ended.at).toBeLessThan(54_000);
  });

  it('gives up while the engine thinks when he writes again, and tells the engine', async () => {
    const ended = await turn({ readyAt: 48_000, until: 30_000, wroteAgainAt: 10_000 });
    expect(ended).toMatchObject({ result: null, isAbandoned: true });
    expect(ended.at).toBeLessThan(15_000);
  });

  it('drops an answer held back when he writes before the end of the wait', async () => {
    const ended = await turn({ readyAt: 9_000, until: 30_000, wroteAgainAt: 20_000 });
    expect(ended.result).toBeNull();
    expect(ended.at).toBeLessThan(25_000);
  });

  it('goes on when the look at his messages fails: the write checks again', async () => {
    const result = await composeAhead({
      compose: () =>
        new Promise<string>((resolve) => {
          setTimeout(() => {
            resolve('réponse');
          }, 20);
        }),
      stands: () => Promise.reject(new Error('database away')),
      waitLeftMs: () => 0,
      wait: () =>
        new Promise((resolve) => {
          setTimeout(resolve, 5);
        }),
    });
    expect(result).toBe('réponse');
  });
});
