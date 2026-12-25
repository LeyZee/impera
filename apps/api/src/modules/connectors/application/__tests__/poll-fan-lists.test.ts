import {
  ConnectorConfigSchema,
  CreatorIdSchema,
  PlatformAccountIdSchema,
  type PlatformFanList,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { ConnectorError } from '../../domain/platform-connector';
import type { AccountStore, ConnectorAccount } from '../../domain/ports';
import { FakeConnector } from '../../infra/fake/FakeConnector';
import { createPollJob, FAN_LISTS_EVERY_MINUTES } from '../poll';

const hers = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000c1');
const accountId = PlatformAccountIdSchema.parse('0199f2a0-0000-7000-8000-0000000000c2');
const now = new Date('2026-12-24T12:00:00Z');
const LIST: PlatformFanList = { id: 'l1', name: 'Fidèles', kind: 'automatic', fanIds: ['a'] };

class ListsConnector extends FakeConnector {
  override readonly capabilities = { ...new FakeConnector().capabilities, fanLists: true };
  answer: readonly PlatformFanList[] | ConnectorError = [LIST];
  reads = 0;

  listFanLists(): Promise<PlatformFanList[]> {
    this.reads += 1;
    return this.answer instanceof ConnectorError
      ? Promise.reject(this.answer)
      : Promise.resolve([...this.answer]);
  }
}

const unused = (): Promise<never> => Promise.reject(new Error('not used by this job'));

function setup({ due = true, kept = true } = {}) {
  const held: ConnectorAccount = {
    id: accountId,
    creatorId: hers,
    platform: 'reveal',
    sessionState: 'valid',
    lastPollAt: null,
    profileBioReadAt: now,
    consecutiveErrors: 0,
    pausedUntil: null,
    config: ConnectorConfigSchema.parse({}),
  };
  const recorded: (readonly PlatformFanList[])[] = [];
  const asked: Date[] = [];
  const warned: string[] = [];
  const failures: unknown[] = [];
  let polls = 0;
  const accounts: AccountStore = {
    listPollable: unused,
    creatorOf: unused,
    listSyncable: unused,
    get: () => Promise.resolve(held),
    sessionOf: unused,
    recordPoll: () => {
      polls += 1;
      return Promise.resolve();
    },
    recordFirstRead: () => Promise.resolve(),
    recordProfile: unused,
    profileBioOf: unused,
    recordFailure: (_c, _i, state) => {
      failures.push(state);
      return Promise.resolve();
    },
    setSessionState: (_c, _i, state) => {
      failures.push(state);
      return Promise.resolve();
    },
    storeSession: unused,
    recordRefusedSession: unused,
    publish: unused,
  };
  const connector = new ListsConnector({ now: () => now });
  const job = createPollJob({
    accounts,
    resolver: { platforms: ['reveal'], forAccount: () => Promise.resolve(connector) },
    ingest: () => Promise.resolve({ isNew: true }),
    fanLists: {
      fanListsDue: (_account, olderThan) => {
        asked.push(olderThan);
        return Promise.resolve(due);
      },
      recordFanLists: (_account, lists) => {
        recorded.push(lists);
        return Promise.resolve(kept);
      },
    },
    clock: { now: () => now },
  });
  const run = () =>
    job(
      { creatorId: hers, platformAccountId: accountId, correlationId: 'lists' },
      { info: () => undefined, warn: (_fields: object, message: string) => void warned.push(message) },
    );
  return { connector, recorded, asked, warned, failures, run, polls: () => polls };
}

describe('her lists of fans read at the poll (ADR 0209)', () => {
  it('reads them after his messages, no more often than its pace', async () => {
    const { recorded, asked, run } = setup();
    await run();
    expect(asked).toEqual([new Date(now.getTime() - FAN_LISTS_EVERY_MINUTES * 60_000)]);
    expect(recorded).toEqual([[LIST]]);
    const early = setup({ due: false });
    await early.run();
    expect(early.connector.reads).toBe(0);
  });

  it('keeps the last lists when the read fails or finds none, and the poll goes on', async () => {
    const down = setup();
    down.connector.answer = new ConnectorError('transient', 'down');
    await down.run();
    expect(down.recorded).toEqual([]);
    expect(down.failures).toEqual([]);
    expect(down.polls()).toBe(1);
    const none = setup({ kept: false });
    none.connector.answer = [];
    await none.run();
    expect(none.warned).toEqual([
      'poll: lists of fans not believed (none any more, or no known fan in them), the last ones are kept',
    ]);
    expect(none.polls()).toBe(1);
  });

  it('tells an expired session as anywhere else', async () => {
    const { connector, failures, polls, run } = setup();
    connector.answer = new ConnectorError('session_expired', 'gone');
    await run();
    expect(failures).toHaveLength(1);
    expect(polls()).toBe(0);
  });
});
