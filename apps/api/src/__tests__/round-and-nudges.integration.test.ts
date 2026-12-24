import {
  JOB_PAYLOADS,
  CreatorIdSchema,
  DraftIdSchema,
  newId,
  PlatformAccountIdSchema,
  SalesLineIdSchema,
  UserIdSchema,
  type ConversationId,
  type CreatorId,
  type FanFlags,
  type JobPayload,
  type NudgeSetting,
  type NudgeVerdict,
  type OutreachSetting,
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
  type NudgeJudge,
  type OutboundSender,
} from '../modules/conversations';
import { createFansModule } from '../modules/fans';

/** A Tuesday, 15 h in Paris. */
const T0 = new Date('2026-11-10T14:00:00.000Z');
const HOUR = 3_600_000;
const NO_LOG = { info: () => undefined, warn: () => undefined };
const USER = UserIdSchema.parse('0199f2a0-0000-7000-8000-000000000002');

type ComposeInput = Parameters<DraftComposer['compose']>[0];
type ComposeResult = Awaited<ReturnType<DraftComposer['compose']>>;
type JudgeInput = Parameters<NudgeJudge['judge']>[0];
type JudgeResult = Awaited<ReturnType<NudgeJudge['judge']>>;

/** Invented values, none of them the agency's. */
const WAITING: OutreachSetting = { waitingRound: { maxWaitDays: 6, maxPerRound: 10 }, nudges: null };
const NUDGES: NudgeSetting = {
  enabled: true,
  quietHours: { whale: 7, very_good: 7, good: 7, payer: 7, new: 7 },
  maxPerDay: 1,
  secondAfterHours: null,
  unansweredWaitHours: 30,
  unansweredBeforeSpacing: 2,
  spacedDays: [4, 9],
  afterMassMessageHours: 5,
  maxPerDayAllFans: 20,
  maxAwaiting: 20,
  validHours: 3,
};
const nudging = (change: Partial<NudgeSetting> = {}): OutreachSetting => ({
  ...WAITING,
  nudges: { ...NUDGES, ...change },
});
const WRITE: NudgeVerdict = {
  decision: 'write',
  reason: 'Son entretien était hier',
  kind: 'his_life',
  angle: 'Lui demander comment s’est passé son entretien',
  waitUntil: null,
};

class TestClock implements Clock {
  current = T0;
  now(): Date {
    return this.current;
  }
  advance(hours: number): void {
    this.current = new Date(this.current.getTime() + hours * HOUR);
  }
}

const sender = (clock: Clock): OutboundSender => ({
  sendText: (_conversation, _text, key): Promise<SendResult> =>
    Promise.resolve({
      messageRef: { platform: 'reveal', id: `out-${key}` },
      sentAt: clock.now().toISOString(),
    }),
  sendMedia: () => Promise.reject(new Error('not used')),
  sendStep: () => Promise.reject(new Error('not used')),
  verifySent: () => Promise.resolve({ status: 'not_found' }),
});

