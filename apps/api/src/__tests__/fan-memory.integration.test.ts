import {
  CreatorIdSchema,
  FanIdSchema,
  MessageIdSchema,
  newId,
  PlatformAccountIdSchema,
  UserIdSchema,
  WITHHELD_MEMORY_SUMMARY,
  type ConversationId,
  type CreatorId,
  type FanId,
  type FanMemoryWrite,
  type PlatformAccountId,
} from '@impera/contracts';
import { eq, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createJobQueue, type JobQueue } from '../jobs';
import {
  createConversationsModule,
  type ConversationsModule,
  type MemoryWriter,
} from '../modules/conversations';
import { createFansModule, type FansModule } from '../modules/fans';

const PASS_GUARD = {
  forCreator: () => Promise.resolve({ check: () => ({ isBlocked: false, codes: [] }) }),
};
const NO_LOG = { info: () => undefined, warn: () => undefined };
const HOUR = 3_600_000;
const CHATTER = newId(UserIdSchema);

type WriteInput = Parameters<MemoryWriter['write']>[0];
type WriteResult = Awaited<ReturnType<MemoryWriter['write']>>;

/** The brain's memory, scripted: what it was given, and what it answers. */
class ScriptedWriter implements MemoryWriter {
  readonly inputs: WriteInput[] = [];
  next: WriteResult = { ok: false, reason: 'failed', outcomes: [] };

  write(input: WriteInput): Promise<WriteResult> {
    this.inputs.push(input);
    return Promise.resolve(this.next);
  }
}

const memory = (over: Partial<FanMemoryWrite> = {}): WriteResult => ({
  ok: true,
  write: {
    summary: 'Soirée tranquille.',
    tone: 'doux',
    keywords: ['soirée'],
    threads: [],
    closed: [],
    ...over,
  },
  promptHash: 'prompt-hash',
  withheld: 0,
});

