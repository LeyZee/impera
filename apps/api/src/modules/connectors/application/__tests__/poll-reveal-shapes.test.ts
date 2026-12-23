import {
  CONNECTOR_FORMAT_DRIFT_CODE,
  ConnectorConfigSchema,
  CreatorIdSchema,
  PlatformAccountIdSchema,
  type EventBody,
} from '@impera/contracts';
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
  const published: EventBody[] = [];
  const handoffs: { conversation: string; fan: string }[] = [];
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
    publish: (_creator, body) => {
      published.push(body);
      return Promise.resolve();
    },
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
    handOffUnreadable: (input) => {
      handoffs.push({ conversation: input.platformConversationId, fan: input.platformFanId });
      return Promise.resolve();
    },
  });
  const warned: unknown[] = [];
  const run = () =>
    job(
      { creatorId: hers, platformAccountId: accountId, correlationId: 'probe' },
      { info: () => undefined, warn: (fields) => void warned.push(fields) },
    );
  /** The places the poll told as changed, as it logged them. */
  const toldPlaces = () =>
    warned.flatMap((fields) => {
      const read = z.object({ places: z.array(z.string()) }).safeParse(fields);
      return read.success ? read.data.places : [];
    });
  const drifts = () =>
    published.filter((body) => body.type === 'error' && body.payload.code === CONNECTOR_FORMAT_DRIFT_CODE);
  return { run, ingested, handoffs, drifts, toldPlaces, account: () => held, connector };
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

/** The conversations of the test, each with one new message from its fan after the account's last poll. */
const THREE = ['conv_03', 'conv_04', 'conv_05'] as const;

async function threeWrote(fake: FakeReveal): Promise<Date> {
  const t0 = fake.now();
  await scenario(
    fake,
    THREE.map((conversationId) => ({
      type: 'fan_message',
      conversationId,
      text: `coucou ${conversationId}`,
    })),
  );
  await advance(fake, 90_000);
  return new Date(t0.getTime() - 60_000);
}

const messagesOf = (conversation: string) => (url: string) =>
  url.includes(`/conversations/${conversation}/messages`);
const listPage = (url: string) => url.includes('/conversations/model?');

/** Each item of `body.data` passed through `edit`, the others untouched; `pick` chooses which. */
function eachItem(pick: (item: z.infer<typeof ItemLike>) => boolean, edit: (item: Json) => Json) {
  return (body: Json): Json => {
    const data = z.array(ItemLike).parse(body['data']);
    return { ...body, data: data.map((item) => (pick(item) ? edit(item) : item)) };
  };
}
const ItemLike = z.looseObject({
  conversation: z.looseObject({ id: z.string() }).optional(),
  message: z.looseObject({}).optional(),
});

