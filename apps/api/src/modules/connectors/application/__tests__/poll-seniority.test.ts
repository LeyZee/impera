import {
  ConnectorConfigSchema,
  CreatorIdSchema,
  PlatformAccountIdSchema,
  type ConversationSeniority,
  type ConversationSnapshot,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { ConnectorError } from '../../domain/platform-connector';
import type { AccountStore, ConnectorAccount, FanSeniorityStore, PlatformFanKey } from '../../domain/ports';
import type { SeniorityReading } from '../../domain/seniority';
import { FakeConnector } from '../../infra/fake/FakeConnector';
import { createPollJob, SENIORITY_READS_PER_POLL } from '../poll';

/** « Fan repris » (03/12/2026): each fan's seniority read once by the poll. Invented fans and dates. */
const hers = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000d1');
const accountId = PlatformAccountIdSchema.parse('0199f2a0-0000-7000-8000-0000000000d2');
const now = new Date('2026-12-03T12:00:00Z');
const firstPollAt = new Date('2026-11-30T09:00:00Z');
const longAgo = '2026-05-01T10:00:00.000Z';

/** A platform that dates each conversation and reads a fan's subscription from his conversation's stats. */
class SeniorityConnector extends FakeConnector {
  override readonly capabilities = { ...new FakeConnector().capabilities, fanProfile: true };
  startedAt: string | undefined = longAgo;
  note: string | undefined;
  subscribedAt: string | null = longAgo;
  failure: ConnectorError | null = null;
  reads = 0;

  override async listConversations(opts: { since?: Date; limit?: number }): Promise<ConversationSnapshot[]> {
    const listed = await super.listConversations(opts);
    const { startedAt, note } = this;
    return listed.map((snapshot) => ({
      ...snapshot,
      ...(startedAt === undefined ? {} : { startedAt }),
      ...(note === undefined ? {} : { note }),
    }));
  }

  getConversationSeniority(): Promise<ConversationSeniority> {
    this.reads += 1;
    return this.failure === null
      ? Promise.resolve({ subscribedAt: this.subscribedAt })
      : Promise.reject(this.failure);
  }
}

const unused = (): Promise<never> => Promise.reject(new Error('not used by this job'));

function setup(options: { unread?: boolean; firstPollAt?: Date | null; fans?: number } = {}) {
  const held: ConnectorAccount = {
    id: accountId,
    creatorId: hers,
    platform: 'reveal',
    sessionState: 'valid',
    lastPollAt: null,
    firstPollAt: options.firstPollAt === undefined ? firstPollAt : options.firstPollAt,
    consecutiveErrors: 0,
    pausedUntil: null,
    config: ConnectorConfigSchema.parse({}),
  };
  const firstRead: Date[] = [];
  /** How many first reads were kept when each message was ingested. */
  const firstReadsAtIngest: number[] = [];
  const accounts: AccountStore = {
    listPollable: unused,
    creatorOf: unused,
    listSyncable: unused,
    get: () => Promise.resolve(held),
    sessionOf: unused,
    recordPoll: () => Promise.resolve(),
    recordFirstRead: (_c, _i, at) => {
      firstRead.push(at);
      return Promise.resolve();
    },
    recordProfile: () => Promise.resolve(),
    profileBioOf: unused,
    recordFailure: () => Promise.resolve(),
    setSessionState: () => Promise.resolve(),
    storeSession: unused,
    recordRefusedSession: unused,
    publish: unused,
  };
  const recorded: { key: PlatformFanKey; reading: SeniorityReading }[] = [];
  const seniority: FanSeniorityStore = {
    seniorityUnread: () => Promise.resolve(options.unread ?? true),
    recordSeniority: (key, reading) => {
      recorded.push({ key, reading });
      return Promise.resolve();
    },
  };
  const notes: { platformFanId: string; note: string }[] = [];
  const connector = new SeniorityConnector({ now: () => now });
  connector.enqueueInbound({
    conversationId: 'conv_a',
    fanId: 'fan_a',
    fanDisplayName: 'Fan A',
    text: 'coucou',
  });
  for (let index = 1; index < (options.fans ?? 1); index += 1)
    connector.enqueueInbound({
      conversationId: `conv_${String(index)}`,
      fanId: `fan_${String(index)}`,
      fanDisplayName: `Fan ${String(index)}`,
      text: 'coucou',
    });
  const job = createPollJob({
    accounts,
    resolver: { platforms: ['reveal'], forAccount: () => Promise.resolve(connector) },
    ingest: () => {
      firstReadsAtIngest.push(firstRead.length);
      return Promise.resolve({ isNew: true });
    },
    clock: { now: () => now },
    seniority,
    fanNotes: {
      keepPlatformNotes: (_account, read) => {
        notes.push(...read);
        return Promise.resolve(read.length);
      },
      keepPresence: () => Promise.resolve(),
    },
  });
  const run = () =>
    job(
      { creatorId: hers, platformAccountId: accountId, correlationId: 'seniority' },
      { info: () => undefined, warn: () => undefined },
    );
  return { connector, recorded, notes, run, firstRead, firstReadsAtIngest };
}

describe('the poll reads each fan’s seniority once (fan repris)', () => {
  it('keeps his first subscription and says him resumed when his conversation started before her first read', async () => {
    const { connector, recorded, run } = setup();
    await run();
    expect(connector.reads).toBe(1);
    expect(recorded).toEqual([
      {
        key: { creatorId: hers, platformAccountId: accountId, platformFanId: 'fan_a' },
        reading: { platformSince: new Date(longAgo), resumed: true },
      },
    ]);
  });

  it('keeps the team’s note that came with the list, and nothing when the platform does not say', async () => {
    const { connector, notes, run } = setup();
    await run();
    expect(notes).toEqual([]);
    connector.note = 'note inventée';
    await run();
    expect(notes).toEqual([{ platformFanId: 'fan_a', note: 'note inventée' }]);
  });

  it('never asks the platform again for a fan already read', async () => {
    const { connector, recorded, run } = setup({ unread: false });
    await run();
    expect(connector.reads).toBe(0);
    expect(recorded).toEqual([]);
  });

  it('takes this very poll as her first read when none went through yet', async () => {
    // Her first read: a conversation there already, even an hour old, was followed by people first.
    const first = setup({ firstPollAt: null });
    first.connector.startedAt = '2026-12-03T11:00:00.000Z';
    await first.run();
    expect(first.recorded[0]?.reading.resumed).toBe(true);
    // After it: a conversation that started since is not resumed, however old his subscription.
    const later = setup();
    later.connector.startedAt = '2026-12-01T11:00:00.000Z';
    await later.run();
    expect(later.recorded[0]?.reading).toEqual({ platformSince: new Date(longAgo), resumed: false });
  });

  it('keeps nothing on a failed read, and stops the poll on an expired session', async () => {
    const failed = setup();
    failed.connector.failure = new ConnectorError('transient', 'down');
    await failed.run();
    expect(failed.recorded).toEqual([]);
    const expired = setup();
    expired.connector.failure = new ConnectorError('session_expired', 'gone');
    await expired.run();
    expect(expired.recorded).toEqual([]);
  });

  it('reads the conversation’s start alone on a platform without the stats, and nothing when neither is said', async () => {
    const plain = setup();
    Object.assign(plain.connector, { capabilities: { ...plain.connector.capabilities, fanProfile: false } });
    await plain.run();
    expect(plain.connector.reads).toBe(0);
    expect(plain.recorded[0]?.reading).toEqual({ platformSince: new Date(longAgo), resumed: true });
    const silent = setup();
    Object.assign(silent.connector, {
      capabilities: { ...silent.connector.capabilities, fanProfile: false },
    });
    silent.connector.startedAt = undefined;
    await silent.run();
    expect(silent.recorded).toEqual([]);
  });

  it('reads the stats of a bounded number of fans per poll, the others at a later poll', async () => {
    const { connector, recorded, run } = setup({ fans: SENIORITY_READS_PER_POLL + 5 });
    await run();
    expect(connector.reads).toBe(SENIORITY_READS_PER_POLL);
    // Past the bound nothing is kept: a reading without his subscription would stay for good.
    expect(recorded).toHaveLength(SENIORITY_READS_PER_POLL);
  });

  it('keeps her account’s first read before its first poll ingests anything, once (relecture Bilan)', async () => {
    // The answer a message of this poll sets off already reads him older than her first read: never « nouveau ».
    const first = setup({ firstPollAt: null });
    await first.run();
    expect(first.firstRead).toEqual([now]);
    expect(first.firstReadsAtIngest).toEqual([1]);
    const later = setup();
    await later.run();
    expect(later.firstRead).toEqual([]);
  });
});
