import {
  ConversationIdSchema,
  CreatorIdSchema,
  newId,
  PlatformAccountIdSchema,
  SilentFansSchema,
  TeamMemberIdSchema,
  type MessageOrigin,
} from '@impera/contracts';
import { eq, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger, type Logger } from '../logger';
import { revealSalesFeed } from '../modules/connectors';
import { buildServer, type Server } from '../server';

import { createFakeCrm, FAKE_CRM_BASE_URL, FAKE_CRM_KEY, type FakeCrm } from './fake-reveal/crm';
import { testConfig } from './support/config';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const PASSWORD = 'correct horse battery';
const MODEL = 'model_test_01';
const DAY = 86_400_000;
type Who = 'owner' | 'manager' | 'stranger' | 'chatter' | 'off';

/**
 * « Jamais écrit » (ADR 0214): her subscribers read by the job on FakeReveal, then who never wrote through the real
 * routes and tables. Invented fans, texts and dates only (ADR 0010); nothing is ever written at the platform.
 */
describe('the subscribers who never wrote', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let crm: FakeCrm;
  let logger: Logger;
  let counter = 0;
  const start = Math.floor(Date.now() / 60_000) * 60_000;
  const nora = newId(CreatorIdSchema);
  const account = newId(PlatformAccountIdSchema);
  const cookies = new Map<Who, string>();
  const ids = new Map<Who, string>();
  const subscribed = new Map<string, string>();
  const ago = (days: number): Date => new Date(start - days * DAY);

  const call = (who: Who, method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
    server.inject({
      method,
      url: `/v1${url}`,
      headers: { cookie: cookies.get(who) ?? '', origin: DASHBOARD_ORIGIN },
      ...(payload === undefined ? {} : { payload }),
    });
  const list = async (who: Who = 'owner', query = '') => {
    const response = await call(who, 'GET', `/fans/silent${query}`);
    expect(response.statusCode, response.body).toBe(200);
    return SilentFansSchema.parse(response.json());
  };
  const names = async (who: Who = 'owner') => {
    const { recent, older, contacted } = await list(who);
    const of = (fans: readonly { displayName: string }[]) => fans.map((fan) => fan.displayName);
    return { recent: of(recent), older: of(older), contacted: of(contacted) };
  };
  const message = async (
    name: string,
    at: Date,
    direction: 'inbound' | 'outbound' = 'outbound',
    { origin, text = `mot ${String(counter)}` }: { origin?: MessageOrigin; text?: string } = {},
  ) => {
    counter += 1;
    const { conversationId } = await app.modules.conversations.ingestMessage({
      creatorId: nora,
      platformAccountId: account,
      platformConversationId: `conversation_${name}`,
      platformFanId: name,
      fanDisplayName: name,
      message: {
        ref: { platform: 'reveal', id: `silent-${String(counter)}` },
        conversationRef: { platform: 'reveal', id: `conversation_${name}` },
        direction,
        text,
        media: [],
        priceMinor: null,
        currency: null,
        isPaid: false,
        createdAt: at.toISOString(),
        ...(origin !== undefined && { origin }),
      },
      catchUp: true,
      correlationId: 'test',
    });
    return ConversationIdSchema.parse(conversationId);
  };
  /** Someone subscribed that long ago, whose conversation holds her welcome. */
  const arrives = (name: string, days: number) => {
    subscribed.set(name, ago(days).toISOString());
    return message(name, ago(days), 'outbound', { origin: 'welcome', text: 'Bienvenue' });
  };
  const readThere = async () => {
    crm.subscribers.set(
      MODEL,
      [...subscribed].map(([memberId, subscribedAt]) => ({ memberId, subscribedAt })),
    );
    await app.modules.connectors.jobs.readSubscribers(logger);
  };

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    crm = createFakeCrm();
    const config = testConfig({
      DATABASE_URL: test.appUrl,
      DATABASE_SERVICE_URL: test.serviceUrl,
      CREDENTIALS_ENCRYPTION_KEYS: `v1:${Buffer.alloc(32, 9).toString('base64')}`,
    });
    logger = createLogger(config);
    app = await createApp(config, logger, {
      salesFeeds: { reveal: revealSalesFeed(crm.fetch, FAKE_CRM_BASE_URL) },
    });
    server = await buildServer({ config, logger, routes: app.routes, readiness: app.readiness });
    const { db } = test.admin;
    await db
      .insert(schema.creators)
      .values({ id: nora, nameKey: 'nora', displayName: 'Nora', timezone: 'Europe/Paris' });
    await db.insert(schema.platformAccounts).values({
      id: account,
      creatorId: nora,
      platform: 'reveal',
      handle: 'compte_test',
      sessionState: 'expired',
      sessionOwner: MODEL,
      firstPollAt: ago(40),
      lastPollAt: ago(0),
    });
    for (const who of ['owner', 'manager', 'stranger', 'chatter', 'off'] as const) {
      const email = `${who}@example.test`;
      const { userId } = await createOwner(app.auth, app.db.db, { email, name: who, password: PASSWORD });
      ids.set(who, userId);
      if (who !== 'owner') {
        const memberId = newId(TeamMemberIdSchema);
        await db
          .update(schema.user)
          .set({ role: 'operator', creatorIds: who === 'stranger' ? [] : [nora] })
          .where(eq(schema.user.id, userId));
        await db.insert(schema.teamMembers).values({
          id: memberId,
          userId,
          teamRole: who === 'chatter' || who === 'off' ? 'chatter' : 'manager',
          firstName: 'Prénom',
          lastName: 'Inventé',
          displayName: `Membre ${who}`,
          country: 'BJ',
          timeZone: 'Africa/Porto-Novo',
          joinedOn: '2026-01-01',
        });
        if (who === 'chatter')
          await db.insert(schema.shifts).values({
            id: newId(z.uuid()),
            creatorId: nora,
            platformAccountId: account,
            memberId,
            startsAt: new Date(start - 3_600_000),
            endsAt: new Date(start + 6 * 3_600_000),
            createdBy: ids.get('owner') ?? '',
            updatedBy: ids.get('owner') ?? '',
          });
      }
      cookies.set(who, await signIn(server, email, PASSWORD));
    }
  }, 120_000);

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await crm.app.close();
    await test.close();
  });

  it('gives no number before her subscribers are read', async () => {
    expect(await list()).toMatchObject({ creators: [{ creatorId: nora, read: 'never' }] });
    // No key yet: the job leaves her as she is.
    await readThere();
    expect((await list()).creators[0]?.read).toBe('never');
    const saved = await call('owner', 'PUT', '/settings/sales-feeds/reveal/key', { key: FAKE_CRM_KEY });
    expect(saved.statusCode, saved.body).toBe(200);
    await test.admin.db.insert(schema.salesFeedModels).values({
      platform: 'reveal',
      platformModelId: MODEL,
      platformAccountId: account,
      creatorId: nora,
    });
    crm.subscribers.breakAt(0, 'silent');
    await readThere();
    expect((await list()).creators[0]?.read).toBe('stale');
    crm.subscribers.mend();
  });

  it('lists who came lately, who came before, and who was written to by somebody', async () => {
    await arrives('hier', 2);
    await arrives('mois', 30);
    await arrives('relance', 3);
    await message('relance', ago(1));
    await arrives('ecrit', 3);
    await message('ecrit', ago(2.5), 'inbound');
    await arrives('phrase', 3);
    await message('phrase', ago(2.9), 'inbound', { origin: 'hook' });
    await arrives('accueil', 0.01);
    await arrives('avant', 60);
    subscribed.set('inconnu', ago(2).toISOString());
    await readThere();
    expect(await names()).toEqual({ recent: ['hier'], older: ['mois'], contacted: ['relance'] });
    // Not read at all, or not from the start of his conversation.
    expect((await list()).creators).toEqual([{ creatorId: nora, read: 'ok', unknown: 2 }]);
  });

  it('waits for the end of the chain last read at the platform', async () => {
    await test.admin.db.insert(schema.welcomeReads).values({
      platformAccountId: account,
      creatorId: nora,
      steps: [
        { text: 'Un', mediaRefs: [], delaySeconds: 60 },
        { text: 'Deux', mediaRefs: [], delaySeconds: 120 },
      ],
      readAt: ago(0),
    });
    expect((await names()).recent).toEqual(['accueil', 'hier']);
  });

  it('leaves out a fan nobody may write to, blocked, in doubt on his age or whose subscription ended', async () => {
    for (const name of ['bloque', 'doute', 'stop', 'parti']) await arrives(name, 1);
    await readThere();
    expect((await names()).recent).toHaveLength(6);
    const { db } = test.admin;
    await db.execute(sql`
      insert into fan_platform_presence (fan_id, creator_id, blocked, read_at)
      select id, creator_id, true, now() from fans where platform_fan_id = 'bloque'`);
    await db.execute(sql`
      update fans set flags = '{"ageDisputed": {"at": "2026-11-01T00:00:00Z"}}' where platform_fan_id = 'doute'`);
    await db.execute(sql`update fans set flags = '{"doNotContact": true}' where platform_fan_id = 'stop'`);
    subscribed.delete('parti');
    await readThere();
    expect((await names()).recent).toEqual(['accueil', 'hier']);
  });

  it('does not take a Mass DM for somebody’s words', async () => {
    const at = ago(0.5).getTime();
    for (const [index, name] of ['m1', 'm2', 'm3', 'm4', 'm5'].entries()) {
      await arrives(name, 1);
      await message(name, new Date(at + index * 1000), 'outbound', {
        text: `Coucou ${name}, nouvelle vidéo`,
      });
    }
    await readThere();
    expect((await names()).contacted).toEqual(['relance']);
    for (const name of ['m1', 'm2', 'm3', 'm4', 'm5']) subscribed.delete(name);
    await readThere();
  });

  it('is read by the agency and by her chatter of now, nobody else', async () => {
    expect((await names('manager')).recent).toEqual(['accueil', 'hier']);
    expect((await names('chatter')).recent).toEqual(['accueil', 'hier']);
    for (const who of ['stranger', 'off'] as const) {
      expect((await call(who, 'GET', '/fans/silent')).statusCode).toBe(403);
      expect((await call(who, 'GET', `/fans/silent?creatorId=${nora}`)).statusCode).toBe(403);
    }
  });

  it('says who takes care of him, until the message he was taken for is read', async () => {
    const [fan] = (await list()).recent.filter(({ displayName }) => displayName === 'hier');
    const taken = await call(
      'chatter',
      'POST',
      `/conversations/${fan?.conversationId ?? ''}/takeover?creatorId=${nora}`,
      {},
    );
    expect(taken.statusCode, taken.body).toBeLessThan(300);
    const heldBy = async (who: Who) =>
      (await list(who)).recent.find(({ displayName }) => displayName === 'hier')?.heldBy;
    expect(await heldBy('chatter')).toMatchObject({ you: true });
    expect(await heldBy('owner')).toMatchObject({ you: false, name: 'chatter' });
    // An automatic message is not the one: he is still held.
    await message('hier', new Date(), 'outbound', { origin: 'welcome', text: 'Tu es là ?' });
    expect(await heldBy('chatter')).toMatchObject({ you: true });
    const conversationId = await message('hier', new Date(Date.now() + 1000));
    const [row] = await test.admin.db
      .select({ state: schema.conversations.state })
      .from(schema.conversations)
      .where(eq(schema.conversations.id, conversationId));
    expect(row?.state).toBe('idle');
    const found = (await list()).contacted.find(({ displayName }) => displayName === 'hier');
    expect(found).toMatchObject({ heldBy: null });
  });

  it('no longer says who is subscribed once hours went by without a whole reading', async () => {
    crm.subscribers.breakAt(0, 'odd');
    await readThere();
    expect((await list()).creators[0]?.read).toBe('ok');
    await test.admin.db.update(schema.subscriberReads).set({ readAt: ago(1) });
    expect((await list()).creators[0]?.read).toBe('stale');
  });
});
