import { randomUUID } from 'node:crypto';

import {
  CreatorIdSchema,
  EventIdSchema,
  newId,
  PlatformAccountIdSchema,
  type ConversationId,
  type CreatorId,
  type PlatformAccountId,
  type SendResult,
} from '@impera/contracts';
import { eq, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createJobQueue, type JobQueue } from '../jobs';
import { startAgeWatch } from '../modules/agent';
import {
  createConversationsModule,
  type Clock,
  type ConversationsModule,
  type OutboundSender,
} from '../modules/conversations';
import { createFansModule } from '../modules/fans';

const NOW = new Date('2026-10-18T13:00:00.000Z');
// Months before: a history read late.
const LONG_AGO = new Date('2026-03-02T19:00:00.000Z');
const PASS_GUARD = {
  forCreator: () => Promise.resolve({ check: () => ({ isBlocked: false, codes: [] }) }),
};
const NO_LOG = { info: () => undefined, warn: () => undefined };
// Invented lines (ADR 0010): a plain statement of an age under 18, and an ordinary message.
const UNDER_AGE = "j'ai 16 ans";
const ORDINARY = 'tu fais quoi ce soir';

class TestClock implements Clock {
  current = NOW;
  now(): Date {
    return this.current;
  }
}

class FakeSender implements OutboundSender {
  sendText(): Promise<SendResult> {
    return Promise.reject(new Error('not used'));
  }
  sendMedia(): Promise<SendResult> {
    return Promise.reject(new Error('not used'));
  }
  sendStep(): Promise<SendResult> {
    return Promise.reject(new Error('not used'));
  }
  verifySent(): Promise<{ status: 'not_found' }> {
    return Promise.resolve({ status: 'not_found' });
  }
}

const JobSchema = z.object({ key: z.string(), run_at: z.coerce.date() });
const FlagsSchema = z.object({ ageDisputed: z.unknown().optional(), ageConfirmedAt: z.string().optional() });

