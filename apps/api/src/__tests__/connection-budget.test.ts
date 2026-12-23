import { describe, expect, it } from 'vitest';

import { assertConnectionBudget, connectionBudgetProblems } from '../connection-budget';

import { testConfig } from './support/config';

/** Invented sizes: the rule, not a production value. */
const budget = (env: NodeJS.ProcessEnv) => testConfig({ DATABASE_POOLER_POOL_SIZE: '21', ...env });

describe('the database connection budget (deploy.md § 1.1, step 9)', () => {
  it('checks nothing without the pooler size', () => {
    const config = testConfig({ DATABASE_POOL_MAX: '40' });
    expect(config.DATABASE_POOLER_POOL_SIZE).toBeUndefined();
    expect(connectionBudgetProblems(config, 'api')).toEqual([]);
    expect(testConfig({ DATABASE_POOLER_POOL_SIZE: '' }).DATABASE_POOLER_POOL_SIZE).toBeUndefined();
  });

  it('accepts two separate processes at the budget boundary and rejects a smaller pool', () => {
    const shared = {
      DATABASE_POOLER_POOL_SIZE: '15',
      DATABASE_POOL_MAX: '5',
      RATE_LIMIT_POOL_MAX: '2',
      WORKER_CONCURRENCY: '5',
      IMPERA_INLINE_WORKER: '0',
    };
    for (const kind of ['api', 'worker'] as const) {
      const config = budget({ ...shared, DATABASE_SERVICE_POOL_MAX: kind === 'api' ? '5' : '8' });
      expect(connectionBudgetProblems(config, kind)).toEqual([]);
      expect(() => {
        assertConnectionBudget({ ...config, DATABASE_POOLER_POOL_SIZE: 13 }, kind);
      }).toThrow(/connection budget refused/u);
    }
  });

  it('gives each process half of the pool for the application role', () => {
    const fits = budget({ DATABASE_POOL_MAX: '7', RATE_LIMIT_POOL_MAX: '3', WORKER_CONCURRENCY: '4' });
    expect(connectionBudgetProblems(fits, 'api')).toEqual([]);
    const over = budget({ DATABASE_POOL_MAX: '8', RATE_LIMIT_POOL_MAX: '3', WORKER_CONCURRENCY: '4' });
    expect(connectionBudgetProblems(over, 'api')).toEqual([
      expect.stringContaining("exceeds this process's share"),
    ]);
    expect(() => {
      assertConnectionBudget(over, 'worker');
    }).toThrow(/connection budget refused/u);
    // The worker inside the API: one process, the whole pool.
    expect(
      connectionBudgetProblems({ ...over, IMPERA_INLINE_WORKER: true, DATABASE_SERVICE_POOL_MAX: 7 }, 'api'),
    ).toEqual([]);
  });

  it('keeps the worker service pool at WORKER_CONCURRENCY + 3 at least, and the API’s leaving it that much', () => {
    const base = { DATABASE_POOL_MAX: '4', RATE_LIMIT_POOL_MAX: '2', WORKER_CONCURRENCY: '6' };
    expect(connectionBudgetProblems(budget({ ...base, DATABASE_SERVICE_POOL_MAX: '9' }), 'worker')).toEqual(
      [],
    );
    expect(connectionBudgetProblems(budget({ ...base, DATABASE_SERVICE_POOL_MAX: '8' }), 'worker')).toEqual([
      expect.stringContaining('under WORKER_CONCURRENCY + 3 = 9'),
    ]);
    expect(
      connectionBudgetProblems(budget({ ...base, DATABASE_SERVICE_POOL_MAX: '22' }), 'worker'),
    ).toHaveLength(1);
    expect(connectionBudgetProblems(budget({ ...base, DATABASE_SERVICE_POOL_MAX: '12' }), 'api')).toEqual([]);
    expect(connectionBudgetProblems(budget({ ...base, DATABASE_SERVICE_POOL_MAX: '13' }), 'api')).toEqual([
      expect.stringContaining('leaves the worker less'),
    ]);
  });
});

describe('the burst of jobs given up on (bilan robustesse 10/12)', () => {
  it('reads its settings, empty meaning the defaults', () => {
    const empty = testConfig({ JOB_FAILURE_BURST_COUNT: '', JOB_FAILURE_BURST_WINDOW_MINUTES: '' });
    expect(empty.JOB_FAILURE_BURST_COUNT).toBeGreaterThan(1);
    expect(empty.JOB_FAILURE_BURST_WINDOW_MINUTES).toBeGreaterThan(0);
    const set = testConfig({ JOB_FAILURE_BURST_COUNT: '7', JOB_FAILURE_BURST_WINDOW_MINUTES: '12' });
    expect([set.JOB_FAILURE_BURST_COUNT, set.JOB_FAILURE_BURST_WINDOW_MINUTES]).toEqual([7, 12]);
    expect(() => testConfig({ JOB_FAILURE_BURST_COUNT: '1' })).toThrow();
  });
});
