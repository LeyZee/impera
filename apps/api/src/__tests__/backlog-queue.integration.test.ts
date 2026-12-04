import { sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { run, type Task } from 'graphile-worker';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { BACKLOG_QUEUES } from '../modules/content-drops/infra/db/description-backlog';
import { startWorker } from '../worker-runner';

import { testConfig } from './support/config';
import { LogSink } from './support/log-sink';

/**
 * The description backlog enqueues hundreds of jobs at once, all due now (grande recette 04/12). In a queue of its own,
 * one at a time, it leaves the worker's other places to a fan's answer due a second later.
 */
describe('the description backlog', () => {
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

  it('never goes ahead of a fan’s answer due a second later', async () => {
    const BACKLOG = 30;
    // As enqueueMedia does: one enqueue_job per medium, in the backlog's queue, due now.
    await test.admin.db.execute(sql`
      select count(public.enqueue_job(
        task => 'content_drops.describe_file',
        payload => jsonb_build_object('n', g),
        queue_name => ${BACKLOG_QUEUES.describe}::text,
        max_attempts => 5,
        job_key => 'content_drops.describe_file:' || g,
        job_key_mode => 'preserve_run_at'))
      from generate_series(1, ${BACKLOG}) g`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    // The fan writes: his answer is due now, on his conversation's queue.
    await test.admin.db.execute(sql`
      select public.enqueue_job(task => 'conversation.respond', payload => '{"fan":true}'::jsonb,
                                queue_name => 'conv:probe', max_attempts => 3)`);

    const order: string[] = [];
    let finish: () => void = () => undefined;
    const allDone = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const record =
      (name: string, ms: number): Task =>
      async () => {
        order.push(name);
        await new Promise((resolve) => setTimeout(resolve, ms));
        if (order.length === BACKLOG + 1) finish();
      };
    const runner = await run({
      pgPool: test.service.pool,
      taskList: {
        // A vision call: 50 ms here, seconds each in production.
        'content_drops.describe_file': record('describe', 50),
        'conversation.respond': record('respond', 0),
      },
      concurrency: 5,
      noHandleSignals: true,
      pollInterval: 100,
    });
    await allDone;
    await runner.stop();

    expect(order.indexOf('respond')).toBeLessThanOrEqual(2);
  });
});
