import {
  CreatorIdSchema,
  newId,
  PersonaVersionIdSchema,
  PlatformAccountIdSchema,
  type ConversationId,
  type CreatorId,
  type ExternalMedia,
  type OpenCustomOrder,
  type PlatformAccountId,
} from '@impera/contracts';
import { eq, schema } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createJobQueue, type JobQueue } from '../jobs';
import {
  createConversationsModule,
  type ConversationsDeps,
  type ConversationsModule,
  type DraftComposer,
} from '../modules/conversations';
import { createFansModule } from '../modules/fans';

/** Lets every bubble through: the guards themselves are tested in `agent` and `approval-guard`. */
const PASS_GUARD = {
  forCreator: () => Promise.resolve({ check: () => ({ isBlocked: false, codes: [] }) }),
};
const NO_LOG = { info: () => undefined, warn: () => undefined };

type ComposeInput = Parameters<DraftComposer['compose']>[0];
type ComposeResult = Awaited<ReturnType<DraftComposer['compose']>>;

/** Answers what the test says, and records what it was asked. A hook runs while it "thinks". */
class ScriptedComposer implements DraftComposer {
  readonly inputs: ComposeInput[] = [];
  next: ComposeResult | Error = { kind: 'draft', bubbles: [], softViolations: [], costUsd: 0 };
  whileThinking: () => Promise<void> = () => Promise.resolve();

  async compose(input: ComposeInput): Promise<ComposeResult> {
    this.inputs.push(input);
    await this.whileThinking();
    if (this.next instanceof Error) throw this.next;
    return this.next;
  }
}

type OrderStore = NonNullable<ConversationsDeps['customOrders']>;
type OrderRecord = Parameters<OrderStore['record']>[1];

/** The custom-orders store (ADR 0159 § A.2) by its port: kept in memory, once per message of his. */
class MemoryOrders implements OrderStore {
  readonly records: OrderRecord[] = [];
  private readonly open = new Map<string, OpenCustomOrder>();

  openFor(_tx: unknown, who: { readonly fanId: string }): Promise<OpenCustomOrder | null> {
    return Promise.resolve(this.open.get(who.fanId) ?? null);
  }

  /** Each fan's paid cams, as the store reads them: with what stays people's. */
  readonly paid = new Map<string, Awaited<ReturnType<NonNullable<OrderStore['paidCamsFor']>>>>();

  paidCamsFor(_tx: unknown, who: { readonly fanId: string }) {
    return Promise.resolve(this.paid.get(who.fanId) ?? []);
  }

  record(_tx: unknown, record: OrderRecord): Promise<void> {
    if (this.records.some((one) => one.inboundMessageId === record.inboundMessageId))
      return Promise.resolve();
    this.records.push(record);
    if (record.turn.order === null) this.open.delete(record.fanId);
    else this.open.set(record.fanId, record.turn.order);
    return Promise.resolve();
  }
}

