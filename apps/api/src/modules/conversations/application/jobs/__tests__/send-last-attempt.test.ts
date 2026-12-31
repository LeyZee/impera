import {
  ConversationIdSchema,
  CreatorIdSchema,
  DomainError,
  DraftIdSchema,
  FanIdSchema,
  PlatformAccountIdSchema,
  type DraftStatus,
  type FanFlags,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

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
import { createSendJob } from '../send';

/**
 * The last attempt of `conversation.send` that dies outside the platform's answer (a database cut, a bug) closes the
 * send as failed, so the conversation leaves `sending` for `error` (grande recette 04/12).
 *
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

function world(
  send: OutboundSender['sendText'],
  flags: FanFlags | null = {},
  blockedReason: () => Promise<null> = () => Promise.resolve(null),
  insertIfNew: () => Promise<boolean> = () => Promise.resolve(true),
) {
  const changes: StatusChange[] = [];
  const failures: { readonly error: string; readonly isFinal: boolean | undefined }[] = [];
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
      insertIfNew,
      countForDraft: () => Promise.resolve(0),
      textsForDraft: unused,
      find: unused,
      setWithdrawal: unused,
      lastOutboundAt: unused,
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
      lock: () => Promise.resolve(draft),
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
      unsureSend: unused,
      refusedTexts: () => Promise.resolve(new Set()),
      fanSignsSince: unused,
      timeWasterRecorded: unused,
      scriptsExhaustedSaid: unused,
      shortSilence: unused,
      abandonTeases: unused,
      salesState: unused,
    },
    jobs: { enqueue: () => Promise.resolve() },
    gate: {
      blockedReason,
      lastVisit: () => Promise.resolve(null),
      isReadByKey: () => Promise.resolve(false),
      canSendByKey: () => Promise.resolve(false),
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
    sendStep: unused,
    verifySent: () => Promise.resolve({ status: 'not_found' }),
  };
  const job = createSendJob({ uow, clock: { now: () => now }, sender });
  const logger = { info: () => undefined, warn: () => undefined };
  const payload = {
    creatorId: conversation.creatorId,
    conversationId: conversation.id,
    draftId: draft.id,
    correlationId: 'corr-1',
  };
  return { changes, failures, run: (attempt: number) => job(payload, logger, attempt) };
}

describe('conversation.send, a last attempt that dies outside the send', () => {
  it('closes the send as failed when the database fails at every attempt', async () => {
    let sent = 0;
    const { changes, failures, run } = world(
      () => {
        sent += 1;
        return Promise.resolve({
          messageRef: { platform: 'reveal', id: 'msg_1' },
          sentAt: now.toISOString(),
        });
      },
      {},
      () => Promise.reject(new Error('Connection terminated unexpectedly')),
    );
    for (let attempt = 1; attempt <= MAX_SEND_ATTEMPTS; attempt += 1) {
      await expect(run(attempt)).rejects.toThrow('Connection terminated');
    }
    expect(sent).toBe(0);
    expect(changes.map((change) => change.status)).toEqual(['failed']);
    expect(failures).toEqual([{ error: 'send_error', isFinal: true }]);
  });

  it('closes it as failed when the platform refused four times and the last attempt dies on the database', async () => {
    let attemptNow = 0;
    const { changes, failures, run } = world(
      () => Promise.reject(new DomainError('connector_transient', 'La plateforme a refusé l’opération')),
      {},
      () => (attemptNow === MAX_SEND_ATTEMPTS ? Promise.reject(new Error('db down')) : Promise.resolve(null)),
    );
    for (let attempt = 1; attempt <= MAX_SEND_ATTEMPTS; attempt += 1) {
      attemptNow = attempt;
      await expect(run(attempt)).rejects.toThrow();
    }
    expect(failures.map((failure) => failure.isFinal)).toEqual([false, false, false, false, true]);
    expect(changes.map((change) => change.status)).toEqual(['failed']);
  });

  it('an attempt that dies after the platform took the bubble: every retry sends it under the same key, never twice', async () => {
    // The platform as the connector promises it (spec § 5): one message per key, a second call answers the first.
    const delivered = new Map<string, string>();
    const keys: string[] = [];
    let records = 0;
    const { changes, run } = world(
      (_conversation, text, key) => {
        keys.push(key);
        if (!delivered.has(key)) delivered.set(key, text);
        return Promise.resolve({
          messageRef: { platform: 'reveal', id: `msg_${key}` },
          sentAt: now.toISOString(),
        });
      },
      {},
      undefined,
      // The first record of what the platform took dies: the process lost its database right after the send.
      () => {
        records += 1;
        return records === 1
          ? Promise.reject(new Error('Connection terminated unexpectedly'))
          : Promise.resolve(true);
      },
    );
    await expect(run(1)).rejects.toThrow('Connection terminated');
    await run(2);
    expect(keys.length).toBeGreaterThanOrEqual(2);
    expect(new Set(keys).size).toBe(1);
    expect([...delivered.values()]).toEqual(['coucou toi']);
    expect(changes.map((change) => change.status)).not.toContain('failed');
  });
});