describe('the poll against Reveal, a shape that changed in part (L09-07)', () => {
  it('reads past fields Reveal added, and tells it once', async () => {
    const fake = createFakeReveal();
    fakes.push(fake);
    const lastPoll = await threeWrote(fake);
    const added = (item: Json): Json => ({
      ...item,
      ...(typeof item['message'] === 'object'
        ? { message: { ...JsonSchema.parse(item['message']), mood: 'x' } }
        : {}),
      reactions: [],
    });
    const fetch = tampered(
      fake,
      (url) => listPage(url) || url.includes('/messages'),
      eachItem(() => true, added),
    );
    const { run, ingested, handoffs, drifts, account } = setup(fake, fetch, lastPoll);
    await run();
    expect(ingested.map((row) => row.text).sort()).toEqual(THREE.map((id) => `coucou ${id}`));
    expect(handoffs).toEqual([]);
    expect(account().consecutiveErrors).toBe(0);
    await scenario(fake, [{ type: 'fan_message', conversationId: 'conv_03', text: 'encore là' }]);
    await advance(fake, 90_000);
    await run();
    expect(ingested.map((row) => row.text)).toContain('encore là');
    expect(drifts()).toHaveLength(1);
  });

  it('tells again a field Reveal adds at another place, never the same one twice (Sécurité 06/12)', async () => {
    const fake = createFakeReveal();
    fakes.push(fake);
    const lastPoll = await threeWrote(fake);
    let extra: Json = { reactions: [] };
    const fetch = tampered(
      fake,
      listPage,
      eachItem(
        () => true,
        (item) => ({ ...item, ...extra }),
      ),
    );
    const { run, drifts } = setup(fake, fetch, lastPoll);
    await run();
    await run();
    expect(drifts()).toHaveLength(1);
    extra = { reactions: [], pinned: false };
    await run();
    expect(drifts()).toHaveLength(2);
    await run();
    expect(drifts()).toHaveLength(2);
  });

  it('names only plain keys, and keeps a bounded number of places (Sécurité 10/12)', async () => {
    const fake = createFakeReveal();
    fakes.push(fake);
    const lastPoll = await threeWrote(fake);
    const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`extra_${String(i)}`, true]));
    const fetch = tampered(
      fake,
      listPage,
      eachItem(
        () => true,
        (item) => ({ ...item, byId: { 'id-7f3a-0001': 1 }, '42': true, ...many }),
      ),
    );
    const { run, toldPlaces, ingested } = setup(fake, fetch, lastPoll);
    await run();
    expect(ingested).toHaveLength(THREE.length);
    const places = toldPlaces();
    expect(places.length).toBeLessThanOrEqual(20);
    expect(places.some((place) => place.includes('7f3a') || place.endsWith('.42'))).toBe(false);
    expect(places).toContain('conversations.list:(unnamed field)');
    expect(places.every((place) => /^[a-z.]+:[A-Za-z0-9_.*() ]+$/u.test(place))).toBe(true);
  });

  it('hands a conversation whose messages no longer fit to a human, never reads them, and reads the others', async () => {
    const fake = createFakeReveal();
    fakes.push(fake);
    const lastPoll = await threeWrote(fake);
    const fetch = tampered(
      fake,
      messagesOf('conv_04'),
      eachItem(
        () => true,
        (item) => ({ ...item, message: { ...JsonSchema.parse(item['message']), createdAt: 1_700_000_000 } }),
      ),
    );
    const { run, ingested, handoffs, drifts, account } = setup(fake, fetch, lastPoll);
    const before = account().lastPollAt;
    await run();
    expect(ingested.map((row) => row.conversation)).not.toContain('conv_04');
    expect(ingested.map((row) => row.text).sort()).toEqual(['coucou conv_03', 'coucou conv_05']);
    expect(handoffs).toEqual([{ conversation: 'conv_04', fan: 'fan_04' }]);
    expect(account().consecutiveErrors).toBe(0);
    expect(account().lastPollAt).not.toEqual(before);
    expect(drifts()).toHaveLength(1);
  });

  it('hands a conversation whose item in the list no longer fits to a human, by its fan, and reads the others', async () => {
    const fake = createFakeReveal();
    fakes.push(fake);
    const lastPoll = await threeWrote(fake);
    const fetch = tampered(
      fake,
      listPage,
      eachItem(
        (item) => item.conversation?.id === 'conv_04',
        (item) => ({
          ...item,
          conversation: { ...JsonSchema.parse(item['conversation']), lastMessageAt: 'hier' },
        }),
      ),
    );
    const { run, ingested, handoffs, account } = setup(fake, fetch, lastPoll);
    await run();
    expect(ingested.map((row) => row.text).sort()).toEqual(['coucou conv_03', 'coucou conv_05']);
    expect(handoffs).toEqual([{ conversation: 'conv_04', fan: 'fan_04' }]);
    expect(account().consecutiveErrors).toBe(0);
  });

  it('stops the read when most conversations no longer read, without handing each over (Sécurité 06/12)', async () => {
    const fake = createFakeReveal();
    fakes.push(fake);
    const lastPoll = await threeWrote(fake);
    const fetch = tampered(
      fake,
      (url) => messagesOf('conv_03')(url) || messagesOf('conv_04')(url),
      eachItem(
        () => true,
        (item) => ({ ...item, message: { ...JsonSchema.parse(item['message']), createdAt: null } }),
      ),
    );
    const { run, handoffs, account } = setup(fake, fetch, lastPoll);
    const before = account().lastPollAt;
    await run();
    expect(handoffs).toEqual([]);
    expect(account().consecutiveErrors).toBe(1);
    expect(account().lastPollAt).toEqual(before);
  });

  it('stops the read when the list itself changed shape', async () => {
    const fake = createFakeReveal();
    fakes.push(fake);
    const lastPoll = await threeWrote(fake);
    const fetch = tampered(fake, listPage, (body) => ({ data: body['data'], next: null }));
    const { run, ingested, handoffs, account } = setup(fake, fetch, lastPoll);
    await run();
    expect(ingested).toEqual([]);
    expect(handoffs).toEqual([]);
    expect(account().consecutiveErrors).toBe(1);
  });
});

