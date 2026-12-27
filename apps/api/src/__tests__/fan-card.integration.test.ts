import {
  ConversationIdSchema,
  FanCardViewSchema,
  FanIdSchema,
  FanPlatformNoteViewSchema,
  FanSalesViewSchema,
  MessageIdSchema,
  newId,
  PlatformAccountIdSchema,
  SalesLineIdSchema,
  UserIdSchema,
  type CreatorId,
  type FanCardView,
  type FanId,
  type MessageId,
  type PlatformAccountId,
} from '@impera/contracts';
import { and, eq, schema, withAdmin } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import type { FactProposal } from '../modules/fans';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';
import { giveTeamPlace } from './support/team-place';

const OWNER = { email: 'owner@example.test', name: 'Owner', password: 'correct horse battery' };
const OPERATOR = { email: 'operator@example.test', name: 'Operator', password: 'staple battery horse' };
const CREATOR = { email: 'creator@example.test', name: 'Creator', password: 'battery staple horse' };

describe('the fan’s card (GET /v1/fans/:id/card, PUT /v1/fans/:id/card/:field, ADR 0085)', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let owner: string;
  let operator: string;
  let creator: string;
  let operatorId: string;
  let anna: CreatorId;
  let bea: CreatorId;
  let fan: FanId;
  let accountId: PlatformAccountId;

  const get = (cookie: string, creatorId: string = anna) =>
    server.inject({ method: 'GET', url: `/v1/fans/${fan}/card?creatorId=${creatorId}`, headers: { cookie } });
  const put = (cookie: string, field: string, payload: object, creatorId: string = anna) =>
    server.inject({
      method: 'PUT',
      url: `/v1/fans/${fan}/card/${field}?creatorId=${creatorId}`,
      headers: { cookie, origin: DASHBOARD_ORIGIN },
      payload,
    });
  const retract = (cookie: string, factId: string, creatorId: string = anna) =>
    server.inject({
      method: 'POST',
      url: `/v1/fans/${fan}/card/others/retract?creatorId=${creatorId}`,
      headers: { cookie, origin: DASHBOARD_ORIGIN },
      payload: { factId },
    });
  const entry = (card: FanCardView, field: string) => card.fields.find((one) => one.field === field);
  const read = async (cookie: string): Promise<FanCardView> =>
    FanCardViewSchema.parse((await get(cookie)).json());

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const config = testConfig({ DATABASE_URL: test.appUrl, DATABASE_SERVICE_URL: test.serviceUrl });
    app = await createApp(config, createLogger(config));
    server = await buildServer({
      config,
      logger: createLogger(config),
      routes: app.routes,
      readiness: app.readiness,
    });
    await createOwner(app.auth, app.db.db, OWNER);
    anna = (await app.modules.persona.creators.create({ displayName: 'Anna' })).id;
    bea = (await app.modules.persona.creators.create({ displayName: 'Bea' })).id;
    // An invented fan of Anna (ADR 0010).
    accountId = newId(PlatformAccountIdSchema);
    fan = newId(FanIdSchema);
    await withAdmin(test.admin.db, async (tx) => {
      await tx
        .insert(schema.platformAccounts)
        .values({ id: accountId, creatorId: anna, platform: 'reveal', handle: 'anna-demo' });
      await tx.insert(schema.fans).values({
        id: fan,
        creatorId: anna,
        platformAccountId: accountId,
        platformFanId: 'fan-1',
        displayName: 'Basile',
      });
    });
    operatorId = (await createOwner(app.auth, app.db.db, OPERATOR)).userId;
    await test.admin.db
      .update(schema.user)
      .set({ role: 'operator', creatorIds: [anna] })
      .where(eq(schema.user.id, operatorId));
    await giveTeamPlace(test.admin.db, operatorId);
    const { userId: creatorUserId } = await createOwner(app.auth, app.db.db, CREATOR);
    await test.admin.db
      .update(schema.user)
      .set({ role: 'creator', creatorIds: [anna] })
      .where(eq(schema.user.id, creatorUserId));
    owner = await signIn(server, OWNER.email, OWNER.password);
    operator = await signIn(server, OPERATOR.email, OPERATOR.password);
    creator = await signIn(server, CREATOR.email, CREATOR.password);
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('reads every field in order, empty at first, and the facts already written fill it', async () => {
    expect(
      (await server.inject({ method: 'GET', url: `/v1/fans/${fan}/card?creatorId=${anna}` })).statusCode,
    ).toBe(401);
    const empty = await read(operator);
    expect(empty.fields).toHaveLength(22);
    expect(empty.fields.every((one) => one.current === null && one.toCheck.length === 0)).toBe(true);
    // A fact the brief wrote before the card existed, under another category: it fills the field as it is.
    await app.modules.fans.proposeFacts(anna, fan, [
      {
        category: 'life',
        key: 'location',
        value: 'Lyon',
        kind: 'declared',
        confidence: 0.9,
        sourceMessageId: null,
        observedAt: new Date('2026-11-01T10:00:00Z'),
      },
    ]);
    expect(entry(await read(owner), 'location')?.current).toMatchObject({
      items: ['Lyon'],
      source: 'declared',
    });
  });

  it('lets a chatter correct a field, authored by the session; the AI then waits « à vérifier »', async () => {
    const written = await put(operator, 'location', { items: ['Annecy'] });
    expect(written.statusCode).toBe(200);
    const card = FanCardViewSchema.parse(written.json());
    expect(entry(card, 'location')?.current).toMatchObject({
      items: ['Annecy'],
      source: 'noted',
      notedBy: operatorId,
      notedByName: 'Operator',
      sourceQuote: null,
    });
    // What he says later never replaces the chatter's note: it waits under it.
    await app.modules.fans.proposeFacts(anna, fan, [
      {
        category: 'identity',
        key: 'location',
        value: 'Grenoble',
        kind: 'declared',
        confidence: 0.9,
        sourceMessageId: null,
        observedAt: new Date(Date.now() + 60_000),
      },
    ]);
    const after = entry(await read(operator), 'location');
    expect(after?.current?.items).toEqual(['Annecy']);
    expect(after?.toCheck.map((one) => one.items)).toEqual([['Grenoble']]);
    // The context never reads what waits.
    expect((await app.modules.fans.activeFacts(anna, fan)).map((fact) => fact.value)).toEqual(['Annecy']);
    // Keeping the other value in one gesture settles it.
    const kept = FanCardViewSchema.parse((await put(operator, 'location', { items: ['Grenoble'] })).json());
    expect(entry(kept, 'location')).toMatchObject({ current: { items: ['Grenoble'] }, toCheck: [] });
  });

  it('writes a list whole, clears a field, and keeps the history', async () => {
    const outfits = FanCardViewSchema.parse(
      (await put(owner, 'outfits', { items: ['Lingerie rouge', 'Cosplay'] })).json(),
    );
    expect(entry(outfits, 'outfits')?.current?.items).toEqual(['Lingerie rouge', 'Cosplay']);
    const cleared = FanCardViewSchema.parse((await put(operator, 'outfits', { clear: true })).json());
    expect(entry(cleared, 'outfits')?.current).toBeNull();
    const lines = await test.admin.db
      .select()
      .from(schema.fanFacts)
      .where(and(eq(schema.fanFacts.fanId, fan), eq(schema.fanFacts.key, 'outfits')));
    expect(lines).toHaveLength(2);
  });

  it('refuses a value that does not fit its field, and what the card never keeps', async () => {
    expect((await put(operator, 'first_name', { items: ['Basile', 'Bas'] })).statusCode).toBe(400);
    expect((await put(operator, 'intensity', { items: ['hard'] })).statusCode).toBe(400);
    expect((await put(operator, 'unknown_field', { items: ['x'] })).statusCode).toBe(400);
    const refused = await put(operator, 'location', { items: ['12 rue Inventée, 06 12 34 56 78'] });
    expect(refused.statusCode).toBe(422);
    expect(refused.json()).toMatchObject({ error: { code: 'fan_card_value_unprocessable' } });
    expect(entry(await read(operator), 'location')?.current?.items).toEqual(['Grenoble']);
  });

  it('quotes his own message a value was read in, never hers', async () => {
    const conversationId = newId(ConversationIdSchema);
    const his = newId(MessageIdSchema);
    const hers = newId(MessageIdSchema);
    await withAdmin(test.admin.db, async (tx) => {
      const [account] = await tx
        .select({ id: schema.platformAccounts.id })
        .from(schema.platformAccounts)
        .where(eq(schema.platformAccounts.creatorId, anna));
      if (account === undefined) throw new Error('no account');
      await tx.insert(schema.conversations).values({
        id: conversationId,
        creatorId: anna,
        platformAccountId: account.id,
        fanId: fan,
        platformConversationId: 'conv-1',
      });
      const message = (
        id: string,
        direction: 'inbound' | 'outbound',
        author: 'fan' | 'ai',
        text: string,
      ) => ({
        id,
        creatorId: anna,
        platformAccountId: account.id,
        conversationId,
        platformMessageId: id,
        direction,
        author,
        text,
        platformCreatedAt: new Date('2026-11-02T10:00:00Z'),
      });
      await tx
        .insert(schema.messages)
        .values([
          message(his, 'inbound', 'fan', 'je bosse   à l’hôpital,\nde nuit'),
          message(hers, 'outbound', 'ai', 'Tu fais quoi dans la vie ?'),
        ]);
    });
    const fact = (key: string, value: string, sourceMessageId: MessageId): FactProposal => ({
      category: 'life',
      key,
      value,
      kind: 'inferred',
      confidence: 0.7,
      sourceMessageId,
      observedAt: new Date('2026-11-02T10:00:00Z'),
    });
    await app.modules.fans.proposeFacts(anna, fan, [
      fact('job', 'Infirmier', his),
      fact('pets', 'Un chat', hers),
    ]);
    const card = await read(operator);
    expect(entry(card, 'job')?.current).toMatchObject({
      sourceMessageId: his,
      sourceQuote: 'je bosse à l’hôpital, de nuit',
    });
    expect(entry(card, 'pets')?.current).toMatchObject({ sourceMessageId: hers, sourceQuote: null });
  });

  it('names who left a line of « Autres », and « Retirer » takes it off for the agent too (trou béant 17)', async () => {
    await app.modules.fans.proposeFacts(anna, fan, [
      {
        category: 'operator_note',
        key: 'note_1',
        value: 'Ne jamais parler de sa femme',
        kind: 'declared',
        confidence: 1,
        sourceMessageId: null,
        observedAt: new Date('2026-11-03T10:00:00Z'),
        notedBy: UserIdSchema.parse(operatorId),
      },
    ]);
    const [line] = (await read(owner)).others.filter((other) => other.key === 'note_1');
    expect(line).toMatchObject({ source: 'noted', notedBy: operatorId, notedByName: 'Operator' });
    if (line === undefined) throw new Error('no line');

    // The creator never; another creator's id never reaches Anna's fan.
    expect((await retract(creator, line.factId)).statusCode).toBe(403);
    expect((await retract(owner, line.factId, bea)).statusCode).toBe(404);

    const after = await retract(owner, line.factId);
    expect(after.statusCode).toBe(200);
    expect(FanCardViewSchema.parse(after.json()).others.some((other) => other.key === 'note_1')).toBe(false);
    expect(
      (await app.modules.fans.activeFacts(anna, fan)).some(
        (fact) => fact.value === 'Ne jamais parler de sa femme',
      ),
    ).toBe(false);
    // Nothing deleted: the line stays in the history, superseded by an empty line in the owner's name.
    const rows = await test.admin.db
      .select({ value: schema.fanFacts.value, supersededBy: schema.fanFacts.supersededBy })
      .from(schema.fanFacts)
      .where(eq(schema.fanFacts.key, 'note_1'));
    expect(rows).toHaveLength(2);
    // Twice, or a field: not one of his « Autres ».
    expect((await retract(owner, line.factId)).statusCode).toBe(404);
  });

  it('keeps a note of the team in the name of who wrote it, and lets it be taken off (écran Messages, 24/12)', async () => {
    const add = (cookie: string, note: string, creatorId: string = anna) =>
      server.inject({
        method: 'POST',
        url: `/v1/fans/${fan}/card/notes?creatorId=${creatorId}`,
        headers: { cookie, origin: DASHBOARD_ORIGIN },
        payload: { note },
      });
    const added = await add(operator, 'Venu d’Instagram, aime qu’on le taquine');
    expect(added.statusCode).toBe(200);
    const line = FanCardViewSchema.parse(added.json()).others.find((other) => other.value.startsWith('Venu'));
    expect(line).toMatchObject({ source: 'noted', notedBy: operatorId, notedByName: 'Operator' });
    // The agent reads it.
    expect((await app.modules.fans.activeFacts(anna, fan)).some((fact) => fact.value === line?.value)).toBe(
      true,
    );
    // No way to reach him elsewhere, nothing empty; never the creator, nor another creator's id.
    expect((await add(operator, 'Son numéro : 06 00 00 00 00')).statusCode).toBe(422);
    expect((await add(operator, '   ')).statusCode).toBe(400);
    expect((await add(creator, 'Une note')).statusCode).toBe(403);
    expect((await add(owner, 'Une note', bea)).statusCode).toBe(404);
    expect((await retract(operator, line?.factId ?? '')).statusCode).toBe(200);
  });

  it('says what he buys to those who read his card, nothing once he is fragile (écran Messages, 24/12)', async () => {
    const sales = (cookie: string, creatorId: string = anna) =>
      server.inject({
        method: 'GET',
        url: `/v1/fans/${fan}/sales?creatorId=${creatorId}`,
        headers: { cookie },
      });
    const line = (sale: string, event: 'sale' | 'refund', gross: number, day: number) => ({
      id: newId(SalesLineIdSchema),
      creatorId: anna,
      platformAccountId: accountId,
      platform: 'reveal' as const,
      platformSaleId: sale,
      event,
      saleType: 'ppv' as const,
      status: 'paid' as const,
      occurredAt: new Date(Date.UTC(2026, 10, day, 20)),
      platformModelId: 'model-1',
      platformFanId: 'fan-1',
      currency: 'EUR' as const,
      grossInclVatMinor: gross,
      grossExclVatMinor: gross,
      netMinor: gross,
      agencyMinor: 0,
      creatorMinor: gross,
      position: `${sale}-${event}`,
      inputsHash: `${sale}-${event}`,
    });
    await test.admin.db
      .insert(schema.platformSales)
      .values([line('s1', 'sale', 700, 1), line('s2', 'sale', 1_100, 2), line('s2', 'refund', 1_100, 3)]);
    const read = FanSalesViewSchema.parse((await sales(operator)).json());
    // The refunded one is not a purchase.
    expect(read.sales).toMatchObject({
      count: 1,
      prices: { min: 700, max: 700, average: 700 },
      latest: [{ type: 'ppv', amountMinor: 700 }],
      usualTime: null,
    });
    expect((await sales(creator)).statusCode).toBe(403);
    expect((await sales(operator, bea)).statusCode).toBe(403);
    expect((await sales(owner, bea)).statusCode).toBe(404);
    await test.admin.db
      .update(schema.fans)
      .set({ flags: { fragile: true } })
      .where(eq(schema.fans.id, fan));
    expect(FanSalesViewSchema.parse((await sales(owner)).json()).sales).toBeNull();
    await test.admin.db.update(schema.fans).set({ flags: {} }).where(eq(schema.fans.id, fan));
  });

  it('shows the note the team wrote on the platform, and says no more a line a person settled', async () => {
    const note = (cookie: string, creatorId: string = anna) =>
      server.inject({
        method: 'GET',
        url: `/v1/fans/${fan}/platform-note?creatorId=${creatorId}`,
        headers: { cookie },
      });
    const lines = async () => {
      const { canvas, others } = FanPlatformNoteViewSchema.parse((await note(operator)).json());
      return { canvas, others };
    };
    const copy = (text: string) =>
      app.modules.fans.keepPlatformNotes({ creatorId: anna, platformAccountId: accountId }, [
        { platformFanId: 'fan-1', note: text },
      ]);
    expect(await lines()).toEqual({ canvas: [], others: [] });
    await copy('Situation : marié\nTimide au début');
    const written = { canvas: [{ slot: 'situation', value: 'marié' }], others: ['Timide au début'] };
    expect(await lines()).toEqual(written);

    // A person writes the field: settled for the screens and for the engine, which read the same.
    expect((await put(operator, 'situation', { items: ['divorcé'] })).statusCode).toBe(200);
    expect(await lines()).toEqual({ ...written, canvas: [] });
    expect(await app.modules.fans.platformNote(anna, fan)).toEqual({ ...written, canvas: [] });
    // The rest of the note changes there: still settled. The line itself changes: it counts again.
    await copy('Situation : marié\nÉcrit le soir');
    expect((await lines()).canvas).toEqual([]);
    await copy('Situation : séparé');
    expect((await lines()).canvas).toEqual([{ slot: 'situation', value: 'séparé' }]);

    // Something the AI read waits on the same field: settled first, and the note's own gap is asked next.
    await app.modules.fans.proposeFacts(anna, fan, [
      {
        category: 'life',
        key: 'situation',
        value: 'pacsé',
        kind: 'inferred',
        confidence: 0.9,
        sourceMessageId: null,
        observedAt: new Date(Date.now() + 1_000),
      },
    ]);
    expect(entry(await read(operator), 'situation')?.toCheck).toHaveLength(1);
    expect((await put(operator, 'situation', { items: ['divorcé'] })).statusCode).toBe(200);
    expect((await lines()).canvas).toEqual([{ slot: 'situation', value: 'séparé' }]);
    expect((await put(operator, 'situation', { items: ['divorcé'] })).statusCode).toBe(200);
    expect((await lines()).canvas).toEqual([]);

    expect((await note(creator)).statusCode).toBe(403);
    expect((await note(operator, bea)).statusCode).toBe(403);
    expect((await note(owner, bea)).statusCode).toBe(404);
  });

  it('refuses the creator, another creator and an unknown fan', async () => {
    // A creator never sees her fans' card (ADR 0063).
    expect((await get(creator)).statusCode).toBe(403);
    expect((await put(creator, 'first_name', { items: ['Basile'] })).statusCode).toBe(403);
    expect((await put(operator, 'first_name', { items: ['Basile'] }, bea)).statusCode).toBe(403);
    // The owner sees every creator, but Anna's fan is not Bea's.
    expect((await get(owner, bea)).statusCode).toBe(404);
    expect((await put(owner, 'first_name', { items: ['Basile'] }, bea)).statusCode).toBe(404);
  });
});
