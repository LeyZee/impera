import {
  CreatorIdSchema,
  EVENT_PAYLOADS,
  EventIdSchema,
  FanIdSchema,
  newId,
  type CreatorId,
  type FanId,
  type FanTier,
} from '@impera/contracts';
import { and, eq, schema, type Transaction } from '@impera/db';

import { fanStanding } from './fan-standing';

/** A fan of a line entering her register, as the sales ledger tells it. */
export interface FanOfSpend {
  readonly creatorId: string;
  readonly platformAccountId: string;
  readonly platformFanId: string;
}

const tierOf = async (
  tx: Transaction,
  creatorId: CreatorId,
  fanId: FanId,
  now: Date,
): Promise<FanTier | null> => (await fanStanding(tx, creatorId, fanId, now))?.tier ?? null;

/**
 * His tier in « Fans » read before his new lines enter her register, then after (ADR 0132 § 5): a change writes
 * `fan_tier_changed` with the tier before and after, never an amount. Read in her tenant, in the ledger's transaction;
 * a fan she does not know yet has no tier to change.
 */
export function createFanTierWatch(now: () => Date = () => new Date()) {
  return async (
    tx: Transaction,
    fan: FanOfSpend,
    correlationId: string,
  ): Promise<(tx: Transaction) => Promise<void>> => {
    const creatorId = CreatorIdSchema.parse(fan.creatorId);
    const [row] = await tx
      .select({ id: schema.fans.id })
      .from(schema.fans)
      .where(
        and(
          eq(schema.fans.creatorId, creatorId),
          eq(schema.fans.platformAccountId, fan.platformAccountId),
          eq(schema.fans.platformFanId, fan.platformFanId),
        ),
      );
    if (row === undefined) return () => Promise.resolve();
    const fanId = FanIdSchema.parse(row.id);
    const at = now();
    const before = await tierOf(tx, creatorId, fanId, at);
    return async (after) => {
      const to = await tierOf(after, creatorId, fanId, at);
      if (to === before) return;
      await after.insert(schema.domainEvents).values({
        id: newId(EventIdSchema),
        creatorId,
        type: 'fan_tier_changed',
        payload: EVENT_PAYLOADS.fan_tier_changed.parse({ fanId, from: before, to }),
        actor: 'system',
        correlationId,
      });
    };
  };
}
