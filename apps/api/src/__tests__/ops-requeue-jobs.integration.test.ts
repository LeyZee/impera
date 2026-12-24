import { CreatorIdSchema, newId } from '@impera/contracts';
import { eq, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { countDeadJobs, requeueDeadJobs } from '../ops';
import { startWorker } from '../worker-runner';

import { testConfig } from './support/config';
import { LogSink } from './support/log-sink';

const JobsSchema = z.array(z.object({ key: z.string(), attempts: z.number(), due: z.boolean() }));

/** Jobs given up on, put back by the owner from the server (bilan robustesse 10/12): a dry run unless asked. */
describe('ops:requeue-jobs', () => {
  let test: TestDb;
  let app: App;
  const creatorId = newId(CreatorIdSchema);
  const otherCreatorId = newId(CreatorIdSchema);

  /** A job of `task` keyed `key`, its attempts spent, of `creator`, held by a worker or not. */
  async function deadJob(task: string, key: string, creator: string, locked = false): Promise<void> {
    await test.admin.db.execute(sql`
      select graphile_worker.add_job(${task}, json_build_object('creatorId', ${creator}::text, 'note', 'synthétique'),
                                     job_key => ${key}, max_attempts => 3, run_at => now() + interval '1 day')`);
    await test.admin.db.execute(sql`
      update graphile_worker._private_jobs
         set attempts = 3, last_error = 'test',
             locked_by = ${locked ? 'pool' : null}, locked_at = ${locked ? sql`now()` : null}
       where key = ${key}`);
  }

  async function jobs(): Promise<z.infer<typeof JobsSchema>> {
    const result = await test.admin.db.execute(sql`
      select key, attempts::int as attempts, run_at <= now() as due
        from graphile_worker._private_jobs where key is not null order by key`);
    return JobsSchema.parse(result.rows);
  }

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const config = testConfig({ DATABASE_URL: test.appUrl, DATABASE_SERVICE_URL: test.serviceUrl });
    app = await createApp(config, createLogger(config, new LogSink()));
    // Graphile's schema comes with its first start.
    const worker = await startWorker(app, {
      logger: createLogger(config, new LogSink()),
      concurrency: 1,
      release: 'test',
      cronJobs: [],
    });
    await worker.stop();
    await test.admin.db.execute(sql`delete from graphile_worker._private_jobs`);
  });

  afterAll(async () => {
    await app.shutdown();
    await test.close();
  });

  it('counts, then puts back only the task asked, of the creator asked, never a held job, with its journal line', async () => {
    await deadJob('conversation.watch_keywords', 'watch-a', creatorId);
    await deadJob('conversation.watch_keywords', 'watch-b', otherCreatorId);
    await deadJob('conversation.watch_keywords', 'watch-held', creatorId, true);
    await deadJob('conversation.check_age', 'age-a', creatorId);

    expect(await countDeadJobs(test.admin.db)).toEqual([
      { task: 'conversation.check_age', count: 1 },
      { task: 'conversation.watch_keywords', count: 2 },
    ]);

    // A dry run by default: nothing moves.
    const before = await jobs();
    expect(await requeueDeadJobs(test.admin.db, 'conversation.watch_keywords', { apply: false })).toEqual({
      refused: false,
      found: 2,
      requeued: 0,
    });
    expect(await jobs()).toEqual(before);

    expect(
      await requeueDeadJobs(test.admin.db, 'conversation.watch_keywords', { apply: true, creatorId }),
    ).toEqual({ refused: false, found: 1, requeued: 1 });
    expect(await jobs()).toEqual([
      { key: 'age-a', attempts: 3, due: false },
      { key: 'watch-a', attempts: 0, due: true },
      { key: 'watch-b', attempts: 3, due: false },
      { key: 'watch-held', attempts: 3, due: false },
    ]);
    const lines = await test.admin.db
      .select()
      .from(schema.auditLog)
      .where(eq(schema.auditLog.action, 'jobs.requeued'));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      userId: null,
      entity: 'job_task',
      entityId: 'conversation.watch_keywords',
      details: { task: 'conversation.watch_keywords', count: 1, creatorId },
    });
  });

  it('never puts back a job that writes to a fan', async () => {
    await deadJob('conversation.send', 'send-a', creatorId);
    expect(await requeueDeadJobs(test.admin.db, 'conversation.send', { apply: true })).toEqual({
      refused: true,
      found: 0,
      requeued: 0,
    });
    expect((await jobs()).find((job) => job.key === 'send-a')).toMatchObject({ attempts: 3 });
  });

  it('never puts back a job that hands a conversation to Lyah or posts in public', async () => {
    for (const task of [
      'conversation.resume_stopped',
      'conversation.release_age_cleared',
      'conversation.reopen',
      'conversation.round',
      'conversation.nudge',
      'telegram.channel_send',
    ] as const) {
      expect(await requeueDeadJobs(test.admin.db, task, { apply: true })).toEqual({
        refused: true,
        found: 0,
        requeued: 0,
      });
    }
  });
});