/** The page of the list put in the order `sort` gives: FakeReveal's twelve conversations fit in one. */
const reordered =
  (sort: (items: z.infer<typeof ItemLike>[]) => z.infer<typeof ItemLike>[]) =>
  (body: Json): Json => ({ ...body, data: sort(z.array(ItemLike).parse(body['data'])) });

/** The list cut into pages of `size`, each named by its cursor, whatever the page asked for. */
function pagesOf(fake: FakeReveal, size: number, order: (body: Json) => Json) {
  const asked: number[] = [];
  const fetch: RevealFetch = async (url, init) => {
    if (!listPage(url)) return fake.fetch(url, init);
    const address = new URL(url);
    const from = Number(address.searchParams.get('cursor') ?? '0');
    address.searchParams.delete('cursor');
    const response = await fake.fetch(address.toString(), init);
    const body = order(JsonSchema.parse(JSON.parse(await response.text())));
    const data = z.array(ItemLike).parse(body['data']);
    asked.push(from);
    const hasNextPage = from + size < data.length;
    return {
      status: response.status,
      headers: response.headers,
      text: () =>
        Promise.resolve(
          JSON.stringify({
            data: data.slice(from, from + size),
            pageInfo: { hasNextPage, endCursor: hasNextPage ? String(from + size) : null },
          }),
        ),
    };
  };
  return { fetch, asked };
}

/** An older conversation, one with a message, put on top of the others. */
const oldestFirst = reordered((items) => {
  const oldest = items.findLast((item) => item['lastMessage'] !== undefined && item['lastMessage'] !== null);
  return oldest === undefined ? items : [oldest, ...items.filter((item) => item !== oldest)];
});

describe('the poll against Reveal, a list in another order (ADR 0191, 21/12/2026)', () => {
  const coucous = THREE.map((id) => `coucou ${id}`);

  it('reads the messages behind an older conversation put on top, and tells the owners once', async () => {
    const fake = createFakeReveal();
    fakes.push(fake);
    const lastPoll = await threeWrote(fake);
    const { run, ingested, drifts, toldPlaces, account } = setup(
      fake,
      tampered(fake, listPage, oldestFirst),
      lastPoll,
    );
    await run();
    expect(ingested.map((row) => row.text).sort()).toEqual(coucous);
    expect(account().consecutiveErrors).toBe(0);
    expect(toldPlaces()).toEqual(['conversations.list:(order)']);
    await run();
    expect(drifts()).toHaveLength(1);
  });

  it('goes on past a page with nothing new once the order is lost', async () => {
    const fake = createFakeReveal();
    fakes.push(fake);
    const lastPoll = await threeWrote(fake);
    const { fetch, asked } = pagesOf(
      fake,
      4,
      reordered((items) => items.toReversed()),
    );
    const { run, ingested } = setup(fake, fetch, lastPoll);
    await run();
    expect(ingested.map((row) => row.text).sort()).toEqual(coucous);
    expect(asked).toEqual([0, 4, 8]);
  });

  it('stops at the first page that holds an older conversation while the order holds, and tells nothing', async () => {
    const fake = createFakeReveal();
    fakes.push(fake);
    const lastPoll = await threeWrote(fake);
    const { fetch, asked } = pagesOf(fake, 4, (body) => body);
    const { run, ingested, drifts } = setup(fake, fetch, lastPoll);
    await run();
    expect(ingested.map((row) => row.text).sort()).toEqual(coucous);
    expect(asked).toEqual([0]);
    expect(drifts()).toEqual([]);
  });

  it('reads no more than ten pages of a list out of order', async () => {
    const fake = createFakeReveal();
    fakes.push(fake);
    const lastPoll = await threeWrote(fake);
    const { fetch, asked } = pagesOf(fake, 2, (body) => {
      const data = z.array(ItemLike).parse(oldestFirst(body)['data']);
      return { ...body, data: [...data, ...data] };
    });
    await setup(fake, fetch, lastPoll).run();
    expect(asked).toHaveLength(10);
  });
});

