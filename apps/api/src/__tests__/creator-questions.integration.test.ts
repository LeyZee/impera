import { randomBytes, randomUUID } from 'node:crypto';

import {
  AgencyQuestionsListSchema,
  ConversationIdSchema,
  CreatorIdSchema,
  ExtensionLinkCreatedSchema,
  FanIdSchema,
  HerQuestionsSchema,
  MyQuestionsSchema,
  MessageIdSchema,
  newId,
  PlatformAccountIdSchema,
  ShiftIdSchema,
  TeamMemberIdSchema,
  TeamQuestionSchema,
  TeamQuestionsSchema,
  type ConversationId,
  type CreatorId,
} from '@impera/contracts';
import { eq, schema } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const PASSWORD = 'correct horse battery';
const MINUTE = 60_000;
/** What her sheet says once she told the agency she no longer smokes. */
const SAYS = 'Ne fait plus : Fumer';
type Who = 'owner' | 'manager' | 'stranger' | 'first' | 'second' | 'off' | 'nora' | 'ines';

/**
 * « Demander à la modèle » (ADR 0210) through the real app: asked once for everybody, answered by her at her moments,
 * told with its story to whoever holds the fan. Invented people, questions and settings only (ADR 0010).
 */
describe('what her team asks her (ADR 0210)', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  const nora: CreatorId = newId(CreatorIdSchema);
  const ines: CreatorId = newId(CreatorIdSchema);
  const account = newId(PlatformAccountIdSchema);
  const cookies = new Map<Who, string>();
  const users = new Map<Who, string>();
  // Her moment is 11:00 in Paris; the day starts before it.
  let now = new Date('2026-12-01T08:00:00Z');
  let fanA: ConversationId;
  let fanB: ConversationId;

  const call = (method: 'GET' | 'POST' | 'PUT', url: string, who: Who, body?: object) =>
    server.inject({
      method,
      url,
      headers: { cookie: cookies.get(who) ?? '', origin: DASHBOARD_ORIGIN },
      ...(body === undefined ? {} : { payload: body }),
    });
  const codeOf = (response: { json: () => unknown }): string =>
    z.object({ error: z.object({ code: z.string() }) }).parse(response.json()).error.code;
  const base = (creatorId: CreatorId = nora) => `/v1/creators/${creatorId}/questions`;
  const team = async (who: Who, conversationId?: string) =>
    TeamQuestionsSchema.parse(
      (
        await call(
          'GET',
          `${base()}${conversationId === undefined ? '' : `?conversationId=${conversationId}`}`,
          who,
        )
      ).json(),
    );
  const mine = async (who: Who) =>
    MyQuestionsSchema.parse((await call('GET', '/v1/creator-questions/mine', who)).json()).creators.find(
      (one) => one.creatorId === nora,
    );
  const ask = (who: Who, question: string, conversationId: string | null, more: object = {}) =>
    call('POST', base(), who, { id: randomUUID(), question, conversationId, ...more });
  const asked = async (who: Who, question: string, conversationId: string | null, more: object = {}) =>
    TeamQuestionSchema.parse((await ask(who, question, conversationId, more)).json());
  const hers = async (who: 'nora' | 'ines' = 'nora') =>
    HerQuestionsSchema.parse((await call('GET', '/v1/creator-space/questions', who)).json());
  const her = (id: string, gesture: string, body?: object, who: Who = 'nora') =>
    call('POST', `/v1/creator-space/questions/${id}/${gesture}`, who, body);
  const agency = async (who: Who) =>
    AgencyQuestionsListSchema.parse((await call('GET', '/v1/creator-questions/agency', who)).json()).creators;

  async function member(
    who: Who,
    teamRole: 'manager' | 'chatter',
    creatorIds: CreatorId[],
    onShift: boolean,
  ) {
    const userId = await person(who, { role: 'operator', creatorIds });
    const memberId = newId(TeamMemberIdSchema);
    await test.admin.db.insert(schema.teamMembers).values({
      id: memberId,
      userId,
      teamRole,
      firstName: 'Prénom',
      lastName: 'Inventé',
      displayName: `Membre ${who}`,
      country: 'BJ',
      timeZone: 'Africa/Porto-Novo',
      joinedOn: '2026-10-01',
    });
    if (!onShift) return;
    const shiftAccount = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: shiftAccount, creatorId: nora, platform: 'reveal', handle: `shift-${who}` });
    const start = Math.floor(Date.now() / MINUTE) * MINUTE;
    await test.admin.db.insert(schema.shifts).values({
      id: newId(ShiftIdSchema),
      creatorId: nora,
      platformAccountId: shiftAccount,
      memberId,
      startsAt: new Date(start - 10 * MINUTE),
      endsAt: new Date(start + 90 * MINUTE),
      createdBy: users.get('owner') ?? '',
      updatedBy: users.get('owner') ?? '',
    });
  }

  async function person(who: Who, set: Partial<typeof schema.user.$inferInsert>): Promise<string> {
    const email = `${who}@example.test`;
    const { userId } = await createOwner(app.auth, app.db.db, { email, name: who, password: PASSWORD });
    await test.admin.db.update(schema.user).set(set).where(eq(schema.user.id, userId));
    users.set(who, userId);
    cookies.set(who, await signIn(server, email, PASSWORD));
    return userId;
  }

  async function fan(name: string): Promise<ConversationId> {
    const fanId = newId(FanIdSchema);
    const conversationId = newId(ConversationIdSchema);
    await test.admin.db.insert(schema.fans).values({
      id: fanId,
      creatorId: nora,
      platformAccountId: account,
      platformFanId: name,
      displayName: 'Fan inventé',
    });
    await test.admin.db.insert(schema.conversations).values({
      id: conversationId,
      creatorId: nora,
      platformAccountId: account,
      fanId,
      platformConversationId: `conv_${name}`,
    });
    return conversationId;
  }

  const message = (conversationId: ConversationId, author: 'fan' | 'human', text: string, at: string) =>
    test.admin.db.insert(schema.messages).values({
      id: newId(MessageIdSchema),
      creatorId: nora,
      platformAccountId: account,
      conversationId,
      platformMessageId: randomUUID(),
      direction: author === 'fan' ? 'inbound' : 'outbound',
      author,
      text,
      platformCreatedAt: new Date(at),
    });

  const rung = async (who: Who, prefix: string): Promise<number> => {
    const rows = await test.admin.db
      .select({ key: schema.notificationDeliveries.objectKey })
      .from(schema.notificationDeliveries)
      .where(eq(schema.notificationDeliveries.userId, users.get(who) ?? ''));
    return rows.filter((row) => row.key.startsWith(prefix)).length;
  };

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const config = testConfig({
      DATABASE_URL: test.appUrl,
      DATABASE_SERVICE_URL: test.serviceUrl,
      // Push on, without a device: nothing leaves, each delivery is recorded.
      CREDENTIALS_ENCRYPTION_KEYS: `v1:${randomBytes(32).toString('base64')}`,
    });
    const logger = createLogger(config);
    app = await createApp(config, logger, { questionsClock: () => now });
    server = await buildServer({ config, logger, routes: app.routes, readiness: app.readiness });
    for (const [id, label] of [
      [nora, 'Nora'],
      [ines, 'Ines'],
    ] as const)
      await test.admin.db
        .insert(schema.creators)
        .values({ id, nameKey: id, displayName: label, timezone: 'Europe/Paris' });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: account, creatorId: nora, platform: 'reveal', handle: 'nora_test' });
    await person('owner', { role: 'owner' });
    await member('manager', 'manager', [nora], false);
    await member('stranger', 'manager', [ines], false);
    await member('first', 'chatter', [nora], true);
    await member('second', 'chatter', [nora], true);
    await member('off', 'chatter', [nora], false);
    await person('nora', { role: 'creator', creatorIds: [nora] });
    await person('ines', { role: 'creator', creatorIds: [ines] });
    fanA = await fan('fan_test_1');
    fanB = await fan('fan_test_2');
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('asks her nothing until the owner typed how many a day, and only the owner types it', async () => {
    expect(await team('first')).toMatchObject({ open: false, questions: [], nextReadAt: null });
    expect(codeOf(await ask('first', 'Tu as des tatouages ?', fanA))).toBe(
      'creator_questions_closed_conflict',
    );
    const settings = { dailyMax: 2, lateAfterHours: 3, waitingPhrases: ['Devine un peu'] };
    for (const who of ['manager', 'first', 'nora'] as const)
      expect((await call('PUT', `${base()}/settings`, who, settings)).statusCode).toBe(403);
    expect((await call('PUT', `${base()}/settings`, 'owner', settings)).statusCode).toBe(204);
    expect((await team('first')).waitingPhrases).toEqual(['Devine un peu']);
    expect((await team('first')).open).toBe(true);
  });

  it('lets her choose her moments, and tells the team when she will read', async () => {
    const moments = { moments: [17 * 60, 11 * 60] };
    expect((await call('PUT', '/v1/creator-space/questions/moments', 'nora', moments)).statusCode).toBe(204);
    expect((await hers()).moments).toEqual([660, 1020]);
    expect((await team('first')).nextReadAt).toBe('2026-12-01T10:00:00.000Z');
  });

  it('is open to a chatter on shift only, and to nobody of another creator', async () => {
    expect(codeOf(await call('GET', base(), 'off'))).toBe('creator_question_shift_forbidden');
    expect(codeOf(await call('GET', base(ines), 'first'))).toBe('creator_forbidden');
    expect(codeOf(await call('GET', base(), 'stranger'))).toBe('creator_forbidden');
    expect((await call('GET', base(), 'nora')).statusCode).toBe(403);
    expect((await call('GET', '/v1/creator-space/questions', 'first')).statusCode).toBe(403);
  });

  let tattoo = '';
  it('writes a question once whatever the words, and joins the second chatter to it', async () => {
    await message(fanA, 'fan', 'T’as des tatouages en vrai ?', '2026-12-01T07:58:00Z');
    const body = { id: randomUUID(), question: 'Tu as des  tatouages ?', conversationId: fanA };
    const first = TeamQuestionSchema.parse((await call('POST', base(), 'first', body)).json());
    expect(first).toMatchObject({
      id: body.id,
      question: 'Tu as des tatouages ?',
      state: 'waiting',
      mine: true,
      askedBy: 'Membre first',
      readAt: '2026-12-01T10:00:00.000Z',
    });
    tattoo = first.id;
    expect(TeamQuestionSchema.parse((await call('POST', base(), 'first', body)).json())).toEqual(first);
    // A minute later: who asked first is read by the hour.
    now = new Date(now.getTime() + MINUTE);
    expect(await asked('second', 'T’as un tatouage ?', fanB)).toMatchObject({ id: tattoo, mine: false });
    expect((await team('second')).questions).toHaveLength(1);
    // Another fan's conversation is not a door on another creator.
    expect((await ask('first', 'Autre chose ?', randomUUID())).statusCode).toBe(404);
  });

  it('is not found by another creator, whatever the gesture', async () => {
    const answer = { answer: 'Une rose', audience: 'fans', lasts: 'always' };
    for (const [gesture, body] of [['answer', answer], ['refuse'], ['reopen'], ['later']] as const)
      expect((await her(tattoo, gesture, body, 'ines')).statusCode).toBe(404);
  });

  it('cannot be taken back once somebody else waits for it', async () => {
    expect((await call('POST', `${base()}/${tattoo}/withdraw`, 'first')).statusCode).toBe(409);
    const alone = await asked('first', 'Un film préféré ?', fanA);
    expect((await call('POST', `${base()}/${alone.id}/withdraw`, 'second')).statusCode).toBe(409);
    expect((await call('POST', `${base()}/${alone.id}/withdraw`, 'first')).statusCode).toBe(204);
    expect((await team('first')).questions.map((q) => q.id)).toEqual([tattoo]);
  });

  it('reaches her at her moment, her phone rings once, and never says who asked', async () => {
    expect((await hers()).toAnswer).toEqual([]);
    now = new Date('2026-12-01T10:00:00Z');
    expect((await hers()).toAnswer).toEqual([
      { id: tattoo, question: 'Tu as des tatouages ?', fans: 2, sheetSays: null },
    ]);
    expect((await hers('ines')).toAnswer).toEqual([]);
    expect(await app.modules.creatorQuestions.tick(now)).toEqual({ rang: 1, late: 0 });
    await app.modules.creatorQuestions.tick(new Date('2026-12-01T10:05:00Z'));
    expect(await rung('nora', 'creator-questions:')).toBe(1);
    expect(await rung('ines', 'creator-questions:')).toBe(0);
  });

  it('tells the agency once when it drags, counted from her moment', async () => {
    expect((await app.modules.creatorQuestions.tick(new Date('2026-12-01T12:55:00Z'))).late).toBe(0);
    now = new Date('2026-12-01T13:00:00Z');
    expect((await app.modules.creatorQuestions.tick(now)).late).toBe(1);
    expect((await app.modules.creatorQuestions.tick(now)).late).toBe(0);
    for (const who of ['owner', 'manager'] as const)
      expect(await rung(who, 'creator-questions-late:'), who).toBe(1);
    expect(await rung('stranger', 'creator-questions-late:')).toBe(0);
    expect((await agency('manager')).map((one) => [one.creatorName, one.late.length])).toEqual([['Nora', 1]]);
    expect((await agency('stranger')).map((one) => one.creatorName)).toEqual(['Ines']);
    expect((await call('GET', '/v1/creator-questions/agency', 'first')).statusCode).toBe(403);
  });

  it('gives her answer to everybody, with its story to whoever holds the fan', async () => {
    await message(fanA, 'human', 'Ça se mérite', '2026-12-01T08:03:00Z');
    const answer = { answer: 'Un petit serpent', audience: 'fans', lasts: 'always' };
    expect((await her(tattoo, 'answer', answer, 'ines')).statusCode).toBe(404);
    expect((await her(tattoo, 'answer', answer)).statusCode).toBe(204);
    // The second chatter never asked for this fan: he holds him now, he reads the whole story.
    const seen = await team('second', fanA);
    expect(seen.questions[0]).toMatchObject({
      state: 'answered',
      answer: 'Un petit serpent',
      audience: 'fans',
    });
    expect([...seen.answeredFor].sort()).toEqual([fanA, fanB].sort());
    expect(seen.stories).toEqual([
      {
        questionId: tattoo,
        askedBy: 'Membre first',
        askedAt: '2026-12-01T08:00:00.000Z',
        fanSaid: 'T’as des tatouages en vrai ?',
        toldSince: 'Ça se mérite',
        saidAt: null,
      },
    ]);
    expect(
      (await call('POST', `${base()}/${tattoo}/said`, 'second', { conversationId: fanA })).statusCode,
    ).toBe(204);
    expect((await team('first')).answeredFor).toEqual([fanB]);
    // Asked again, it answers at once and bothers nobody.
    expect(await asked('first', 'Des tatouages ?', fanA)).toMatchObject({ id: tattoo, state: 'answered' });
    expect((await hers()).toAnswer).toEqual([]);
    const use = { id: randomUUID() };
    for (let i = 0; i < 2; i += 1)
      expect((await call('POST', `${base()}/${tattoo}/used`, 'first', use)).statusCode).toBe(204);
  });

  it('closes a subject for good when she would rather not, until she reopens it', async () => {
    const id = (await asked('first', 'Tu parles à ta sœur ?', fanA)).id;
    now = new Date('2026-12-01T16:00:00Z');
    expect((await her(id, 'refuse')).statusCode).toBe(204);
    expect((await team('first')).questions.find((q) => q.id === id)).toMatchObject({
      state: 'refused',
      answer: null,
    });
    expect((await team('first')).answeredFor).toContain(fanA);
    expect(codeOf(await ask('second', 'Ta sœur, tu lui parles encore ?', fanB))).toBe(
      'creator_question_subject_conflict',
    );
    expect((await hers()).closed).toEqual([{ id, question: 'Tu parles à ta sœur ?' }]);
    expect((await her(id, 'reopen')).statusCode).toBe(204);
    expect((await hers()).closed).toEqual([]);
    expect((await ask('second', 'Tu parles à ta sœur ?', fanB)).statusCode).toBe(200);
  });

  it('never goes past the day the owner typed, and puts the rest off to tomorrow', async () => {
    // One answered and one reopened refusal today: one place of the two is left.
    for (const question of ['Ta couleur favorite ?', 'Ton dessert ?']) await asked('first', question, fanA);
    now = new Date('2026-12-01T16:05:00Z');
    const shown = (await hers()).toAnswer.length;
    expect(shown).toBeLessThanOrEqual(1);
    expect((await team('first')).nextReadAt).toBe('2026-12-02T10:00:00.000Z');
  });

  it('holds an answer her sheet contradicts until the owner settles', async () => {
    now = new Date('2026-12-02T08:00:00Z');
    const stop = { id: randomUUID(), what: 'Fumer' };
    expect((await call('POST', '/v1/creator-space/stops', 'nora', stop)).statusCode).toBeLessThan(300);
    const { id } = await asked('first', 'Tu fumes ?', fanA, { sheetSays: SAYS });
    // A line her sheet does not hold, whatever a browser sends: she never reads it as hers.
    const forged = await asked('second', 'Tu vapotes ?', fanB, { sheetSays: 'Tabac : tous les jours' });
    const written = await test.admin.db
      .select({ id: schema.creatorQuestions.id, says: schema.creatorQuestions.sheetSays })
      .from(schema.creatorQuestions);
    expect(written.find((one) => one.id === id)?.says).toBe(SAYS);
    expect(written.find((one) => one.id === forged.id)?.says).toBeNull();
    await call('POST', `${base()}/${forged.id}/withdraw`, 'second');
    const answer = { answer: 'En soirée', audience: 'fans', lasts: 'always', correctsSheet: true };
    expect((await her(id, 'answer', answer)).statusCode).toBe(204);
    const held = (await team('first')).questions.find((q) => q.id === id);
    expect(held).toMatchObject({ state: 'waiting', answer: null, lasts: null });
    expect((await agency('owner')).find((one) => one.creatorId === nora)?.toSettle).toMatchObject([
      { id, sheetSays: SAYS, answer: 'En soirée' },
    ]);
    expect((await call('POST', `${base()}/${id}/used`, 'first', { id: randomUUID() })).statusCode).toBe(404);
    expect((await call('POST', `${base()}/${id}/settle`, 'manager', { keep: 'answer' })).statusCode).toBe(
      403,
    );
    expect((await call('POST', `${base()}/${id}/settle`, 'owner', { keep: 'answer' })).statusCode).toBe(204);
    expect((await team('first')).questions.find((q) => q.id === id)?.answer).toBe('En soirée');
    expect((await call('POST', `${base()}/${id}/settle`, 'owner', { keep: 'sheet' })).statusCode).toBe(409);
  });

  it('keeps for the team what she says for the team, and lets a week’s answer end with its week', async () => {
    const say = {
      kind: 'say',
      id: randomUUID(),
      text: 'Je pars trois jours',
      audience: 'team',
      lasts: 'week',
    };
    for (let i = 0; i < 2; i += 1)
      expect((await call('POST', '/v1/creator-space/questions', 'nora', say)).statusCode).toBe(204);
    const seen = (await team('first')).questions.filter((q) => q.herself);
    expect(seen).toMatchObject([
      { answer: 'Je pars trois jours', audience: 'team', lasts: 'week', askedBy: null, mine: false },
    ]);
    now = new Date('2026-12-10T08:00:00Z');
    expect((await team('first')).questions.filter((q) => q.herself)).toEqual([]);
    expect(await asked('first', 'Je pars trois jours', fanA)).toMatchObject({ state: 'waiting' });
  });

  it('closes a subject she names herself, before anybody asks', async () => {
    const close = { kind: 'close', id: randomUUID(), text: 'Mes études' };
    expect((await call('POST', '/v1/creator-space/questions', 'nora', close)).statusCode).toBe(204);
    expect(codeOf(await ask('first', 'Tu fais quoi comme études ?', fanA))).toBe(
      'creator_question_subject_conflict',
    );
  });

  it('puts a question aside until her next moment, and lets the owner answer in her place, once', async () => {
    now = new Date('2026-12-10T09:00:00Z');
    const { id } = await asked('first', 'Ton groupe favori ?', fanB);
    expect((await her(id, 'later')).statusCode).toBe(204);
    expect((await team('first')).questions.find((q) => q.id === id)?.readAt).toBe('2026-12-10T10:00:00.000Z');
    const answer = { answer: 'Un groupe inventé', audience: 'team', lasts: 'always' };
    expect((await call('POST', `${base()}/${id}/answer`, 'manager', answer)).statusCode).toBe(403);
    expect((await call('POST', `${base()}/${id}/answer`, 'owner', answer)).statusCode).toBe(204);
    expect((await call('POST', `${base()}/${id}/answer`, 'owner', answer)).statusCode).toBe(409);
    const audited = await test.admin.db
      .select({ action: schema.auditLog.action, details: schema.auditLog.details })
      .from(schema.auditLog)
      .where(eq(schema.auditLog.entity, 'creator_question'));
    expect(audited.map((line) => line.action).sort()).toEqual([
      'creator_question.answer_for',
      'creator_question.settings',
      'creator_question.settle',
    ]);
    expect(JSON.stringify(audited)).not.toContain('groupe inventé');
  });

  it('lists what he asked until he closes it, and off his shift only that it still waits', async () => {
    await call('PUT', `${base()}/settings`, 'owner', { dailyMax: 20, lateAfterHours: 3, waitingPhrases: [] });
    const free = await asked('first', 'Ton parfum ?', null);
    await asked('first', 'Ton parfum ?', fanA);
    await asked('second', 'Ton parfum ?', null);
    const lines = async (who: Who) => (await mine(who))?.questions.filter((q) => q.id === free.id);
    expect(await lines('first')).toMatchObject([
      { state: 'waiting', fan: null },
      { state: 'waiting', fan: { conversationId: fanA, name: 'Fan inventé' } },
    ]);
    // Nobody in particular: she reads how many fans, never a chatter counted as one.
    now = new Date('2026-12-10T10:00:00Z');
    expect((await hers()).toAnswer.find((q) => q.id === free.id)?.fans).toBe(1);
    await test.admin.db.insert(schema.creatorQuestionAsks).values({
      id: randomUUID(),
      questionId: free.id,
      conversationId: fanB,
      creatorId: nora,
      askedBy: users.get('off') ?? '',
      askedByName: 'Membre off',
    });
    expect(await mine('off')).toMatchObject({ reads: false, questions: [{ id: free.id, fan: null }] });
    const answer = { answer: 'Un parfum inventé', audience: 'team', lasts: 'always' };
    expect((await her(free.id, 'answer', answer)).statusCode).toBe(204);
    expect((await mine('off'))?.questions).toEqual([]);
    expect((await mine('first'))?.questions[0]).toMatchObject({ answer: 'Un parfum inventé' });
    // His own line, told once: the other chatter's stays, and the fan's too.
    for (let i = 0; i < 2; i += 1)
      expect(
        (await call('POST', `${base()}/${free.id}/said`, 'first', { conversationId: null })).statusCode,
      ).toBe(204);
    expect(await lines('first')).toMatchObject([{ fan: { conversationId: fanA } }]);
    expect(await lines('second')).toHaveLength(1);
    expect((await call('GET', '/v1/creator-questions/mine', 'nora')).statusCode).toBe(403);
    expect(await mine('stranger')).toBeUndefined();
  });

  it('takes the same gestures from the copilot’s panel, with the person’s link and his rights', async () => {
    const link = async (who: Who) => {
      const made = await call('POST', '/v1/trends/extension-links', who, { label: 'Navigateur' });
      return ExtensionLinkCreatedSchema.parse(made.json()).token;
    };
    const post = (path: string, token: string, payload: object) =>
      server.inject({
        method: 'POST',
        url: `${base()}/extension${path}`,
        headers: { 'x-extension-link': token },
        payload,
      });
    const [token, off] = [await link('first'), await link('off')];
    const body = { id: randomUUID(), question: 'Ton instrument inventé ?', conversationId: fanB };
    expect((await post('', 'z'.repeat(token.length), body)).statusCode).toBe(401);
    const refused = await post('', off, body);
    expect([refused.statusCode, codeOf(refused)]).toEqual([403, 'creator_question_shift_forbidden']);
    const sent = await post('', token, body);
    expect(sent.statusCode, sent.body).toBe(200);
    const { id } = TeamQuestionSchema.parse(sent.json());
    expect((await team('first')).questions.find((q) => q.id === id)).toMatchObject({ mine: true });
    await her(id, 'answer', { answer: 'Un instrument inventé', audience: 'fans', lasts: 'always' });
    const copy = { kind: 'used', id, copyId: randomUUID() };
    for (const gesture of [copy, copy, { kind: 'said', id, conversationId: fanB }])
      expect((await post('/gestures', token, gesture)).statusCode).toBe(204);
    const story = (await team('first', fanB)).stories.find((one) => one.questionId === id);
    expect(story?.saidAt).not.toBeNull();
    const again = await post('', token, { ...body, id: randomUUID(), question: 'Ton livre inventé ?' });
    const other = TeamQuestionSchema.parse(again.json()).id;
    expect((await post('/gestures', token, { kind: 'withdraw', id: other })).statusCode).toBe(204);
    expect((await team('first')).questions.some((q) => q.id === other)).toBe(false);
  });

  it('asks nothing while she is away, and rings nobody', async () => {
    await asked('first', 'Ton jeu favori ?', fanB);
    await test.admin.db.insert(schema.creatorAbsences).values({
      id: randomUUID(),
      creatorId: nora,
      startsOn: '2026-12-11',
      endsOn: '2026-12-12',
      createdBy: users.get('nora') ?? '',
    });
    now = new Date('2026-12-11T10:00:00Z');
    expect((await hers()).toAnswer).toEqual([]);
    expect(await app.modules.creatorQuestions.tick(now)).toEqual({ rang: 0, late: 0 });
    // Nothing else rings either, her own appointments apart.
    const { notify } = app.modules.notifications;
    const userId = users.get('nora') ?? '';
    const ask = (reason: 'creator_now' | 'sale' | 'own_cam_start') =>
      notify?.(
        {
          userId,
          reason,
          objectKey: `away-${reason}`,
          timeZone: 'Europe/Paris',
          message: { title: 'Un titre inventé', url: '/' },
        },
        now,
      );
    expect([await ask('creator_now'), await ask('sale'), await ask('own_cam_start')]).toEqual([
      'silent',
      'silent',
      'rang',
    ]);
  });

  it('rings her once back, for what came while she was away', async () => {
    now = new Date('2026-12-13T10:00:00Z');
    expect((await app.modules.creatorQuestions.tick(now)).rang).toBe(1);
    // Nothing new the next day: what still waits is in her app.
    expect((await app.modules.creatorQuestions.tick(new Date('2026-12-14T10:00:00Z'))).rang).toBe(0);
  });
});
