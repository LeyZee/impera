import {
  EventIdSchema,
  FanFlagsSchema,
  newId,
  type CreatorId,
  type EventPayload,
  type FanFlags,
  type FanId,
  type TeamScope,
} from '@impera/contracts';
import {
  and,
  eq,
  schema,
  sql,
  withTenant,
  withTenantMember,
  type Database,
  type Transaction,
} from '@impera/db';

import { FanNotFound } from '../domain/errors';
import type { FlagStore } from '../domain/fan';
import { decisionOf, type FlagAuthor } from '../domain/flags';

async function readFlags(
  tx: Transaction,
  creatorId: CreatorId,
  fanId: FanId,
  forUpdate: boolean,
): Promise<FanFlags> {
  const query = tx
    .select({ flags: schema.fans.flags })
    .from(schema.fans)
    .where(and(eq(schema.fans.id, fanId), eq(schema.fans.creatorId, creatorId)));
  const [row] = forUpdate ? await query.for('update') : await query;
  if (row === undefined) throw new FanNotFound();
  // Written by this module only, through the contract: read back through it too (a column is a boundary).
  return FanFlagsSchema.parse(row.flags);
}

/** The account behind `human:<userId>`, or `null` for the policy. An unknown account reads as `self` (fail-closed). */
const personOf = (author: FlagAuthor): string | null =>
  author === 'system' ? null : author.slice('human:'.length);

export function createDrizzleFlagStore(db: Database): FlagStore {
  /** In the creator, and as the person when there is one: the scope is the database's (fail-closed `self`). */
  const inScope = <T>(
    creatorId: CreatorId,
    person: string | null,
    fn: (tx: Transaction, scope: TeamScope | null) => Promise<T>,
  ): Promise<T> =>
    person === null
      ? withTenant(db, creatorId, (tx) => fn(tx, null))
      : withTenantMember(db, creatorId, person, (tx, scope) => fn(tx, scope));

  return {
    read: (creatorId, fanId) => withTenant(db, creatorId, (tx) => readFlags(tx, creatorId, fanId, false)),
    readAs: (creatorId, fanId, userId) =>
      withTenantMember(db, creatorId, userId, async (tx, scope) => ({
        flags: await readFlags(tx, creatorId, fanId, false),
        scope,
      })),
    change: (creatorId, fanId, change, event) =>
      inScope(creatorId, personOf(event.author), async (tx, scope) => {
        const before = await readFlags(tx, creatorId, fanId, true);
        const after = change(before, scope);
        if (after === null) return { flags: before, scope };
        await tx.update(schema.fans).set({ flags: after }).where(eq(schema.fans.id, fanId));
        const reason = event.reason ?? event.reasonFrom?.(before);
        const payload: EventPayload<'fan_flag_set'> = {
          fanId,
          flag: event.flag,
          flags: after,
          ...(reason !== undefined && { reason }),
          ...decisionOf(before, after, scope),
        };
        await tx.insert(schema.domainEvents).values({
          id: newId(EventIdSchema),
          creatorId,
          type: event.type,
          payload,
          actor: event.author,
          correlationId: event.correlationId,
        });
        return { flags: after, scope };
      }),
    ageConfirmedByHumanAt: (creatorId, fanId) =>
      withTenant(db, creatorId, async (tx) => {
        const [row] = await tx
          .select({ at: schema.domainEvents.createdAt })
          .from(schema.domainEvents)
          .where(
            and(
              eq(schema.domainEvents.creatorId, creatorId),
              eq(schema.domainEvents.type, 'fan_flag_set'),
              sql`${schema.domainEvents.payload}->>'fanId' = ${fanId}`,
              sql`${schema.domainEvents.payload}->>'flag' = 'ageConfirmedAt'`,
              sql`${schema.domainEvents.actor} like 'human:%'`,
            ),
          )
          .orderBy(sql`${schema.domainEvents.createdAt} desc`)
          .limit(1);
        return row?.at ?? null;
      }),
    dismissFragile: (creatorId, fanId, event) =>
      inScope(creatorId, personOf(event.author), async (tx) => {
        await readFlags(tx, creatorId, fanId, false);
        const payload: EventPayload<'fan_fragile_dismissed'> = { fanId };
        const [row] = await tx
          .insert(schema.domainEvents)
          .values({
            id: newId(EventIdSchema),
            creatorId,
            type: 'fan_fragile_dismissed',
            payload,
            actor: event.author,
            correlationId: event.correlationId,
          })
          .returning({ at: schema.domainEvents.createdAt });
        if (row === undefined) throw new Error('fan_fragile_dismissed was not written');
        return row.at;
      }),
  };
}
