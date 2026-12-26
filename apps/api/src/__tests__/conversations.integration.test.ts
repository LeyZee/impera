import { randomUUID } from 'node:crypto';

import {
  CreatorIdSchema,
  DomainError,
  DraftIdSchema,
  PersonaVersionIdSchema,
  JOB_PAYLOADS,
  newId,
  PlatformAccountIdSchema,
  UserIdSchema,
  type ConversationId,
  type CreatorId,
  type DraftId,
  type ExternalMessage,
  type PlatformAccountId,
  type SendResult,
} from '@impera/contracts';
import { and, eq, inArray, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { runOnce } from 'graphile-worker';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createJobQueue, defineTask, type JobQueue } from '../jobs';
import { createLogger } from '../logger';
import {
  createConversationsModule,
  type Clock,
  type ConversationsModule,
  MAX_SEND_ATTEMPTS,
  SendRefused,
  type GuardReadContext,
  type OutboundSender,
} from '../modules/conversations';
import { createFansModule } from '../modules/fans';

const T0 = new Date('2026-10-17T20:00:00.000Z');
/** Lets every bubble through: the guards themselves are tested in `agent` and `approval-guard`. */
const PASS_GUARD = {
  forCreator: () => Promise.resolve({ check: () => ({ isBlocked: false, codes: [] }) }),
};
const NO_LOG = { info: () => undefined, warn: () => undefined };
const USER = UserIdSchema.parse('0199f2a0-0000-7000-8000-000000000001');

/** A clock the test moves by hand. */
class TestClock implements Clock {
  current = T0;
  now(): Date {
    return this.current;
  }
  advance(seconds: number): void {
    this.current = new Date(this.current.getTime() + seconds * 1_000);
  }
}

/** Records every bubble; fails the next `failures` sends with an unknown outcome. */
class FakeSender implements OutboundSender {
  readonly sent: { key: string; text: string }[] = [];
  failures = 0;
  /** The platform's moderation refuses these words. */
  refusedText = '';
  asked = 0;

  sendText(_conversation: unknown, text: string, key: string): Promise<SendResult> {
    if (this.failures > 0) {
      this.failures -= 1;
      return Promise.reject(new DomainError('connector_timeout', 'timeout'));
    }
    this.asked += 1;
    if (text === this.refusedText) return Promise.reject(new SendRefused('platform_text_refused', 'refused'));
    this.sent.push({ key, text });
    return Promise.resolve({
      messageRef: { platform: 'reveal', id: `out-${key}` },
      sentAt: new Date().toISOString(),
    });
  }
  sendMedia(): Promise<SendResult> {
    return Promise.reject(new Error('not used'));
  }
  readonly steps: { key: string; scriptRef: string; stepRef: string; priceMinor: number }[] = [];
  /** Refuses the next step for good, as the platform does for a step whose price changed. */
  refuseStep = false;
  /** The platform takes the next step but its answer is lost: only `verifySent` can tell. */
  loseStep = false;
  sendStep(
    _conversation: unknown,
    step: { scriptRef: string; stepRef: string },
    price: { amountMinor: number },
    key: string,
  ): Promise<SendResult> {
    if (this.refuseStep) {
      this.refuseStep = false;
      return Promise.reject(new SendRefused('script_price_changed', 'price changed'));
    }
    this.steps.push({ key, ...step, priceMinor: price.amountMinor });
    if (this.loseStep) {
      this.loseStep = false;
      return Promise.reject(new DomainError('connector_timeout', 'timeout'));
    }
    return Promise.resolve({
      messageRef: { platform: 'reveal', id: `out-${key}` },
      sentAt: new Date().toISOString(),
    });
  }
  verifySent(
    _conversation: unknown,
    key: string,
  ): Promise<{ status: 'not_found' } | { status: 'sent'; messageRef: { platform: 'reveal'; id: string } }> {
    return Promise.resolve(
      this.steps.some((step) => step.key === key)
        ? { status: 'sent', messageRef: { platform: 'reveal', id: `out-${key}` } }
        : { status: 'not_found' },
    );
  }
}

const JobRowSchema = z.object({
  task_identifier: z.string(),
  run_at: z.coerce.date(),
  queue_name: z.string().nullable(),
  key: z.string().nullable(),
});

