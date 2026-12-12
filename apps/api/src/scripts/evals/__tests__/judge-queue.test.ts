import { describe, expect, it } from 'vitest';

import { createJudgeQueue } from '../judging';

describe('the judge asked one call at a time (Gemini 429, 10/12/2026)', () => {
  it('runs the calls in turn, never two at once, at least the gap apart', async () => {
    let clock = 0;
    const slept: number[] = [];
    const queue = createJudgeQueue(
      1_000,
      (ms) => {
        slept.push(ms);
        clock += ms;
        return Promise.resolve();
      },
      () => clock,
    );
    let running = 0;
    let most = 0;
    const call = (value: number) => async () => {
      running += 1;
      most = Math.max(most, running);
      await Promise.resolve();
      clock += 200;
      running -= 1;
      return value;
    };
    const results = await Promise.all([queue(call(1)), queue(call(2)), queue(call(3))]);
    expect(results).toEqual([1, 2, 3]);
    expect(most).toBe(1);
    expect(slept).toEqual([800, 800]);
  });

  it('goes on after a call that failed', async () => {
    const queue = createJudgeQueue(0);
    await expect(queue(() => Promise.reject(new Error('429')))).rejects.toThrow('429');
    await expect(queue(() => Promise.resolve('ok'))).resolves.toBe('ok');
  });
});
