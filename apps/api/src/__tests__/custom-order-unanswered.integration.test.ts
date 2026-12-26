import {
  CreatorIdSchema,
  CustomOrderIdSchema,
  emptyCustomPriceGrid,
  FanIdSchema,
  newId,
  PlatformAccountIdSchema,
} from '@impera/contracts';
import { eq, schema, withAdmin } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import type { OrderDrops } from '../modules/custom-orders/infra/db/agency-store';
import { createUnansweredCheck } from '../modules/custom-orders/infra/db/unanswered';

/** Nobody dropped anything here: the link with a drop is read by custom-order-drop.integration.test.ts. */
const NO_DROPS: OrderDrops = { answers: () => Promise.resolve(new Map()), sentIn: () => Promise.resolve() };

/**
 * The agency's net under a fan's order left without her answer (audit des workflows du 06/12, point 1), on a real base
 * through the admin connection. Everything is invented (ADR 0010), the hours too: they are not the agency's.
 */
describe('custom orders left unanswered (audit du 06/12, point 1)', () => {
  let test: TestDb;
  const nora = newId(CreatorIdSchema);
  const lea = newId(CreatorIdSchema);
  const zoe = newId(CreatorIdSchema);
  const at = (value: string) => new Date(value);
  const now = at('2026-11-27T12:00:00Z');
  const ids = {
    late: newId(CustomOrderIdSchema),
    recent: newId(CustomOrderIdSchema),
    gathering: newId(CustomOrderIdSchema),
    noGrid: newId(CustomOrderIdSchema),
    archived: newId(CustomOrderIdSchema),
    camKept: newId(CustomOrderIdSchema),
    camPaused: newId(CustomOrderIdSchema),
    videoLate: newId(CustomOrderIdSchema),
    videoOnTime: newId(CustomOrderIdSchema),
  };

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    await withAdmin(test.admin.db, async (tx) => {
      for (const [creatorId, name, archivedAt] of [
        [nora, 'nora', null],
        [lea, 'lea', null],
        [zoe, 'zoe', at('2026-11-01T00:00:00Z')],
      ] as const)
        await tx.insert(schema.creators).values({
          id: creatorId,
          nameKey: `creatrice_${name}`,
          displayName: `Créatrice ${name}`,
          timezone: 'Europe/Paris',
          archivedAt,
        });
      const grid = (answerHours: number, deliveryDays: number | null = null) => {
        const empty = emptyCustomPriceGrid();
        return { ...empty, delays: { ...empty.delays, answerHours, deliveryDays, payMinutes: 41 } };
      };
      // Her grid in force is the latest version: the older one would let every order wait.
      await tx.insert(schema.customPriceGrids).values([
        { creatorId: nora, version: 1, grid: grid(99) },
        { creatorId: nora, version: 2, grid: grid(2, 1) },
        { creatorId: zoe, version: 1, grid: grid(2) },
      ]);
      const orders: {
        id: string;
        creatorId: string;
        state: string;
        updatedAt: string;
        flags?: object;
        cam?: true;
      }[] = [
        { id: ids.late, creatorId: nora, state: 'awaiting_creator', updatedAt: '2026-11-27T09:30:00Z' },
        { id: ids.recent, creatorId: nora, state: 'awaiting_creator', updatedAt: '2026-11-27T11:00:00Z' },
        { id: ids.gathering, creatorId: nora, state: 'gathering', updatedAt: '2026-11-27T06:00:00Z' },
        { id: ids.noGrid, creatorId: lea, state: 'awaiting_creator', updatedAt: '2026-11-27T01:00:00Z' },
        { id: ids.archived, creatorId: zoe, state: 'awaiting_creator', updatedAt: '2026-11-27T01:00:00Z' },
        // Two paid videos to make in one day: one past it, one still in time.
        { id: ids.videoLate, creatorId: nora, state: 'deposit_paid', updatedAt: '2026-11-26T10:00:00Z' },
        { id: ids.videoOnTime, creatorId: nora, state: 'deposit_paid', updatedAt: '2026-11-27T11:00:00Z' },
        // Two paid cams to come: a fan with a weak signal only keeps his; a real doubt pauses it (Charles 18/12).
        {
          id: ids.camKept,
          creatorId: lea,
          state: 'deposit_paid',
          updatedAt: '2026-11-27T08:00:00Z',
          flags: { ageDisputed: { since: '2026-11-27T09:00:00.000Z', by: 'policy', weak: true } },
          cam: true,
        },
        {
          id: ids.camPaused,
          creatorId: lea,
          state: 'deposit_paid',
          updatedAt: '2026-11-27T08:00:00Z',
          flags: { ageDisputed: { since: '2026-11-27T09:00:00.000Z', by: 'human' } },
          cam: true,
        },
      ];
      for (const [index, order] of orders.entries()) {
        const account = newId(PlatformAccountIdSchema);
        const fan = newId(FanIdSchema);
        await tx.insert(schema.platformAccounts).values({
          id: account,
          creatorId: order.creatorId,
          platform: 'reveal',
          handle: `demo-${String(index)}`,
        });
        await tx.insert(schema.fans).values({
          id: fan,
          creatorId: order.creatorId,
          platformAccountId: account,
          platformFanId: `fan-${String(index)}`,
          displayName: `Fan ${String(index)}`,
          flags: order.flags ?? {},
        });
        await tx.insert(schema.customOrders).values({
          id: order.id,
          creatorId: order.creatorId,
          fanId: fan,
          state: order.state,
          format: 'video',
          lastInboundMessageId: `m-${order.id}`,
          updatedAt: at(order.updatedAt),
          ...(order.cam === true && {
            format: 'video_call_talk',
            camStartsAt: at('2026-11-27T21:00:00Z'),
            camEndsAt: at('2026-11-27T21:30:00Z'),
          }),
        });
      }
    });
  });

  afterAll(async () => {
    await test.close();
  });

  it('publishes once the order past her « Temps pour répondre », nothing for a creator without one nor archived', async () => {
    const check = createUnansweredCheck(test.admin.db, test.app.db, NO_DROPS);
    // The late order, the paused cam, and the video past its delivery.
    expect(await check.run(now, 'corr-1')).toBe(3);
    expect(await check.run(now, 'corr-2')).toBe(0);
    const events = await withAdmin(test.admin.db, (tx) =>
      tx
        .select({ creatorId: schema.domainEvents.creatorId, payload: schema.domainEvents.payload })
        .from(schema.domainEvents)
        .where(eq(schema.domainEvents.type, 'custom_order_unanswered')),
    );
    expect(events).toEqual([{ creatorId: nora, payload: { orderId: ids.late } }]);
  });

  it('pauses once a paid cam with a fan in real doubt, its slot freed; a weak signal alone keeps it', async () => {
    const slots = await withAdmin(test.admin.db, (tx) =>
      tx
        .select({ id: schema.customOrders.id, startsAt: schema.customOrders.camStartsAt })
        .from(schema.customOrders)
        .where(eq(schema.customOrders.creatorId, lea)),
    );
    expect(slots.find((row) => row.id === ids.camPaused)?.startsAt).toBeNull();
    expect(slots.find((row) => row.id === ids.camKept)?.startsAt).toEqual(at('2026-11-27T21:00:00Z'));
    const held = await withAdmin(test.admin.db, (tx) =>
      tx
        .select({ payload: schema.domainEvents.payload })
        .from(schema.domainEvents)
        .where(eq(schema.domainEvents.type, 'custom_order_held')),
    );
    expect(held).toEqual([
      { payload: { orderId: ids.camPaused, why: 'paused', startsAt: '2026-11-27T21:00:00.000Z' } },
    ]);
  });

  it('tells once a paid video past her « Délai de livraison », not one still in time', async () => {
    const late = await withAdmin(test.admin.db, (tx) =>
      tx
        .select({ creatorId: schema.domainEvents.creatorId, payload: schema.domainEvents.payload })
        .from(schema.domainEvents)
        .where(eq(schema.domainEvents.type, 'custom_order_late')),
    );
    expect(late).toEqual([{ creatorId: nora, payload: { orderId: ids.videoLate, by: 'overdue' } }]);
  });

  it('closes an order he has not paid in time, video included, and leaves one still in time', async () => {
    const yes = (id: string, decidedAt: string) =>
      withAdmin(test.admin.db, (tx) =>
        tx
          .update(schema.customOrders)
          .set({ state: 'creator_yes', priceMinor: 4000, depositMinor: 2000, decidedAt: at(decidedAt) })
          .where(eq(schema.customOrders.id, id)),
      );
    await yes(ids.videoLate, '2026-11-27T11:00:00Z');
    await yes(ids.videoOnTime, '2026-11-27T11:50:00Z');
    // Without a delay typed, nothing closes by itself.
    await yes(ids.noGrid, '2026-11-20T11:00:00Z');
    const check = createUnansweredCheck(test.admin.db, test.app.db, NO_DROPS);
    expect(await check.run(now, 'corr-5')).toBe(1);
    expect(await check.run(now, 'corr-6')).toBe(0);
    const states = await withAdmin(test.admin.db, (tx) =>
      tx.select({ id: schema.customOrders.id, state: schema.customOrders.state }).from(schema.customOrders),
    );
    const stateOf = (id: string) => states.find((row) => row.id === id)?.state;
    expect(stateOf(ids.videoLate)).toBe('expired');
    expect(stateOf(ids.videoOnTime)).toBe('creator_yes');
    expect(stateOf(ids.noGrid)).toBe('creator_yes');
  });

  it('tells once a paid cam that is over and of which she has said nothing', async () => {
    await withAdmin(test.admin.db, (tx) =>
      tx
        .update(schema.customOrders)
        .set({
          state: 'deposit_paid',
          format: 'video_call_talk',
          camStartsAt: at('2026-11-27T08:00:00Z'),
          camEndsAt: at('2026-11-27T09:00:00Z'),
        })
        .where(eq(schema.customOrders.id, ids.videoLate)),
    );
    const check = createUnansweredCheck(test.admin.db, test.app.db, NO_DROPS);
    // Her two hours to say it are not over yet, then they are.
    expect(await check.run(at('2026-11-27T10:30:00Z'), 'corr-7')).toBe(0);
    expect(await check.run(at('2026-11-27T11:30:00Z'), 'corr-8')).toBe(1);
    expect(await check.run(at('2026-11-27T11:35:00Z'), 'corr-9')).toBe(0);
  });

  it('pauses and tells again a slot the agency places again while the fan is still out of reach', async () => {
    await withAdmin(test.admin.db, (tx) =>
      tx
        .update(schema.customOrders)
        .set({ camStartsAt: at('2026-11-28T21:00:00Z'), camEndsAt: at('2026-11-28T21:30:00Z') })
        .where(eq(schema.customOrders.id, ids.camPaused)),
    );
    const check = createUnansweredCheck(test.admin.db, test.app.db, NO_DROPS);
    expect(await check.run(now, 'corr-3')).toBe(1);
    expect(await check.run(now, 'corr-4')).toBe(0);
    const held = await withAdmin(test.admin.db, (tx) =>
      tx
        .select({ id: schema.domainEvents.id })
        .from(schema.domainEvents)
        .where(eq(schema.domainEvents.type, 'custom_order_held')),
    );
    expect(held).toHaveLength(3);
  });
});