describe('conversations module (P0-05)', () => {
  let test: TestDb;
  let queue: JobQueue;
  let clock: TestClock;
  let sender: FakeSender;
  let conversations: ConversationsModule;
  let creatorId: CreatorId;
  let platformAccountId: PlatformAccountId;
  let messageCounter = 0;
  /** What the platform holds and Impera has not read yet, given when a send reads the conversation again. */
  let unread: (() => Promise<unknown>) | null = null;

  function fanMessage(
    conversation: string,
    text = 'coucou',
    id = `m-${String(++messageCounter)}`,
  ): ExternalMessage {
    return {
      ref: { platform: 'reveal', id },
      conversationRef: { platform: 'reveal', id: conversation },
      direction: 'inbound',
      text,
      media: [],
      priceMinor: null,
      currency: null,
      isPaid: false,
      createdAt: clock.now().toISOString(),
    };
  }

  function ingest(conversation: string, message = fanMessage(conversation)) {
    return conversations.ingestMessage({
      creatorId,
      platformAccountId,
      platformConversationId: conversation,
      platformFanId: `fan-${conversation}`,
      fanDisplayName: 'Julien',
      message,
      correlationId: 'test',
    });
  }

  async function respond(conversationId: ConversationId): Promise<DraftId> {
    await conversations.jobs.respond({ creatorId, conversationId, correlationId: 'test' }, NO_LOG);
    const [draft] = await test.admin.db
      .select()
      .from(schema.drafts)
      .where(eq(schema.drafts.conversationId, conversationId))
      .orderBy(sql`${schema.drafts.createdAt} desc`)
      .limit(1);
    if (draft === undefined) throw new Error('no draft');
    return DraftIdSchema.parse(draft.id);
  }

  const command = (conversationId: ConversationId) => ({
    creatorId,
    conversationId,
    userId: USER,
    correlationId: 'test',
  });

  async function events(conversationId: ConversationId): Promise<string[]> {
    const rows = await test.admin.db
      .select({ type: schema.conversationEvents.type })
      .from(schema.conversationEvents)
      .where(eq(schema.conversationEvents.conversationId, conversationId))
      .orderBy(schema.conversationEvents.seq);
    return rows.map((row) => row.type);
  }

  /** The outbox copies of this conversation's events, oldest first. */
  async function outboxOf(conversationId: ConversationId) {
    const rows = await test.admin.db
      .select({ type: schema.domainEvents.type, payload: schema.domainEvents.payload })
      .from(schema.domainEvents)
      .where(sql`${schema.domainEvents.payload}->>'conversationId' = ${conversationId}`)
      .orderBy(schema.domainEvents.createdAt);
    return rows;
  }

  async function conversationRow(conversationId: ConversationId) {
    const [row] = await test.admin.db
      .select()
      .from(schema.conversations)
      .where(eq(schema.conversations.id, conversationId));
    if (row === undefined) throw new Error('no conversation');
    return row;
  }

  async function jobs(task: string) {
    const result = await test.admin.db.execute(
      sql`select task_identifier, run_at, queue_name, key from graphile_worker.jobs where task_identifier = ${task}`,
    );
    return z.array(JobRowSchema).parse(result.rows);
  }

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    // Creates Graphile's schema, which `public.enqueue_job` writes to.
    queue = await createJobQueue(test.admin.pool);
    creatorId = newId(CreatorIdSchema);
    platformAccountId = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: creatorId, nameKey: creatorId, displayName: 'Test', timezone: 'Europe/Paris' });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: platformAccountId, creatorId, platform: 'reveal', handle: 'test' });
  });

  afterAll(async () => {
    await queue.close();
    await test.close();
  });

  beforeEach(() => {
    clock = new TestClock();
    sender = new FakeSender();
    unread = null;
    conversations = createConversationsModule({
      db: test.app.db,
      adminDb: test.service.db,
      fans: createFansModule({ db: test.app.db, adminDb: test.service.db }),
      sender,
      reread: async () => {
        await unread?.();
        return true;
      },
      requireRole: () => () => Promise.resolve(),
      recentLogin: () => Promise.resolve(),
      voice: { voicePrompt: 'voice@test', voiceModel: 'model-test' },
      guard: PASS_GUARD,
      clock,
    });
  });

  it('stops what is left of a draft when a chatter wrote meanwhile, and not for its own bubble read early', async () => {
    const { conversationId } = await ingest('c-over');
    clock.advance(20);
    const draftId = await respond(conversationId);
    await conversations.approveDraft({
      ...command(conversationId),
      draftId,
      bubbles: ['Un', 'Deux', 'Trois'],
    });
    clock.advance(5);
    let reads = 0;
    unread = async () => {
      reads += 1;
      // Before the second: her own first bubble, listed under an id nobody recorded yet. Before the third: a chatter.
      if (reads === 2) await ingest('c-over', teamMessage('c-over', 'Un'));
      if (reads === 3) await ingest('c-over', teamMessage('c-over'));
    };
    await conversations.jobs.send({ creatorId, conversationId, draftId, correlationId: 'test' }, NO_LOG, 1);
    expect(sender.sent.map((bubble) => bubble.text)).toEqual(['Un', 'Deux']);
    const [draft] = await test.admin.db.select().from(schema.drafts).where(eq(schema.drafts.id, draftId));
    expect(draft?.status).toBe('expired');
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'idle' });
  });

  it('steps back behind a person where she answers alone, until the hand comes back', async () => {
    const alone = async (conversation: string) => {
      const { conversationId } = await ingest(conversation);
      await test.admin.db
        .update(schema.conversations)
        .set({ mode: 'auto' })
        .where(eq(schema.conversations.id, conversationId));
      clock.advance(20);
      return conversationId;
    };
    const conversationId = await alone('c-alone');
    const written = await ingest('c-alone', teamMessage('c-alone'));
    expect(written.mayStepBack).toBe(true);
    const back = { creatorId, conversationId, correlationId: 'test' };
    expect(await conversations.stepBack(back)).toEqual({ changed: true });
    expect(await conversations.stepBack(back)).toEqual({ changed: false });
    clock.advance(20);
    await ingest('c-alone');
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'human' });
    await conversations.release(command(conversationId));
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'pending' });

    // Reveal's own welcome is nobody's hand, and in Copilote a person already decides each message.
    await alone('c-welcome');
    const welcome = await ingest('c-welcome', { ...teamMessage('c-welcome'), origin: 'welcome' });
    expect(welcome.mayStepBack).toBeUndefined();
    const copilot = await ingest('c-copilot');
    clock.advance(20);
    expect((await ingest('c-copilot', teamMessage('c-copilot'))).mayStepBack).toBeUndefined();
    expect(await conversations.stepBack({ ...back, conversationId: copilot.conversationId })).toEqual({
      changed: false,
    });
  });

  it('keeps the author name of an outbound message, once, and fills it on a re-read of a message stored without it (ADR 0170 § 7)', async () => {
    const outbound: ExternalMessage = {
      ...fanMessage('c-author', 'coucou toi'),
      direction: 'outbound',
      author: 'human',
      senderLabel: 'Membre Inventé',
    };
    const results = [];
    for (let i = 0; i < 2; i += 1) results.push(await ingest('c-author', outbound));
    expect(results.map((result) => result.isNew)).toEqual([true, false]);
    const labelOf = async (id: string) => {
      const rows = await test.admin.db
        .select({ label: schema.messages.senderLabel })
        .from(schema.messages)
        .where(
          and(
            eq(schema.messages.platformAccountId, platformAccountId),
            eq(schema.messages.platformMessageId, id),
          ),
        );
      return rows.map((row) => row.label);
    };
    expect(await labelOf(outbound.ref.id)).toEqual(['Membre Inventé']);

    // A later read with another name never replaces it.
    expect((await ingest('c-author', { ...outbound, senderLabel: 'Autre Nom' })).isNew).toBe(false);
    expect(await labelOf(outbound.ref.id)).toEqual(['Membre Inventé']);

    // Stored without a name (before migration 0320, or our own send): the next read gives it once.
    const unnamed: ExternalMessage = {
      ...fanMessage('c-author', 'coucou encore'),
      direction: 'outbound',
      author: 'human',
    };
    expect((await ingest('c-author', unnamed)).isNew).toBe(true);
    expect(await labelOf(unnamed.ref.id)).toEqual([null]);
    expect((await ingest('c-author', { ...unnamed, senderLabel: 'Membre Inventé' })).isNew).toBe(false);
    expect(await labelOf(unnamed.ref.id)).toEqual(['Membre Inventé']);

    // A fan's message never carries one, whatever the adapter says.
    const inbound: ExternalMessage = { ...fanMessage('c-author'), senderLabel: 'Fan Inventé' };
    await ingest('c-author', inbound);
    expect(await labelOf(inbound.ref.id)).toEqual([null]);
  });

  it('ingests the same platform message once, however often it arrives', async () => {
    const message = fanMessage('c-idem');
    const results = [];
    for (let i = 0; i < 3; i += 1) results.push(await ingest('c-idem', message));
    expect(results.map((result) => result.isNew)).toEqual([true, false, false]);
    const conversationId = results[0]!.conversationId;

    const messages = await test.admin.db
      .select()
      .from(schema.messages)
      .where(eq(schema.messages.conversationId, conversationId));
    expect(messages).toHaveLength(1);
    expect(await events(conversationId)).toEqual(['message_received']);
    const respondJobs = (await jobs('conversation.respond')).filter((job) =>
      job.key?.endsWith(conversationId),
    );
    expect(respondJobs).toHaveLength(1);
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'pending', unreadCount: 1 });
  });

  it('answers a burst of three messages once, after the last one and a short silence', async () => {
    const { conversationId } = await ingest('c-burst');
    clock.advance(10);
    await ingest('c-burst');
    clock.advance(10);
    await ingest('c-burst');

    const pending = (await jobs('conversation.respond')).filter((job) => job.key?.endsWith(conversationId));
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ queue_name: `conv:${conversationId}` });
    expect(pending[0]!.run_at.toISOString()).toBe(new Date(T0.getTime() + (20 + 15) * 1_000).toISOString());

    // Bring it forward and let Graphile run what is due: one job, one draft.
    await test.admin.db.execute(
      sql`update graphile_worker._private_jobs set run_at = now() where key = ${pending[0]!.key}`,
    );
    const logger = createLogger({ LOG_LEVEL: 'silent' });
    await runOnce({
      pgPool: test.admin.pool,
      taskList: {
        'conversation.respond': defineTask(
          'conversation.respond',
          JOB_PAYLOADS['conversation.respond'],
          logger,
          (payload) => conversations.jobs.respond(payload, NO_LOG),
        ),
      },
    });
    expect(await events(conversationId)).toEqual([
      'message_received',
      'message_received',
      'message_received',
      'draft_created',
    ]);
    expect(await conversationRow(conversationId)).toMatchObject({
      state: 'awaiting_approval',
      unreadCount: 3,
    });
  });

  it('writes one draft when the same answer job runs twice (the next key only after a closed draft, L08-C04)', async () => {
    const { conversationId } = await ingest('c-replayed');
    const job = { creatorId, conversationId, correlationId: 'test' };
    await conversations.jobs.respond(job, NO_LOG);
    await conversations.jobs.respond(job, NO_LOG);
    const drafts = await test.admin.db
      .select({ key: schema.drafts.idempotencyKey })
      .from(schema.drafts)
      .where(eq(schema.drafts.conversationId, conversationId));
    expect(drafts).toHaveLength(1);
    expect((await events(conversationId)).filter((type) => type === 'draft_created')).toHaveLength(1);
  });

  it('slows down to one answer every three minutes past 60 answers in the hour, and still answers', async () => {
    const { conversationId } = await ingest('c-pace');
    const [row] = await test.admin.db
      .select({ creatorId: schema.conversations.creatorId })
      .from(schema.conversations)
      .where(eq(schema.conversations.id, conversationId));
    const lastReplyAt = new Date(clock.now().getTime() - 20_000);
    await test.admin.db.insert(schema.drafts).values(
      Array.from({ length: 60 }, (_, index) => ({
        id: newId(DraftIdSchema),
        creatorId: row!.creatorId,
        conversationId,
        status: 'sent',
        idempotencyKey: `pace:${String(index)}`,
        createdAt: new Date(lastReplyAt.getTime() - index * 30_000),
      })),
    );
    await ingest('c-pace');
    const pending = (await jobs('conversation.respond')).filter((job) => job.key?.endsWith(conversationId));
    expect(pending).toHaveLength(1);
    expect(pending[0]!.run_at.toISOString()).toBe(new Date(lastReplyAt.getTime() + 180_000).toISOString());

    // An hour later the count is back under 60: her usual pace.
    clock.advance(3_600);
    await ingest('c-pace');
    const after = (await jobs('conversation.respond')).filter((job) => job.key?.endsWith(conversationId));
    expect(after[0]!.run_at.toISOString()).toBe(new Date(clock.now().getTime() + 15_000).toISOString());
  });

  it('keeps 4 000 characters and 20 media of a fan message, and still takes it', async () => {
    const media = Array.from({ length: 25 }, (_, index) => ({
      ref: { platform: 'reveal' as const, id: `m-${String(index)}` },
      kind: 'image' as const,
      isLocked: false,
    }));
    const message = { ...fanMessage('c-long', 'a'.repeat(9_000)), media };
    const { conversationId, isNew } = await ingest('c-long', message);
    expect(isNew).toBe(true);
    const [stored] = await test.admin.db
      .select({ text: schema.messages.text, media: schema.messages.platformMedia })
      .from(schema.messages)
      .where(eq(schema.messages.conversationId, conversationId));
    expect(stored?.text).toHaveLength(4_000);
    expect(stored?.media).toHaveLength(20);
  });

  it('refuses a forbidden transition without writing anything', async () => {
    const { conversationId } = await ingest('c-forbidden');
    const draftId = await respond(conversationId);
    await conversations.rejectDraft({ ...command(conversationId), draftId, reason: 'Trop direct' });
    // The decision is kept in the event, so a rebuild replays it as it was (recette CHAT-25, ADR 0007).
    const [rejected] = await test.admin.db
      .select({ payload: schema.conversationEvents.payload })
      .from(schema.conversationEvents)
      .where(
        and(
          eq(schema.conversationEvents.conversationId, conversationId),
          eq(schema.conversationEvents.type, 'draft_rejected'),
        ),
      );
    expect(rejected?.payload).toMatchObject({ leavesFanWaiting: true });
    const before = await events(conversationId);

    await expect(
      conversations.approveDraft({ ...command(conversationId), draftId, bubbles: ['Coucou'] }),
    ).rejects.toMatchObject({ code: 'draft_conflict' });
    expect(await events(conversationId)).toEqual(before);
    // Refused while the fan waits: the conversation stays with the human who refused (recette CHAT-25).
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'human' });
    // Given back while he still waits: Lyah answers him at once (recette L02-15, Charles 04/12).
    await conversations.release(command(conversationId));
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'pending' });
    const queued = (await jobs('conversation.respond')).filter((job) => job.key?.endsWith(conversationId));
    expect(queued).toHaveLength(1);
    const [ended] = await test.admin.db
      .select({ payload: schema.conversationEvents.payload })
      .from(schema.conversationEvents)
      .where(
        and(
          eq(schema.conversationEvents.conversationId, conversationId),
          eq(schema.conversationEvents.type, 'takeover_ended'),
        ),
      );
    expect(ended?.payload).toMatchObject({ leavesFanWaiting: true });
    await expect(conversations.release(command(conversationId))).rejects.toMatchObject({
      code: 'transition_conflict',
    });
  });

  it('writes no state without its event: a failure later in the transaction undoes both', async () => {
    const { conversationId } = await ingest('c-atomic');
    const draftId = await respond(conversationId);
    const before = { events: await events(conversationId), row: await conversationRow(conversationId) };

    // Approving writes the event, the state and the draft, then enqueues the send: make that last step fail.
    await test.admin.db.execute(sql`revoke execute on function public.enqueue_job from nirvana_app`);
    try {
      await expect(
        conversations.approveDraft({ ...command(conversationId), draftId, bubbles: ['Coucou'] }),
      ).rejects.toThrow();
    } finally {
      await test.admin.db.execute(sql`grant execute on function public.enqueue_job to nirvana_app`);
    }

    expect(await events(conversationId)).toEqual(before.events);
    expect(await conversationRow(conversationId)).toEqual(before.row);
    const [draft] = await test.admin.db.select().from(schema.drafts).where(eq(schema.drafts.id, draftId));
    expect(draft).toMatchObject({ status: 'pending', finalBubbles: null });
  });

  it('reads the approved bubbles against the conversation so far, his messages and hers (P3-13)', async () => {
    const seen: { bubbles: readonly string[]; context: GuardReadContext }[] = [];
    const creators: string[] = [];
    conversations = createConversationsModule({
      db: test.app.db,
      adminDb: test.service.db,
      fans: createFansModule({ db: test.app.db, adminDb: test.service.db }),
      sender,
      requireRole: () => () => Promise.resolve(),
      recentLogin: () => Promise.resolve(),
      voice: { voicePrompt: 'voice@test', voiceModel: 'model-test' },
      guard: {
        forCreator: (asked) => {
          creators.push(asked);
          return Promise.resolve({
            check: (bubbles: readonly string[], context: GuardReadContext) => {
              seen.push({ bubbles, context });
              return { isBlocked: false, codes: [] };
            },
          });
        },
      },
      clock,
    });
    const { conversationId } = await ingest('c-guard', fanMessage('c-guard', 'Tu fais quoi ce soir ?'));
    const draftId = await respond(conversationId);
    await conversations.approveDraft({ ...command(conversationId), draftId, bubbles: ['Je pense à toi'] });

    expect(creators).toEqual([creatorId]);
    expect(seen).toEqual([
      {
        bubbles: ['Je pense à toi'],
        context: { history: [{ from: 'fan', text: 'Tu fais quoi ce soir ?' }], care: false, hasMedia: false },
      },
    ]);
  });

  it('approves nothing for a creator without an active persona: her guards cannot be read (fail closed)', async () => {
    conversations = createConversationsModule({
      db: test.app.db,
      adminDb: test.service.db,
      fans: createFansModule({ db: test.app.db, adminDb: test.service.db }),
      sender,
      requireRole: () => () => Promise.resolve(),
      recentLogin: () => Promise.resolve(),
      voice: { voicePrompt: 'voice@test', voiceModel: 'model-test' },
      guard: { forCreator: () => Promise.resolve(null) },
      clock,
    });
    const { conversationId } = await ingest('c-no-persona', fanMessage('c-no-persona', 'Coucou'));
    const draftId = await respond(conversationId);
    await expect(
      conversations.approveDraft({ ...command(conversationId), draftId, bubbles: ['Coucou'] }),
    ).rejects.toMatchObject({ code: 'persona_inactive_unprocessable' });
    const [draft] = await test.admin.db.select().from(schema.drafts).where(eq(schema.drafts.id, draftId));
    expect(draft).toMatchObject({ status: 'pending', finalBubbles: null });
    conversations = createConversationsModule({
      db: test.app.db,
      adminDb: test.service.db,
      fans: createFansModule({ db: test.app.db, adminDb: test.service.db }),
      sender,
      requireRole: () => () => Promise.resolve(),
      recentLogin: () => Promise.resolve(),
      voice: { voicePrompt: 'voice@test', voiceModel: 'model-test' },
      guard: PASS_GUARD,
      clock,
    });
  });

  it('sends approved bubbles once each, resumes after a failure, and goes back to idle', async () => {
    const { conversationId } = await ingest('c-send');
    const draftId = await respond(conversationId);
    await conversations.approveDraft({ ...command(conversationId), draftId, bubbles: ['Coucou', 'Ça va ?'] });
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'sending' });

    sender.failures = 1;
    const payload = { creatorId, conversationId, draftId, correlationId: 'test' };
    await expect(conversations.jobs.send(payload, NO_LOG, 1)).rejects.toThrow('timeout');
    await conversations.jobs.send(payload, NO_LOG, 2);
    // A replay of a finished send changes nothing.
    await conversations.jobs.send(payload, NO_LOG, 3);

    expect(sender.sent.map((bubble) => bubble.text)).toEqual(['Coucou', 'Ça va ?']);
    expect(await events(conversationId)).toEqual([
      'message_received',
      'draft_created',
      'draft_edited',
      'send_attempted',
      'send_failed',
      'send_attempted',
      'message_sent',
      'send_attempted',
      'message_sent',
      'send_verified',
    ]);
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'idle', unreadCount: 0 });
    const outbox = await test.admin.db.select({ type: schema.domainEvents.type }).from(schema.domainEvents);
    expect(outbox.map((row) => row.type)).toEqual(expect.arrayContaining(['draft_created', 'message_sent']));
  });

  /** The step of her script decided with the draft, as `respond` stores it (ADR 0098). */
  async function withStep(draftId: DraftId, priceMinor: number, key: string): Promise<void> {
    await test.admin.db
      .update(schema.drafts)
      .set({
        policyTrace: {
          scriptStep: {
            scriptRef: 'sequence_1',
            stepIndex: 0,
            stepRef: 'script_1_1',
            priceMinor,
            hasMedia: true,
            idempotencyKey: key,
          },
        },
      })
      .where(eq(schema.drafts.id, draftId));
  }

  it('sends the step of her script after the bubbles, priced, once, even replayed (ADR 0098)', async () => {
    const { conversationId } = await ingest('c-step');
    const draftId = await respond(conversationId);
    await withStep(draftId, 1_500, 'step:c-step:0');
    await conversations.approveDraft({
      ...command(conversationId),
      draftId,
      bubbles: ['J’ai un truc pour toi'],
    });
    const payload = { creatorId, conversationId, draftId, correlationId: 'test' };
    await conversations.jobs.send(payload, NO_LOG, 1);
    await conversations.jobs.send(payload, NO_LOG, 2);

    expect(sender.sent.map((bubble) => bubble.text)).toEqual(['J’ai un truc pour toi']);
    expect(sender.steps).toEqual([
      { key: 'step:c-step:0', scriptRef: 'sequence_1', stepRef: 'script_1_1', priceMinor: 1_500 },
    ]);
    const sentOut = await test.admin.db
      .select({
        priceMinor: schema.messages.priceMinor,
        currency: schema.messages.currency,
        author: schema.messages.author,
      })
      .from(schema.messages)
      .where(
        and(eq(schema.messages.conversationId, conversationId), eq(schema.messages.direction, 'outbound')),
      )
      .orderBy(schema.messages.platformCreatedAt);
    expect(sentOut).toEqual([
      { priceMinor: null, currency: null, author: 'human' },
      { priceMinor: 1_500, currency: 'EUR', author: 'human' },
    ]);
    expect((await events(conversationId)).slice(-3)).toEqual([
      'send_attempted',
      'message_sent',
      'send_verified',
    ]);
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'idle' });

    // The platform wrote the step: its synced copy fills the empty record once, and is not a new message.
    const media = [
      { ref: { platform: 'reveal' as const, id: 'media-1' }, kind: 'image' as const, isLocked: true },
    ];
    const synced = await ingest('c-step', {
      ...fanMessage('c-step', 'Rien que pour toi', 'out-step:c-step:0'),
      direction: 'outbound',
      author: 'ai',
      media,
      priceMinor: 1_500,
      currency: 'EUR',
    });
    expect(synced.isNew).toBe(false);
    await ingest('c-step', {
      ...fanMessage('c-step', 'Autre texte', 'out-step:c-step:0'),
      direction: 'outbound',
      author: 'ai',
    });
    const [stepRow] = await test.admin.db
      .select({ text: schema.messages.text, platformMedia: schema.messages.platformMedia })
      .from(schema.messages)
      .where(eq(schema.messages.platformMessageId, 'out-step:c-step:0'));
    expect(stepRow).toEqual({ text: 'Rien que pour toi', platformMedia: media });
  });

  it('marks a step he bought paid from its synced copy, never locked again (ADR 0156 § 2)', async () => {
    const { conversationId } = await ingest('c-step-bought');
    const draftId = await respond(conversationId);
    await withStep(draftId, 1_500, 'step:c-step-bought:0');
    await conversations.approveDraft({ ...command(conversationId), draftId, bubbles: ['Pour toi'] });
    await conversations.jobs.send({ creatorId, conversationId, draftId, correlationId: 'test' }, NO_LOG, 1);
    const copy = (isPaid: boolean): ExternalMessage => ({
      ...fanMessage('c-step-bought', 'Rien que pour toi', 'out-step:c-step-bought:0'),
      direction: 'outbound',
      author: 'ai',
      media: [{ ref: { platform: 'reveal', id: 'media-b' }, kind: 'image', isLocked: !isPaid }],
      priceMinor: 1_500,
      currency: 'EUR',
      isPaid,
    });
    const stepRow = async () => {
      const [row] = await test.admin.db
        .select({ isPaid: schema.messages.isPaid, platformMedia: schema.messages.platformMedia })
        .from(schema.messages)
        .where(eq(schema.messages.platformMessageId, 'out-step:c-step-bought:0'));
      return row;
    };

    expect((await ingest('c-step-bought', copy(false))).isNew).toBe(false);
    expect(await stepRow()).toMatchObject({ isPaid: false, platformMedia: [{ isLocked: true }] });
    expect((await ingest('c-step-bought', copy(true))).isNew).toBe(false);
    expect(await stepRow()).toMatchObject({ isPaid: true, platformMedia: [{ isLocked: false }] });
    // A later copy that still says locked (a stale page) never unbuys it.
    await ingest('c-step-bought', copy(false));
    expect(await stepRow()).toMatchObject({ isPaid: true, platformMedia: [{ isLocked: false }] });
  });

  it('records a step whose answer was lost once, as the platform shows it, without sending it again', async () => {
    const { conversationId } = await ingest('c-step-lost');
    const draftId = await respond(conversationId);
    await withStep(draftId, 1_500, 'step:c-step-lost:0');
    await conversations.approveDraft({ ...command(conversationId), draftId, bubbles: ['Attends'] });
    sender.loseStep = true;
    const payload = { creatorId, conversationId, draftId, correlationId: 'test' };
    await conversations.jobs.send(payload, NO_LOG, 1);
    await conversations.jobs.send(payload, NO_LOG, 2);

    expect(sender.steps.map((step) => step.key)).toEqual(['step:c-step-lost:0']);
    const priced = await test.admin.db
      .select({ priceMinor: schema.messages.priceMinor })
      .from(schema.messages)
      .where(
        and(eq(schema.messages.conversationId, conversationId), eq(schema.messages.direction, 'outbound')),
      );
    expect(priced.filter((row) => row.priceMinor === 1_500)).toHaveLength(1);
    expect((await outboxOf(conversationId)).some((row) => row.type === 'send_failed')).toBe(false);
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'idle' });
  });

  it('sends a step the platform refuses once, and fails the draft without trying again (ADR 0098 § 5)', async () => {
    const { conversationId } = await ingest('c-step-refused');
    const draftId = await respond(conversationId);
    await withStep(draftId, 1_500, 'step:c-step-refused:0');
    await conversations.approveDraft({ ...command(conversationId), draftId, bubbles: ['Regarde'] });
    sender.refuseStep = true;
    const payload = { creatorId, conversationId, draftId, correlationId: 'test' };
    await conversations.jobs.send(payload, NO_LOG, 1);
    await conversations.jobs.send(payload, NO_LOG, 2);

    expect(sender.sent.map((bubble) => bubble.text)).toEqual(['Regarde']);
    expect(sender.steps).toEqual([]);
    const failed = await outboxOf(conversationId);
    expect(failed.find((row) => row.type === 'send_failed')?.payload).toMatchObject({
      idempotencyKey: 'step:c-step-refused:0',
      error: 'script_price_changed',
      isFinal: true,
    });
    const [draft] = await test.admin.db
      .select({ status: schema.drafts.status })
      .from(schema.drafts)
      .where(eq(schema.drafts.id, draftId));
    expect(draft?.status).toBe('failed');
  });

  it('never asks the platform again for the words it refused in this conversation (ADR 0213 § 18)', async () => {
    const { conversationId } = await ingest('c-refused');
    sender.refusedText = 'Viens sur mon autre réseau';
    const send = async (bubbles: string[]) => {
      clock.advance(20);
      const draftId = await respond(conversationId);
      await conversations.approveDraft({ ...command(conversationId), draftId, bubbles });
      clock.advance(5);
      await conversations.jobs.send({ creatorId, conversationId, draftId, correlationId: 'test' }, NO_LOG, 1);
      return conversationRow(conversationId);
    };
    expect(await send(['Coucou', sender.refusedText])).toMatchObject({ state: 'error' });
    expect(sender.asked).toBe(2);
    await ingest('c-refused');
    expect(await send([sender.refusedText])).toMatchObject({ state: 'error' });
    expect(sender.asked).toBe(2);
    await ingest('c-refused');
    expect(await send(['Reste avec moi ici'])).toMatchObject({ state: 'idle' });
    expect(sender.sent.map((bubble) => bubble.text)).toEqual(['Coucou', 'Reste avec moi ici']);
  });

  /** One of his limits, set by a human or by the code after the draft was written. */
  async function limit(
    conversationId: ConversationId,
    cut: 'care' | 'do_not_contact' | 'sales_frozen' | 'age_disputed',
  ) {
    const since = new Date().toISOString();
    if (cut === 'care') {
      await test.admin.db
        .update(schema.conversations)
        .set({ careSince: new Date() })
        .where(eq(schema.conversations.id, conversationId));
      return;
    }
    const { fanId } = await conversationRow(conversationId);
    const flags =
      cut === 'do_not_contact'
        ? { doNotContact: true }
        : cut === 'sales_frozen'
          ? { salesFrozen: { reason: 'distress', since } }
          : { ageDisputed: { since, by: 'human' } };
    await test.admin.db.update(schema.fans).set({ flags }).where(eq(schema.fans.id, fanId));
  }

  async function draftStatus(draftId: DraftId) {
    const [draft] = await test.admin.db
      .select({ status: schema.drafts.status })
      .from(schema.drafts)
      .where(eq(schema.drafts.id, draftId));
    return draft?.status;
  }

  it('approves no paid step his limits keep now: care, not to contact, sales frozen, age in doubt (relecture Sécurité)', async () => {
    for (const cut of ['care', 'do_not_contact', 'sales_frozen', 'age_disputed'] as const) {
      const platformId = `c-step-cut-${cut}`;
      const { conversationId } = await ingest(platformId);
      const draftId = await respond(conversationId);
      await withStep(draftId, 1_500, `step:${platformId}:0`);
      await limit(conversationId, cut);
      // His age in doubt: nothing leaves at all, before any paid step is looked at (ADR 0178 § 2).
      await expect(
        conversations.approveDraft({ ...command(conversationId), draftId, bubbles: ['Regarde ça'] }),
        cut,
      ).rejects.toMatchObject(
        cut === 'age_disputed'
          ? { code: 'age_in_doubt_conflict' }
          : { code: 'script_step_cut_unprocessable', details: { cut } },
      );
      expect(await draftStatus(draftId), cut).toBe('pending');
    }
    expect(sender.steps).toEqual([]);
  });

  it('keeps the paid step of a draft whose limit was set after the approval, sends the bubbles, and never the step on a replay', async () => {
    const { conversationId } = await ingest('c-step-cut-late');
    const draftId = await respond(conversationId);
    await withStep(draftId, 1_500, 'step:c-step-cut-late:0');
    await conversations.approveDraft({
      ...command(conversationId),
      draftId,
      bubbles: ['J’ai un truc pour toi'],
    });
    await limit(conversationId, 'sales_frozen');
    const payload = { creatorId, conversationId, draftId, correlationId: 'test' };
    await conversations.jobs.send(payload, NO_LOG, 1);
    await conversations.jobs.send(payload, NO_LOG, 2);

    expect(sender.sent.map((bubble) => bubble.text)).toEqual(['J’ai un truc pour toi']);
    expect(sender.steps).toEqual([]);
    expect(await draftStatus(draftId)).toBe('expired');
    const [expired] = await test.admin.db
      .select({ payload: schema.conversationEvents.payload })
      .from(schema.conversationEvents)
      .where(
        and(
          eq(schema.conversationEvents.conversationId, conversationId),
          eq(schema.conversationEvents.type, 'draft_expired'),
        ),
      );
    expect(expired?.payload).toMatchObject({
      reason: 'Étape payante retenue à l’envoi : ses ventes sont gelées',
    });
    expect(await events(conversationId)).not.toContain('send_verified');
  });

  it('expires an approved draft when the fan writes again before it leaves', async () => {
    const { conversationId } = await ingest('c-stale');
    const draftId = await respond(conversationId);
    await conversations.approveDraft({ ...command(conversationId), draftId, bubbles: ['Coucou'] });
    clock.advance(5);
    await ingest('c-stale');

    await conversations.jobs.send({ creatorId, conversationId, draftId, correlationId: 'test' }, NO_LOG, 1);
    expect(sender.sent).toEqual([]);
    expect((await events(conversationId)).slice(-2)).toEqual(['message_received', 'draft_expired']);
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'pending' });
  });

  it('shows « en train d’écrire » while she types, and sends all the same when it cannot (ADR 0213 § 19)', async () => {
    const seen: string[] = [];
    conversations = createConversationsModule({
      db: test.app.db,
      adminDb: test.service.db,
      fans: createFansModule({ db: test.app.db, adminDb: test.service.db }),
      sender,
      requireRole: () => () => Promise.resolve(),
      recentLogin: () => Promise.resolve(),
      voice: { voicePrompt: 'voice@test', voiceModel: 'model-test' },
      guard: PASS_GUARD,
      clock,
      typing: {
        delaysMs: (bubbles) => bubbles.map(() => 9_000),
        wait: (ms) => {
          seen.push(`wait ${String(ms)}`);
          return Promise.resolve();
        },
        show: ({ platformConversationId }) => {
          seen.push(platformConversationId);
          return Promise.reject(new Error('no answer'));
        },
      },
    });
    const { conversationId } = await ingest('c-mark');
    const draftId = await respond(conversationId);
    await conversations.approveDraft({ ...command(conversationId), draftId, bubbles: ['Un', 'Deux'] });
    await conversations.jobs.send({ creatorId, conversationId, draftId, correlationId: 'test' }, NO_LOG, 1);
    expect(sender.sent.map((bubble) => bubble.text)).toEqual(['Un', 'Deux']);
    expect(seen).toEqual([
      'c-mark',
      'wait 3000',
      'c-mark',
      'wait 4000',
      'c-mark',
      'wait 4000',
      'c-mark',
      'wait 1000',
    ]);
  });

  it('waits the time she takes to type each next bubble, and stops when he writes meanwhile (Charles 16/11)', async () => {
    const waits: number[] = [];
    let onWait: () => Promise<void> = () => Promise.resolve();
    conversations = createConversationsModule({
      db: test.app.db,
      adminDb: test.service.db,
      fans: createFansModule({ db: test.app.db, adminDb: test.service.db }),
      sender,
      requireRole: () => () => Promise.resolve(),
      recentLogin: () => Promise.resolve(),
      voice: { voicePrompt: 'voice@test', voiceModel: 'model-test' },
      guard: PASS_GUARD,
      clock,
      typing: {
        delaysMs: (bubbles) => bubbles.map((_, index) => (index + 1) * 1_000),
        wait: async (ms) => {
          waits.push(ms);
          await onWait();
        },
      },
    });
    const { conversationId } = await ingest('c-typing');
    const draftId = await respond(conversationId);
    await conversations.approveDraft({
      ...command(conversationId),
      draftId,
      bubbles: ['Coucou', 'Ça va ?', 'Moi oui'],
    });
    // He writes while she types the second bubble: it never leaves.
    onWait = async () => {
      clock.advance(5);
      await ingest('c-typing', fanMessage('c-typing', 'T’es là ?'));
    };

    await conversations.jobs.send({ creatorId, conversationId, draftId, correlationId: 'test' }, NO_LOG, 1);

    expect(waits).toEqual([2_000]);
    expect(sender.sent.map((bubble) => bubble.text)).toEqual(['Coucou']);
    expect((await events(conversationId)).slice(-2)).toEqual(['message_received', 'draft_expired']);
  });

  /** A message written on the creator's side by someone else than the agent: a chatter, her, an automation. */
  function teamMessage(conversation: string, text = 'coucou toi'): ExternalMessage {
    return { ...fanMessage(conversation, text), direction: 'outbound', author: 'human' };
  }

  it('answers nothing over a reply written on the platform while he waited (ADR 0110 § 2)', async () => {
    const { conversationId } = await ingest('c-answered');
    const draftId = await respond(conversationId);
    clock.advance(5);
    await ingest('c-answered', teamMessage('c-answered'));

    expect((await events(conversationId)).slice(-2)).toEqual(['draft_expired', 'message_received']);
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'idle' });
    await expect(
      conversations.approveDraft({ ...command(conversationId), draftId, bubbles: ['Coucou'] }),
    ).rejects.toThrow();
    // His next message is answered again, as always.
    clock.advance(5);
    await ingest('c-answered');
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'pending' });
  });

  it('never takes an older message of hers, read after his, for an answer (recette REV-04)', async () => {
    const before = new Date(clock.now().getTime() - 86_400_000).toISOString();
    const { conversationId } = await ingest('c-late-history');
    clock.advance(5);
    await ingest('c-late-history', { ...teamMessage('c-late-history'), createdAt: before });
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'pending' });
  });

  it('drops the pending answer when the platform answered before the debounce ended (ADR 0110 § 2)', async () => {
    const { conversationId } = await ingest('c-auto-reply');
    clock.advance(5);
    await ingest('c-auto-reply', teamMessage('c-auto-reply'));
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'idle' });

    await conversations.jobs.respond({ creatorId, conversationId, correlationId: 'test' }, NO_LOG);
    const drafts = await test.admin.db
      .select()
      .from(schema.drafts)
      .where(eq(schema.drafts.conversationId, conversationId));
    expect(drafts).toEqual([]);
  });

  it('still answers a fan whose words carry a safety sign, even answered on the platform (ADR 0110 § 2)', async () => {
    const { conversationId } = await ingest(
      'c-answered-sign',
      fanMessage('c-answered-sign', "j'ai 15 ans tu sais"),
    );
    clock.advance(5);
    await ingest('c-answered-sign', teamMessage('c-answered-sign'));
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'pending' });
  });

  it('keeps what an automation wrote, and a reply to a story, on the message (ADR 0110)', async () => {
    const { conversationId } = await ingest('c-origin', {
      ...fanMessage('c-origin', 'Salut, ton profil'),
      origin: 'hook',
    });
    clock.advance(5);
    await ingest('c-origin', { ...teamMessage('c-origin', 'Bienvenue'), origin: 'welcome' });
    clock.advance(5);
    await ingest('c-origin', fanMessage('c-origin', 'et toi ?'));
    const rows = await test.admin.db
      .select({ text: schema.messages.text, origin: schema.messages.origin })
      .from(schema.messages)
      .where(eq(schema.messages.conversationId, conversationId))
      .orderBy(schema.messages.platformCreatedAt);
    expect(rows).toEqual([
      { text: 'Salut, ton profil', origin: 'hook' },
      { text: 'Bienvenue', origin: 'welcome' },
      { text: 'et toi ?', origin: null },
    ]);
  });

  it('goes to error after the last failed attempt, and a human release brings it back', async () => {
    const { conversationId } = await ingest('c-error');
    const draftId = await respond(conversationId);
    await conversations.approveDraft({ ...command(conversationId), draftId, bubbles: ['Coucou'] });
    sender.failures = MAX_SEND_ATTEMPTS;
    const payload = { creatorId, conversationId, draftId, correlationId: 'test' };
    for (let attempt = 1; attempt < MAX_SEND_ATTEMPTS; attempt += 1) {
      await expect(conversations.jobs.send(payload, NO_LOG, attempt)).rejects.toThrow();
    }
    await conversations.jobs.send(payload, NO_LOG, MAX_SEND_ATTEMPTS);
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'error' });
    // His message never got its answer: given back, Lyah answers it again (recette L02-15).
    await conversations.release(command(conversationId));
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'pending' });
    // Only the last failure reaches the outbox, and both alerts' events name the conversation (ADR 0020).
    const published = await outboxOf(conversationId);
    const failures = published.filter((event) => event.type === 'send_failed');
    expect(failures).toHaveLength(1);
    expect(failures[0]?.payload).toMatchObject({ attempt: MAX_SEND_ATTEMPTS, isFinal: true });
    expect(published.map((event) => event.type)).toContain('takeover_ended');
  });

  it('holds a conversation Reveal no longer lets read for a human, drafts dropped, once (L09-07)', async () => {
    const { conversationId } = await ingest('c-unreadable');
    await respond(conversationId);
    const unreadable = {
      creatorId,
      platformAccountId,
      platformConversationId: 'c-unreadable',
      platformFanId: 'fan-c-unreadable',
      // His name did not read: the fan already known keeps his (Sécurité 06/12).
      fanDisplayName: null,
      correlationId: 'test',
    };
    await conversations.handOffUnreadable(unreadable);
    await conversations.handOffUnreadable(unreadable);
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'human' });
    const kinds = await events(conversationId);
    expect(kinds.filter((kind) => kind === 'handoff_requested')).toHaveLength(1);
    expect(kinds).toContain('draft_expired');
    // A fan never read before: his conversation is made, held all the same.
    await conversations.handOffUnreadable({
      ...unreadable,
      platformConversationId: 'c-new',
      platformFanId: 'fan-new',
    });
    const [made] = await test.admin.db
      .select()
      .from(schema.conversations)
      .where(eq(schema.conversations.platformConversationId, 'c-new'));
    expect(made).toMatchObject({ state: 'human' });
    const names = await test.admin.db
      .select({ platformFanId: schema.fans.platformFanId, displayName: schema.fans.displayName })
      .from(schema.fans)
      .where(inArray(schema.fans.platformFanId, ['fan-c-unreadable', 'fan-new']));
    expect(names.sort((a, b) => a.platformFanId.localeCompare(b.platformFanId))).toEqual([
      { platformFanId: 'fan-c-unreadable', displayName: 'Julien' },
      { platformFanId: 'fan-new', displayName: 'fan-new' },
    ]);
  });

  it('lets a human take a conversation a human already holds, as after a handoff', async () => {
    const { conversationId } = await ingest('c-handed');
    await conversations.takeover({ ...command(conversationId), reason: 'Je prends' });
    await conversations.takeover({ ...command(conversationId), reason: 'Je reprends' });
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'human' });
    const published = await outboxOf(conversationId);
    expect(published.filter((event) => event.type === 'takeover_started')).toHaveLength(2);
  });

  it('« Annuler » right after a cut gives the waiting fan back to the agent, who answers him again (L08-C04)', async () => {
    const { conversationId } = await ingest('c-undo');
    const thrown = await respond(conversationId);
    await conversations.takeover(command(conversationId));
    clock.advance(5);
    await conversations.release(command(conversationId));
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'pending' });
    const [ended] = (await outboxOf(conversationId)).filter((event) => event.type === 'takeover_ended');
    expect(ended?.payload).toMatchObject({ leavesFanWaiting: true });
    expect((await jobs('conversation.respond')).some((job) => job.key?.endsWith(conversationId))).toBe(true);
    // Her turn writes the answer the cut threw away, and the rebuild agrees with the row.
    const again = await respond(conversationId);
    expect(again).not.toBe(thrown);
    expect(await conversationRow(conversationId)).toMatchObject({ state: 'awaiting_approval' });
    expect(await conversations.rebuildProjection(creatorId, conversationId)).toMatchObject({
      state: 'awaiting_approval',
    });
  });

  it('rebuilds the projection from a journal of 20 varied events', async () => {
    const { conversationId } = await ingest('c-rebuild');
    clock.advance(1);
    await ingest('c-rebuild');
    let draftId = await respond(conversationId);
    await conversations.rejectDraft({ ...command(conversationId), draftId, reason: 'Non' });
    await conversations.release(command(conversationId));
    clock.advance(1);
    await ingest('c-rebuild');
    draftId = await respond(conversationId);
    await conversations.approveDraft({ ...command(conversationId), draftId, bubbles: ['Un', 'Deux'] });
    await conversations.jobs.send({ creatorId, conversationId, draftId, correlationId: 'test' }, NO_LOG, 1);
    // Automatique opens only with an active persona version, proved by her drafts (recette 28/10, G4).
    const personaVersionId = newId(PersonaVersionIdSchema);
    await test.admin.db.insert(schema.personaVersions).values({
      id: personaVersionId,
      creatorId,
      version: 'rebuild',
      sourcePath: 'personas/example.yaml',
      content: {},
      contentHash: 'rebuild',
      isActive: true,
      activatedAt: new Date(),
    });
    // Automatique opens behind its lock (ADR 0019): 100 drafts sent as is and a passed blind test.
    await test.admin.db.insert(schema.drafts).values(
      Array.from({ length: 100 }, (_, i) => ({
        id: newId(DraftIdSchema),
        creatorId,
        conversationId,
        status: 'sent',
        promptHashes: { voicePrompt: 'voice@test', voiceModel: 'model-test' },
        personaVersionId,
        decidedAt: new Date(T0.getTime() - (i + 1) * 1_000),
        idempotencyKey: `rebuild:${String(i)}`,
      })),
    );
    await conversations.recordBlindTest({ creatorId, userId: USER, rate: 90, correlationId: 'test' });
    await conversations.setMode({ ...command(conversationId), mode: 'auto' });
    clock.advance(1);
    await ingest('c-rebuild');
    await conversations.takeover({ ...command(conversationId), reason: 'Je prends' });
    clock.advance(1);
    await ingest('c-rebuild');
    await conversations.release(command(conversationId));
    clock.advance(1);
    await ingest('c-rebuild');
    clock.advance(1);
    await ingest('c-rebuild');
    await respond(conversationId);

    const journal = await events(conversationId);
    expect(journal.length).toBeGreaterThanOrEqual(20);
    const projected = await conversationRow(conversationId);

    await test.admin.db.execute(sql`
      update conversations set state = 'error', mode = 'copilot', unread_count = 99,
        last_inbound_at = null, last_outbound_at = null
      where id = ${conversationId}`);
    const rebuilt = await conversations.rebuildProjection(creatorId, conversationId);

    const keys = [
      'state',
      'mode',
      'lastInboundAt',
      'lastOutboundAt',
      'unreadCount',
      'routedToUserId',
      'desireScore',
      'desireBand',
      'desireAt',
      'fanAvailability',
      'careSince',
      'careHelpAt',
      'careClosedAt',
    ] as const;
    const pick = (row: typeof projected) => Object.fromEntries(keys.map((key) => [key, row[key]]));
    expect(rebuilt).toEqual(pick(projected));
    expect(pick(await conversationRow(conversationId))).toEqual(pick(projected));
    expect(projected).toMatchObject({ state: 'awaiting_approval', mode: 'auto' });
  });

  async function killSwitch(scope: 'global' | 'creator', active: boolean) {
    await test.admin.db.insert(schema.killSwitches).values({
      id: randomUUID(),
      scope,
      scopeId: scope === 'global' ? null : creatorId,
      creatorId: scope === 'global' ? null : creatorId,
      active,
      reason: 'test',
      setBy: 'system',
    });
  }

  it('refuses an approval for an archived creator, whatever the switches say (ADR 0071)', async () => {
    const { conversationId } = await ingest('c-archived-approve');
    const draftId = await respond(conversationId);
    await test.admin.db
      .update(schema.creators)
      .set({ archivedAt: new Date() })
      .where(eq(schema.creators.id, creatorId));
    try {
      await expect(
        conversations.approveDraft({ ...command(conversationId), draftId, bubbles: ['Coucou'] }),
      ).rejects.toMatchObject({ code: 'creator_archived_conflict' });
      const [draft] = await test.admin.db.select().from(schema.drafts).where(eq(schema.drafts.id, draftId));
      expect(draft?.status).toBe('pending');
    } finally {
      await test.admin.db
        .update(schema.creators)
        .set({ archivedAt: null })
        .where(eq(schema.creators.id, creatorId));
    }
  });

  it('refuses an approval while a kill switch is on, and leaves the draft pending', async () => {
    const { conversationId } = await ingest('c-kill-approve');
    const draftId = await respond(conversationId);
    const queued = (await jobs('conversation.send')).length;
    await killSwitch('global', true);
    try {
      await expect(
        conversations.approveDraft({ ...command(conversationId), draftId, bubbles: ['Coucou'] }),
      ).rejects.toMatchObject({ code: 'kill_switch_conflict' });
      const [draft] = await test.admin.db.select().from(schema.drafts).where(eq(schema.drafts.id, draftId));
      expect(draft?.status).toBe('pending');
      expect(await jobs('conversation.send')).toHaveLength(queued);
    } finally {
      await test.admin.db.delete(schema.killSwitches);
    }
  });

  it('sends nothing once a kill switch is on, even for a draft approved before it, nor after it is lifted', async () => {
    const { conversationId } = await ingest('c-kill-send');
    const draftId = await respond(conversationId);
    await conversations.approveDraft({ ...command(conversationId), draftId, bubbles: ['Un', 'Deux'] });
    await killSwitch('creator', true);
    const payload = { creatorId, conversationId, draftId, correlationId: 'test' };
    try {
      await conversations.jobs.send(payload, NO_LOG, 1);
      expect(sender.sent.filter((send) => send.key.startsWith(draftId))).toEqual([]);
      expect((await events(conversationId)).at(-1)).toBe('draft_expired');
      // The fan is still unanswered: the conversation waits, so the resume drafts his answer (recette MOT-03).
      expect(await conversationRow(conversationId)).toMatchObject({ state: 'pending' });

      await killSwitch('creator', false);
      await conversations.jobs.send(payload, NO_LOG, 2);
      expect(sender.sent.filter((send) => send.key.startsWith(draftId))).toEqual([]);
    } finally {
      await test.admin.db.delete(schema.killSwitches);
    }
  });

  it('does not answer while a kill switch is on', async () => {
    const { conversationId } = await ingest('c-kill');
    await test.admin.db.insert(schema.killSwitches).values({
      id: randomUUID(),
      scope: 'creator',
      scopeId: creatorId,
      creatorId,
      active: true,
      reason: 'test',
      setBy: 'system',
    });
    try {
      await conversations.jobs.respond({ creatorId, conversationId, correlationId: 'test' }, NO_LOG);
      expect(await events(conversationId)).toEqual(['message_received']);
    } finally {
      await test.admin.db.delete(schema.killSwitches);
    }
  });
});