describe('the poll against Reveal, a field nothing reads gone or changed (ADR 0191, 21/12/2026)', () => {
  it.each([true, false, 'changed'])('ignores the agency mass DM flag (%s) during a poll', async (flag) => {
    const fake = createFakeReveal();
    fakes.push(fake);
    const lastPoll = await threeWrote(fake);
    let read = false;
    const fetch = tampered(
      fake,
      (url) => url.endsWith(`/models/${fake.modelId}`),
      (body) => {
        read = true;
        return { ...body, agencyMassDmAutoDeleteEnabled: flag };
      },
    );
    const { run, ingested, drifts, toldPlaces } = setup(fake, fetch, lastPoll);
    await run();
    expect(read).toBe(true);
    expect(ingested.map((row) => row.text).sort()).toEqual(THREE.map((id) => `coucou ${id}`));
    expect(toldPlaces()).toEqual([]);
    expect(drifts()).toEqual([]);
  });

  it('still reports a new profile field alongside the agency mass DM flag', async () => {
    const fake = createFakeReveal();
    fakes.push(fake);
    const lastPoll = await threeWrote(fake);
    const fetch = tampered(
      fake,
      (url) => url.endsWith(`/models/${fake.modelId}`),
      (body) => ({ ...body, agencyMassDmAutoDeleteEnabled: true, futureSetting: false }),
    );
    const { run, drifts, toldPlaces } = setup(fake, fetch, lastPoll);
    await run();
    expect(toldPlaces()).toEqual(['models.get:futureSetting']);
    expect(drifts()).toHaveLength(1);
  });

  it('reads on, silently, when the list and her profile lose what Impera never uses', async () => {
    const fake = createFakeReveal();
    fakes.push(fake);
    const lastPoll = await threeWrote(fake);
    const without = (object: unknown, ...keys: string[]): Json =>
      Object.fromEntries(Object.entries(JsonSchema.parse(object)).filter(([key]) => !keys.includes(key)));
    const list = eachItem(
      () => true,
      (item) => ({
        ...without(item, 'model', 'modelCreatorNote'),
        conversation: { ...without(item['conversation'], 'isTeamPinned'), assignedInbox: 'principale' },
      }),
    );
    const listed = tampered(fake, listPage, list);
    const fetch: RevealFetch = async (url, init) => {
      const response = await listed(url, init);
      if (!/\/models\/[^/?]+$/u.test(url)) return response;
      const body = without(JSON.parse(await response.text()), 'currentRevenue', 'payoutOnHold');
      return { ...response, text: () => Promise.resolve(JSON.stringify(body)) };
    };
    const { run, ingested, handoffs, drifts, account } = setup(fake, fetch, lastPoll);
    await run();
    expect(ingested.map((row) => row.text).sort()).toEqual(THREE.map((id) => `coucou ${id}`));
    expect(handoffs).toEqual([]);
    expect(drifts()).toEqual([]);
    expect(account().consecutiveErrors).toBe(0);
  });
});
