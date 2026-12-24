import { randomUUID } from 'node:crypto';

import {
  ContentRequestIdSchema,
  CreatorIdSchema,
  CustomOrderIdSchema,
  EverydaySubjectIdSchema,
  emptyCustomPriceGrid,
  FanIdSchema,
  newId,
  PlatformAccountIdSchema,
  SuggestionIdSchema,
  UserIdSchema,
} from '@impera/contracts';
import { schema, withAdmin } from '@impera/db';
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
    everyday: newId(EverydaySubjectIdSchema),
    everydayDeclined: newId(EverydaySubjectIdSchema),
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
      const subject = (id: string, label: string, extra: object = {}) => ({
        id,
        creatorId: nora,
        label,
        labelKey: label,
        medium: 'photo',
        lastMentionAt: at('2026-11-27T10:59:00Z'),
        createdAt: at('2026-11-27T10:45:00Z'),
        ...extra,
      });
      await tx.insert(schema.everydaySubjects).values([
        subject(ids.everyday, 'jongler'),
        subject(ids.everydayDeclined, 'piano', {
          state: 'declined',
          answeredAt: at('2026-11-27T10:50:00Z'),
          answeredBy: noraPhone,
        }),
      ]);
      const grid = emptyCustomPriceGrid();
      await tx.insert(schema.customPriceGrids).values([
        { creatorId: nora, version: 1, grid: { ...grid, delays: { ...grid.delays, camReminderMinutes: 5 } } },
        {
          creatorId: nora,
          version: 2,
          grid: { ...grid, delays: { ...grid.delays, camReminderMinutes: 20 } },
        },
      ]);
    });
  });

  afterAll(async () => {
    await test.close();
  });

  it('reads the last half hour: her open requests, the agency’s propositions, her week validated, a fan’s order to answer, her cam coming, with her accounts', async () => {
    const notices = await createCreatorNoticeSource(test.service.db, { everydaySubjects: true }).between(
      at('2026-11-27T10:30:00Z'),
      at('2026-11-27T11:00:00Z'),
    );
    expect(notices.map((notice) => notice.subject)).toEqual([
      { kind: 'content_request', requestId: ids.asked, script: false, dueOn: '2026-12-03' },
      { kind: 'content_request', requestId: ids.fromAnIdea, script: false, dueOn: '2026-12-03' },
      { kind: 'proposition', suggestionId: ids.proposed },
      { kind: 'week', week: '2026-11-30' },
      { kind: 'fan_order', orderId: ids.awaiting },
      { kind: 'everyday_subject', subjectId: ids.everyday, medium: 'photo' },
      { kind: 'cam_reminder', orderId: ids.cam, startsAt: '2026-11-27T11:10:00.000Z' },
    ]);
    for (const notice of notices) {
      expect(notice.timeZone).toBe('Europe/Paris');
      expect(notice.accounts).toEqual([noraPhone, noraTablet].sort());
    }
  });

  it('rings no everyday subject while her screen does not show them (ADR 0203)', async () => {
    const notices = await createCreatorNoticeSource(test.service.db).between(
      at('2026-11-27T10:30:00Z'),
      at('2026-11-27T11:00:00Z'),
    );
    expect(notices.map((notice) => notice.subject.kind)).not.toContain('everyday_subject');
    expect(notices).not.toEqual([]);
  });

  it('reads nothing outside the window', async () => {
    expect(
      await createCreatorNoticeSource(test.service.db).between(
        at('2026-11-27T11:00:00Z'),
        at('2026-11-27T11:30:00Z'),
      ),
    ).toEqual([]);
  });
});
