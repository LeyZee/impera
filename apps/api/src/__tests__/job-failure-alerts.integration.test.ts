import {
  ConversationIdSchema,
  CreatorIdSchema,
  JOB_FAILURES_BURST_CODE,
  newId,
  SAFETY_JOB_ABANDONED_CODE,
} from '@impera/contracts';
import { schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import {
  alertJobFailureBurst,
  alertSafetyJobAbandoned,
  SAFETY_JOB_ALERT_QUIET_MINUTES,
} from '../job-failure-alerts';

const RowsSchema = z.array(
  z.object({
    creator_id: z.string().nullable(),
    job: z.string(),
    payload: z.record(z.string(), z.unknown()),
  }),
);

/** A safety job given up on rings the owners (bilan robustesse 10/12): once an hour per job and creator, by name only. */
describe('safety jobs given up on', () => {
  let test: TestDb;
  const creatorId = newId(CreatorIdSchema);
  const at = new Date('2026-12-10T21:00:00Z');

  async function told(): Promise<z.infer<typeof RowsSchema>> {
    const result = await test.service.db.execute(sql`
      select creator_id, payload->>'jobName' as job, payload from domain_events
       where type = 'error' and payload->>'code' = ${SAFETY_JOB_ABANDONED_CODE}
       order by created_at, creator_id nulls first`);
    return RowsSchema.parse(result.rows);
  }

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    await test.admin.db.insert(schema.creators).values({
      id: creatorId,
      nameKey: 'creatrice_demo',
      displayName: 'Créatrice démo',
      timezone: 'Europe/Paris',
    });
  });

  afterAll(async () => {
    await test.close();
  });

  it('publishes one event per job and creator in the quiet window, never the payload, never for another job', async () => {
    const watch = {
      task: 'conversation.watch_keywords',
      payload: { creatorId, conversationId: newId(ConversationIdSchema), correlationId: 'corr-demo' },
    };
    expect(await alertSafetyJobAbandoned(test.service.db, watch, at)).toBe(true);
    // The same job of the same creator a minute later: already told.
    expect(await alertSafetyJobAbandoned(test.service.db, watch, new Date(at.getTime() + 60_000))).toBe(
      false,
    );
    // A job of no creator is told on its own.
    expect(
      await alertSafetyJobAbandoned(test.service.db, { task: 'alerts.remind_safety', payload: {} }, at),
    ).toBe(true);
    // Not a safety job: nothing.
    expect(
      await alertSafetyJobAbandoned(
        test.service.db,
        { task: 'conversation.respond', payload: { creatorId } },
        at,
      ),
    ).toBe(false);

    const rows = await told();
    expect(rows.map((row) => [row.creator_id, row.job])).toEqual([
      [null, 'alerts.remind_safety'],
      [creatorId, 'conversation.watch_keywords'],
    ]);
    expect(rows[1]?.payload).toEqual({
      code: SAFETY_JOB_ABANDONED_CODE,
      jobName: 'conversation.watch_keywords',
      retryable: false,
    });

    // Past the quiet window, it rings again.
    const later = new Date(at.getTime() + (SAFETY_JOB_ALERT_QUIET_MINUTES + 1) * 60_000);
    expect(await alertSafetyJobAbandoned(test.service.db, watch, later)).toBe(true);
  });

  it('publishes one burst per window, across workers', async () => {
    const burst = { count: 4, windowMinutes: 10 };
    expect(await alertJobFailureBurst(test.service.db, 4, burst, at)).toBe(true);
    // Another worker's burst in the same window: already told.
    expect(await alertJobFailureBurst(test.service.db, 6, burst, new Date(at.getTime() + 5 * 60_000))).toBe(
      false,
    );
    expect(await alertJobFailureBurst(test.service.db, 5, burst, new Date(at.getTime() + 11 * 60_000))).toBe(
      true,
    );
    const result = await test.service.db.execute(sql`
      select payload from domain_events
       where type = 'error' and payload->>'code' = ${JOB_FAILURES_BURST_CODE} and creator_id is null
       order by created_at`);
    expect(
      z
        .array(z.object({ payload: z.unknown() }))
        .parse(result.rows)
        .map((row) => row.payload),
    ).toEqual([
      { code: JOB_FAILURES_BURST_CODE, retryable: false, count: 4, windowMinutes: 10 },
      { code: JOB_FAILURES_BURST_CODE, retryable: false, count: 5, windowMinutes: 10 },
    ]);
  });
});
