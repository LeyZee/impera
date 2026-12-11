import {
  CreatorIdSchema,
  EVENT_PAYLOADS,
  FanIdSchema,
  newId,
  PlatformAccountIdSchema,
  SalesLineIdSchema,
  type CreatorId,
  type PlatformAccountId,
} from '@impera/contracts';
import { and, eq, schema, withTenant } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createFanTierWatch } from '../modules/conversations';

// Invented thresholds (CLAUDE.md 8 bis): the agency's own are entered in the CRM, never written in the repository.
const TIERS = { goodFromMinor: 1_000, veryGoodFromMinor: 2_000, whaleFromMinor: 3_000 };
const NOW = new Date('2026-12-11T12:00:00Z');

/**
 * His tier read before and after his new spend enters her register (ADR 0132 § 5): a change writes one
 * `fan_tier_changed`, with the tiers and never an amount; no change writes nothing. Everything is invented (ADR 0010).
 */
describe('fan_tier_changed at a spend read', () => {
  let test: TestDb;
  let creatorId: CreatorId;
  let accountId: PlatformAccountId;
  let counter = 0;

  const line = (fan: string, grossMinor: number) => {
    counter += 1;
    return {
      id: newId(SalesLineIdSchema),
      creatorId,
      platformAccountId: accountId,
      platform: 'reveal',
      platformSaleId: `tier-${String(counter)}`,
      event: 'sale',
      saleType: 'ppv',
      status: 'paid',
      occurredAt: NOW,
      platformModelId: 'model_tier_01',
      platformChatterId: null,
      platformFanId: fan,
      currency: 'EUR',
      grossInclVatMinor: grossMinor,
      grossExclVatMinor: grossMinor,
      netMinor: grossMinor,
      agencyMinor: 0,
      creatorMinor: grossMinor,
      position: `tier-${String(counter)}:sale`,
      inputsHash: 'hash_test',
      recordedAt: NOW,
    } as const;
  };

  /** One spend read as the ledger reads it: his tier, his line entered, his tier again. */
  const spend = (fan: string, grossMinor: number) =>
    withTenant(test.app.db, creatorId, async (tx) => {
      const settle = await createFanTierWatch(() => NOW)(
        tx,
        { creatorId, platformAccountId: accountId, platformFanId: fan },
        'test',
      );
      await tx.insert(schema.platformSales).values(line(fan, grossMinor));
      await settle(tx);
    });

  const changes = () =>
    test.admin.db
      .select({ payload: schema.domainEvents.payload })
      .from(schema.domainEvents)
      .where(
        and(eq(schema.domainEvents.creatorId, creatorId), eq(schema.domainEvents.type, 'fan_tier_changed')),
      );

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    creatorId = newId(CreatorIdSchema);
    accountId = newId(PlatformAccountIdSchema);
    await test.admin.db.insert(schema.creators).values({
      id: creatorId,
      nameKey: 'mila',
      displayName: 'Mila',
      timezone: 'Europe/Paris',
      settings: { fanTiers: TIERS },
    });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: accountId, creatorId, platform: 'reveal', handle: 'creatrice_paliers' });
    await test.admin.db.insert(schema.fans).values({
      id: newId(FanIdSchema),
      creatorId,
      platformAccountId: accountId,
      platformFanId: 'fan-paliers',
      displayName: 'Théo',
      firstSeenAt: new Date('2026-10-01T00:00:00Z'),
    });
  });

  afterAll(async () => {
    await test.close();
  });

  it('says his first purchase, then each tier he crosses, and nothing while he stays', async () => {
    await spend('fan-paliers', 500);
    await spend('fan-paliers', 100);
    await spend('fan-paliers', 600);
    const said = (await changes()).map((row) => EVENT_PAYLOADS.fan_tier_changed.parse(row.payload));
    expect(said.map(({ from, to }) => ({ from, to }))).toEqual([
      { from: null, to: 'payer' },
      { from: 'payer', to: 'good' },
    ]);
    expect(JSON.stringify(said)).not.toMatch(/Minor|amount/u);
  });

  it('says nothing for a fan she does not know yet', async () => {
    const before = (await changes()).length;
    await spend('fan-inconnu', 5_000);
    expect(await changes()).toHaveLength(before);
  });
});
