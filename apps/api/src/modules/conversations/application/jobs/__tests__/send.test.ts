import {
  ConversationIdSchema,
  CreatorIdSchema,
  DomainError,
  DraftIdSchema,
  FanIdSchema,
  PlatformAccountIdSchema,
  UserIdSchema,
  type DraftStatus,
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
  readonly scriptTexts?: SendDeps['scriptTexts'];
  /** Messages of the draft already out when the send starts, the last one at `lastSentAt`. */
  readonly alreadySent?: number;
  readonly lastSentAt?: Date;
}

function world(send: OutboundSender['sendText'], flags: FanFlags | null = {}, options: WorldOptions = {}) {
  const changes: StatusChange[] = [];
  const enqueued: { readonly task: string; readonly payload: unknown; readonly spec: unknown }[] = [];
  const sending = options.draft ?? draft;
  const failures: { readonly error: string; readonly isFinal: boolean | undefined }[] = [];
  const steps: string[] = [];
  let lastSentAt = options.lastSentAt ?? null;
  let current: Conversation = conversation;
  const tx: Transaction = {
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
      isAgeHoldCleared: unused,
      isAgentStopDue: unused,
    },
    messages: {
      insertIfNew: (message) => {
        lastSentAt = message.platformCreatedAt;
        return Promise.resolve(true);
      },
      countForDraft: () => Promise.resolve(options.alreadySent ?? 0),
      lastSentAtForDraft: () => Promise.resolve(lastSentAt),
      textsForDraft: unused,
      history: unused,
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
    sendStep: (_conversation, step) => {
      steps.push(step.stepRef);
      return Promise.resolve({
        messageRef: { platform: 'reveal', id: 'msg_step' },
        sentAt: now.toISOString(),
      });
    },
    verifySent: () => Promise.resolve({ status: 'not_found' }),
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
  return { changes, failures, enqueued, steps, run: (attempt: number) => job(payload, logger, attempt) };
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

  describe('the step whose video she shoots now (avenant du 24/12/2026 à l’ADR 0098)', () => {
    const shot: Draft = {
      ...draft,
      scriptStep: {
        scriptRef: 'seq-demo',
        stepIndex: 2,
        stepRef: 'step-demo-2',
        priceMinor: 1_700,
        hasMedia: true,
        idempotencyKey: 'script-step:conv_01:seq-demo:1:2',
        shootSeconds: 41,
      },
    };
    const sent = () =>
      Promise.resolve({
        messageRef: { platform: 'reveal' as const, id: 'msg_1' },
        sentAt: now.toISOString(),
      });

    it('sends her words, then the step only once the video’s length has passed, by a send of its own', async () => {
      const { enqueued, steps, changes, run } = world(sent, {}, { draft: shot });
      await run(1);
      expect(steps).toEqual([]);
      expect(changes).toEqual([]);
      expect(enqueued).toEqual([
        {
          task: 'conversation.send',
          payload: {
            creatorId: conversation.creatorId,
            conversationId: conversation.id,
            draftId: draft.id,
            correlationId: 'corr-1',
          },
          spec: {
            queueName: `conv:${conversation.id}`,
            maxAttempts: MAX_SEND_ATTEMPTS,
            runAt: new Date(now.getTime() + 41_000),
          },
        },
      ]);
    });

    it('keeps the same hour when a send resumes with her words already out', async () => {
      const { enqueued, steps, run } = world(
        sent,
        {},
        {
          draft: shot,
          alreadySent: 1,
          lastSentAt: new Date(now.getTime() - 10_000),
        },
      );
      await run(1);
      expect(steps).toEqual([]);
      expect(enqueued.map((job) => job.spec)).toEqual([
        {
          queueName: `conv:${conversation.id}`,
          maxAttempts: MAX_SEND_ATTEMPTS,
          runAt: new Date(now.getTime() + 31_000),
        },
      ]);
    });

    it('sends the step once her shoot is over', async () => {
      const { enqueued, steps, changes, run } = world(
        sent,
        {},
        {
          draft: shot,
          alreadySent: 1,
          lastSentAt: new Date(now.getTime() - 41_000),
        },
      );
      await run(1);
      expect(steps).toEqual(['step-demo-2']);
      expect(enqueued.filter((job) => job.task === 'conversation.send')).toEqual([]);
      expect(changes).toEqual([{ status: 'sent', decision: undefined }]);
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
