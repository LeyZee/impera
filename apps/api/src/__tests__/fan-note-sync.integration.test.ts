import {
  CreatorIdSchema,
  JOB_PAYLOADS,
  newId,
  PlatformAccountIdSchema,
  UserIdSchema,
  type CreatorId,
  type FanId,
  type PlatformAccountId,
} from '@impera/contracts';
import { schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createJobQueue, type JobQueue } from '../jobs';
import { enqueueFanNoteSync } from '../modules/connectors';
import { createFansModule, type FansModule } from '../modules/fans';
import { fanNoteSourceOf } from '../wiring/fans';

/**
 * His client note follows his card (ADR 0117 § 5, lot a en petit): each write of his facts queues one
 * `connector.sync_fan_note`, pushed back by the next, and the job reads only what he said or a chatter noted.
 * Invented people only.
 */

const CHATTER = newId(UserIdSchema);
const JobRowSchema = z.object({ run_at: z.coerce.date(), payload: z.unknown(), key: z.string() });

describe('fan note sync: queued after his facts change, fed with what he said or a chatter noted', () => {
  let test: TestDb;
  let queue: JobQueue;
  let fans: FansModule;
  let creatorId: CreatorId;
  let platformAccountId: PlatformAccountId;
  let fanId: FanId;

  async function jobs() {
    const result = await test.admin.db.execute(
      sql`select j.run_at, j.payload, j.key from graphile_worker._private_jobs j
           join graphile_worker._private_tasks t on t.id = j.task_id
          where t.identifier = 'connector.sync_fan_note'`,
    );
    return z.array(JobRowSchema).parse(result.rows);
  }

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    queue = await createJobQueue(test.admin.pool);
    creatorId = newId(CreatorIdSchema);
    platformAccountId = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: creatorId, nameKey: creatorId, displayName: 'Créatrice Test', timezone: 'Europe/Paris' });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: platformAccountId, creatorId, platform: 'reveal', handle: 'fan-note' });
    await test.admin.db
      .insert(schema.user)
      .values({ id: CHATTER, name: 'Léa', email: 'lea@note.test', creatorIds: [creatorId] });
    fans = createFansModule({
      db: test.app.db,
      adminDb: test.service.db,
      onFactsChanged: (creator, fan) => enqueueFanNoteSync(test.admin.db, creator, fan, `fan-note:${fan}`),
    });
    ({ id: fanId } = await fans.upsertFanByPlatformId({
      creatorId,
      platformAccountId,
      platformFanId: 'fan_note_01',
      displayName: 'Julien',
      seenAt: new Date(),
    }));
  });

  afterAll(async () => {
    await queue.close();
    await test.close();
  });

  it('queues one job per fan, two minutes on, pushed back by the next change', async () => {
    const observedAt = new Date();
    await fans.proposeFacts(creatorId, fanId, [
      {
        category: 'life',
        key: 'location',
        value: 'Ville de test',
        kind: 'declared',
        confidence: 0.9,
        sourceMessageId: null,
        observedAt,
      },
      {
        category: 'identity',
        key: 'first_name',
        value: 'Jules',
        kind: 'inferred',
        confidence: 0.5,
        sourceMessageId: null,
        observedAt,
      },
    ]);
    const [first] = await jobs();
    expect(first?.key).toBe(`connector.sync_fan_note:${fanId}`);
    expect(JOB_PAYLOADS['connector.sync_fan_note'].parse(first?.payload)).toMatchObject({ creatorId, fanId });
    expect(first?.run_at.getTime()).toBeGreaterThan(Date.now() + 60_000);
    await fans.editCard(creatorId, fanId, 'job', { items: ['boulanger'] }, CHATTER);
    expect(await jobs()).toHaveLength(1);
  });

  it('reads what he said and what a chatter noted, never a guess', async () => {
    const read = await fanNoteSourceOf(fans).read(creatorId, fanId);
    expect(read).toMatchObject({ platformAccountId, platformFanId: 'fan_note_01' });
    expect(read?.values).toEqual([
      { slot: 'location', items: ['Ville de test'] },
      { slot: 'job', items: ['boulanger'] },
    ]);
  });
});
