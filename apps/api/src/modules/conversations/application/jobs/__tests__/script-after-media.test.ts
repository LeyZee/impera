import {
  ConversationIdSchema,
  CreatorIdSchema,
  FanIdSchema,
  PlatformAccountIdSchema,
  type JobPayload,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type {
  ComposeInput,
  ComposeResult,
  Conversation,
  DraftComposer,
  Transaction,
  UnitOfWork,
} from '../../../domain/ports';
import { INITIAL_PROJECTION } from '../../../domain/projection';
import { createScriptAfterMediaJob } from '../script-after-media';

/**
 * The job of a message after the media (ADR 0112 § 9 bis) against a transaction kept in memory: only what it reads
 * and writes. Everything else throws, so a job that reaches for more fails the test. Everything is invented.
 */

const now = new Date('2026-12-04T21:02:00Z');
const stepSentAt = new Date('2026-12-04T21:00:00Z');
const unused = (): Promise<never> => Promise.reject(new Error('not used by this job'));

const conversation: Conversation = {
  ...INITIAL_PROJECTION,
  id: ConversationIdSchema.parse('0199f2a0-0000-7000-8000-0000000000e1'),
  creatorId: CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000e2'),
  platformAccountId: PlatformAccountIdSchema.parse('0199f2a0-0000-7000-8000-0000000000e3'),
  fanId: FanIdSchema.parse('0199f2a0-0000-7000-8000-0000000000e4'),
  platformConversationId: 'conv_demo',
  state: 'idle',
  lastInboundAt: new Date('2026-12-04T20:59:00Z'),
};

const payload: JobPayload<'conversation.script_after_media'> = {
  creatorId: conversation.creatorId,
  conversationId: conversation.id,
  correlationId: 'corr-1',
  scriptRef: 'seq-demo',
  stepRef: 'step-demo-2',
  stepIndex: 2,
  stepSentAt: stepSentAt.toISOString(),
  trigger: 'nudge',
};

const DRAFT: ComposeResult = { kind: 'draft', bubbles: ['Toujours là ?'], softViolations: [], costUsd: 0 };

function world(
  options: {
    readonly conversation?: Partial<Conversation>;
    readonly written?: boolean;
    readonly result?: ComposeResult;
  } = {},
) {
  const inserted: { readonly idempotencyKey: string; readonly bubbles: readonly string[] }[] = [];
  const inputs: ComposeInput[] = [];
  const current = { ...conversation, ...options.conversation };
  let saved: Conversation = current;
  const tx: Transaction = {
    conversations: {
      lockOrCreate: unused,
      lock: () => Promise.resolve(saved),
      saveProjection: (_id, projection) => {
        saved = { ...saved, ...projection };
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
      insertIfNew: unused,
      countForDraft: unused,
      textsForDraft: unused,
      find: unused,
      setWithdrawal: unused,
      lastOutboundAt: unused,
      history: () => Promise.resolve([]),
      forAgeWatch: unused,
      herRecent: unused,
      fanStats: () => Promise.resolve({ spentMinor: 0, firstMessageAt: stepSentAt }),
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
      lock: unused,
      openFor: unused,
      existsWithKey: () => Promise.resolve(options.written === true),
      paceSince: unused,
      insert: (draft) => {
        inserted.push({ idempotencyKey: draft.idempotencyKey, bubbles: draft.bubbles ?? [] });
        return Promise.resolve();
      },
      setStatus: unused,
      place: unused,
      rateLive: unused,
    },
    events: {
      append: () => Promise.resolve(1),
      publish: () => Promise.resolve(),
      list: unused,
      last: unused,
      alertsSince: unused,
      unsureSend: unused,
      refusedTexts: unused,
      fanSignsSince: unused,
      timeWasterRecorded: unused,
      scriptsExhaustedSaid: unused,
      shortSilence: unused,
      abandonTeases: unused,
      salesState: unused,
    },
    jobs: { enqueue: unused },
    gate: {
      blockedReason: () => Promise.resolve(null),
      lastVisit: () => Promise.resolve(null),
      isReadByKey: () => Promise.resolve(false),
      canSendByKey: () => Promise.resolve(false),
      fanFlags: unused,
    },
    switches: { lockCreator: unused, archived: unused, isOn: unused, setCreator: unused },
    automatic: { personaActive: unused, decided: unused, latestBlindTest: unused, recordBlindTest: unused },
    audit: { record: unused },
    scriptRuns: {
      latest: () => Promise.resolve(null),
      open: unused,
      save: unused,
      stalled: unused,
      unbought: unused,
    },
  };
  const uow: UnitOfWork = { inTenant: (_creatorId, work) => work(tx) };
  const composer: DraftComposer = {
    compose: (input) => {
      inputs.push(input);
      return Promise.resolve(options.result ?? DRAFT);
    },
  };
  const job = createScriptAfterMediaJob({
    uow,
    clock: { now: () => now },
    fans: { activeFacts: () => Promise.resolve([]), platformNote: () => Promise.resolve(null) },
    composer,
  });
  const logger = { info: () => undefined, warn: () => undefined };
  return { inserted, inputs, run: () => job(payload, logger) };
}

describe('conversation.script_after_media (ADR 0112 § 9 bis)', () => {
  it('asks the engine for the message after the media, and keeps its draft under one key per step and trigger', async () => {
    const { inserted, inputs, run } = world();
    await run();
    expect(inputs[0]?.afterMedia).toEqual({
      trigger: 'nudge',
      scriptRef: 'seq-demo',
      stepRef: 'step-demo-2',
      stepIndex: 2,
      stepSentAt,
    });
    expect(inserted).toEqual([
      {
        idempotencyKey: `script-after-media:${conversation.id}:seq-demo:2:nudge`,
        bubbles: ['Toujours là ?'],
      },
    ]);
  });

  it('falls when he wrote since the step, a human holds him, care is open, or it was already written', async () => {
    const cases = [
      { conversation: { lastInboundAt: new Date('2026-12-04T21:01:00Z') } },
      { conversation: { state: 'human' as const } },
      { conversation: { careSince: new Date('2026-12-04T20:00:00Z') } },
      { written: true },
    ];
    for (const options of cases) {
      const { inserted, inputs, run } = world(options);
      await run();
      expect(inputs).toEqual([]);
      expect(inserted).toEqual([]);
    }
  });

  it('writes nothing, never put off, when the engine does not write it', async () => {
    const { inserted, run } = world({
      result: { kind: 'held', reason: 'no_reply', detail: ['follow_up_quiet_hours'], costUsd: 0 },
    });
    await run();
    expect(inserted).toEqual([]);
  });
});
