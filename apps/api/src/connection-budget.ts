import type { Config } from './config';

/** Graphile Worker's connections beyond one per job at once: one to `LISTEN`, and room for the worker's own reads. */
const GRAPHILE_EXTRA_CONNECTIONS = 3;

/** Which entry point is starting: the API (`index.ts`) or the worker (`worker.ts`). */
export type ProcessKind = 'api' | 'worker';

type BudgetConfig = Pick<
  Config,
  | 'DATABASE_POOLER_POOL_SIZE'
  | 'DATABASE_POOL_MAX'
  | 'RATE_LIMIT_POOL_MAX'
  | 'DATABASE_SERVICE_POOL_MAX'
  | 'WORKER_CONCURRENCY'
  | 'IMPERA_INLINE_WORKER'
>;

/**
 * What would saturate the pooler (deploy.md § 1.1, step 9; bilan robustesse 10/12: (10 + 3) × 2 = 26 connections
 * against a pool size of 15 made jobs fail). Behind Supabase's pooler in session mode, each role has its own pool size:
 * - `nirvana_app`: the API and the worker each get half of it, for `DATABASE_POOL_MAX` + `RATE_LIMIT_POOL_MAX`
 *   (all of it when the worker runs inside the API, `IMPERA_INLINE_WORKER`);
 * - `impera_service`: the worker's pool carries Graphile, so it holds at least `WORKER_CONCURRENCY` + 3 and at most the
 *   pool size; the API's leaves the worker that much.
 * Each process checks what it sees of the budget. Empty when `DATABASE_POOLER_POOL_SIZE` is unset or all holds.
 */
export function connectionBudgetProblems(config: BudgetConfig, kind: ProcessKind): readonly string[] {
  const poolSize = config.DATABASE_POOLER_POOL_SIZE;
  if (poolSize === undefined) return [];
  const problems: string[] = [];
  const runsJobs = kind === 'worker' || config.IMPERA_INLINE_WORKER;
  const appShare = kind === 'api' && config.IMPERA_INLINE_WORKER ? poolSize : Math.floor(poolSize / 2);
  const app = config.DATABASE_POOL_MAX + config.RATE_LIMIT_POOL_MAX;
  if (app > appShare) {
    problems.push(
      `DATABASE_POOL_MAX + RATE_LIMIT_POOL_MAX = ${String(app)} exceeds this process's share of the pooler (${String(appShare)} of ${String(poolSize)})`,
    );
  }
  const graphile = config.WORKER_CONCURRENCY + GRAPHILE_EXTRA_CONNECTIONS;
  const service = config.DATABASE_SERVICE_POOL_MAX;
  if (runsJobs && service < graphile) {
    problems.push(
      `DATABASE_SERVICE_POOL_MAX = ${String(service)} is under WORKER_CONCURRENCY + ${String(GRAPHILE_EXTRA_CONNECTIONS)} = ${String(graphile)}`,
    );
  }
  const serviceCeiling = runsJobs ? poolSize : poolSize - graphile;
  if (service > serviceCeiling) {
    problems.push(
      runsJobs
        ? `DATABASE_SERVICE_POOL_MAX = ${String(service)} exceeds the pooler's pool size (${String(poolSize)})`
        : `DATABASE_SERVICE_POOL_MAX = ${String(service)} leaves the worker less than WORKER_CONCURRENCY + ${String(GRAPHILE_EXTRA_CONNECTIONS)} under the pooler's pool size (${String(poolSize)})`,
    );
  }
  return problems;
}

/** Refuses to start on a budget the pooler would not hold (`connectionBudgetProblems`). */
export function assertConnectionBudget(config: BudgetConfig, kind: ProcessKind): void {
  const problems = connectionBudgetProblems(config, kind);
  if (problems.length > 0) {
    throw new Error(`database connection budget refused (deploy.md § 1.1, step 9): ${problems.join('; ')}`);
  }
}