/** His age read in what is stored of his conversation, whoever answers him and however it reached us. */
describe('conversation.check_age', () => {
  let test: TestDb;
  let queue: JobQueue;
  let clock: TestClock;
  let conversations: ConversationsModule;
  let creatorId: CreatorId;
  let platformAccountId: PlatformAccountId;
  let counter = 0;

  async function stored(
    conversation: string,
    direction: 'inbound' | 'outbound',
    text: string,
    at: Date,
    catchUp: boolean,
  ): Promise<ConversationId> {
    counter += 1;
    const { conversationId } = await conversations.ingestMessage({
      creatorId,
      platformAccountId,
      platformConversationId: conversation,
      platformFanId: `fan-${conversation}`,
      fanDisplayName: 'Théo',
      message: {
        ref: { platform: 'reveal', id: `age-${String(counter)}` },
        conversationRef: { platform: 'reveal', id: conversation },
        direction,
        text,
        media: [],
        priceMinor: null,
        currency: null,
        isPaid: false,
        createdAt: at.toISOString(),
      },
      correlationId: 'test',
      ...(catchUp && { catchUp: true }),
    });
    return conversationId;
  }

  async function jobs(conversationId: ConversationId) {
    const result = await test.admin.db.execute(
      sql`select key, run_at from graphile_worker._private_jobs where key like ${`conversation.check_age:%:${conversationId}`}`,
    );
    return z.array(JobSchema).parse(result.rows);
  }

  async function handoffs(conversationId: ConversationId) {
    const events = await test.admin.db
      .select({ type: schema.conversationEvents.type, payload: schema.conversationEvents.payload })
      .from(schema.conversationEvents)
      .where(eq(schema.conversationEvents.conversationId, conversationId))
      .orderBy(schema.conversationEvents.seq);
    return events.filter((event) => event.type === 'handoff_requested').map((event) => event.payload);
  }

  async function fanOf(conversationId: ConversationId) {
    const [found] = await test.admin.db
      .select({ fanId: schema.conversations.fanId, state: schema.conversations.state })
      .from(schema.conversations)
      .where(eq(schema.conversations.id, conversationId));
    if (found === undefined) throw new Error('conversation not found');
    const [fan] = await test.admin.db
      .select({ flags: schema.fans.flags })
      .from(schema.fans)
      .where(eq(schema.fans.id, found.fanId));
    return { fanId: found.fanId, state: found.state, flags: FlagsSchema.parse(fan?.flags) };
  }

  const check = (conversationId: ConversationId, whole: boolean) =>
    conversations.jobs.checkAge({ creatorId, conversationId, correlationId: 'test', whole }, NO_LOG);

  /** A person confirmed his age: his limits and the event a person's confirmation writes. */
  async function confirmedByAPerson(fanId: string) {
    const flags = { ageConfirmedAt: new Date().toISOString() };
    await test.admin.db.update(schema.fans).set({ flags }).where(eq(schema.fans.id, fanId));
    await test.admin.db.insert(schema.domainEvents).values({
      id: newId(EventIdSchema),
      creatorId,
      type: 'fan_flag_set',
      payload: { fanId, flag: 'ageConfirmedAt', flags },
      actor: `human:${randomUUID()}`,
      correlationId: 'test',
    });
  }

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    queue = await createJobQueue(test.admin.pool);
  });

  afterAll(async () => {
    await queue.close();
    await test.close();
  });

  beforeEach(async () => {
    clock = new TestClock();
    creatorId = newId(CreatorIdSchema);
    platformAccountId = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: creatorId, nameKey: creatorId, displayName: 'Nora Vidal', timezone: 'Europe/Paris' });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: platformAccountId, creatorId, platform: 'reveal', handle: `age-${creatorId}` });
    const fans = createFansModule({ db: test.app.db, adminDb: test.service.db });
    conversations = createConversationsModule({
      db: test.app.db,
      adminDb: test.service.db,
      fans,
      sender: new FakeSender(),
      requireRole: () => () => Promise.resolve(),
      recentLogin: () => Promise.resolve(),
      voice: { voicePrompt: 'voice@test', voiceModel: 'model-test' },
      guard: PASS_GUARD,
      ageWatch: startAgeWatch({ fans }),
      everyCreator: () => Promise.resolve([creatorId]),
      clock,
    });
  });

  it('reads a history read late, even where she answered after it, and hands him to a human once', async () => {
    const later = (minutes: number) => new Date(LONG_AGO.getTime() + minutes * 60_000);
    await stored('late', 'inbound', UNDER_AGE, later(0), true);
    await stored('late', 'outbound', 'ah bon', later(1), true);
    await stored('late', 'inbound', 'non je rigole', later(2), true);
    const conversationId = await stored('late', 'outbound', ORDINARY, later(3), true);
    // One read of the whole conversation, once the batch has settled.
    const queued = await jobs(conversationId);
    expect(queued.map((job) => job.key)).toEqual([`conversation.check_age:whole:${conversationId}`]);
    expect(queued[0]?.run_at.getTime()).toBeGreaterThan(NOW.getTime());

    await check(conversationId, true);
    await check(conversationId, true);

    const after = await fanOf(conversationId);
    // He said it himself: a strong suspicion, opened on that message, read late (ADR 0178).
    expect(after.flags.ageDisputed).toMatchObject({
      strong: true,
      alert: { reason: 'said_minor', conversationId, at: later(0).toISOString(), readLate: true },
    });
    expect(after.state).toBe('human');
    expect(await handoffs(conversationId)).toEqual([
      { conversationId, cause: 'minor', detail: ['stored_messages', 'minor_suspected', 'said_minor'] },
    ]);
  });

  it('reads a live message at once, and nothing in an ordinary conversation', async () => {
    const conversationId = await stored('live', 'inbound', ORDINARY, NOW, false);
    expect((await jobs(conversationId)).map((job) => [job.key, job.run_at.toISOString()])).toEqual([
      [`conversation.check_age:recent:${conversationId}`, NOW.toISOString()],
    ]);
    await check(conversationId, false);
    expect((await fanOf(conversationId)).flags.ageDisputed).toBeUndefined();
    expect(await handoffs(conversationId)).toEqual([]);
  });

  it('leaves what a person settled, and reads what is stored after that', async () => {
    const conversationId = await stored('settled', 'inbound', UNDER_AGE, LONG_AGO, true);
    const { fanId } = await fanOf(conversationId);
    await confirmedByAPerson(fanId);

    await check(conversationId, true);
    expect((await fanOf(conversationId)).flags.ageDisputed).toBeUndefined();
    expect(await handoffs(conversationId)).toEqual([]);

    // Older still, but read after that person decided: they never read it here.
    await stored('settled', 'inbound', UNDER_AGE, new Date(LONG_AGO.getTime() - 86_400_000), true);
    await check(conversationId, true);
    expect((await fanOf(conversationId)).flags.ageDisputed).toBeDefined();
    expect(await handoffs(conversationId)).toHaveLength(1);
  });

  it('reads every stored conversation again in the daily sweep, each creator in its own space', async () => {
    const conversationId = await stored('sweep', 'inbound', UNDER_AGE, LONG_AGO, true);
    const quiet = await stored('sweep-quiet', 'inbound', ORDINARY, LONG_AGO, true);

    await conversations.jobs.sweepAge(NO_LOG);

    expect((await fanOf(conversationId)).flags.ageDisputed).toBeDefined();
    expect(await handoffs(conversationId)).toHaveLength(1);
    expect((await fanOf(quiet)).flags.ageDisputed).toBeUndefined();
  });
});
