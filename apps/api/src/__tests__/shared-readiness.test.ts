import { describe, expect, it } from 'vitest';

import { sharedReadiness, type Readiness } from '../readiness';

const READY: Readiness = { isReady: true, checks: { database: true, migrations: true, worker: true } };

describe('sharedReadiness (grande recette 04/12)', () => {
  it('runs one check for callers at once, and keeps its answer a few seconds', async () => {
    let checks = 0;
    let release: () => void = () => undefined;
    const t = { now: 0 };
    const read = sharedReadiness(
      () => {
        checks += 1;
        return new Promise<Readiness>((resolve) => {
          release = () => {
            resolve(READY);
          };
        });
      },
      () => t.now,
      5_000,
    );
    const many = Array.from({ length: 200 }, () => read());
    release();
    expect(await Promise.all(many)).toHaveLength(200);
    expect(checks).toBe(1);
    t.now = 4_999;
    await read();
    expect(checks).toBe(1);
    t.now = 5_000;
    const next = read();
    release();
    await next;
    expect(checks).toBe(2);
  });

  it('asks again after a check that failed', async () => {
    let checks = 0;
    const read = sharedReadiness(() => {
      checks += 1;
      return checks === 1 ? Promise.reject(new Error('down')) : Promise.resolve(READY);
    });
    await expect(read()).rejects.toThrow('down');
    await expect(read()).resolves.toEqual(READY);
  });
});
