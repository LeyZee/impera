import {
  ConversationIdSchema,
  CreatorIdSchema,
  DomainError,
  DraftIdSchema,
  FanIdSchema,
  MessageIdSchema,
  PlatformAccountIdSchema,
  UserIdSchema,
  type DraftStatus,
  type ExternalMessage,
  type FanFlags,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { SendRefused } from '../../../domain/errors';
import type {
  Conversation,
  Draft,
  DraftDecision,
  OutboundSender,
  Transaction,
  UnitOfWork,
} from '../../../domain/ports';
import { INITIAL_PROJECTION } from '../../../domain/projection';
import { MAX_SEND_ATTEMPTS } from '../../../domain/state-machine';
import { createSendJob, type SendDeps } from '../send';

/**
 * The send job against a transaction kept in memory: only what a send of one bubble reads and writes. Everything
 * else throws, so a send that reaches for more fails the test.
 */

const now = new Date('2026-11-20T21:00:00Z');
const unused = (): Promise<never> => Promise.reject(new Error('not used by a send'));

const conversation: Conversation = {
  ...INITIAL_PROJECTION,
  id: ConversationIdSchema.parse('0199f2a0-0000-7000-8000-0000000000c1'),
  creatorId: CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000c2'),
  platformAccountId: PlatformAccountIdSchema.parse('0199f2a0-0000-7000-8000-0000000000c3'),
  fanId: FanIdSchema.parse('0199f2a0-0000-7000-8000-0000000000c4'),
  platformConversationId: 'conv_01',
  state: 'sending',
  lastInboundAt: new Date('2026-11-20T20:58:00Z'),
};

const draft: Draft = {
  id: DraftIdSchema.parse('0199f2a0-0000-7000-8000-0000000000d1'),
  conversationId: conversation.id,
  status: 'approved',
  bubbles: ['coucou toi'],
  finalBubbles: null,
  createdAt: new Date('2026-11-20T20:59:00Z'),
  facts: [],
  scriptStep: null,
  placedAt: null,
  placedBy: null,
};

interface StatusChange {
  readonly status: DraftStatus;
  readonly decision: DraftDecision | undefined;
}

interface WorldOptions {
  readonly draft?: Draft;
  readonly excluded?: () => boolean;
  readonly sentCount?: number;
  readonly scriptTexts?: SendDeps['scriptTexts'];
  /** What the platform lists since the draft, and the ids our copy already has. */
  readonly live?: OutboundSender['messagesSince'];
  readonly known?: readonly string[];
}

function world(send: OutboundSender['sendText'], flags: FanFlags | null = {}, options: WorldOptions = {}) {
  const changes: StatusChange[] = [];
  const enqueued: { readonly task: string; readonly payload: unknown; readonly spec: unknown }[] = [];
  const sending = options.draft ?? draft;
  const failures: { readonly error: string; readonly isFinal: boolean | undefined }[] = [];
  let current: Conversation = conversation;
  const tx: Transaction = {
    ...(options.excluded !== undefined && {
      audience: {
        of: () => Promise.resolve({ entrusted: false, excluded: options.excluded?.() === true }),
        stopAfter: () => Promise.resolve(null),
      },
    }),
    conversations: {
      lockOrCreate: unused,
      lock: () => Promise.resolve(current),
      saveProjection: (_id, projection) => {
        current = { ...current, ...projection };
        return Promise.resolve();
      },
      idsInMode: unused,
      idsAfter: unused,
      idsInState: unused,
      idOfFan: unused,
      isHeldBy: unused,
      isHeldByRefusal: () => Promise.resolve(false),
      isHeldByOutage: () => Promise.resolve(false),
      isAgeHoldCleared: unused,
      isAgentStopDue: unused,
      isPersonaHoldDue: unused,
    },
    messages: {
      insertIfNew: () => Promise.resolve(true),
      countForDraft: () => Promise.resolve(options.sentCount ?? 0),
      textsForDraft: unused,
      history: () =>
        Promise.resolve(
          (options.known ?? []).map((platformMessageId) => ({
            id: MessageIdSchema.parse('0199f2a0-0000-7000-8000-0000000000e1'),
            direction: 'outbound' as const,
            author: 'human' as const,
            text: '',
            at: now,
            priceMinor: null,
            isPaid: false,
            platformMessageId,
            media: [],
            origin: null,
          })),
        ),
      forAgeWatch: unused,
      herRecent: unused,
      fanStats: unused,
    },
    cardReads: {
      pace: unused,
      toRead: unused,
      markRead: unused,
      reread: unused,
      barred: unused,
      evening: unused,
    },
    drafts: {
      lock: () => Promise.resolve(sending),
      openFor: unused,
      existsWithKey: unused,
      paceSince: unused,
      insert: unused,
      setStatus: (_id, status, decision) => {
        changes.push({ status, decision });
        return Promise.resolve();
      },
      place: unused,
      rateLive: unused,
    },
    events: {
      append: (_conversation, body) => {
        if (body.type === 'send_failed') {
          failures.push({ error: body.payload.error ?? '', isFinal: body.payload.isFinal });
        }
        return Promise.resolve(1);
      },
      publish: () => Promise.resolve(),
      list: unused,
      last: unused,
      alertsSince: unused,
      someoneElseToday: unused,
      fanSignsSince: unused,
      timeWasterRecorded: unused,
      scriptsExhaustedSaid: unused,
      shortSilence: unused,
      abandonTeases: unused,
      salesState: unused,
    },
    jobs: {
      enqueue: (task, payload, spec) => {
        enqueued.push({ task, payload, spec });
        return Promise.resolve();
      },
    },
    gate: {
      blockedReason: () => Promise.resolve(null),
      lastVisit: () => Promise.resolve(null),
      isReadByKey: () => Promise.resolve(false),
      fanFlags: () => Promise.resolve(flags),
    },
    switches: { lockCreator: unused, archived: unused, isOn: unused, setCreator: unused },
    automatic: { personaActive: unused, decided: unused, latestBlindTest: unused, recordBlindTest: unused },
    audit: { record: unused },
    scriptRuns: { latest: unused, open: unused, save: unused, stalled: unused, unbought: unused },
  };
  const uow: UnitOfWork = { inTenant: (_creatorId, work) => work(tx) };
  const sender: OutboundSender = {
    sendText: send,
    sendMedia: unused,
    sendStep: () =>
      Promise.resolve({ messageRef: { platform: 'reveal', id: 'msg_step' }, sentAt: now.toISOString() }),
    verifySent: () => Promise.resolve({ status: 'not_found' }),
    ...(options.live !== undefined && { messagesSince: options.live }),
  };
  const job = createSendJob({
    uow,
    clock: { now: () => now },
    sender,
    ...(options.scriptTexts !== undefined && { scriptTexts: options.scriptTexts }),
  });
  const logger = { info: () => undefined, warn: () => undefined };
  const payload = {
    creatorId: conversation.creatorId,
    conversationId: conversation.id,
    draftId: draft.id,
    correlationId: 'corr-1',
  };
  return {
    changes,
    failures,
    enqueued,
    state: () => current.state,
    run: (attempt: number) => job(payload, logger, attempt),
  };
}

describe('conversation.send', () => {
  it('keeps who approved the draft, and when, once it is sent (recette REV-06)', async () => {
    const { changes, run } = world(() =>
      Promise.resolve({ messageRef: { platform: 'reveal', id: 'msg_1' }, sentAt: now.toISOString() }),
    );
    await run(1);
    expect(changes).toEqual([{ status: 'sent', decision: undefined }]);
  });

  it('keeps who approved the draft, and when, once it failed for good (recette REV-06)', async () => {
    const { changes, run } = world(() => Promise.reject(new SendRefused('connector_writes_disabled', 'non')));
    await run(1);
    expect(changes).toEqual([{ status: 'failed', decision: undefined }]);
  });

  it('a platform that does not answer fails the draft only after the last attempt (recette REV-01)', async () => {
    const outage = (): Promise<never> =>
      Promise.reject(new DomainError('connector_transient', 'La plateforme a refusé l’opération'));
    const { changes, failures, run } = world(outage);
    for (let attempt = 1; attempt < MAX_SEND_ATTEMPTS; attempt += 1) {
      await expect(run(attempt)).rejects.toThrow();
    }
    expect(changes).toEqual([]);
    await run(MAX_SEND_ATTEMPTS);
    expect(changes).toEqual([{ status: 'failed', decision: undefined }]);
    expect(failures.at(-1)).toEqual({ error: 'connector_transient', isFinal: true });
    expect(failures.filter((failure) => failure.isFinal === true)).toHaveLength(1);
  });

  describe('someone wrote on the platform just before the send', () => {
    const written = (over: Partial<ExternalMessage> = {}): ExternalMessage => ({
      ref: { platform: 'reveal', id: 'msg_live' },
      conversationRef: { platform: 'reveal', id: 'conv_01' },
      direction: 'outbound',
      author: 'human',
      text: 'réponse inventée',
      media: [],
      priceMinor: null,
      currency: null,
      isPaid: false,
      createdAt: '2026-11-20T20:59:30.000Z',
      ...over,
    });
    const attempt = async (options: WorldOptions) => {
      let sends = 0;
      const { changes, run } = world(
        () => {
          sends += 1;
          return Promise.resolve({
            messageRef: { platform: 'reveal', id: 'msg_1' },
            sentAt: now.toISOString(),
          });
        },
        {},
        options,
      );
      await run(1);
      return { sends, status: changes.at(-1)?.status };
    };

    it.each([
      ['a chatter answered him', written()],
      ['the fan wrote again', written({ direction: 'inbound', author: 'fan' })],
    ])('sends nothing when %s', async (_name, message) => {
      expect(await attempt({ live: () => Promise.resolve([message]) })).toEqual({
        sends: 0,
        status: 'expired',
      });
    });

    it('stops before the script step on a partial retry if a chatter wrote meanwhile', async () => {
      const job = world(
        unused,
        {},
        {
          live: () => Promise.resolve([written()]),
          draft: {
            ...draft,
            bubbles: ['bonjour'],
            scriptStep: {
              scriptRef: 'seq-demo',
              stepIndex: 2,
              stepRef: 'step-demo-2',
              priceMinor: 1700,
              hasMedia: true,
              idempotencyKey: 'script-step:conv_01:seq-demo:1:2',
            },
          },
          sentCount: 1,
        },
      );
      await job.run(2);
      expect(job.changes.map((change) => change.status)).toEqual(['expired']);
      expect(job.enqueued).toHaveLength(0);
    });

    it.each<[string, WorldOptions]>([
      ['nothing new is there', { live: () => Promise.resolve([]) }],
      ['our copy already had it', { live: () => Promise.resolve([written()]), known: ['msg_live'] }],
      ['it is one of ours', { live: () => Promise.resolve([written({ author: 'ai' })]) }],
    ])('sends as before when %s', async (_name, options) => {
      expect(await attempt(options)).toEqual({ sends: 1, status: 'sent' });
    });
  });

  describe('reading the conversation before each part', () => {
    const sent = () =>
      Promise.resolve({
        messageRef: { platform: 'reveal' as const, id: 'msg_1' },
        sentAt: now.toISOString(),
      });
    const down = () => Promise.reject(new Error('down'));

    it('sends only after a successful retry', async () => {
      let reads = 0;
      let sends = 0;
      const job = world(
        () => {
          sends += 1;
          return sent();
        },
        {},
        { live: () => (++reads === 1 ? down() : Promise.resolve([])) },
      );
      await expect(job.run(1)).rejects.toThrow();
      expect(sends).toBe(0);
      expect(job.changes).toHaveLength(0);
      await job.run(2);
      expect(sends).toBe(1);
      expect(job.state()).toBe('idle');
    });

    it('leaves the conversation to a person if the next read fails too', async () => {
      let sends = 0;
      const job = world(
        () => {
          sends += 1;
          return sent();
        },
        {},
        { live: down },
      );
      await expect(job.run(1)).rejects.toThrow();
      await job.run(2);
      expect(sends).toBe(0);
      expect(job.state()).toBe('human');
      expect(job.changes.map((c) => c.status)).toEqual(['expired']);
      expect(job.enqueued).toHaveLength(0);
    });

    it('reads again between bubbles and at the start of a partial retry', async () => {
      let reads = 0;
      const replies: string[] = [];
      const send: OutboundSender['sendText'] = (_conversation, text) => {
        replies.push(text);
        return sent();
      };
      const two = { ...draft, bubbles: ['bonjour', 'ça va ?'] };
      const first = world(
        send,
        {},
        { draft: two, live: () => (++reads === 1 ? Promise.resolve([]) : down()) },
      );
      await expect(first.run(1)).rejects.toThrow();
      expect(replies).toEqual(['bonjour']);
      const retry = world(send, {}, { draft: two, sentCount: 1, live: down });
      await retry.run(2);
      expect(replies).toEqual(['bonjour']);
      expect(retry.state()).toBe('human');
    });
  });

  describe('the messages after a step of her script (ADR 0112 § 9 bis)', () => {
    const withStep: Draft = {
      ...draft,
      scriptStep: {
        scriptRef: 'seq-demo',
        stepIndex: 2,
        stepRef: 'step-demo-2',
        priceMinor: 1_700,
        hasMedia: true,
        idempotencyKey: 'script-step:conv_01:seq-demo:1:2',
      },
    };
    const sent = () =>
      Promise.resolve({
        messageRef: { platform: 'reveal' as const, id: 'msg_1' },
        sentAt: now.toISOString(),
      });
    // Invented delays, chosen only to differ: the owner enters hers (rule 8 bis).
    const on = { enabled: true, justAfterSeconds: 53, unreadSeconds: 709, readNotBoughtSeconds: 467 };

    it('expires a withdrawn draft before reading the platform, even if the read would fail', async () => {
      let reads = 0;
      const job = world(
        unused,
        {},
        {
          excluded: () => true,
          live: () => {
            reads++;
            return unused();
          },
        },
      );
      await job.run(1);
      expect(reads).toBe(0);
      expect(job.changes.at(-1)?.status).toBe('expired');
    });

    it('respects a manual withdrawal at each bubble and on resuming a script', async () => {
      let excluded = false;
      const replies: string[] = [];
      const first = world(
        (_conversation, text) => {
          replies.push(text);
          excluded = true;
          return sent();
        },
        {},
        { draft: { ...draft, bubbles: ['bonjour', 'comment ça va ?'] }, excluded: () => excluded },
      );
      await first.run(1);
      expect(replies).toEqual(['bonjour']);
      expect(first.changes.at(-1)?.status).toBe('expired');

      const resumed = world(
        unused,
        {},
        {
          draft: withStep,
          sentCount: 1,
          excluded: () => excluded,
          scriptTexts: { of: () => Promise.resolve(on) },
        },
      );
      await resumed.run(2);
      expect(resumed.changes.at(-1)?.status).toBe('expired');
      expect(resumed.enqueued).toHaveLength(0);
    });

    it('keeps edited human text separate from the agent’s step', async () => {
      const replies: string[] = [];
      const job = world(
        (_conversation, text) => {
          replies.push(text);
          return sent();
        },
        {},
        { draft: { ...withStep, status: 'edited', finalBubbles: ['à bientôt'] }, excluded: () => true },
      );
      await job.run(1);
      expect(replies).toEqual(['à bientôt']);
      expect(job.changes.at(-1)?.status).toBe('expired');
    });

    it('distinguishes a change of list from a manual exclusion', async () => {
      const job = world(sent, {}, { excluded: () => false });
      await job.run(1);
      expect(job.changes.at(-1)?.status).toBe('sent');
    });

    it('queues « juste après » and the one nudge once the paid step left, at her delays, one key each', async () => {
      const { enqueued, run } = world(
        sent,
        {},
        {
          draft: withStep,
          scriptTexts: { of: () => Promise.resolve(on) },
        },
      );
      await run(1);
      const after = enqueued.filter((job) => job.task === 'conversation.script_after_media');
      expect(after).toEqual([
        {
          task: 'conversation.script_after_media',
          payload: {
            creatorId: conversation.creatorId,
            conversationId: conversation.id,
            correlationId: 'corr-1',
            scriptRef: 'seq-demo',
            stepRef: 'step-demo-2',
            stepIndex: 2,
            stepSentAt: now.toISOString(),
            trigger: 'just_after',
          },
          spec: {
            queueName: `conv:${conversation.id}`,
            jobKey: `conversation.script_after_media:${conversation.id}:seq-demo:2:just_after`,
            runAt: new Date(now.getTime() + 53_000),
          },
        },
        after[1],
      ]);
      // The one nudge, at the shorter of his two delays (« lu, pas acheté » here).
      expect(after[1]?.payload).toMatchObject({ trigger: 'nudge', stepIndex: 2 });
      expect(after[1]?.spec).toMatchObject({ runAt: new Date(now.getTime() + 467_000) });
    });

    it('queues nothing when her switch is off, unreadable, or the draft carries no step', async () => {
      const cases: WorldOptions[] = [
        { draft: withStep, scriptTexts: { of: () => Promise.resolve({ ...on, enabled: false }) } },
        { draft: withStep, scriptTexts: { of: () => Promise.reject(new Error('unreadable')) } },
        { draft: withStep },
        { scriptTexts: { of: () => Promise.resolve(on) } },
      ];
      for (const options of cases) {
        const { enqueued, changes, run } = world(sent, {}, options);
        await run(1);
        expect(enqueued.filter((job) => job.task === 'conversation.script_after_media')).toEqual([]);
        expect(changes).toEqual([{ status: 'sent', decision: undefined }]);
      }
    });
  });

  describe('his age in doubt (ADR 0178 § 2)', () => {
    const dispute = { since: '2026-11-20T20:59:30.000Z', by: 'policy' } as const;
    const doubt: FanFlags = { ageDisputed: dispute };
    const cases: readonly [string, FanFlags | null][] = [
      ['a doubt', doubt],
      ['a strong suspicion', { ageDisputed: { ...dispute, strong: true } }],
      [
        '« Bloquer et signaler » decided',
        {
          ...doubt,
          minorReport: {
            decidedAt: '2026-11-20T20:59:40.000Z',
            decidedBy: UserIdSchema.parse('0199f2a0-0000-7000-8000-0000000000e1'),
          },
        },
      ],
      ['limits that cannot be read', null],
    ];
    it.each(cases)(
      '%s: the approved draft expires and nothing leaves, whoever approved it',
      async (_name, flags) => {
        let sent = 0;
        const { changes, run } = world(() => {
          sent += 1;
          return Promise.resolve({
            messageRef: { platform: 'reveal', id: 'msg_1' },
            sentAt: now.toISOString(),
          });
        }, flags);
        await run(1);
        expect(sent).toBe(0);
        expect(changes.map((change) => change.status)).toEqual(['expired']);
      },
    );
  });
});
