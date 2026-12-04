import { ConnectorConfigSchema, CreatorIdSchema, PlatformAccountIdSchema } from '@impera/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { createFakeReveal, type FakeReveal } from '../../../../__tests__/fake-reveal/server';
import type { AccountStore, ConnectorAccount } from '../../domain/ports';
import { MemorySendJournal } from '../../infra/__tests__/memory-send-journal';
import type { RevealFetch } from '../../infra/reveal/client';
import { RevealApiConnector } from '../../infra/reveal/connector';
import { createPollJob } from '../poll';

/**
 * The real `RevealApiConnector` against FakeReveal, behind the real poll job, with Reveal's answer changed on the way
 * (grande recette 04/12). Invented data.
 */

const hers = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000e1');
const accountId = PlatformAccountIdSchema.parse('0199f2a0-0000-7000-8000-0000000000e2');

let fakes: FakeReveal[] = [];
afterEach(async () => {
  await Promise.all(fakes.map((fake) => fake.app.close()));
  fakes = [];
});

const JsonSchema = z.record(z.string(), z.unknown());
type Json = z.infer<typeof JsonSchema>;
/** A list item as the test edits it: its conversation and member as plain objects. */
const ItemSchema = z.looseObject({ conversation: JsonSchema, member: JsonSchema });

/** FakeReveal's fetch, its JSON answer changed by `edit` on the URLs `match` picks. */
function tampered(
  fake: FakeReveal,
  match: (url: string) => boolean,
  edit: (body: Json) => Json,
): RevealFetch {
  return async (url, init) => {
    const response = await fake.fetch(url, init);
    if (!match(url) || response.status !== 200) return response;
    const body = edit(JsonSchema.parse(JSON.parse(await response.text())));
    return {
      status: response.status,
      headers: response.headers,
      text: () => Promise.resolve(JSON.stringify(body)),
    };
  };
}

function setup(fake: FakeReveal, fetch: RevealFetch, lastPollAt: Date) {
  const connector = new RevealApiConnector({
    session: {
      v: 1,
      bearer: fake.authorization.slice('Bearer '.length),
      userId: fake.userId,
      modelId: fake.modelId,
      userAgent: 'Mozilla/5.0 (test)',
      capturedAt: '2026-10-01T00:00:00.000Z',
    },
    fetch,
    baseUrl: 'https://reveal.test',
    sleep: () => Promise.resolve(),
    now: () => fake.now(),
    sends: new MemorySendJournal(),
  });
  const unused = (): Promise<never> => Promise.reject(new Error('unused'));
  let held: ConnectorAccount = {
    id: accountId,
    creatorId: hers,
    platform: 'reveal',
    sessionState: 'valid',
    lastPollAt,
    firstPollAt: new Date('2026-10-01T00:00:00Z'),
    profileBioReadAt: new Date(fake.now().getTime() + 3_600_000),
    consecutiveErrors: 0,
    pausedUntil: null,
    config: ConnectorConfigSchema.parse({}),
  };
  const accounts: AccountStore = {
    listPollable: unused,
    creatorOf: unused,
    listSyncable: unused,
    get: () => Promise.resolve(held),
    sessionOf: unused,
    recordFirstRead: () => Promise.resolve(),
    recordPoll: (_c, _i, at) => {
      held = { ...held, lastPollAt: at, consecutiveErrors: 0, pausedUntil: null };
      return Promise.resolve();
    },
    recordProfileBio: () => Promise.resolve(),
    profileBioOf: unused,
    recordFailure: (_c, _i, state) => {
      held = { ...held, ...state };
      return Promise.resolve();
    },
    setSessionState: (_c, _i, to) => {
      held = { ...held, sessionState: to };
      return Promise.resolve();
    },
    storeSession: unused,
    recordRefusedSession: unused,
    publish: () => Promise.resolve(),
  };
  const ingested: { conversation: string; text: string }[] = [];
  const job = createPollJob({
    accounts,
    resolver: { platforms: ['reveal'], forAccount: () => Promise.resolve(connector) },
    ingest: (input) => {
      ingested.push({ conversation: input.platformConversationId, text: input.message.text });
      return Promise.resolve({ isNew: true });
    },
    clock: { now: () => fake.now() },
  });
  const run = () =>
    job(
      { creatorId: hers, platformAccountId: accountId, correlationId: 'probe' },
      { info: () => undefined, warn: () => undefined },
    );
  return { run, ingested, account: () => held, connector };
}

async function scenario(fake: FakeReveal, events: object[]): Promise<void> {
  const answer = await fake.app.inject({ method: 'POST', url: '/__scenario', payload: { events } });
  expect(answer.statusCode).toBe(200);
}
async function advance(fake: FakeReveal, ms: number): Promise<void> {
  await fake.app.inject({ method: 'POST', url: '/__clock', payload: { advanceMs: ms } });
}

describe('the poll against Reveal', () => {
  it('reads past a conversation with no message at the top of the list', async () => {
    const fake = createFakeReveal();
    fakes.push(fake);
    const t0 = fake.now();
    await scenario(fake, [{ type: 'fan_message', conversationId: 'conv_03', text: 'tu es là ?' }]);
    await advance(fake, 90_000);
    const fetch = tampered(
      fake,
      (url) => url.includes('/conversations/model?') && !url.includes('cursor='),
      (body) => {
        const data = z.array(ItemSchema).parse(body['data']);
        const top = data[0];
        if (top === undefined) return body;
        // A new subscriber, the conversation made but empty (the shape seen on 15/11), at the top of the list.
        const without = (object: Json, keys: readonly string[]): Json =>
          Object.fromEntries(Object.entries(object).filter(([key]) => !keys.includes(key)));
        const conversation = without(top.conversation, ['lastMessageId']);
        const rest = without(top, ['lastMessage', 'lastMessageAuthor']);
        const empty = {
          ...rest,
          conversation: { ...conversation, id: 'conv_new', lastMessageAt: null, memberId: 'fan_new' },
          member: { ...top.member, id: 'fan_new' },
        };
        return { ...body, data: [empty, ...data] };
      },
    );
    const { run, ingested } = setup(fake, fetch, new Date(t0.getTime() - 60_000));
    await run();
    expect(ingested.map((row) => row.text)).toContain('tu es là ?');
  });
});
