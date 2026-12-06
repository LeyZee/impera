import { createDbClient } from '@impera/db';
import pg from 'pg';
import { describe, expect, it, vi } from 'vitest';

import { createLogger } from '../logger';
import { retryingPool } from '../worker-pool';

const logger = createLogger({ LOG_LEVEL: 'silent' });

/** Postgres refusing one more connection: what crashed the API with its inline worker (recette CHAT-03). */
const tooMany = (): Error =>
  Object.assign(new Error('remaining connection slots are reserved'), { code: '53300' });

describe('retryingPool (CHAT-03)', () => {
  /** The part of a pool the wrapper changes, and one it leaves. */
  const poolOf = (connect: () => Promise<pg.PoolClient>) => ({ connect, totalCount: 0 });

  it('asks again for a connection Postgres refused for a moment, longer each time, never throwing', async () => {
    const client: pg.PoolClient = Object.assign(new pg.Client(), { release: (): void => undefined });
    const connect = vi
      .fn<() => Promise<pg.PoolClient>>()
      .mockRejectedValueOnce(tooMany())
      .mockRejectedValueOnce(tooMany())
      .mockResolvedValueOnce(client);
    const pool = poolOf(connect);
    const waits: number[] = [];
    const wrapped = retryingPool(pool, logger, {
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
    });
    await expect(wrapped.connect()).resolves.toBe(client);
    expect(connect).toHaveBeenCalledTimes(3);
    expect(waits).toEqual([500, 1_000]);
  });

  it('lets any other error go up, and keeps the rest of the pool as it is', async () => {
    const wrong = new Error('password authentication failed');
    const pool = poolOf(() => Promise.reject(wrong));
    const wrapped = retryingPool(pool, logger, { sleep: () => Promise.resolve() });
    await expect(wrapped.connect()).rejects.toBe(wrong);
    expect(wrapped.totalCount).toBe(0);
  });

  it("hands a callback-style connect (Graphile's LISTEN client) to the pool untouched", () => {
    const callback = vi.fn();
    const pool = new pg.Pool();
    const connect = vi.spyOn(pool, 'connect').mockImplementation(() => undefined);
    retryingPool(pool, logger).connect(callback);
    expect(connect).toHaveBeenCalledWith(callback);
  });

  it('reads the query of the app pool, read-only guard included, without breaking the Proxy (crons, 06/12)', async () => {
    // createDbClient replaces `query` for the read-only views (L07-19); a frozen property made every `get` on the
    // worker's Proxy throw, and Graphile's cron restarted forever without reading a sale.
    const client = createDbClient('postgres://nobody@127.0.0.1:1/none');
    const wrapped = retryingPool(client.pool, logger);
    expect(Reflect.get(wrapped, 'query')).toBeTypeOf('function');
    await client.close();
  });
});