/** ADR 0208: the round that forgets no fan, then the nudges Lyah judges; the engine and the judge are scripted. */
describe('conversation.round and conversation.nudge', () => {
  let test: TestDb;
  let queue: JobQueue;
  let clock: TestClock;
  let conversations: ConversationsModule;
  let creatorId: CreatorId;
  let platformAccountId: PlatformAccountId;
  let composed: ComposeInput[];
  let draft: ComposeResult;
  let judged: JudgeInput[];
  let verdict: JudgeResult;
  let room: boolean;
  let followUpHours: readonly number[];
  let counter = 0;

  async function set(outreach: OutreachSetting): Promise<void> {
    await test.admin.db
      .update(schema.creators)
      .set({ settings: { outreach } })
      .where(eq(schema.creators.id, creatorId));
  }

  /** A message on the platform, `hoursAgo` before the clock, read by the poll now. */
  async function message(
    fan: string,
    text: string,
    {
      hoursAgo = 0,
      hers = false,
      catchUp = false,
    }: { hoursAgo?: number; hers?: boolean; catchUp?: boolean } = {},
  ): Promise<ConversationId> {
    counter += 1;
    const id = `c-${fan}-${creatorId}`;
    const { conversationId } = await conversations.ingestMessage({
      creatorId,
      platformAccountId,
      platformConversationId: id,
      platformFanId: `fan-${fan}`,
      fanDisplayName: 'Théo',
      message: {
        ref: { platform: 'reveal', id: `rn-${String(counter)}` },
        conversationRef: { platform: 'reveal', id },
        direction: hers ? 'outbound' : 'inbound',
        text,
        media: [],
        priceMinor: null,
        currency: null,
        isPaid: false,
        createdAt: new Date(clock.now().getTime() - hoursAgo * HOUR).toISOString(),
      },
      correlationId: 'test',
      ...(catchUp && { catchUp }),
    });
    return conversationId;
  }

  /** He wrote during a stop: his conversation is pending and no job answers him. */
  async function forgotten(fan: string, hoursAgo = 8): Promise<ConversationId> {
    return message(fan, `Coucou de ${fan}`, { hoursAgo, catchUp: true });
  }

  /** They spoke, a person of the team had the last word, his card is read: at rest. */
  async function atRest(fan: string, hoursAgo = 8): Promise<ConversationId> {
    const id = await message(fan, `Coucou de ${fan}`, { hoursAgo, catchUp: true });
    await message(fan, `Bonne soirée ${fan}`, { hoursAgo: hoursAgo - 0.1, hers: true });
    await cardRead(id);
    return id;
  }

  async function cardRead(id: ConversationId): Promise<void> {
    await test.admin.db
      .update(schema.conversations)
      .set({ cardReadThrough: new Date('2030-01-01T00:00:00Z') })
      .where(eq(schema.conversations.id, id));
  }

  async function paid(fan: string, gross: number): Promise<void> {
    counter += 1;
    await test.admin.db.insert(schema.platformSales).values({
      id: newId(SalesLineIdSchema),
      creatorId,
      platformAccountId,
      platform: 'reveal',
      platformSaleId: `sale-${String(counter)}`,
      event: 'sale',
      saleType: 'ppv',
      status: 'paid',
      occurredAt: new Date(T0.getTime() - 48 * HOUR),
      platformModelId: 'model_test_01',
      platformChatterId: null,
      platformFanId: `fan-${fan}`,
      currency: 'EUR',
      grossInclVatMinor: gross,
      grossExclVatMinor: gross,
      netMinor: gross,
      agencyMinor: 0,
      creatorMinor: gross,
      position: String(counter).padStart(6, '0'),
      inputsHash: `hash-${String(counter)}`,
    });
  }

  async function flag(id: ConversationId, flags: FanFlags): Promise<void> {
    await test.admin.db.execute(
      sql`update fans set flags = ${JSON.stringify(flags)}::jsonb
           where id = (select fan_id from conversations where id = ${id}::uuid)`,
    );
  }

  /** Her jobs of that name, soonest first. */
  async function jobs(
    task: 'conversation.respond' | 'conversation.nudge' | 'conversation.follow_up' | 'fans.read_card',
  ) {
    const result = await test.admin.db.execute(
      sql`select j.key, j.run_at, j.payload from graphile_worker._private_jobs j
           where j.key like ${`${task}:%`} and j.payload->>'creatorId' = ${creatorId} order by j.run_at, j.id`,
    );
    return z
      .array(z.object({ key: z.string(), run_at: z.coerce.date(), payload: z.unknown() }))
      .parse(result.rows)
      .map((row) => ({ ...row, id: row.key.slice(task.length + 1) }));
  }

  const clearJobs = () =>
    test.admin.db.execute(
      sql`delete from graphile_worker._private_jobs where payload->>'creatorId' = ${creatorId}`,
    );

  async function round(): Promise<void> {
    await conversations.jobs.round(NO_LOG);
  }

  async function nudge(conversationId: ConversationId): Promise<void> {
    const payload: JobPayload<'conversation.nudge'> = {
      creatorId,
      conversationId,
      correlationId: 'test',
      roundAt: clock.now().toISOString(),
    };
    await conversations.jobs.nudge(payload, NO_LOG);
  }

  async function state(id: ConversationId): Promise<string | undefined> {
    const [row] = await test.admin.db
      .select({ state: schema.conversations.state })
      .from(schema.conversations)
      .where(eq(schema.conversations.id, id));
    return row?.state;
  }

  async function events(id: ConversationId, type: string) {
    const rows = await test.admin.db
      .select({ type: schema.conversationEvents.type, payload: schema.conversationEvents.payload })
      .from(schema.conversationEvents)
      .where(eq(schema.conversationEvents.conversationId, id))
      .orderBy(schema.conversationEvents.seq);
    return rows.filter((row) => row.type === type).map((row) => row.payload);
  }

  async function draftsOf(id: ConversationId) {
    const rows = await test.admin.db
      .select()
      .from(schema.drafts)
      .where(eq(schema.drafts.conversationId, id))
      .orderBy(schema.drafts.createdAt);
    return rows.map((row) => ({ ...row, id: DraftIdSchema.parse(row.id) }));
  }

  /** The team approves the open draft, and it reaches him. */
  async function approve(id: ConversationId): Promise<void> {
    const open = (await draftsOf(id)).find((row) => row.status === 'pending');
    if (open === undefined) throw new Error('no draft');
    await conversations.approveDraft({
      creatorId,
      conversationId: id,
      userId: USER,
      correlationId: 'test',
      draftId: open.id,
    });
    await conversations.jobs.send(
      { creatorId, conversationId: id, draftId: open.id, correlationId: 'test' },
      NO_LOG,
      1,
    );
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
    composed = [];
    judged = [];
    draft = { kind: 'draft', bubbles: ['Alors, cet entretien ?'], softViolations: [], costUsd: 0 };
    verdict = { ok: true, verdict: WRITE };
    room = true;
    followUpHours = [];
    creatorId = newId(CreatorIdSchema);
    platformAccountId = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: creatorId, nameKey: creatorId, displayName: 'Nora Vidal', timezone: 'Europe/Paris' });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: platformAccountId, creatorId, platform: 'reveal', handle: creatorId });
    conversations = createConversationsModule({
      db: test.app.db,
      adminDb: test.service.db,
      fans: createFansModule({ db: test.app.db, adminDb: test.service.db }),
      sender: sender(clock),
      requireRole: () => () => Promise.resolve(),
      recentLogin: () => Promise.resolve(),
      voice: { voicePrompt: 'voice@test', voiceModel: 'model-test' },
      guard: { forCreator: () => Promise.resolve({ check: () => ({ isBlocked: false, codes: [] }) }) },
      composer: {
        compose: (input) => {
          composed.push(input);
          return Promise.resolve(draft);
        },
      },
      nudgeJudge: {
        judge: (input) => {
          judged.push(input);
          return Promise.resolve(verdict);
        },
      },
      cardRereadRoom: () => room,
      everyCreator: () => Promise.resolve([creatorId]),
      followUps: { delaysHours: () => Promise.resolve(followUpHours) },
      clock,
    });
  });

  describe('the fans still waiting', () => {
    it('does nothing until the owner sets it', async () => {
      await forgotten('a');
      clock.advance(1);
      await clearJobs();
      await round();
      expect(await jobs('conversation.respond')).toEqual([]);
    });

    it('answers them payers first, then the longest wait, spaced, as many as a round may', async () => {
      await set({ waitingRound: { maxWaitDays: 6, maxPerRound: 3 }, nudges: null });
      const fresh = await forgotten('late', 7);
      const old = await forgotten('early', 20);
      const payer = await forgotten('payer', 7);
      const whale = await forgotten('whale', 7);
      await paid('payer', 900);
      await paid('whale', 90_000);
      clock.advance(1);
      await clearJobs();
      await round();
      const queued = await jobs('conversation.respond');
      expect(queued.map((job) => job.id)).toEqual([whale, payer, old]);
      expect(new Set(queued.map((job) => job.run_at.getTime())).size).toBe(3);
      expect(judged).toEqual([]);
      expect(composed).toEqual([]);

      // Once those are answered, the next round takes the one left.
      for (const id of [whale, payer, old])
        await conversations.jobs.respond({ creatorId, conversationId: id, correlationId: 'test' }, NO_LOG);
      await clearJobs();
      await round();
      expect((await jobs('conversation.respond')).map((job) => job.id)).toEqual([fresh]);
    });

    it('leaves a message too old to a person, and one just in to her usual path', async () => {
      await set(WAITING);
      await forgotten('old', 24 * 7);
      await message('now', 'Coucou');
      await clearJobs();
      await round();
      expect(await jobs('conversation.respond')).toEqual([]);
    });

    it('waits for the session to come back, then answers', async () => {
      await set(WAITING);
      const id = await forgotten('a');
      clock.advance(1);
      await clearJobs();
      const session = (sessionState: 'expired' | 'valid') =>
        test.admin.db
          .update(schema.platformAccounts)
          .set({ sessionState })
          .where(eq(schema.platformAccounts.id, platformAccountId));
      await session('expired');
      await round();
      expect(await jobs('conversation.respond')).toEqual([]);
      await session('valid');
      await round();
      expect((await jobs('conversation.respond')).map((job) => job.id)).toEqual([id]);
    });

    it('finds a fan a mass message had hidden, once, and she reads his words', async () => {
      await set(WAITING);
      const mass = 'Nouvelle vidéo ce soir, viens voir mon profil';
      const id = await message('hidden', 'Tu fais quoi ce week-end ?', { hoursAgo: 3 });
      const answered = await message('answered', 'Et toi ?', { hoursAgo: 3 });
      for (const fan of ['hidden', 'b', 'c', 'd', 'e']) await message(fan, mass, { hoursAgo: 2, hers: true });
      await message('answered', 'Je vais au cinéma, et toi ?', { hoursAgo: 2, hers: true });
      expect(await state(id)).toBe('idle');
      expect(await state(answered)).toBe('idle');
      clock.advance(1);
      await clearJobs();
      await round();
      expect((await jobs('conversation.respond')).map((job) => job.id)).toEqual([id]);
      expect(await state(id)).toBe('pending');
      expect(await events(id, 'waiting_fan_found')).toEqual([{ reason: 'mass_message' }]);

      await conversations.jobs.respond({ creatorId, conversationId: id, correlationId: 'test' }, NO_LOG);
      expect(composed.at(-1)?.history.map((m) => m.text)).toEqual(['Tu fais quoi ce week-end ?']);
      // Refused by a person, he is not brought back every hour.
      const [open] = await draftsOf(id);
      await conversations.rejectDraft({
        creatorId,
        conversationId: id,
        userId: USER,
        correlationId: 'test',
        draftId: open!.id,
      });
      await clearJobs();
      await round();
      expect(await jobs('conversation.respond')).toEqual([]);
    });
  });

  describe('the nudges', () => {
    it('judges nobody while they are off, while someone waits, at night, or without budget', async () => {
      await atRest('quiet');
      await set({ ...WAITING, nudges: { ...NUDGES, enabled: false } });
      await round();
      expect(await jobs('conversation.nudge')).toEqual([]);

      await set(nudging());
      const waiting = await forgotten('waits');
      clock.advance(0.5);
      await round();
      expect(await jobs('conversation.nudge')).toEqual([]);
      await conversations.takeover({
        creatorId,
        conversationId: waiting,
        userId: USER,
        correlationId: 'test',
      });

      room = false;
      await round();
      expect(await jobs('conversation.nudge')).toEqual([]);
      room = true;
      clock.advance(10);
      await round();
      expect(await jobs('conversation.nudge')).toEqual([]);
      clock.advance(10);
      await round();
      expect(await jobs('conversation.nudge')).toHaveLength(1);
    });

    it('writes a draft for a person on what Lyah judged, says why, and leaves him be after', async () => {
      await set(nudging());
      const id = await atRest('a');
      await round();
      expect((await jobs('conversation.nudge')).map((job) => job.id)).toEqual([id]);
      await nudge(id);
      expect(judged[0]).toMatchObject({ conversationId: id, unanswered: 0, isNew: true, lastKind: null });
      expect(judged[0]?.messages.map((m) => m.from)).toEqual(['fan', 'creator']);
      expect(composed[0]?.followUp).toMatchObject({ step: 0, steps: 1, angle: WRITE.angle });
      const [written] = await draftsOf(id);
      expect(written).toMatchObject({ status: 'pending', bubbles: ['Alors, cet entretien ?'] });
      expect(await state(id)).toBe('awaiting_approval');
      expect(await events(id, 'nudge_judged')).toEqual([
        {
          decision: 'write',
          reason: WRITE.reason,
          kind: 'his_life',
          until: new Date(T0.getTime() + 30 * HOUR).toISOString(),
        },
      ]);

      await approve(id);
      expect(await state(id)).toBe('idle');
      await clearJobs();
      clock.advance(24);
      await round();
      expect(await jobs('conversation.nudge')).toEqual([]);
      // Past the wait after one he left unanswered, he may be looked at again, and Lyah knows it.
      clock.advance(6.5 + 12);
      await round();
      expect(await jobs('conversation.nudge')).toHaveLength(1);
      verdict = { ok: true, verdict: { ...WRITE, decision: 'wait', waitUntil: '2026-11-16' } };
      await nudge(id);
      expect(judged.at(-1)).toMatchObject({ unanswered: 1, lastKind: 'his_life' });
    });

    it('keeps the day she chose to wait until, unless he writes', async () => {
      await set(nudging());
      const id = await atRest('a');
      verdict = {
        ok: true,
        verdict: {
          decision: 'wait',
          reason: 'Il rentre jeudi',
          kind: null,
          angle: null,
          waitUntil: '2026-11-13',
        },
      };
      await nudge(id);
      expect(composed).toEqual([]);
      expect(await draftsOf(id)).toEqual([]);
      expect(await events(id, 'nudge_judged')).toEqual([
        { decision: 'wait', reason: 'Il rentre jeudi', until: '2026-11-13T00:00:00.000Z' },
      ]);
      clock.advance(24);
      await round();
      expect(await jobs('conversation.nudge')).toEqual([]);
      await message('a', 'Je suis rentré plus tôt');
      await message('a', 'Super, raconte', { hers: true });
      await cardRead(id);
      clock.advance(20);
      await round();
      expect((await jobs('conversation.nudge')).map((job) => job.id)).toEqual([id]);
    });

    it('never writes to a fan nobody may write to, one in care, nor one whose limits do not read', async () => {
      await set(nudging());
      const barred: FanFlags[] = [
        { doNotContact: true },
        { ageDisputed: { since: T0.toISOString(), by: 'policy', weak: true } },
        { salesFrozen: { reason: 'distress', since: T0.toISOString() } },
      ];
      const ids = [];
      for (const [index, flags] of barred.entries()) {
        const id = await atRest(`barred-${String(index)}`);
        await flag(id, flags);
        ids.push(id);
      }
      const care = await atRest('care');
      await test.admin.db
        .update(schema.conversations)
        .set({ careSince: T0 })
        .where(eq(schema.conversations.id, care));
      await round();
      expect(await jobs('conversation.nudge')).toEqual([]);
      for (const id of [...ids, care]) await nudge(id);
      expect(judged).toEqual([]);
    });

    it('takes the place of her follow-ups at fixed hours, one already scheduled included', async () => {
      await set({ ...nudging(), nudges: { ...NUDGES, enabled: false } });
      followUpHours = [9];
      const id = await atRest('a');
      await message('a', 'Tu fais quoi ?');
      await conversations.jobs.respond({ creatorId, conversationId: id, correlationId: 'test' }, NO_LOG);
      await approve(id);
      const scheduled = await jobs('conversation.follow_up');
      expect(scheduled.map((job) => job.id)).toEqual([id]);

      await set(nudging());
      clock.advance(9);
      const written = composed.length;
      await conversations.jobs.followUp(
        JOB_PAYLOADS['conversation.follow_up'].parse(scheduled[0]?.payload),
        NO_LOG,
      );
      expect(composed).toHaveLength(written);
      expect(await events(id, 'follow_up_cancelled')).toHaveLength(1);

      await clearJobs();
      // And no fixed hour is scheduled while she judges.
      await message('a', 'Tu dors ?');
      await conversations.jobs.respond({ creatorId, conversationId: id, correlationId: 'test' }, NO_LOG);
      await approve(id);
      expect(await jobs('conversation.follow_up')).toEqual([]);
    });

    it('looks at a silent fan whose fixed hour is still ahead', async () => {
      await set(nudging());
      followUpHours = [9];
      const id = await atRest('a');
      await round();
      expect((await jobs('conversation.nudge')).map((job) => job.id)).toEqual([id]);
    });

    it('reads a card that is behind before judging', async () => {
      await set(nudging());
      const id = await atRest('a');
      await test.admin.db
        .update(schema.conversations)
        .set({ cardReadThrough: null })
        .where(eq(schema.conversations.id, id));
      await clearJobs();
      await nudge(id);
      expect(judged).toEqual([]);
      expect((await jobs('fans.read_card')).map((job) => job.id)).toEqual([id]);
    });

    it('writes no more than the team can read, payers first', async () => {
      await set(nudging({ maxAwaiting: 2 }));
      const ids = new Map<string, ConversationId>();
      for (const fan of ['a', 'b', 'c']) ids.set(fan, await atRest(fan));
      await paid('c', 900);
      await round();
      const first = await jobs('conversation.nudge');
      expect(first).toHaveLength(2);
      expect(first[0]?.id).toBe(ids.get('c'));
      await nudge(ids.get('c')!);
      await clearJobs();
      await round();
      expect(await jobs('conversation.nudge')).toHaveLength(1);
    });

    it('never says the same words to two fans the same day', async () => {
      await set(nudging());
      const [a, b] = [await atRest('a'), await atRest('b')];
      await nudge(a);
      await nudge(b);
      expect(await draftsOf(a)).toHaveLength(1);
      expect(await draftsOf(b)).toEqual([]);
      expect(await events(b, 'nudge_judged')).toMatchObject([{ decision: 'refused', code: 'already_said' }]);
    });

    it('hands nobody over when her message is held', async () => {
      await set(nudging());
      const id = await atRest('a');
      draft = { kind: 'held', reason: 'guard_blocked', detail: ['price_mentioned'], costUsd: 0 };
      await nudge(id);
      expect(await state(id)).toBe('idle');
      expect(await events(id, 'handoff_requested')).toEqual([]);
      expect(await events(id, 'nudge_judged')).toMatchObject([
        { decision: 'refused', code: 'price_mentioned' },
      ]);
    });

    it('drops a nudge nobody decided in time, and those left open when her night begins', async () => {
      await set(nudging());
      const id = await atRest('a');
      await nudge(id);
      clock.advance(2);
      await round();
      expect(await state(id)).toBe('awaiting_approval');
      clock.advance(1.5);
      await round();
      expect(await state(id)).toBe('idle');
      expect((await draftsOf(id))[0]?.status).toBe('expired');
    });
  });
});
