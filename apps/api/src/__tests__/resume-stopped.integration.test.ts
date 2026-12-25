import {
  CreatorIdSchema,
  NEVER_RESUMED_GUARD_CODES,
  newId,
  PlatformAccountIdSchema,
  UserIdSchema,
  type ConversationId,
  type CreatorId,
  type PlatformAccountId,
} from '@impera/contracts';
import { eq, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import {
  createConversationsModule,
  type ConversationsModule,
  type DraftComposer,
} from '../modules/conversations';
import { createFansModule } from '../modules/fans';

const PASS_GUARD = {
  forCreator: () => Promise.resolve({ check: () => ({ isBlocked: false, codes: [] }) }),
};
const NO_LOG = { info: () => undefined, warn: () => undefined };
const MINUTE = 60_000;
/** An invented delay of the agency (ADR 0195 § 2): the code carries none. */
const DELAY_MINUTES = 7;
const RESUME_REASON = 'Rendue automatiquement : Lyah s’était arrêtée et personne n’a repris la conversation.';

type ComposeResult = Awaited<ReturnType<DraftComposer['compose']>>;

/** Answers what the test says. */
class ScriptedComposer implements DraftComposer {
  next: ComposeResult = { kind: 'draft', bubbles: [], softViolations: [], costUsd: 0 };
  compose(): Promise<ComposeResult> {
    return Promise.resolve(this.next);
  }
}

describe('conversation.resume_stopped (ADR 0195 § 2)', () => {
  let test: TestDb;
  let creatorId: CreatorId;
  let platformAccountId: PlatformAccountId;
  let conversations: ConversationsModule;
  const composer = new ScriptedComposer();
  const ownerId = newId(UserIdSchema);
  /** How far ahead of the present the module's clock is, while the job runs. */
  let ahead = 0;
  /** The start of the budget's day, as the job sees it. */
  let budgetDayStart = new Date(0);
  let counter = 0;

  async function writes(
    conversation: string,
    text: string,
    direction: 'inbound' | 'outbound',
  ): Promise<ConversationId> {
    counter += 1;
    const { conversationId } = await conversations.ingestMessage({
      creatorId,
      platformAccountId,
      platformConversationId: conversation,
      platformFanId: `fan-${conversation}`,
      fanDisplayName: 'Fan inventé',
      message: {
        ref: { platform: 'reveal', id: `m-${String(counter)}` },
        conversationRef: { platform: 'reveal', id: conversation },
        direction,
        text,
        media: [],
        priceMinor: null,
        currency: null,
        isPaid: false,
        createdAt: new Date().toISOString(),
      },
      correlationId: 'test',
    });
    return conversationId;
  }

  const fanWrites = (conversation: string, text: string) => writes(conversation, text, 'inbound');
  /** A chatter answers him on the platform, by hand. */
  const chatterWrites = (conversation: string, text: string) => writes(conversation, text, 'outbound');

  /** Lyah stops on his message for `reason`: the conversation goes to `human`. */
  async function stops(
    conversationId: ConversationId,
    reason: 'guard_blocked' | 'llm_unavailable' | 'budget_reached',
    detail: readonly string[] = [],
  ) {
    composer.next = { kind: 'held', reason, detail, costUsd: 0 };
    await conversations.jobs.respond({ creatorId, conversationId, correlationId: 'test' }, NO_LOG);
    expect(await state(conversationId)).toBe('human');
  }

  async function state(conversationId: ConversationId) {
    const [row] = await test.admin.db
      .select({ state: schema.conversations.state })
      .from(schema.conversations)
      .where(eq(schema.conversations.id, conversationId));
    return row?.state;
  }

  const resumes = (conversationId: ConversationId) =>
    test.admin.db
      .select({ actor: schema.conversationEvents.actor, payload: schema.conversationEvents.payload })
      .from(schema.conversationEvents)
      .where(
        sql`${schema.conversationEvents.conversationId} = ${conversationId} and ${schema.conversationEvents.type} = 'takeover_ended'`,
      );

  /** The job, `minutesAhead` later; everything else runs at the present time. */
  const run = async (minutesAhead: number) => {
    ahead = minutesAhead * MINUTE;
    try {
      await conversations.jobs.resumeStopped(NO_LOG);
    } finally {
      ahead = 0;
    }
  };

  const setDelay = (minutes: number | null) =>
    test.admin.db
      .insert(schema.schedulingSettings)
      .values({
        id: 1,
        timeZone: 'Europe/Paris',
        slotStartMinute: 0,
        slotLengthMinutes: 360,
        accessMarginMinutes: 15,
        agentResumeDelayMinutes: minutes,
        updatedBy: ownerId,
      })
      .onConflictDoUpdate({
        target: schema.schedulingSettings.id,
        set: { agentResumeDelayMinutes: minutes },
      });

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    creatorId = newId(CreatorIdSchema);
    platformAccountId = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.user)
      .values({ id: ownerId, name: 'Owner', email: 'owner@example.test' });
    await test.admin.db
      .insert(schema.creators)
      .values({ id: creatorId, nameKey: creatorId, displayName: 'Test', timezone: 'Europe/Paris' });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: platformAccountId, creatorId, platform: 'reveal', handle: 'resume' });
    conversations = createConversationsModule({
      db: test.app.db,
      adminDb: test.service.db,
      fans: createFansModule({ db: test.app.db, adminDb: test.service.db }),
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
      composer,
      clock: { now: () => new Date(Date.now() + ahead) },
      budgetDayStart: () => budgetDayStart,
    });
  });

  afterAll(async () => {
    await test.close();
  });

  it('gives a guard stop back to Lyah once the agency’s delay is past, never before, never without a delay', async () => {
    const id = await fanWrites('c-guard', 'salut toi');
    await stops(id, 'guard_blocked');

    // No delay set by the owner: nothing comes back, only the alert went.
    await run(DELAY_MINUTES + 1);
    expect(await state(id)).toBe('human');

    await setDelay(DELAY_MINUTES);
    await run(DELAY_MINUTES - 1);
    expect(await state(id)).toBe('human');

    // Past the delay: a release of the system, and he still waits, so Lyah answers him.
    await run(DELAY_MINUTES + 1);
    expect(await state(id)).toBe('pending');
    expect(await resumes(id)).toEqual([
      {
        actor: 'system',
        payload: { conversationId: id, reason: RESUME_REASON, leavesFanWaiting: true },
      },
    ]);

    // Stopped again for the same message of his: it waits for a person, never a loop.
    await stops(id, 'guard_blocked');
    await run(3 * DELAY_MINUTES);
    expect(await state(id)).toBe('human');
    expect(await resumes(id)).toHaveLength(1);

    // He writes again: one more resume of her own is allowed.
    await fanWrites('c-guard', 't’es là ?');
    await stops(id, 'guard_blocked');
    await run(DELAY_MINUTES + 1);
    expect(await state(id)).toBe('pending');
    expect(await resumes(id)).toHaveLength(2);
  });

  it('gives back a stop for no model, but never for a fan in doubt on his age nor one not to be written to', async () => {
    await setDelay(DELAY_MINUTES);
    const free = await fanWrites('c-llm', 'coucou');
    const doubted = await fanWrites('c-doubt', 'coucou');
    const silent = await fanWrites('c-dnc', 'coucou');
    for (const id of [free, doubted, silent]) await stops(id, 'llm_unavailable');
    const fanOf = async (id: ConversationId) => {
      const [row] = await test.admin.db
        .select({ fanId: schema.conversations.fanId })
        .from(schema.conversations)
        .where(eq(schema.conversations.id, id));
      return row?.fanId ?? '';
    };
    await test.admin.db
      .update(schema.fans)
      .set({ flags: sql`${schema.fans.flags} || '{"ageDisputed": {"level": "weak"}}'::jsonb` })
      .where(eq(schema.fans.id, await fanOf(doubted)));
    await test.admin.db
      .update(schema.fans)
      .set({ flags: sql`${schema.fans.flags} || '{"doNotContact": true}'::jsonb` })
      .where(eq(schema.fans.id, await fanOf(silent)));

    await run(DELAY_MINUTES + 1);
    expect([await state(free), await state(doubted), await state(silent)]).toEqual([
      'pending',
      'human',
      'human',
    ]);
  });

  it('never gives back a guard stop on the line of minors or of his distress, a guard of style yes', async () => {
    await setDelay(DELAY_MINUTES);
    const style = await fanWrites('c-style', 'coucou');
    await stops(style, 'guard_blocked', ['repetition', 'shouting']);
    const kept = await Promise.all(
      NEVER_RESUMED_GUARD_CODES.map(async (code) => {
        const id = await fanWrites(`c-${code}`, 'coucou');
        await stops(id, 'guard_blocked', ['repetition', code]);
        return id;
      }),
    );

    await run(DELAY_MINUTES + 1);
    expect(await state(style)).toBe('pending');
    for (const id of kept) expect(await state(id)).toBe('human');
  });

  it('keeps a stop for the day’s cap until the budget’s day is over', async () => {
    await setDelay(DELAY_MINUTES);
    const id = await fanWrites('c-budget', 'hello');
    budgetDayStart = new Date(Date.now() - MINUTE);
    await stops(id, 'budget_reached');
    await run(DELAY_MINUTES + 1);
    expect(await state(id)).toBe('human');

    // The next budget's day: the cap is free again.
    budgetDayStart = new Date(Date.now() + DELAY_MINUTES * MINUTE);
    await run(DELAY_MINUTES + 1);
    expect(await state(id)).toBe('pending');
    budgetDayStart = new Date(0);
  });

  it('never gives back a stop a person took since, nor a cause that waits for a person', async () => {
    await setDelay(DELAY_MINUTES);
    const taken = await fanWrites('c-taken', 'salut');
    await stops(taken, 'guard_blocked');
    await conversations.takeover({
      creatorId,
      conversationId: taken,
      userId: ownerId,
      correlationId: 'test',
    });

    const human = await fanWrites('c-human', 'salut');
    composer.next = { kind: 'held', reason: 'handoff', detail: ['media_unscreened'], costUsd: 0 };
    await conversations.jobs.respond({ creatorId, conversationId: human, correlationId: 'test' }, NO_LOG);
    expect(await state(human)).toBe('human');

    await run(10 * DELAY_MINUTES);
    expect([await state(taken), await state(human)]).toEqual(['human', 'human']);
    expect([(await resumes(taken)).length, (await resumes(human)).length]).toEqual([0, 0]);
  });

  it('goes back to Lyah once a chatter answered what she could not see or write, in Copilote only (Charles 25/12)', async () => {
    const unseen = async (id: ConversationId, detail: readonly string[] = []) => {
      composer.next = {
        kind: 'held',
        reason: 'handoff',
        detail: ['media_unscreened', ...detail],
        costUsd: 0,
      };
      await conversations.jobs.respond({ creatorId, conversationId: id, correlationId: 'test' }, NO_LOG);
      expect(await state(id)).toBe('human');
    };
    const setMode = (id: ConversationId, mode: 'auto' | 'copilot') =>
      test.admin.db.update(schema.conversations).set({ mode }).where(eq(schema.conversations.id, id));
    const held = async (
      name: string,
      stop: (id: ConversationId) => Promise<void>,
      mode: 'auto' | 'copilot' = 'copilot',
    ) => {
      const id = await fanWrites(name, 'regarde');
      await stop(id);
      await setMode(id, mode);
      return id;
    };
    const answered = async (name: string, id: ConversationId) => {
      await chatterWrites(name, 'Ma propre réponse');
      return state(id);
    };

    const photo = await held('c-back-photo', (id) => unseen(id, ['sense_failed']));
    expect(await answered('c-back-photo', photo)).toBe('idle');
    const outage = await held('c-back-outage', (id) => stops(id, 'llm_unavailable'));
    expect(await answered('c-back-outage', outage)).toBe('idle');
    const cap = await held('c-back-cap', (id) => stops(id, 'budget_reached'));
    expect(await answered('c-back-cap', cap)).toBe('idle');

    // What waits for a person still does: a guard, a doubt on his age, someone who took him, « Automatique ».
    const guard = await held('c-keep-guard', (id) => stops(id, 'guard_blocked'));
    expect(await answered('c-keep-guard', guard)).toBe('human');
    const doubt = await held('c-keep-doubt', (id) => unseen(id, ['age_doubt']));
    expect(await answered('c-keep-doubt', doubt)).toBe('human');
    const taken = await held('c-keep-taken', (id) => unseen(id));
    await conversations.takeover({
      creatorId,
      conversationId: taken,
      userId: ownerId,
      correlationId: 'test',
    });
    expect(await answered('c-keep-taken', taken)).toBe('human');
    const automatic = await held('c-keep-auto', (id) => unseen(id), 'auto');
    expect(await answered('c-keep-auto', automatic)).toBe('human');
  });
});
