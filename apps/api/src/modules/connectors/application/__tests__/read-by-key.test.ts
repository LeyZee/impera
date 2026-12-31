import {
  ConnectorConfigSchema,
  CreatorIdSchema,
  newId,
  PlatformAccountIdSchema,
  type ConversationSnapshot,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type { KeyConversationReader, KeyMessage, KeyReadAccount } from '../../domain/key-reading';
import type { SalesFeedFailure } from '../../domain/sales-feed';
import { CONVERSATIONS_PER_KEY_READ, createReadByKeyJob } from '../read-by-key';

const START = new Date('2026-12-01T18:00:00.000Z');

/** A backlog of `count` conversations, one message each, and what the job did of it. */
function world(count: number) {
  const state: {
    now: Date;
    failure: SalesFeedFailure | null;
    opened: string[];
    recorded: Date[];
    lists: number;
    messages: KeyMessage[];
    ingested: string[];
    warned: object[];
  } = {
    now: START,
    failure: null,
    opened: [],
    recorded: [],
    lists: 0,
    messages: [],
    ingested: [],
    warned: [],
  };
  const account: KeyReadAccount = {
    id: newId(PlatformAccountIdSchema),
    creatorId: newId(CreatorIdSchema),
    platform: 'reveal',
    sessionState: 'expired',
    lastPollAt: new Date(START.getTime() - 3_600_000),
    consecutiveErrors: 0,
    pausedUntil: null,
    config: ConnectorConfigSchema.parse({}),
    platformModelId: 'model_test_01',
    keyReadAt: null,
    keyReadProvedAt: START,
  };
  const snapshots = Array.from({ length: count }, (_, index): ConversationSnapshot => ({
    ref: { platform: 'reveal', id: `conv_${String(index)}` },
    fanRef: { platform: 'reveal', id: `fan_${String(index)}` },
    fanDisplayName: 'Léo',
    unreadCount: 1,
    // All at the same instant, as after a message sent to everyone.
    lastMessageAt: START.toISOString(),
  }));
  const reader: KeyConversationReader = {
    listConversations: () => {
      state.lists += 1;
      return Promise.resolve(
        state.failure === null ? { ok: true, value: snapshots } : { ok: false, failure: state.failure },
      );
    },
    readMessages: (conversation) => {
      state.opened.push(conversation.id);
      return Promise.resolve({ ok: true, value: state.messages });
    },
    fansPage: () => Promise.resolve({ ok: true, value: { fans: [], next: null } }),
    findSend: () => Promise.resolve({ ok: true, value: null }),
    offers: () => Promise.resolve({ ok: true, value: [] }),
    isByHand: () => Promise.resolve({ ok: true, value: null }),
  };
  const job = createReadByKeyJob({
    store: {
      linked: () => Promise.resolve(account),
      readable: () => Promise.resolve(account),
      fanOf: () => Promise.resolve(null),
      conversationOf: () => Promise.resolve(null),
      storedConversations: () => Promise.resolve([]),
      recordProof: () => Promise.resolve(),
      recordRead: (_account, at) => {
        state.recorded.push(at);
        return Promise.resolve();
      },
    },
    readerOf: () => Promise.resolve(reader),
    ingest: ({ message }) => {
      state.ingested.push(message.ref.id);
      return Promise.resolve({ isNew: true });
    },
    clock: { now: () => state.now },
  });
  const run = (minutes = 0) => {
    state.now = new Date(state.now.getTime() + minutes * 60_000);
    return job(
      { creatorId: account.creatorId, platformAccountId: account.id, correlationId: 'test' },
      {
        info: () => undefined,
        warn: (fields) => state.warned.push(fields),
      },
    );
  };
  return { state, run };
}

describe('connector.read_by_key', () => {
  it('reads a backlog of the same instant over several runs, and moves its date only at the end', async () => {
    const { state, run } = world(CONVERSATIONS_PER_KEY_READ + 5);
    await run();
    expect(state.opened).toHaveLength(CONVERSATIONS_PER_KEY_READ);
    expect(state.recorded).toEqual([]);
    await run(1);
    expect(new Set(state.opened).size).toBe(CONVERSATIONS_PER_KEY_READ + 5);
    expect(state.opened).toHaveLength(CONVERSATIONS_PER_KEY_READ + 5);
    expect(state.recorded).toEqual([state.now]);
  });

  it('never stores another fan’s words under this one, and says how many it left out', async () => {
    const { state, run } = world(1);
    const message = (id: string, platformFanId: string | null): KeyMessage => ({
      ref: { platform: 'reveal', id },
      conversationRef: { platform: 'reveal', id: 'conv_0' },
      direction: platformFanId === null ? 'outbound' : 'inbound',
      text: 'coucou',
      media: [],
      priceMinor: null,
      currency: null,
      isPaid: false,
      author: platformFanId === null ? 'human' : 'fan',
      createdAt: START.toISOString(),
      platformFanId,
    });
    state.messages = [message('his', 'fan_0'), message('hers', null), message('other', 'fan_9')];
    await run();
    expect(state.ingested).toEqual(['his', 'hers']);
    expect(state.warned).toEqual([expect.objectContaining({ otherFan: 1 })]);
  });

  it('waits as long as the platform says, an hour after a refusal, a minute after a silence', async () => {
    const { state, run } = world(1);
    const tried = async (failure: SalesFeedFailure, minutes: number) => {
      state.failure = failure;
      await run(600);
      const before = state.lists;
      await run(minutes);
      return state.lists > before;
    };
    expect(await tried({ kind: 'rate_limited', retryAfterMs: 5 * 60_000 }, 4)).toBe(false);
    expect(await tried({ kind: 'rate_limited', retryAfterMs: 5 * 60_000 }, 5)).toBe(true);
    expect(await tried({ kind: 'refused', errorKind: 'missing_access' }, 59)).toBe(false);
    expect(await tried({ kind: 'refused', errorKind: 'missing_access' }, 60)).toBe(true);
    expect(await tried({ kind: 'unreachable' }, 1)).toBe(true);
    expect(state.recorded).toEqual([]);
  });
});
