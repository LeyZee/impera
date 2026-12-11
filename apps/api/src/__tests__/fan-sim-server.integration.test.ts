import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { CreatorIdSchema, newId, ok, type CreatorId } from '@impera/contracts';
import { schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import {
  createPersistentCallLog,
  DEFAULT_LLM_CONFIG,
  type FanSimulationGateway,
  type PersistentCallLog,
} from '@impera/llm';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';

import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { activePersonaForModels } from '../modules/agent';
import { createFanSimRunner } from '../modules/playground';
import { readWorkerLateSeconds } from '../readiness';

import { testConfig } from './support/config';
import { fakeGateway } from './support/llm';
import { activateDemoPersona } from './support/persona';

const read = (path: string): string =>
  readFileSync(fileURLToPath(new URL(`../../../../${path}`, import.meta.url)), 'utf8');

/**
 * The simulated fans on the server (ADR 0172, avenant du 10/12/2026; Sécurité, 10/12, point 3): a whole run, her
 * active persona read from the database, writes nothing but the calls' journal: no fan, no conversation, no
 * calibration, no voice example. Models faked; the fan, the catalogue and the persona are invented (ADR 0010).
 */
describe('a simulated fan on the server', () => {
  let test: TestDb;
  let app: App;
  let nora: CreatorId;
  let log: PersistentCallLog;

  /** Every table of the database with its number of rows, `llm_calls` included. */
  const rowsOfEveryTable = async (): Promise<Record<string, number>> => {
    const tables = (
      await test.admin.db.execute<{ schema: string; name: string }>(
        sql`select table_schema as schema, table_name as name from information_schema.tables
            where table_type = 'BASE TABLE' and table_schema not in ('pg_catalog', 'information_schema')
            order by 1, 2`,
      )
    ).rows;
    const counts: Record<string, number> = {};
    for (const table of tables) {
      const rows = await test.admin.db.execute<{ n: number }>(
        sql`select count(*)::int as n from ${sql.identifier(table.schema)}.${sql.identifier(table.name)}`,
      );
      counts[`${table.schema}.${table.name}`] = rows.rows[0]?.n ?? 0;
    }
    return counts;
  };

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const config = testConfig({ DATABASE_URL: test.appUrl, DATABASE_SERVICE_URL: test.serviceUrl });
    app = await createApp(config, createLogger(config));
    nora = newId(CreatorIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: nora, nameKey: nora, displayName: 'Nora', timezone: 'Europe/Paris' });
    await activateDemoPersona(app, nora);
    log = await createPersistentCallLog(app.llmCalls, {
      timeZone: DEFAULT_LLM_CONFIG.dailyBudget.timeZone,
      onError: (error) => {
        throw error;
      },
    });
  });

  afterAll(async () => {
    log.stop();
    await app.shutdown();
    await test.close();
  });

  it('plays a whole run and writes nothing but the calls’ journal', async () => {
    let fanCalls = 0;
    const runner = createFanSimRunner({
      serverLog: log,
      gateways: ({ runLog }) => {
        const fan: FanSimulationGateway = {
          simulateFan: () => {
            fanCalls += 1;
            runLog.append({
              at: new Date(),
              role: 'judge',
              provider: 'google',
              model: 'invented',
              promptHash: 'h',
              outcome: 'ok',
              latencyMs: 1,
              isFallback: false,
              costUsd: 0.001,
            });
            return Promise.resolve(
              ok({
                output: {
                  messages: [`message inventé ${String(fanCalls)}`],
                  journal: 'il hésite',
                  desireDelta: 0,
                  trustDelta: 0,
                  annoyanceDelta: 0,
                  feltBot: false,
                  feltWallet: false,
                  feltUnderstood: false,
                  wantsToBuy: false,
                },
                meta: {
                  provider: 'google',
                  model: 'invented',
                  latencyMs: 1,
                  isFallback: false,
                  promptHash: 'h',
                },
              }),
            );
          },
          judgeRelationship: () => Promise.reject(new Error('the judge has its own gateway')),
        };
        const judge: FanSimulationGateway = {
          simulateFan: () => Promise.reject(new Error('the fan has its own gateway')),
          judgeRelationship: () =>
            Promise.resolve({ ok: false, error: { code: 'all_models_failed', attempts: [] } }),
        };
        return { voice: fakeGateway({}, { voiceCalls: 0, traces: [] }), fan, judge };
      },
      personaOf: (creatorId, at) =>
        activePersonaForModels(
          (id) => app.modules.persona.versions.active(CreatorIdSchema.parse(id)),
          creatorId,
          at,
        ),
      settings: () => ({ reserveEur: 1, perDay: 1 }),
      workerLateSeconds: () => readWorkerLateSeconds(app.adminDb.db),
      onError: (error) => {
        throw error;
      },
    });
    // Nothing waits in the worker's queue of this database: the run does not wait.
    expect(await readWorkerLateSeconds(app.adminDb.db)).toBe(0);

    const before = await rowsOfEveryTable();
    const started = await runner.start({
      creatorId: nora,
      grantId: 'grant-invented',
      fanSheet: read('evals/fans/julien.yaml'),
      catalogue: read('evals/fans/catalogue.yaml'),
      rubric: null,
      days: 1,
      capEur: 1,
      naturalForm: true,
      ageTwoLevels: true,
    });
    if (!started.ok) throw new Error(`refused: ${started.refusal}`);
    const view = await vi.waitFor(
      () => {
        const current = runner.get(started.runId, 'grant-invented');
        if (current === null || current.state === 'running') throw new Error('still running');
        return current;
      },
      { timeout: 20_000, interval: 20 },
    );
    expect(view.state).toBe('done');
    expect(fanCalls).toBeGreaterThan(0);
    // The journal is written behind the calls: wait for its lines.
    await vi.waitFor(
      async () => {
        const after = await rowsOfEveryTable();
        expect(after['public.llm_calls']).toBe((before['public.llm_calls'] ?? 0) + fanCalls);
      },
      { timeout: 10_000, interval: 50 },
    );
    const after = await rowsOfEveryTable();
    const changed = Object.keys({ ...before, ...after }).filter((table) => before[table] !== after[table]);
    expect(changed).toEqual(['public.llm_calls']);
  });
});
