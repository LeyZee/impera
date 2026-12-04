import { EventEmitter } from 'node:events';

import { sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { run, type Runner, type Task, type WorkerEvents } from 'graphile-worker';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createApp, type App } from '../composition-root';
import { purgeSupersededJobs } from '../dead-jobs';
import { createLogger } from '../logger';
import { readStuckJobs } from '../readiness';
import { startWorker } from '../worker-runner';

import { testConfig } from './support/config';
import { LogSink } from './support/log-sink';

/**
 * A keyed job (`conversation.respond`, `connector.poll`…) added again while it runs (a fan writing again, a dispatch
 * tick) gets `attempts = max_attempts` and `key = null` from Graphile. If it then fails, its newer sibling does the work:
 * the superseded row is deleted, never counted « bloquée » on her Dashboard for 30 days (grande recette 04/12).
 */
const creatorId = '0199f2a0-0000-7000-8000-00000000aa01';
const conversationId = '0199f2a0-0000-7000-8000-00000000aa02';
const KEY = `conversation.respond:${conversationId}`;

describe('a keyed job superseded while it runs, then failing', () => {
  let test: TestDb;
  let app: App;

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const config = testConfig({ DATABASE_URL: test.appUrl, DATABASE_SERVICE_URL: test.serviceUrl });
    app = await createApp(config, createLogger(config, new LogSink()));
    const worker = await startWorker(app, {
      logger: createLogger(config, new LogSink()),
      concurrency: 1,
      release: 'test',
      cronJobs: [],
    });
    await worker.stop();
  });

  afterAll(async () => {
    await app.shutdown();
    await test.close();
  });

  it('is deleted, and her agent is not said stuck', async () => {
    let runs = 0;
    let secondDone: () => void = () => undefined;
    const done = new Promise<void>((resolve) => {
      secondDone = resolve;
    });
    const respond: Task = async (_payload, helpers) => {
      runs += 1;
      if (runs === 1) {
        // While the model is called, the fan writes again: the command adds the same job again.
        await helpers.withPgClient((client) =>
          client.query(
            `select graphile_worker.add_job('conversation.respond', $1::json, queue_name => $2,
                                            job_key => $3, max_attempts => 3)`,
            [
              JSON.stringify({ creatorId, conversationId, correlationId: 'c2' }),
              `conv:${conversationId}`,
              KEY,
            ],
          ),
        );
        // Then the model does not answer: the run fails.
        throw new Error('llm timeout (simulé)');
      }
      secondDone();
    };
    await test.admin.db.execute(sql`
      select graphile_worker.add_job('conversation.respond',
        ${JSON.stringify({ creatorId, conversationId, correlationId: 'c1' })}::json,
        queue_name => ${`conv:${conversationId}`}, job_key => ${KEY}, max_attempts => 3)`);

    const events: WorkerEvents = new EventEmitter();
    const failedWithAttemptsLeft: string[] = [];
    events.on('job:error', ({ job }) => {
      if (job.key !== null && job.attempts < job.max_attempts) failedWithAttemptsLeft.push(job.id);
    });
    const runner: Runner = await run({
      events,
      pgPool: test.service.pool,
      taskList: { 'conversation.respond': respond },
      concurrency: 1,
      noHandleSignals: true,
      pollInterval: 200,
    });
    await done;
    await runner.stop();

    // Tried once out of three, and given up on: superseded.
    const rows = z
      .array(z.object({ attempts: z.number(), max_attempts: z.number(), key: z.string().nullable() }))
      .parse(
        (
          await test.admin.db.execute(
            sql`select attempts, max_attempts, key from graphile_worker._private_jobs where key is null`,
          )
        ).rows,
      );
    expect(runs).toBe(2);
    expect(rows).toEqual([{ attempts: 3, max_attempts: 3, key: null }]);

    expect(await purgeSupersededJobs(test.admin.db, failedWithAttemptsLeft)).toHaveLength(1);
    expect(await readStuckJobs(test.service.db, creatorId, ['conversation.respond'])).toEqual([]);
  });

  it('never deletes a keyed job given up on for good', async () => {
    const other = '0199f2a0-0000-7000-8000-00000000aa03';
    await test.admin.db.execute(sql`
      select graphile_worker.add_job('conversation.respond',
        ${JSON.stringify({ creatorId, conversationId: other, correlationId: 'c3' })}::json,
        queue_name => ${`conv:${other}`}, job_key => ${`conversation.respond:${other}`}, max_attempts => 1)`);
    const events: WorkerEvents = new EventEmitter();
    const ids: string[] = [];
    let failed: () => void = () => undefined;
    const done = new Promise<void>((resolve) => {
      failed = resolve;
    });
    events.on('job:error', ({ job }) => {
      ids.push(job.id);
      failed();
    });
    const runner: Runner = await run({
      events,
      pgPool: test.service.pool,
      taskList: {
        'conversation.respond': () => Promise.reject(new Error('llm down (simulé)')),
      },
      concurrency: 1,
      noHandleSignals: true,
      pollInterval: 200,
    });
    await done;
    await runner.stop();
    expect(await purgeSupersededJobs(test.admin.db, ids)).toEqual([]);
    expect(await readStuckJobs(test.service.db, creatorId, ['conversation.respond'])).toEqual([
      { task: 'conversation.respond', hers: true, count: 1 },
    ]);
  });
});