describe('conversation.respond with the engine (DraftComposer)', () => {
  let test: TestDb;
  let queue: JobQueue;
  let creatorId: CreatorId;
  let platformAccountId: PlatformAccountId;
  let conversations: ConversationsModule;
  let deps: ConversationsDeps;
  /** The same conversations, with her custom orders kept (ADR 0159). */
  let ordering: ConversationsModule;
  const orders = new MemoryOrders();
  const composer = new ScriptedComposer();
  let counter = 0;

  async function fanWrites(
    conversation: string,
    text: string,
    media: ExternalMedia[] = [],
  ): Promise<ConversationId> {
    counter += 1;
    const { conversationId } = await conversations.ingestMessage({
      creatorId,
      platformAccountId,
      platformConversationId: conversation,
      platformFanId: `fan-${conversation}`,
      fanDisplayName: 'Julien',
      message: {
        ref: { platform: 'reveal', id: `m-${String(counter)}` },
        conversationRef: { platform: 'reveal', id: conversation },
        direction: 'inbound',
        text,
        media,
        priceMinor: null,
        currency: null,
        isPaid: false,
        createdAt: new Date(Date.UTC(2026, 9, 17, 20, 0, counter)).toISOString(),
      },
      correlationId: 'test',
    });
    return conversationId;
  }

  const respond = (conversationId: ConversationId, more: { readonly mediaTries?: number } = {}) =>
    conversations.jobs.respond({ creatorId, conversationId, correlationId: 'test', ...more }, NO_LOG);

  async function state(conversationId: ConversationId) {
    const [row] = await test.admin.db
      .select({ state: schema.conversations.state })
      .from(schema.conversations)
      .where(eq(schema.conversations.id, conversationId));
    return row?.state;
  }

  async function events(conversationId: ConversationId) {
    const rows = await test.admin.db
      .select({ type: schema.conversationEvents.type, payload: schema.conversationEvents.payload })
      .from(schema.conversationEvents)
      .where(eq(schema.conversationEvents.conversationId, conversationId))
      .orderBy(schema.conversationEvents.seq);
    return rows;
  }

  const drafts = (conversationId: ConversationId) =>
    test.admin.db.select().from(schema.drafts).where(eq(schema.drafts.conversationId, conversationId));

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    queue = await createJobQueue(test.admin.pool);
    creatorId = newId(CreatorIdSchema);
    platformAccountId = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: creatorId, nameKey: creatorId, displayName: 'Test', timezone: 'Europe/Paris' });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: platformAccountId, creatorId, platform: 'reveal', handle: 'composer' });
    deps = {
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
    };
    conversations = createConversationsModule(deps);
    ordering = createConversationsModule({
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
      customOrders: orders,
    });
  });

  afterAll(async () => {
    await queue.close();
    await test.close();
  });

  it('opens the care mode on a care draft, keeps it for his next message, and gives its help once (ADR 0088)', async () => {
    const conversationId = await fanWrites('c-care', 'je veux en finir');
    composer.next = {
      kind: 'draft',
      bubbles: ['Je suis là', 'Et si les idées noires reviennent, appelle le 3114'],
      softViolations: [],
      costUsd: 0,
      care: { signs: ['self_harm'], help: true },
    };
    await respond(conversationId);
    expect((await events(conversationId)).map((e) => e.type)).toEqual([
      'message_received',
      'care_opened',
      'draft_created',
    ]);
    const [opened] = (await events(conversationId)).filter((e) => e.type === 'care_opened');
    expect(opened?.payload).toEqual({ conversationId, signs: ['self_harm'] });
    const [row] = await test.admin.db
      .select({ since: schema.conversations.careSince, help: schema.conversations.careHelpAt })
      .from(schema.conversations)
      .where(eq(schema.conversations.id, conversationId));
    expect(row?.since).toBeInstanceOf(Date);
    expect(row?.help).toBeInstanceOf(Date);
    // His next message: the engine is told the episode is open and its help already given; no second opening.
    await test.admin.db.delete(schema.drafts).where(eq(schema.drafts.conversationId, conversationId));
    await test.admin.db
      .update(schema.conversations)
      .set({ state: 'idle' })
      .where(eq(schema.conversations.id, conversationId));
    await fanWrites('c-care', 'merci');
    composer.next = {
      kind: 'held',
      reason: 'handoff',
      cause: 'distress',
      detail: ['care_unanswered'],
      costUsd: 0,
      care: { signs: ['care_open'], help: false },
    };
    await respond(conversationId);
    expect(composer.inputs.at(-1)?.care).toEqual({ since: row?.since, helpGiven: true });
    expect((await events(conversationId)).filter((e) => e.type === 'care_opened')).toHaveLength(1);
    composer.next = { kind: 'draft', bubbles: [], softViolations: [], costUsd: 0 };
  });

  it('writes the engine’s bubbles as a draft, from the history oldest first', async () => {
    await fanWrites('c-draft', 'Salut');
    const id = await fanWrites('c-draft', 'Tu fais quoi ?');
    composer.next = {
      kind: 'draft',
      bubbles: ['Coucou toi', 'Je me pose'],
      softViolations: ['emoji'],
      costUsd: 0.002,
      voice: { voicePrompt: '1.2.0', voiceModel: 'grok-4.7' },
    };
    await respond(id);

    const input = composer.inputs.at(-1);
    expect(input?.history.map((message) => message.text)).toEqual(['Salut', 'Tu fais quoi ?']);
    expect(input?.fan).toMatchObject({ notes: [], spentMinor: 0 });
    expect(input?.fan.firstMessageAt).toBeInstanceOf(Date);
    const [draft] = await drafts(id);
    expect(draft).toMatchObject({
      id: input?.draftId,
      status: 'pending',
      bubbles: ['Coucou toi', 'Je me pose'],
      guardTrace: { softViolations: ['emoji'] },
      promptHashes: { voicePrompt: '1.2.0', voiceModel: 'grok-4.7' },
      personaVersionId: null,
    });
    expect(await state(id)).toBe('awaiting_approval');
  });

  it('keeps in the draft’s guard trace the guards of an answer set aside and written again (IA-08)', async () => {
    const id = await fanWrites('c-retried', 'Tu fais quoi ce soir ?');
    composer.next = {
      kind: 'draft',
      bubbles: ['Je me pose chez moi'],
      softViolations: [],
      retried: ['ai_disclosure'],
      costUsd: 0.002,
    };
    await respond(id);
    const [draft] = await drafts(id);
    expect(draft?.guardTrace).toEqual({ softViolations: [], retried: ['ai_disclosure'] });
  });

  it('hands the conversation to the chatters when a guard blocks, and tells the outbox', async () => {
    const id = await fanWrites('c-guard', 'On se voit quand ?');
    composer.next = { kind: 'held', reason: 'guard_blocked', detail: ['meeting_promise'], costUsd: 0.001 };
    await respond(id);
    expect(await drafts(id)).toHaveLength(0);
    expect(await state(id)).toBe('human');
    expect((await events(id)).at(-1)).toEqual({
      type: 'handoff_requested',
      payload: { conversationId: id, cause: 'guard', detail: ['guard_blocked', 'meeting_promise'] },
    });
    const outbox = await test.admin.db
      .select()
      .from(schema.domainEvents)
      .where(eq(schema.domainEvents.type, 'handoff_requested'));
    // Its own handoff only: another test of this file hands its conversation over too.
    const payloads: unknown[] = outbox.map((event) => event.payload);
    expect(payloads.filter((p) => JSON.stringify(p).includes(id))).toHaveLength(1);
  });

  it('gives the engine every media of the fan, captioned or not, even before the media module stores it', async () => {
    const photo: ExternalMedia = {
      ref: { platform: 'reveal', id: 'media-1' },
      kind: 'image',
      isLocked: false,
    };
    const id = await fanWrites('c-photo', 'regarde', [photo]);
    composer.next = { kind: 'held', reason: 'handoff', detail: ['media_unscreened'], costUsd: 0 };
    await respond(id);
    // Everything the vision needs to fetch it again on the platform: account, conversation, message, media.
    const input = composer.inputs.at(-1);
    expect(input).toMatchObject({ platformAccountId, platformConversationId: 'c-photo' });
    expect(input?.history.at(-1)?.platformMessageId).toMatch(/^m-\d+$/);
    expect(input?.history.at(-1)).toMatchObject({
      text: 'regarde',
      media: [{ kind: 'image', platformMediaId: 'media-1', isLocked: false }],
    });
    expect(await state(id)).toBe('human');
  });

  it('looks again at a media it could not read, and hands over only after the last look', async () => {
    const id = await fanWrites('c-photo-later', 'regarde', [
      { ref: { platform: 'reveal', id: 'media-2' }, kind: 'image', isLocked: false },
    ]);
    composer.next = {
      kind: 'held',
      reason: 'handoff',
      detail: ['media_unscreened', 'sense_failed'],
      costUsd: 0,
      mediaRetry: true,
    };
    await respond(id);
    expect(await state(id)).toBe('pending');
    await respond(id, { mediaTries: 2 });
    expect(await state(id)).toBe('human');
  });

  it('keeps the cause the engine gives, so alerts rank on it', async () => {
    const id = await fanWrites('c-distress', 'Je vais pas bien');
    composer.next = { kind: 'held', reason: 'handoff', cause: 'distress', detail: ['distress'], costUsd: 0 };
    await respond(id);
    expect((await events(id)).at(-1)).toMatchObject({
      type: 'handoff_requested',
      payload: { conversationId: id, cause: 'distress' },
    });
  });

  it('journals her alerts: the one that paused on the handoff, each other as its own notice (P4-01)', async () => {
    const id = await fanWrites('c-alerts', 'Tu me fais une vidéo perso ?');
    const word = {
      alert: { kind: 'system', code: 'keyword' },
      matchedBy: 'keyword',
      keyword: 'Vidéo perso',
    } as const;
    const service = { alert: { kind: 'system', code: 'service_request' }, matchedBy: 'model' } as const;
    composer.next = {
      kind: 'held',
      reason: 'handoff',
      cause: 'keyword',
      trigger: word,
      detail: ['alert_keyword'],
      costUsd: 0,
      alerts: [{ trigger: service, notify: true }],
    };
    await respond(id);
    expect(await state(id)).toBe('human');
    expect((await events(id)).slice(-2)).toEqual([
      { type: 'alert_triggered', payload: { conversationId: id, trigger: service, notify: true } },
      {
        type: 'handoff_requested',
        payload: {
          conversationId: id,
          cause: 'keyword',
          detail: ['handoff', 'alert_keyword'],
          trigger: word,
        },
      },
    ]);
  });

  it('journals an alert that only lets a human know beside her draft', async () => {
    const id = await fanWrites('c-notice', 'Tu fais des appels ?');
    const service = { alert: { kind: 'system', code: 'service_request' }, matchedBy: 'model' } as const;
    composer.next = {
      kind: 'draft',
      bubbles: ['On en reparle 😏'],
      softViolations: [],
      costUsd: 0,
      alerts: [{ trigger: service, notify: false }],
    };
    await respond(id);
    expect(await drafts(id)).toHaveLength(1);
    expect((await events(id)).map((event) => event.type).slice(-2)).toEqual([
      'alert_triggered',
      'draft_created',
    ]);
  });

  it('sounds each alert once until she answers, even when he writes again (P4-01)', async () => {
    const id = await fanWrites('c-twice', 'Tu fais des appels ?');
    const service = { alert: { kind: 'system', code: 'service_request' }, matchedBy: 'model' } as const;
    const doubt = { alert: { kind: 'system', code: 'identity_doubt' }, matchedBy: 'model' } as const;
    composer.next = {
      kind: 'held',
      reason: 'no_reply',
      detail: [],
      costUsd: 0,
      alerts: [{ trigger: service, notify: true }],
    };
    await respond(id);

    await fanWrites('c-twice', 'T’es une vraie au moins ?');
    composer.next = {
      kind: 'draft',
      bubbles: ['Bien sûr 😏'],
      softViolations: [],
      costUsd: 0,
      alerts: [
        { trigger: service, notify: true },
        { trigger: doubt, notify: true },
      ],
    };
    await respond(id);
    const sounded = (await events(id)).filter((event) => event.type === 'alert_triggered');
    expect(sounded.map((event) => event.payload)).toEqual([
      { conversationId: id, trigger: service, notify: true },
      { conversationId: id, trigger: doubt, notify: true },
    ]);
  });

  it('journals his custom order and the objection reply, and gives them back on his next message (ADR 0090)', async () => {
    const id = await fanWrites('c-order', 'Tu me ferais une vidéo rien que pour moi ?');
    composer.next = {
      kind: 'draft',
      bubbles: ['Oh j’adore l’idée 🙈'],
      softViolations: [],
      costUsd: 0,
      customOrderOpened: true,
      objectionReply: { objection: 'too_expensive', replyId: 'testaaaaaaaa' },
    };
    await respond(id);
    expect((await events(id)).map((event) => event.type).slice(-3)).toEqual([
      'custom_order_opened',
      'objection_reply_used',
      'draft_created',
    ]);
    expect(composer.inputs.at(-1)).not.toHaveProperty('customOrderOpen');

    await fanWrites('c-order', 'Alors ?');
    composer.next = { kind: 'held', reason: 'no_reply', detail: [], costUsd: 0 };
    await respond(id);
    expect(composer.inputs.at(-1)).toMatchObject({
      customOrderOpen: true,
      usedObjectionReplies: ['testaaaaaaaa'],
    });
  });

  it('journals the sale trouble she answered and gives it back dated on his next message (ADR 0156 § 4)', async () => {
    const id = await fanWrites('c-trouble', 'Je clique où pour l’ouvrir ?');
    composer.next = {
      kind: 'draft',
      bubbles: ['Tu cliques sur la photo mon cœur 😇'],
      softViolations: [],
      costUsd: 0,
      saleTrouble: 'payment_help',
    };
    await respond(id);
    const trouble = (await events(id)).find((event) => event.type === 'sale_trouble');
    expect(trouble?.payload).toEqual({ conversationId: id, kind: 'payment_help' });

    await fanWrites('c-trouble', 'Ça marche pas');
    composer.next = { kind: 'held', reason: 'no_reply', detail: [], costUsd: 0 };
    await respond(id);
    const seen = composer.inputs.at(-1)?.saleTrouble;
    expect(seen?.paymentHelpAt).toBeInstanceOf(Date);
    expect(seen?.complaintAt).toBeNull();
  });

  it('says once per episode that no script is left for him, again after a script started (ADR 0150 § 9)', async () => {
    const id = await fanWrites('c-exhausted', 'Tu me montres ?');
    const exhausted = {
      kind: 'held',
      reason: 'no_reply',
      detail: [],
      costUsd: 0,
      scriptsExhausted: true,
    } as const;
    composer.next = exhausted;
    await respond(id);
    await fanWrites('c-exhausted', 'Allez');
    composer.next = {
      kind: 'draft',
      bubbles: ['Patience 😏'],
      softViolations: [],
      costUsd: 0,
      scriptsExhausted: true,
    };
    await respond(id);
    const said = async () =>
      (await events(id)).filter((event) => event.type === 'scripts_exhausted').map((event) => event.payload);
    expect(await said()).toEqual([{ conversationId: id }]);

    // A script started for him closes the episode: the next time none is left, the team hears it again.
    const at = new Date('2026-11-12T21:00:00Z');
    await fanWrites('c-exhausted', 'Vas-y');
    composer.next = {
      kind: 'draft',
      bubbles: ['Regarde 😏'],
      softViolations: [],
      costUsd: 0,
      scriptRun: {
        opened: {
          run: {
            scriptRef: 'script-new',
            status: 'open',
            steps: [{ stepIndex: 0, kind: 'free', priceMinor: null, sentAt: at, at, outcome: 'sent' }],
            ignoredMessages: 0,
            startedAt: at,
            endedAt: null,
          },
          events: [{ type: 'script_started' }, { type: 'script_step_sent', stepIndex: 0 }],
        },
      },
    };
    await respond(id);
    await fanWrites('c-exhausted', 'Encore');
    composer.next = exhausted;
    await respond(id);
    expect(await said()).toHaveLength(2);
  });

  it('keeps his script run with the draft, journals each step and the offer, and gives it back (ADR 0098)', async () => {
    const id = await fanWrites('c-script', 'Tu me montres ?');
    const at = new Date('2026-11-12T21:00:00Z');
    const step = { stepIndex: 0, kind: 'paid' as const, priceMinor: 1_500, sentAt: at, at };
    const opened = {
      scriptRef: 'script-demo',
      status: 'open' as const,
      steps: [{ ...step, outcome: 'sent' as const }],
      ignoredMessages: 0,
      startedAt: at,
      endedAt: null,
    };
    composer.next = {
      kind: 'draft',
      bubbles: ['J’ai quelque chose pour toi 😏'],
      softViolations: [],
      costUsd: 0,
      scriptRun: {
        opened: {
          run: opened,
          events: [{ type: 'script_started' }, { type: 'script_step_sent', stepIndex: 0 }],
        },
        offer: { amountMinor: 1_500, currency: 'EUR' },
        step: {
          scriptRef: 'script-demo',
          stepIndex: 0,
          stepRef: 'step-demo-0',
          priceMinor: 1_500,
          hasMedia: true,
          idempotencyKey: 'step:c-script:0',
        },
      },
    };
    await respond(id);
    // The step leaves with the draft, after its bubbles: the send job reads it back from the draft.
    const [draft] = await test.admin.db
      .select({ policyTrace: schema.drafts.policyTrace })
      .from(schema.drafts)
      .where(eq(schema.drafts.conversationId, id));
    expect(draft?.policyTrace).toEqual({
      scriptStep: {
        scriptRef: 'script-demo',
        stepIndex: 0,
        stepRef: 'step-demo-0',
        priceMinor: 1_500,
        hasMedia: true,
        idempotencyKey: 'step:c-script:0',
      },
    });
    const written = (await events(id)).slice(-4);
    expect(written.map((event) => event.type)).toEqual([
      'script_started',
      'script_step_sent',
      'offer_made',
      'draft_created',
    ]);
    expect(written[1]?.payload).toMatchObject({ stepIndex: 0 });
    expect(written[2]?.payload).toEqual({ amountMinor: 1_500, currency: 'EUR' });

    // His no, with no draft: the run ends all the same, journaled on the same run.
    await fanWrites('c-script', 'Non merci');
    composer.next = {
      kind: 'held',
      reason: 'no_reply',
      detail: [],
      costUsd: 0,
      scriptRun: {
        moved: {
          run: {
            ...opened,
            status: 'refused',
            steps: [{ ...step, outcome: 'refused' as const }],
            endedAt: at,
          },
          events: [{ type: 'script_step_refused', stepIndex: 0 }, { type: 'script_ended' }],
        },
      },
    };
    await respond(id);
    expect(composer.inputs.at(-1)?.scriptRun).toEqual(opened);
    const ended = (await events(id)).filter((event) => event.type.startsWith('script_'));
    expect(ended.map((event) => event.type)).toEqual([
      'script_started',
      'script_step_sent',
      'script_step_refused',
      'script_ended',
    ]);
    const runIds = new Set(
      ended.map((event) => z.object({ scriptRunId: z.uuid() }).parse(event.payload).scriptRunId),
    );
    expect(runIds.size).toBe(1);

    await fanWrites('c-script', 'Bon');
    composer.next = { kind: 'held', reason: 'no_reply', detail: [], costUsd: 0 };
    await respond(id);
    expect(composer.inputs.at(-1)?.scriptRun).toMatchObject({ status: 'refused' });
  });

  it('gives back the runs he left and journals her tease on the run he left (Charles 20/11)', async () => {
    const id = await fanWrites('c-left', 'Tu me montres ?');
    const at = new Date('2026-11-12T21:00:00Z');
    const step = { stepIndex: 0, kind: 'paid' as const, priceMinor: 1_500, sentAt: at, at };
    const opened = {
      scriptRef: 'script-demo',
      status: 'open' as const,
      steps: [{ ...step, outcome: 'sent' as const }],
      ignoredMessages: 0,
      startedAt: at,
      endedAt: null,
    };
    composer.next = {
      kind: 'draft',
      bubbles: ['J’ai quelque chose pour toi 😏'],
      softViolations: [],
      costUsd: 0,
      scriptRun: {
        opened: {
          run: opened,
          events: [{ type: 'script_started' }, { type: 'script_step_sent', stepIndex: 0 }],
        },
      },
    };
    await respond(id);
    expect(composer.inputs.at(-1)).not.toHaveProperty('scriptAbandon');

    // He went cold with the step waiting: the run is one he left.
    const left = { ...opened, status: 'stalled' as const, endedAt: at };
    await fanWrites('c-left', 'Salut toi');
    composer.next = {
      kind: 'held',
      reason: 'no_reply',
      detail: [],
      costUsd: 0,
      scriptRun: { moved: { run: left, events: [{ type: 'script_ended' }] } },
    };
    await respond(id);

    await fanWrites('c-left', 'Tu me manques');
    composer.next = {
      kind: 'draft',
      bubbles: ['Tu m’as laissée en plan toi 😏'],
      softViolations: [],
      costUsd: 0,
      abandonTeased: true,
    };
    await respond(id);
    expect(composer.inputs.at(-1)).toMatchObject({
      scriptRun: { status: 'stalled' },
      scriptAbandon: { earlier: [], teased: 0 },
    });
    const teased = (await events(id)).filter((event) => event.type === 'script_abandon_teased');
    const ended = (await events(id)).find((event) => event.type === 'script_ended');
    expect(teased.map((event) => event.payload)).toEqual([
      { scriptRunId: z.object({ scriptRunId: z.uuid() }).parse(ended?.payload).scriptRunId },
    ]);

    await fanWrites('c-left', 'Encore');
    composer.next = { kind: 'held', reason: 'no_reply', detail: [], costUsd: 0 };
    await respond(id);
    expect(composer.inputs.at(-1)).toMatchObject({ scriptAbandon: { earlier: [], teased: 1 } });
  });

  it('journals the meeting reason she gave and her one tease, and gives them back to her (Charles 21/11)', async () => {
    const id = await fanWrites('c-meet', 'On se voit quand ?');
    composer.next = {
      kind: 'draft',
      bubbles: ['Pas si vite toi 😌'],
      softViolations: [],
      costUsd: 0,
      meetingAnswer: { kind: 'reason', reason: 'too_early' },
    };
    await respond(id);
    expect(composer.inputs.at(-1)).not.toHaveProperty('meeting');

    await fanWrites('c-meet', 'Allez, un verre ?');
    composer.next = {
      kind: 'draft',
      bubbles: ['Tu lâches rien hein 😏'],
      softViolations: [],
      costUsd: 0,
      meetingAnswer: { kind: 'tease' },
    };
    await respond(id);
    expect(composer.inputs.at(-1)).toMatchObject({ meeting: { given: ['too_early'], teased: false } });

    // « Heavy » journals nothing: the journal stays the reason and the tease.
    await fanWrites('c-meet', 'Sérieux, quand ?');
    composer.next = {
      kind: 'draft',
      bubbles: ['Tu insistes 🙃'],
      softViolations: [],
      costUsd: 0,
      meetingAnswer: { kind: 'heavy' },
    };
    await respond(id);
    expect(composer.inputs.at(-1)).toMatchObject({ meeting: { given: ['too_early'], teased: true } });
    const journaled = (await events(id)).filter((event) => event.type === 'meeting_answered');
    expect(journaled.map((event) => event.payload)).toEqual([
      { conversationId: id, reason: 'too_early' },
      { conversationId: id, reason: null },
    ]);
  });

  it('gives her last texts to all her fans, newest first, the platform automations left out (passe 2 du 26/11)', async () => {
    const herText = async (conversation: string, text: string, origin?: 'welcome') => {
      counter += 1;
      await conversations.ingestMessage({
        creatorId,
        platformAccountId,
        platformConversationId: conversation,
        platformFanId: `fan-${conversation}`,
        fanDisplayName: 'Julien',
        message: {
          ref: { platform: 'reveal', id: `m-${String(counter)}` },
          conversationRef: { platform: 'reveal', id: conversation },
          direction: 'outbound',
          text,
          media: [],
          priceMinor: null,
          currency: null,
          isPaid: false,
          createdAt: new Date(Date.UTC(2026, 9, 18, 20, 0, counter)).toISOString(),
          ...(origin !== undefined && { origin }),
        },
        correlationId: 'test',
      });
    };
    await herText('c-other-fan', 'Un chocolat chaud sous le plaid 😌');
    await herText('c-other-fan', 'Bienvenue chez moi', 'welcome');
    await herText('c-other-fan', 'Et toi ta soirée ?');
    const id = await fanWrites('c-recent', 'Coucou');
    composer.next = { kind: 'draft', bubbles: ['Coucou toi'], softViolations: [], costUsd: 0 };
    await respond(id);
    const herRecent = composer.inputs.at(-1)?.herRecent ?? [];
    const [other] = await test.admin.db
      .select({ id: schema.conversations.id })
      .from(schema.conversations)
      .where(eq(schema.conversations.platformConversationId, 'c-other-fan'));
    // Each text with the conversation it went to: a phrase is worn only across fans (Sécurité 27/11).
    expect(herRecent.slice(0, 2)).toEqual([
      { conversationId: other?.id, text: 'Et toi ta soirée ?' },
      { conversationId: other?.id, text: 'Un chocolat chaud sous le plaid 😌' },
    ]);
    expect(herRecent.map((message) => message.text)).not.toContain('Bienvenue chez moi');
  });

  it('writes nothing more to the fan while a human is awaited, whatever the fan sends', async () => {
    const id = await fanWrites('c-awaited', 'Je vais pas bien');
    composer.next = { kind: 'held', reason: 'handoff', cause: 'distress', detail: ['distress'], costUsd: 0 };
    await respond(id);
    const asked = composer.inputs.length;

    await fanWrites('c-awaited', 'Tu es là ?');
    await fanWrites('c-awaited', 'Réponds stp');
    composer.next = { kind: 'draft', bubbles: ['Coucou'], softViolations: [], costUsd: 0 };
    // A respond job queued before the handoff, replayed now: it must find nobody to answer.
    await respond(id);

    expect(composer.inputs).toHaveLength(asked);
    expect(await drafts(id)).toHaveLength(0);
    expect(await state(id)).toBe('human');
    expect((await events(id)).map((event) => event.type)).toEqual([
      'message_received',
      'handoff_requested',
      'message_received',
      'message_received',
    ]);
  });

  it('goes back to idle when there is nothing to say', async () => {
    const quiet = await fanWrites('c-quiet', 'Ok bonne nuit');
    composer.next = { kind: 'held', reason: 'no_reply', detail: [], costUsd: 0 };
    await respond(quiet);
    expect(await state(quiet)).toBe('idle');
    expect((await events(quiet)).at(-1)).toEqual({
      type: 'reply_skipped',
      payload: { reason: 'no_reply', detail: [] },
    });
  });

  it('hands the conversation to a human when no model answers, thrown or held', async () => {
    const broken = await fanWrites('c-broken', 'Hello');
    composer.next = new Error('provider down');
    await respond(broken);
    expect(await state(broken)).toBe('human');
    expect((await events(broken)).at(-1)).toEqual({
      type: 'handoff_requested',
      payload: { conversationId: broken, cause: 'llm_unavailable', detail: ['llm_unavailable'] },
    });

    const keyless = await fanWrites('c-keyless', 'Hello');
    composer.next = { kind: 'held', reason: 'llm_unavailable', detail: ['no voice key'], costUsd: 0 };
    await respond(keyless);
    expect(await state(keyless)).toBe('human');
    expect((await events(keyless)).at(-1)).toEqual({
      type: 'handoff_requested',
      payload: {
        conversationId: keyless,
        cause: 'llm_unavailable',
        // A chatter reads the cause in words; the codes stay in the journal, never as a reason.
        detail: ['llm_unavailable', 'no voice key'],
      },
    });
  });

  it('drops the result when the fan writes again while the engine thinks', async () => {
    const id = await fanWrites('c-race', 'Salut');
    composer.next = { kind: 'draft', bubbles: ['Coucou'], softViolations: [], costUsd: 0 };
    composer.whileThinking = async () => {
      await fanWrites('c-race', 'Tu es là ?');
    };
    await respond(id);
    composer.whileThinking = () => Promise.resolve();
    expect(await drafts(id)).toHaveLength(0);
    expect(await state(id)).toBe('pending');
  });

  it('writes during the usual wait: gives up at once when he writes again, and holds the next answer until its end', async () => {
    const id = await fanWrites('c-ahead', 'Salut');
    const waits: number[] = [];
    let seen: AbortSignal | undefined;
    let onWait: () => Promise<void> = () => Promise.resolve();
    const ahead = createConversationsModule({
      ...deps,
      composer: {
        compose: (input) => {
          seen = input.abandoned;
          return waits.length === 0
            ? new Promise(() => undefined)
            : Promise.resolve({ kind: 'draft', bubbles: ['Coucou'], softViolations: [], costUsd: 0 });
        },
      },
      answerAhead: async (ms) => {
        waits.push(ms);
        await onWait();
      },
    });
    const job = { creatorId, conversationId: id, correlationId: 'test' };
    onWait = async () => {
      onWait = () => Promise.resolve();
      await fanWrites('c-ahead', 'Tu es là ?');
    };
    await ahead.jobs.respond(job, NO_LOG);
    expect(seen?.aborted).toBe(true);
    expect(await drafts(id)).toHaveLength(0);
    expect(await state(id)).toBe('pending');

    const before = waits.length;
    await ahead.jobs.respond(job, NO_LOG);
    expect(waits.slice(before).reduce((sum, ms) => sum + ms, 0)).toBeGreaterThan(0);
    expect(await drafts(id)).toHaveLength(1);
  });

  it('stamps the draft with the persona active for her, the version Automatique is proved on (ADR 0022)', async () => {
    const personaVersionId = newId(PersonaVersionIdSchema);
    await test.admin.db.insert(schema.personaVersions).values({
      id: personaVersionId,
      creatorId,
      version: 'test-1',
      sourcePath: 'personas/example.yaml',
      content: {},
      contentHash: 'test',
      isActive: true,
      activatedAt: new Date(),
    });
    const id = await fanWrites('c-persona', 'Salut');
    composer.next = {
      kind: 'draft',
      bubbles: ['Coucou'],
      softViolations: [],
      costUsd: 0,
      voice: { voicePrompt: '1.2.0', voiceModel: 'grok-4.7' },
    };
    await respond(id);
    const [draft] = await drafts(id);
    expect(draft?.personaVersionId).toBe(personaVersionId);
  });

  it('keeps his custom order once per message of his, and gives it back on his next one (ADR 0159 § A.2)', async () => {
    const id = await fanWrites('c-kept', 'Tu me ferais une vidéo rien que pour moi ?');
    const asked: OpenCustomOrder = {
      state: 'gathering',
      format: 'video',
      supplements: [],
      minutes: null,
      details: { what: 'une vidéo rien que pour lui' },
      questionsAsked: 1,
    };
    composer.next = {
      kind: 'draft',
      bubbles: ['mmh et tu la vois durer combien ? 🙈'],
      softViolations: [],
      costUsd: 0,
      customOrderTurn: {
        kind: 'reply',
        brief: 'Lui demander combien de temps.',
        guards: ['no_commitment', 'no_tip_request'],
        order: asked,
        event: { type: 'custom_order_gathering', asked: 'duration' },
      },
    };
    await ordering.jobs.respond({ creatorId, conversationId: id, correlationId: 'test' }, NO_LOG);
    expect(composer.inputs.at(-1)).toMatchObject({ openCustomOrder: null });
    expect(orders.records).toHaveLength(1);
    expect(orders.records[0]).toMatchObject({
      creatorId,
      inboundMessageId: `m-${String(counter)}`,
      turn: { order: asked },
    });
    expect(await drafts(id)).toHaveLength(1);

    await fanWrites('c-kept', 'Trois minutes');
    composer.next = { kind: 'held', reason: 'no_reply', detail: [], costUsd: 0 };
    await ordering.jobs.respond({ creatorId, conversationId: id, correlationId: 'test' }, NO_LOG);
    expect(composer.inputs.at(-1)).toMatchObject({ openCustomOrder: asked });
    // Nothing about his order on that turn: nothing kept.
    expect(orders.records).toHaveLength(1);
  });

  it('hands her the hour of a cam he paid, never his Instagram pseudo nor its kind (Charles 23/12)', async () => {
    const id = await fanWrites('c-paid-cam', "C'est quand notre cam ?");
    const startsAt = new Date('2027-01-07T20:30:00Z');
    const endsAt = new Date('2027-01-07T20:45:00Z');
    const [conversation] = await test.admin.db
      .select({ fanId: schema.conversations.fanId })
      .from(schema.conversations)
      .where(eq(schema.conversations.id, id));
    orders.paid.set(conversation?.fanId ?? '', [
      { startsAt, endsAt, camKind: 'dressed', instagram: 'pseudo_invente' },
    ]);
    composer.next = { kind: 'held', reason: 'no_reply', detail: [], costUsd: 0 };
    await ordering.jobs.respond({ creatorId, conversationId: id, correlationId: 'test' }, NO_LOG);
    expect(composer.inputs.at(-1)?.paidCams).toEqual([{ startsAt, endsAt, voiceOnly: false }]);
    expect(JSON.stringify(composer.inputs.at(-1))).not.toContain('pseudo_invente');
  });

  it('without the store, reads no order and keeps nothing (ADR 0090 as before)', async () => {
    const id = await fanWrites('c-unkept', 'Une vidéo perso ?');
    composer.next = { kind: 'held', reason: 'no_reply', detail: [], costUsd: 0 };
    await respond(id);
    expect(composer.inputs.at(-1)).not.toHaveProperty('openCustomOrder');
  });
});
