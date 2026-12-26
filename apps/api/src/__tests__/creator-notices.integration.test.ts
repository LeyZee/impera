import { randomUUID } from 'node:crypto';

import {
  ContentDropIdSchema,
  ContentRequestIdSchema,
  CreatorIdSchema,
  CustomOrderIdSchema,
  emptyCustomPriceGrid,
  FanIdSchema,
  newId,
  PlatformAccountIdSchema,
  SuggestionIdSchema,
  UserIdSchema,
} from '@impera/contracts';
import { eq, schema, withAdmin } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createCreatorNoticeSource } from '../modules/notifications/infra/db/creator-notices';

/**
 * What the agency asked of a creator, read for her phone (trou 9 du 21/11) on a real base, through the service role.
 * Everything is invented (ADR 0010): the creators, their accounts, the requests.
 */
describe('creator notices (trou 9 du 21/11)', () => {
  let test: TestDb;
  const nora = newId(CreatorIdSchema);
  const zoe = newId(CreatorIdSchema);
  const owner = newId(UserIdSchema);
  const noraPhone = newId(UserIdSchema);
  const noraTablet = newId(UserIdSchema);
  const at = (value: string) => new Date(value);
  const ids = {
    asked: newId(ContentRequestIdSchema),
    fromAnIdea: newId(ContentRequestIdSchema),
    old: newId(ContentRequestIdSchema),
    cancelled: newId(ContentRequestIdSchema),
    archived: newId(ContentRequestIdSchema),
    proposed: newId(SuggestionIdSchema),
    byTheAi: newId(SuggestionIdSchema),
    frame: newId(SuggestionIdSchema),
    awaiting: newId(CustomOrderIdSchema),
    stillGathering: newId(CustomOrderIdSchema),
    answered: newId(CustomOrderIdSchema),
    awaitingOld: newId(CustomOrderIdSchema),
    cam: newId(CustomOrderIdSchema),
    camDisputed: newId(CustomOrderIdSchema),
  };

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    await withAdmin(test.admin.db, async (tx) => {
      for (const [creatorId, name, archivedAt] of [
        [nora, 'nora', null],
        [zoe, 'zoe', at('2026-11-01T00:00:00Z')],
      ] as const)
        await tx.insert(schema.creators).values({
          id: creatorId,
          nameKey: `creatrice_${name}`,
          displayName: `Créatrice ${name}`,
          timezone: 'Europe/Paris',
          archivedAt,
        });
      await tx.insert(schema.user).values([
        { id: owner, name: 'Owner', email: 'owner@example.test', role: 'owner' },
        { id: noraPhone, name: 'Nora', email: 'nora@example.test', role: 'creator', creatorIds: [nora] },
        { id: noraTablet, name: 'Nora 2', email: 'nora2@example.test', role: 'creator', creatorIds: [nora] },
      ]);
      const request = (id: string, creatorId: string, createdAt: string, extra: object = {}) => ({
        id,
        creatorId,
        category: 'feed_shoot',
        dueOn: '2026-12-03',
        reason: 'Une demande inventée',
        origin: 'agency',
        createdBy: owner,
        createdAt: at(createdAt),
        ...extra,
      });
      await tx.insert(schema.contentRequests).values([
        request(ids.asked, nora, '2026-11-27T10:50:00Z'),
        request(ids.old, nora, '2026-11-27T10:20:00Z'),
        request(ids.cancelled, nora, '2026-11-27T10:51:00Z', {
          state: 'cancelled',
          decidedAt: at('2026-11-27T10:52:00Z'),
        }),
        request(ids.archived, zoe, '2026-11-27T10:50:00Z'),
        // A trend idea's request (VEI-01 d2), written by its job: no author. A script needs a structure; its words
        // are the domain's test.
        request(ids.fromAnIdea, nora, '2026-11-27T10:55:00Z', {
          category: 'feed_video',
          origin: 'idea',
          createdBy: null,
        }),
      ]);
      const suggestion = (id: string, createdAt: string, extra: object = {}) => ({
        id,
        creatorId: nora,
        origin: 'agency',
        kind: 'day',
        category: 'post',
        title: 'Story du matin',
        day: '2026-12-01',
        week: '2026-11-30',
        createdBy: owner,
        createdAt: at(createdAt),
        ...extra,
      });
      await tx
        .insert(schema.creatorSuggestions)
        .values([
          suggestion(ids.proposed, '2026-11-27T10:56:00Z'),
          suggestion(ids.byTheAi, '2026-11-27T10:56:00Z', { origin: 'ai', createdBy: null }),
          suggestion(ids.frame, '2026-11-27T10:56:00Z', { category: 'shoot', weekRole: 'shoot_day' }),
        ]);
      await tx.insert(schema.creatorWeeks).values([
        {
          id: randomUUID(),
          creatorId: nora,
          week: '2026-11-30',
          state: 'validated',
          plan: {},
          computedAt: at('2026-11-27T09:00:00Z'),
          validatedBy: owner,
          validatedAt: at('2026-11-27T10:58:00Z'),
        },
        {
          id: randomUUID(),
          creatorId: nora,
          week: '2026-12-07',
          plan: {},
          computedAt: at('2026-11-27T10:58:00Z'),
        },
      ]);
      // His orders (audit du 06/12, point 1): one card ready in the window, one still asking, one answered, one older.
      const account = newId(PlatformAccountIdSchema);
      await tx
        .insert(schema.platformAccounts)
        .values({ id: account, creatorId: nora, platform: 'reveal', handle: 'nora-demo' });
      const fanIds = [
        newId(FanIdSchema),
        newId(FanIdSchema),
        newId(FanIdSchema),
        newId(FanIdSchema),
        newId(FanIdSchema),
        newId(FanIdSchema),
      ] as const;
      await tx.insert(schema.fans).values(
        fanIds.map((id, index) => ({
          id,
          creatorId: nora,
          platformAccountId: account,
          platformFanId: `fan-${String(index)}`,
          displayName: `Fan ${String(index)}`,
          // The last one's age is in real doubt since he paid (Sécurité, #1309): his cam is never reminded.
          flags: index === 5 ? { ageDisputed: { since: '2026-11-27T09:30:00.000Z', by: 'human' } } : {},
        })),
      );
      const order = (id: string, fanId: string, state: string, updatedAt: string) => ({
        id,
        creatorId: nora,
        fanId,
        state,
        format: 'video',
        lastInboundMessageId: `m-${id}`,
        updatedAt: at(updatedAt),
      });
      await tx.insert(schema.customOrders).values([
        order(ids.awaiting, fanIds[0], 'awaiting_creator', '2026-11-27T10:59:00Z'),
        order(ids.stillGathering, fanIds[1], 'gathering', '2026-11-27T10:59:00Z'),
        order(ids.answered, fanIds[2], 'creator_yes', '2026-11-27T10:59:00Z'),
        order(ids.awaitingOld, fanIds[3], 'awaiting_creator', '2026-11-27T10:00:00Z'),
        // A paid cam at 11:10, her reminder (invented minutes) at 10:50: in the window.
        {
          ...order(ids.cam, fanIds[4], 'deposit_paid', '2026-11-27T09:00:00Z'),
          format: 'video_call_talk',
          camStartsAt: at('2026-11-27T11:10:00Z'),
          camEndsAt: at('2026-11-27T11:25:00Z'),
        },
        {
          ...order(ids.camDisputed, fanIds[5], 'deposit_paid', '2026-11-27T09:00:00Z'),
          format: 'video_call_talk',
          camStartsAt: at('2026-11-27T11:10:00Z'),
          camEndsAt: at('2026-11-27T11:25:00Z'),
        },
      ]);
      const grid = emptyCustomPriceGrid();
      await tx.insert(schema.customPriceGrids).values([
        { creatorId: nora, version: 1, grid: { ...grid, delays: { ...grid.delays, camReminderMinutes: 5 } } },
        {
          creatorId: nora,
          version: 2,
          grid: {
            ...grid,
            delays: { ...grid.delays, camReminderMinutes: 20, answerHours: 5, deliveryDays: 3 },
          },
        },
      ]);
    });
  });

  afterAll(async () => {
    await test.close();
  });

  it('reads what may not wait in the last half hour: contents asked, an order to answer, her cams coming, with her accounts', async () => {
    const notices = await createCreatorNoticeSource(test.service.db).between(
      at('2026-11-27T10:30:00Z'),
      at('2026-11-27T11:00:00Z'),
    );
    expect(notices.map((notice) => notice.subject)).toEqual([
      { kind: 'content_request', requestId: ids.asked, dueOn: '2026-12-03' },
      { kind: 'content_request', requestId: ids.fromAnIdea, dueOn: '2026-12-03' },
      { kind: 'fan_order', orderId: ids.awaiting, answerBy: at('2026-11-27T15:59:00Z'), tonight: false },
      {
        kind: 'cam_reminder',
        orderId: ids.cam,
        startsAt: '2026-11-27T11:10:00.000Z',
        paidAt: at('2026-11-27T09:00:00Z'),
        minutes: 20,
      },
    ]);
    expect(notices[0]?.since).toEqual(at('2026-11-27T10:50:00Z'));
    for (const notice of notices) {
      expect(notice).toMatchObject({ creatorId: nora, timeZone: 'Europe/Paris' });
      expect(notice.accounts).toEqual([noraPhone, noraTablet].sort());
    }
  });

  it('counts all that waits on her, hers alone, with when it came', async () => {
    const { waiting, came } = await createCreatorNoticeSource(test.service.db).waitingOn(
      nora,
      at('2026-11-26T17:00:00Z'),
      at('2026-11-27T17:00:00Z'),
    );
    expect(waiting).toEqual({
      redo: { photos: 0, videos: 0, contents: 0, ofOrders: true },
      requests: 3,
      orders: 2,
      propositions: 1,
      week: '2026-11-30',
      answers: 0,
    });
    expect(came).toHaveLength(7);
    expect(came).toContainEqual({
      at: at('2026-11-27T10:59:00Z'),
      keys: [`fan_order:${ids.awaiting}`, `fan_order_info:${ids.awaiting}:0`],
    });
  });

  it('reads an order just paid, with her share and her last day, never towards a fan out of reach', async () => {
    const paid = '2026-11-28T10:50:00Z';
    await withAdmin(test.admin.db, async (tx) => {
      await tx
        .update(schema.customOrders)
        .set({ state: 'deposit_paid', priceMinor: 4000, depositMinor: 2000, updatedAt: at(paid) })
        .where(eq(schema.customOrders.id, ids.answered));
      await tx
        .update(schema.customOrders)
        .set({ updatedAt: at(paid) })
        .where(eq(schema.customOrders.id, ids.camDisputed));
    });
    const notices = await createCreatorNoticeSource(test.service.db).between(
      at('2026-11-28T10:30:00Z'),
      at('2026-11-28T11:00:00Z'),
    );
    // No sale of hers yet: her share is not known, so no amount is said.
    expect(notices.map((notice) => notice.subject)).toEqual([
      { kind: 'order_paid', orderId: ids.answered, share: null, sendBy: '2026-12-01', live: null },
    ]);
  });

  it('counts what the agency sent back by its files, until she replaces them, without asking twice', async () => {
    const sentBack = '2026-11-28T10:50:00Z';
    const whole = newId(ContentDropIdSchema);
    const byFiles = newId(ContentDropIdSchema);
    const file = (dropId: string, position: number, extra: object = {}) => ({
      id: randomUUID(),
      creatorId: nora,
      dropId,
      position,
      kind: 'image',
      mime: 'image/jpeg',
      bytes: 1000,
      state: 'received',
      ...extra,
    });
    const redo = { redoSentence: 'Un mot inventé', redoAt: at(sentBack), redoBy: owner };
    await withAdmin(test.admin.db, async (tx) => {
      const drop = { creatorId: nora, category: 'feed_shoot', createdBy: noraPhone };
      await tx.insert(schema.contentDrops).values([
        {
          ...drop,
          id: whole,
          requestId: ids.asked,
          state: 'withdrawn',
          redoSentence: 'Un mot inventé',
          withdrawnAt: at(sentBack),
          withdrawnBy: owner,
        },
        { ...drop, id: byFiles, state: 'received' },
      ]);
      await tx
        .insert(schema.contentDropFiles)
        .values([file(whole, 1), file(byFiles, 1, redo), file(byFiles, 2)]);
    });
    const source = createCreatorNoticeSource(test.service.db);
    const now = at('2026-11-28T17:00:00Z');
    const { waiting } = await source.waitingOn(nora, at('2026-11-27T17:00:00Z'), now);
    expect(waiting).toMatchObject({
      redo: { photos: 2, videos: 0, contents: 0, ofOrders: false },
      // The one sent back is told as such, not as a content asked too.
      requests: 2,
    });
    // Told once, a drop sent back whole is her request again.
    const later = await source.waitingOn(nora, now, at('2026-11-29T17:00:00Z'));
    expect(later.waiting).toMatchObject({ redo: { photos: 1 }, requests: 3 });
  });

  it('tells her an appointment cancelled or freed before it started, never one already over', async () => {
    const cancelled = '2026-11-29T10:50:00Z';
    const freed = newId(CustomOrderIdSchema);
    await withAdmin(test.admin.db, async (tx) => {
      await tx
        .update(schema.customOrders)
        .set({
          state: 'cancelled',
          camStartsAt: at('2026-11-29T20:00:00Z'),
          camEndsAt: at('2026-11-29T20:15:00Z'),
          updatedAt: at(cancelled),
        })
        .where(eq(schema.customOrders.id, ids.cam));
      await tx
        .update(schema.customOrders)
        .set({ state: 'cancelled', updatedAt: at(cancelled) })
        .where(eq(schema.customOrders.id, ids.camDisputed));
      await tx.insert(schema.domainEvents).values({
        id: randomUUID(),
        creatorId: nora,
        type: 'custom_order_held',
        payload: { orderId: freed, why: 'paused', startsAt: '2026-11-29T21:00:00.000Z' },
        actor: 'system',
        correlationId: randomUUID(),
        createdAt: at(cancelled),
      });
    });
    const notices = await createCreatorNoticeSource(test.service.db).between(
      at('2026-11-29T10:30:00Z'),
      at('2026-11-29T11:00:00Z'),
    );
    expect(notices.map((notice) => notice.subject)).toEqual([
      { kind: 'cam_cancelled', orderId: ids.cam, startsAt: '2026-11-29T20:00:00.000Z' },
      { kind: 'cam_cancelled', orderId: freed, startsAt: '2026-11-29T21:00:00.000Z' },
    ]);
  });

  it('reads nothing outside the window', async () => {
    expect(
      await createCreatorNoticeSource(test.service.db).between(
        at('2026-11-30T11:00:00Z'),
        at('2026-11-30T11:30:00Z'),
      ),
    ).toEqual([]);
  });
});