/** ADR 0198: her memory of each fan, an evening at a time. Invented fans and messages (ADR 0010). */
describe('fans.refresh_summary, her memory of an evening', () => {
  let test: TestDb;
  let queue: JobQueue;
  let creatorId: CreatorId;
  let platformAccountId: PlatformAccountId;
  let fans: FansModule;
  let conversations: ConversationsModule;
  /** The same module with her memory off, as on every instance until Charles's word. */
  let off: ConversationsModule;
  const writer = new ScriptedWriter();
  let counter = 0;

  async function write(
    conversation: string,
    text: string,
    direction: 'inbound' | 'outbound' = 'inbound',
    module: ConversationsModule = conversations,
  ): Promise<ConversationId> {
    counter += 1;
    const { conversationId } = await module.ingestMessage({
      creatorId,
      platformAccountId,
      platformConversationId: conversation,
      platformFanId: `fan-${conversation}`,
      fanDisplayName: 'Fan inventé',
      message: {
        ref: { platform: 'reveal', id: `m-${String(counter)}` },
        conversationRef: { platform: 'reveal', id: conversation },
        direction,
        ...(direction === 'outbound' && { author: 'human' as const }),
        text,
        media: [],
        priceMinor: null,
        currency: null,
        isPaid: false,
        createdAt: new Date(Date.now() + counter).toISOString(),
      },
      correlationId: 'test',
    });
    return conversationId;
  }

  async function jobsOf(conversationId: ConversationId) {
    const result = await test.admin.db.execute(
      sql`select j.run_at as "runAt" from graphile_worker._private_jobs j
          join graphile_worker._private_tasks t on t.id = j.task_id
          where t.identifier = 'fans.refresh_summary' and j.payload->>'conversationId' = ${conversationId}`,
    );
    return result.rows.map((row) => z.object({ runAt: z.coerce.date() }).parse(row));
  }

  async function fanOf(conversationId: ConversationId): Promise<FanId> {
    const [row] = await test.admin.db
      .select({ fanId: schema.conversations.fanId })
      .from(schema.conversations)
      .where(eq(schema.conversations.id, conversationId));
    if (row === undefined) throw new Error('no conversation');
    return FanIdSchema.parse(row.fanId);
  }

  const run = async (conversationId: ConversationId, module: ConversationsModule = conversations) =>
    module.jobs.writeMemory(
      { creatorId, conversationId, fanId: await fanOf(conversationId), correlationId: 'test' },
      NO_LOG,
    );

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    queue = await createJobQueue(test.admin.pool);
    creatorId = newId(CreatorIdSchema);
    platformAccountId = newId(PlatformAccountIdSchema);
    await test.admin.db.insert(schema.creators).values({
      id: creatorId,
      nameKey: creatorId,
      displayName: 'Créatrice inventée',
      timezone: 'Europe/Paris',
    });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: platformAccountId, creatorId, platform: 'reveal', handle: 'fan-memory' });
    fans = createFansModule({ db: test.app.db, adminDb: test.service.db });
    const deps = {
      db: test.app.db,
      adminDb: test.service.db,
      fans,
      sender: {
        sendText: () => Promise.reject(new Error('not used')),
        sendMedia: () => Promise.reject(new Error('not used')),
        sendStep: () => Promise.reject(new Error('not used')),
        verifySent: () => Promise.resolve({ status: 'not_found' }),
      },
      requireRole: () => () => Promise.resolve(),
      recentLogin: () => Promise.resolve(),
      voice: { voicePrompt: 'voice@test', voiceModel: 'model-test' },
      guard: PASS_GUARD,
      memoryWriter: writer,
    } satisfies Parameters<typeof createConversationsModule>[0];
    conversations = createConversationsModule({ ...deps, fanMemory: true });
    off = createConversationsModule(deps);
  });

  afterAll(async () => {
    await queue.close();
    await test.close();
  });

  it('puts her memory off until the conversation has been quiet, once per conversation, and never when off', async () => {
    const before = Date.now();
    await write('c-quiet', 'Salut');
    const id = await write('c-quiet', 'Ça va ?');
    const [job, ...others] = await jobsOf(id);
    expect(others).toEqual([]);
    expect(job?.runAt.getTime()).toBeGreaterThan(before + 5 * HOUR);

    const quiet = await write('c-off', 'Salut', 'inbound', off);
    expect(await jobsOf(quiet)).toEqual([]);
    const calls = writer.inputs.length;
    await run(quiet, off);
    expect(writer.inputs).toHaveLength(calls);
  });

  it('writes nothing of a too short evening, and keeps it for the next', async () => {
    const id = await write('c-short', 'Coucou');
    await write('c-short', 'Tu fais quoi ?');
    const calls = writer.inputs.length;
    await run(id);
    expect(writer.inputs).toHaveLength(calls);
    expect(await fans.memoryLines(creatorId, await fanOf(id), new Date())).toEqual([]);
  });

  it('keeps the memory and its threads, gives them to her, and does not write the same evening twice', async () => {
    const id = await write('c-evening', 'Bonsoir');
    await write('c-evening', 'Coucou toi', 'outbound');
    await write('c-evening', 'J’ai un entretien jeudi, je stresse');
    await write('c-evening', 'Tu me raconteras, promis ?', 'outbound');
    await write('c-evening', 'Promis');
    await write('c-evening', 'Bonne nuit');
    const fanId = await fanOf(id);
    writer.next = memory({
      threads: [
        { kind: 'his_life', text: 'Son entretien', message: 3, dueOn: null },
        { kind: 'her_promise', text: 'Lui demander comment ça s’est passé', message: 4, dueOn: null },
        // Hers, written as his: left out by code.
        { kind: 'his_life', text: 'Ce qu’elle a dit', message: 2, dueOn: null },
      ],
    });

    await run(id);

    const input = writer.inputs.at(-1);
    expect(input?.messages.map((message) => [message.number, message.from])).toEqual([
      [1, 'fan'],
      [2, 'creator'],
      [3, 'fan'],
      [4, 'creator'],
      [5, 'fan'],
      [6, 'fan'],
    ]);
    expect(input?.openThreads).toEqual([]);
    const lines = await fans.memoryLines(creatorId, fanId, new Date());
    expect(lines).toHaveLength(3);
    expect(lines).toEqual(
      expect.arrayContaining([
        'À reprendre : Son entretien',
        'Tu lui as dit : Lui demander comment ça s’est passé',
        'Souvenir, ce jour : Soirée tranquille. (ton : doux)',
      ]),
    );

    // Replayed without a new message: nothing of his to remember, the brain is not called.
    const calls = writer.inputs.length;
    await run(id);
    expect(writer.inputs).toHaveLength(calls);
  });

  it('reads only the next evening, with her memory and his threads, and closes the thread it takes up', async () => {
    const id = await write('c-next', 'Salut');
    for (const text of ['Entretien jeudi', 'Je flippe', 'Bref', 'Toi ça va ?', 'Bisous'])
      await write('c-next', text);
    const fanId = await fanOf(id);
    writer.next = memory({ threads: [{ kind: 'his_life', text: 'Son entretien', message: 2, dueOn: null }] });
    await run(id);

    for (const text of ['Je l’ai eu !', 'Le poste', 'Trop content', 'On fête ça ?', 'Hihi', 'Bonne nuit'])
      await write('c-next', text);
    writer.next = memory({ summary: 'Il a eu le poste.', closed: [1] });
    await run(id);

    const input = writer.inputs.at(-1);
    expect(input?.messages.map((message) => message.text)).toEqual([
      'Je l’ai eu !',
      'Le poste',
      'Trop content',
      'On fête ça ?',
      'Hihi',
      'Bonne nuit',
    ]);
    expect(input?.earlier).toEqual(['Souvenir, ce jour : Soirée tranquille. (ton : doux)']);
    expect(input?.openThreads).toEqual([{ number: 1, text: 'À reprendre : Son entretien' }]);
    expect(await fans.memoryLines(creatorId, fanId, new Date())).toEqual([
      'Souvenir, ce jour : Soirée tranquille. (ton : doux)',
      'Souvenir, ce jour : Il a eu le poste. (ton : doux)',
    ]);
  });

  it('never closes a thread of another fan, whatever the memory names', async () => {
    const his = await write('c-his', 'Salut');
    for (const text of ['Mon chat est malade', 'Véto demain', 'Bref', 'Toi ?', 'Bisous'])
      await write('c-his', text);
    writer.next = memory({
      threads: [{ kind: 'his_life', text: 'Son chat malade', message: 2, dueOn: null }],
    });
    await run(his);
    const [thread] = await test.admin.db
      .select({ id: schema.fanThreads.id })
      .from(schema.fanThreads)
      .where(eq(schema.fanThreads.fanId, await fanOf(his)));
    if (thread === undefined) throw new Error('no thread');

    const other = await write('c-other', 'Salut');
    const kept = await fans.keepMemory(
      creatorId,
      await fanOf(other),
      { summary: 'Autre.', tone: '', keywords: [], threads: [], closed: [1] },
      {
        conversationId: other,
        sources: [{ number: 1, messageId: await lastMessage(other), from: 'fan', at: new Date() }],
        openThreadIds: [thread.id],
        promptHash: 'h',
      },
      new Date(),
    );
    expect(kept.kept).toBe(true);
    expect(await fans.memoryLines(creatorId, await fanOf(his), new Date())).toContain(
      'À reprendre : Son chat malade',
    );
  });

  it('keeps no memory of a conversation barred (a doubt on his age)', async () => {
    const id = await write('c-barred', 'Salut');
    for (const text of ['Un', 'Deux', 'Trois', 'Quatre', 'Cinq']) await write('c-barred', text);
    await test.admin.db
      .update(schema.fans)
      .set({ flags: { ageDisputed: { since: new Date().toISOString(), by: 'policy' } } })
      .where(eq(schema.fans.id, await fanOf(id)));
    const calls = writer.inputs.length;
    writer.next = memory();
    await run(id);
    expect(writer.inputs).toHaveLength(calls);
  });

  it('gives her none of his memories while his age is in doubt, even weak, nor once he is reported a minor', async () => {
    const since = new Date().toISOString();
    for (const flags of [
      { ageDisputed: { since, by: 'policy' as const, weak: true as const } },
      { minorReport: { decidedAt: since, decidedBy: CHATTER } },
    ]) {
      const conversation = `c-doubt-${String(counter)}`;
      const id = await write(conversation, 'Salut');
      for (const text of ['Un', 'Deux', 'Trois', 'Quatre', 'Cinq']) await write(conversation, text);
      writer.next = memory({ threads: [{ kind: 'his_life', text: 'Son voyage', message: 2, dueOn: null }] });
      await run(id);
      const fanId = await fanOf(id);
      expect(await fans.memoryLines(creatorId, fanId, new Date())).toHaveLength(2);

      await test.admin.db.update(schema.fans).set({ flags }).where(eq(schema.fans.id, fanId));

      expect(await fans.memoryLines(creatorId, fanId, new Date())).toEqual([]);
    }
  });

  it('marks an evening read when nothing of it could be kept, never gives it to her, and does not pay it again', async () => {
    const id = await write('c-withheld', 'Salut');
    for (const text of ['Un', 'Deux', 'Trois', 'Quatre', 'Cinq']) await write('c-withheld', text);
    writer.next = memory({ summary: WITHHELD_MEMORY_SUMMARY });
    await run(id);
    expect(await fans.memoryLines(creatorId, await fanOf(id), new Date())).toEqual([]);

    const calls = writer.inputs.length;
    await run(id);
    expect(writer.inputs).toHaveLength(calls);
  });

  it('fails a cut memory so the queue tries again, never loses it, and reads the same evening on the next try', async () => {
    const id = await write('c-cut', 'Salut');
    for (const text of ['Un', 'Deux', 'Trois', 'Quatre', 'Cinq']) await write('c-cut', text);
    const warned: unknown[] = [];
    const logger = { info: () => undefined, warn: (fields: unknown) => warned.push(fields) };
    const payload = { creatorId, conversationId: id, fanId: await fanOf(id), correlationId: 'test' };
    writer.next = { ok: false, reason: 'failed', outcomes: ['invalid_output', 'timeout'] };

    await expect(conversations.jobs.writeMemory(payload, logger)).rejects.toThrow('invalid_output, timeout');
    expect(warned).toEqual([{ reason: 'failed', outcomes: ['invalid_output', 'timeout'] }]);
    expect(await fans.memoryLines(creatorId, payload.fanId, new Date())).toEqual([]);

    writer.next = memory();
    await conversations.jobs.writeMemory(payload, NO_LOG);
    expect(writer.inputs.at(-1)?.messages).toHaveLength(6);
    expect(await fans.memoryLines(creatorId, payload.fanId, new Date())).toHaveLength(1);
  });

  it('waits for the next evening at the budget’s alert, without failing', async () => {
    const id = await write('c-budget', 'Salut');
    for (const text of ['Un', 'Deux', 'Trois', 'Quatre', 'Cinq']) await write('c-budget', text);
    writer.next = { ok: false, reason: 'budget', outcomes: [] };
    await run(id);
    expect(await fans.memoryLines(creatorId, await fanOf(id), new Date())).toEqual([]);
  });

  it('drops her memories of a fan with his facts, a year after he was last seen', async () => {
    const id = await write('c-old', 'Salut');
    for (const text of ['Un', 'Deux', 'Trois', 'Quatre', 'Cinq']) await write('c-old', text);
    writer.next = memory({ threads: [{ kind: 'his_life', text: 'Son voyage', message: 2, dueOn: null }] });
    await run(id);
    const fanId = await fanOf(id);
    expect(await fans.memoryLines(creatorId, fanId, new Date())).toHaveLength(2);

    await test.admin.db
      .update(schema.fans)
      .set({ lastSeenAt: new Date('2024-01-01T00:00:00Z') })
      .where(eq(schema.fans.id, fanId));
    await fans.jobs.purgeFacts();

    expect(await fans.memoryLines(creatorId, fanId, new Date())).toEqual([]);
  });

  async function lastMessage(conversationId: ConversationId) {
    const [row] = await test.admin.db
      .select({ id: schema.messages.id })
      .from(schema.messages)
      .where(eq(schema.messages.conversationId, conversationId))
      .orderBy(sql`${schema.messages.createdAt} desc`)
      .limit(1);
    if (row === undefined) throw new Error('no message');
    return MessageIdSchema.parse(row.id);
  }
});
