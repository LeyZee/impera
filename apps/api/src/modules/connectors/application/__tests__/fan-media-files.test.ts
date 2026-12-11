import {
  ConnectorConfigSchema,
  CreatorIdSchema,
  PlatformAccountIdSchema,
  type FetchedMedia,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { ConnectorError } from '../../domain/platform-connector';
import type { AccountStore, ConnectorAccount } from '../../domain/ports';
import { FakeConnector } from '../../infra/fake/FakeConnector';
import { createFanMediaFiles } from '../fan-media-files';

// Everything below is invented (ADR 0010).
const hers = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000d1');
const accountId = PlatformAccountIdSchema.parse('0199f2a0-0000-7000-8000-0000000000d2');
const now = new Date('2026-12-10T12:00:00Z');

/** A platform that reads a fan's file, or fails as the test sets it. */
class FanFileConnector extends FakeConnector {
  override readonly capabilities = { ...new FakeConnector().capabilities, mediaDownload: true };
  outcome: FetchedMedia | ConnectorError = { bytes: 42, contentType: 'image/jpeg' };
  asked: string[] = [];

  fetchFanMedia(
    conversationRef: { id: string },
    messageRef: { id: string },
    mediaRef: { id: string },
  ): Promise<FetchedMedia> {
    this.asked.push(`${conversationRef.id}/${messageRef.id}/${mediaRef.id}`);
    return this.outcome instanceof ConnectorError
      ? Promise.reject(this.outcome)
      : Promise.resolve(this.outcome);
  }
}

const unused = (): Promise<never> => Promise.reject(new Error('not used here'));

function setup(sessionState: ConnectorAccount['sessionState'] = 'valid') {
  const held: ConnectorAccount = {
    id: accountId,
    creatorId: hers,
    platform: 'reveal',
    sessionState,
    lastPollAt: null,
    profileBioReadAt: null,
    consecutiveErrors: 0,
    pausedUntil: null,
    config: ConnectorConfigSchema.parse({}),
  };
  const failures: unknown[] = [];
  const accounts: AccountStore = {
    listPollable: unused,
    creatorOf: unused,
    listSyncable: unused,
    get: () => Promise.resolve(held),
    sessionOf: unused,
    recordPoll: () => Promise.resolve(),
    recordFirstRead: () => Promise.resolve(),
    recordProfileBio: () => Promise.resolve(),
    profileBioOf: unused,
    recordFailure: (_c, _i, state) => {
      failures.push(state);
      return Promise.resolve();
    },
    setSessionState: () => Promise.resolve(),
    storeSession: unused,
    recordRefusedSession: unused,
    publish: unused,
  };
  const connector = new FanFileConnector({ now: () => now });
  const files = createFanMediaFiles({
    accounts,
    resolver: { platforms: ['reveal'], forAccount: () => Promise.resolve(connector) },
    clock: { now: () => now },
  });
  const fetch = () =>
    files.fetch(
      {
        creatorId: hers,
        platformAccountId: accountId,
        platformConversationId: 'conv_test',
        platformMessageId: 'msg_test',
        platformMediaId: 'media_test',
        path: '/nowhere/file',
        correlationId: 'sight',
      },
      { info: () => undefined, warn: () => undefined },
    );
  return { connector, failures, fetch };
}

describe('a fan’s file read for the agent’s sight (ADR 0199)', () => {
  it('reads the file his message names, and says what it is', async () => {
    const { connector, fetch } = setup();
    expect(await fetch()).toEqual({ status: 'fetched', bytes: 42, contentType: 'image/jpeg' });
    expect(connector.asked).toEqual(['conv_test/msg_test/media_test']);
  });

  it('types each failure, and only a session or rate failure counts against the account', async () => {
    const { connector, failures, fetch } = setup();
    connector.outcome = new ConnectorError('not_found', 'gone');
    expect(await fetch()).toEqual({ status: 'gone' });
    connector.outcome = new ConnectorError('fatal', 'too large');
    expect(await fetch()).toEqual({ status: 'unreadable' });
    connector.outcome = new ConnectorError('transient', 'broken');
    expect(await fetch()).toEqual({ status: 'later' });
    expect(failures).toEqual([]);
    connector.outcome = new ConnectorError('rate_limited', 'wait');
    expect(await fetch()).toEqual({ status: 'unavailable', reason: 'rate_limited' });
    expect(failures).toHaveLength(1);
  });

  it('asks nothing of an account whose session is not valid', async () => {
    const { connector, fetch } = setup('expired');
    expect((await fetch()).status).toBe('unavailable');
    expect(connector.asked).toEqual([]);
  });
});
