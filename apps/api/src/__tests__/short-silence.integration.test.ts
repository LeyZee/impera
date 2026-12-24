import {
  CreatorIdSchema,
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
import {
  createConversationsModule,
  type Clock,
  type ConversationsModule,
  type DraftComposer,
  type OutboundSender,
} from '../modules/conversations';
import { createFansModule } from '../modules/fans';

const T0 = new Date('2026-10-17T20:00:00.000Z');
const MINUTE_MS = 60_000;
const PASS_GUARD = {
  forCreator: () => Promise.resolve({ check: () => ({ isBlocked: false, codes: [] }) }),
};
const NO_LOG = { info: () => undefined, warn: () => undefined };

type ComposeInput = Parameters<DraftComposer['compose']>[0];
type ComposeResult = Awaited<ReturnType<DraftComposer['compose']>>;

class TestClock implements Clock {
  current = T0;
  now(): Date {
    return this.current;
  }
  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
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

/** Answers what the test says, in order, and records what it was asked. */
class ScriptedComposer implements DraftComposer {
  readonly inputs: ComposeInput[] = [];
  readonly results: ComposeResult[] = [];

  compose(input: ComposeInput): Promise<ComposeResult> {
    this.inputs.push(input);
    const next = this.results.shift();
    if (next === undefined) throw new Error('no scripted result');
    return Promise.resolve(next);
  }
}

const RespondJobSchema = z.object({
  run_at: z.coerce.date(),
  queue_name: z.string().nullable(),
  payload: z.object({
    creatorId: CreatorIdSchema,
    conversationId: z.string(),
    correlationId: z.string(),
    waitedFor: z.string().exactOptional(),
  }),
});

describe('conversation.respond in her short silence (Charles 23/12/2026)', () => {
  let test: TestDb;
  let queue: JobQueue;
  let clock: TestClock;
  let composer: ScriptedComposer;
  let conversations: ConversationsModule;
  let creatorId: CreatorId;
  let platformAccountId: PlatformAccountId;
  let counter = 0;

  async function fanWrites(conversation: string, text = 'T’es nulle en vrai'): Promise<ConversationId> {
    counter += 1;
    const { conversationId } = await conversations.ingestMessage({
      creatorId,
      platformAccountId,
      platformConversationId: conversation,
      platformFanId: `fan-${conversation}`,
      fanDisplayName: 'Basile',
      message: {
        ref: { platform: 'reveal', id: `ss-${String(counter)}` },
        conversationRef: { platform: 'reveal', id: conversation },
        direction: 'inbound',
        text,
        media: [],
        priceMinor: null,
        currency: null,
        isPaid: false,
        createdAt: clock.now().toISOString(),
      },
      correlationId: 'test',
    });
    return conversationId;
  }

  async function respondJobs(conversationId: ConversationId) {
    const result = await test.admin.db.execute(
      sql`select j.run_at, q.queue_name, j.payload from graphile_worker._private_jobs j
          left join graphile_worker._private_job_queues q on q.id = j.job_queue_id
          where j.key = ${`conversation.respond:${conversationId}`}`,
    );
    return z.array(RespondJobSchema).parse(result.rows);
  }

  async function events(conversationId: ConversationId) {
    return test.admin.db
      .select({ type: schema.conversationEvents.type, payload: schema.conversationEvents.payload })
      .from(schema.conversationEvents)
      .where(eq(schema.conversationEvents.conversationId, conversationId))
      .orderBy(schema.conversationEvents.seq);
  }

  async function drafts(conversationId: ConversationId) {
    return test.admin.db
      .select({ id: schema.drafts.id })
      .from(schema.drafts)
      .where(eq(schema.drafts.conversationId, conversationId));
  }

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    queue = await createJobQueue(test.admin.pool);
    creatorId = newId(CreatorIdSchema);
    platformAccountId = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: creatorId, nameKey: creatorId, displayName: 'Nora Vidal', timezone: 'Europe/Paris' });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: platformAccountId, creatorId, platform: 'reveal', handle: 'short-silence' });
  });

  afterAll(async () => {
    await queue.close();
    await test.close();
  });

  beforeEach(() => {
    clock = new TestClock();
    composer = new ScriptedComposer();
    conversations = createConversationsModule({
      db: test.app.db,
      adminDb: test.service.db,
      fans: createFansModule({ db: test.app.db, adminDb: test.service.db }),
      sender: new FakeSender(),
      requireRole: () => () => Promise.resolve(),
      recentLogin: () => Promise.resolve(),
      voice: { voicePrompt: 'voice@test', voiceModel: 'model-test' },
      guard: PASS_GUARD,
      composer,
      clock,
    });
  });

  const HOUR_MS = 60 * MINUTE_MS;
  // An invented length: the agency's own is entered in her sheet, never written here.
  const vexed = (): ComposeResult => ({
    kind: 'draft',
    bubbles: ['Ça, ça m’a vexée.'],
    softViolations: [],
    costUsd: 0,
    shortSilenceUntil: new Date(clock.now().getTime() + 5 * HOUR_MS),
  });
  const answer: ComposeResult = { kind: 'draft', bubbles: ['Mouais.'], softViolations: [], costUsd: 0 };
  const respond = (conversationId: ConversationId) =>
    conversations.jobs.respond({ creatorId, conversationId, correlationId: 'test' }, NO_LOG);

  const stillSilent: ComposeResult = {
    kind: 'held',
    reason: 'no_reply',
    detail: ['short_silence'],
    costUsd: 0,
    silenceHolds: true,
  };

  it('keeps his next message waiting until her silence ends, the brain alone reading it', async () => {
    const conversationId = await fanWrites('ss-hold');
    composer.results.push(vexed());
    await respond(conversationId);
    const until = new Date(clock.now().getTime() + 5 * HOUR_MS);
    const started = (await events(conversationId)).find((event) => event.type === 'reply_deferred');
    expect(started?.payload).toMatchObject({ reason: 'short_silence', until: until.toISOString() });

    clock.advance(10 * MINUTE_MS);
    await fanWrites('ss-hold', 'Allô ?');
    composer.results.push(stillSilent);
    await respond(conversationId);
    expect(composer.inputs.at(-1)?.shortSilence).toMatchObject({ holding: true });
    expect(await drafts(conversationId)).toHaveLength(1);
    const [job] = await respondJobs(conversationId);
    expect(job?.run_at.toISOString()).toBe(until.toISOString());
    expect((await events(conversationId)).at(-1)).toMatchObject({
      type: 'reply_deferred',
      payload: { reason: 'short_silence', until: until.toISOString() },
    });

    // At its end, her first word since: the composer is told she comes back.
    clock.current = until;
    composer.results.push(answer);
    await respond(conversationId);
    expect(composer.inputs.at(-1)?.shortSilence).toMatchObject({ backFrom: true });
    expect(await drafts(conversationId)).toHaveLength(2);
  });

  it('ends at once on his apology or on dark thoughts', async () => {
    for (const [conversation, text] of [
      ['ss-sorry', 'Pardon, j’ai abusé'],
      ['ss-dark', 'J’ai envie de mourir'],
    ] as const) {
      const conversationId = await fanWrites(conversation);
      composer.results.push(vexed());
      await respond(conversationId);
      clock.advance(10 * MINUTE_MS);
      await fanWrites(conversation, text);
      composer.results.push(answer);
      await respond(conversationId);
      expect(await drafts(conversationId)).toHaveLength(2);
      // Code read the end itself: the brain was not asked to hold her silence.
      expect(composer.inputs.at(-1)?.shortSilence?.holding).toBeUndefined();
    }
  });

  it('ends when the brain reads distress that no word gives away (Sécurité 23/12/2026)', async () => {
    const conversationId = await fanWrites('ss-brain');
    composer.results.push(vexed());
    await respond(conversationId);
    clock.advance(10 * MINUTE_MS);
    // No word of the code's reading here: the brain read it, and the composer answers the normal turn.
    await fanWrites('ss-brain', 'Personne me regretterait de toute façon');
    composer.results.push(answer);
    await respond(conversationId);
    expect(composer.inputs.at(-1)?.shortSilence).toMatchObject({ holding: true });
    expect(await drafts(conversationId)).toHaveLength(2);
    expect((await events(conversationId)).filter((event) => event.type === 'reply_deferred')).toHaveLength(1);
  });
});
