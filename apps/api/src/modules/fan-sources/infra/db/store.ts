import {
  FanBoostIdSchema,
  FanBoostKindSchema,
  TrackingLinkPlacementSchema,
  type CreatorId,
  type FanBoostBody,
  type FanBoostId,
  type FanSourceHoursBody,
  type FanSourceSettings,
  type FanSourceSettingsPatch,
  type TrackingLinkKey,
  type TrackingLinkPlacement,
  type UserId,
} from '@impera/contracts';
import { and, eq, schema, sql, withTenantMember, type Database, type Transaction } from '@impera/db';

import { FanSourcesError } from '../../domain/errors';
import type { DayRange } from '../../domain/read';
import type {
  NotedBoost,
  RedirectDay,
  RedirectHour,
  RedirectTrail,
  SourceLink,
  SourceLinkDay,
  SourceMinutes,
  SubscriberDay,
} from '../../domain/sources';

const { creators, fanBoosts, fanSourceHours, fanSourceSettings } = schema;

/**
 * Her tracking links, her days and her redirect links, read by the modules that keep them (`connectors`,
 * `redirect-links`) in this module's transaction: plugged by the composition root, under the same policies.
 */
export interface FanSourceReads {
  links(tx: Transaction): Promise<readonly SourceLink[]>;
  linkDays(tx: Transaction, range: DayRange): Promise<readonly SourceLinkDay[]>;
  firstLinkDay(tx: Transaction): Promise<string | null>;
  subscriberDays(tx: Transaction, range: DayRange): Promise<readonly SubscriberDay[]>;
  /** False when she has no such link. */
  place(tx: Transaction, link: TrackingLinkKey, placement: TrackingLinkPlacement | null): Promise<boolean>;
  trails(tx: Transaction): Promise<readonly RedirectTrail[]>;
  redirectDays(tx: Transaction, range: DayRange): Promise<readonly RedirectDay[]>;
  redirectHours(tx: Transaction, range: DayRange): Promise<readonly RedirectHour[]>;
}

/** Enough for years of boosts: past it, a new one is refused rather than an old one hidden. */
const BOOSTS_MAX = 500;

/** One transaction of the owner in her creator: everything the screen reads is of the same instant. */
export interface OwnerSession {
  readonly reads: {
    links(): Promise<readonly SourceLink[]>;
    linkDays(range: DayRange): Promise<readonly SourceLinkDay[]>;
    firstLinkDay(): Promise<string | null>;
    subscriberDays(range: DayRange): Promise<readonly SubscriberDay[]>;
    trails(): Promise<readonly RedirectTrail[]>;
    redirectDays(range: DayRange): Promise<readonly RedirectDay[]>;
    redirectHours(range: DayRange): Promise<readonly RedirectHour[]>;
  };
  minutes(): Promise<SourceMinutes>;
  /** The latest day first. */
  boosts(): Promise<readonly NotedBoost[]>;
  settings(): Promise<FanSourceSettings>;
  saveMinutes(hours: FanSourceHoursBody['hours']): Promise<void>;
  saveSettings(patch: FanSourceSettingsPatch): Promise<void>;
  saveBoost(id: FanBoostId, boost: FanBoostBody): Promise<void>;
  removeBoost(id: FanBoostId): Promise<void>;
  place(link: TrackingLinkKey, placement: TrackingLinkPlacement | null): Promise<void>;
}

/** Runs `fn` as the owner in her creator, his right read in the base and never from the session. */
export type AsOwner = <T>(
  userId: UserId,
  creatorId: CreatorId,
  fn: (session: OwnerSession) => Promise<T>,
) => Promise<T>;

function sessionOf(tx: Transaction, creatorId: CreatorId, reads: FanSourceReads): OwnerSession {
  return {
    reads: {
      links: () => reads.links(tx),
      linkDays: (range) => reads.linkDays(tx, range),
      firstLinkDay: () => reads.firstLinkDay(tx),
      subscriberDays: (range) => reads.subscriberDays(tx, range),
      trails: () => reads.trails(tx),
      redirectDays: (range) => reads.redirectDays(tx, range),
      redirectHours: (range) => reads.redirectHours(tx, range),
    },
    minutes: async () => {
      const rows = await tx.select().from(fanSourceHours).where(eq(fanSourceHours.creatorId, creatorId));
      return new Map(
        rows.flatMap((row) =>
          row.minutesPerWeek === null
            ? []
            : [[TrackingLinkPlacementSchema.parse(row.source), row.minutesPerWeek] as const],
        ),
      );
    },
    boosts: async () => {
      const rows = await tx
        .select()
        .from(fanBoosts)
        .where(eq(fanBoosts.creatorId, creatorId))
        .orderBy(sql`${fanBoosts.day} desc`, sql`${fanBoosts.createdAt} desc`);
      return rows.map((row) => ({
        id: FanBoostIdSchema.parse(row.id),
        kind: FanBoostKindSchema.parse(row.kind),
        day: row.day,
        paidMinor: row.paidMinor,
      }));
    },
    settings: async () => {
      const [row] = await tx
        .select()
        .from(fanSourceSettings)
        .where(eq(fanSourceSettings.creatorId, creatorId));
      const rank = row?.discoverRank ?? null;
      const day = row?.discoverRankOn ?? null;
      return {
        minimumFans: row?.minimumFans ?? null,
        lastPublicPostOn: row?.lastPublicPostOn ?? null,
        discover: rank === null || day === null ? null : { rank, day },
      };
    },
    saveMinutes: async (hours) => {
      await tx
        .insert(fanSourceHours)
        .values(hours.map((one) => ({ creatorId, ...one })))
        .onConflictDoUpdate({
          target: [fanSourceHours.creatorId, fanSourceHours.source],
          set: { minutesPerWeek: sql`excluded.minutes_per_week`, updatedAt: sql`now()` },
        });
    },
    saveSettings: async ({ minimumFans, lastPublicPostOn, discover }) => {
      const values = {
        ...(minimumFans !== undefined && { minimumFans }),
        ...(lastPublicPostOn !== undefined && { lastPublicPostOn }),
        ...(discover !== undefined && {
          discoverRank: discover?.rank ?? null,
          discoverRankOn: discover?.day ?? null,
        }),
      };
      await tx
        .insert(fanSourceSettings)
        .values({ creatorId, ...values })
        .onConflictDoUpdate({
          target: fanSourceSettings.creatorId,
          set: { ...values, updatedAt: sql`now()` },
        });
    },
    saveBoost: async (id, boost) => {
      const corrected = await tx
        .update(fanBoosts)
        .set({ ...boost, updatedAt: sql`now()` })
        .where(and(eq(fanBoosts.creatorId, creatorId), eq(fanBoosts.id, id)))
        .returning({ id: fanBoosts.id });
      if (corrected.length > 0) return;
      if ((await tx.$count(fanBoosts, eq(fanBoosts.creatorId, creatorId))) >= BOOSTS_MAX)
        throw new FanSourcesError('too_many_boosts');
      await tx
        .insert(fanBoosts)
        .values({ creatorId, id, ...boost })
        .onConflictDoUpdate({
          target: [fanBoosts.creatorId, fanBoosts.id],
          set: { ...boost, updatedAt: sql`now()` },
        });
    },
    removeBoost: async (id) => {
      const removed = await tx
        .delete(fanBoosts)
        .where(and(eq(fanBoosts.creatorId, creatorId), eq(fanBoosts.id, id)))
        .returning({ id: fanBoosts.id });
      if (removed.length === 0) throw new FanSourcesError('boost_not_found');
    },
    place: async (link, placement) => {
      if (!(await reads.place(tx, link, placement))) throw new FanSourcesError('link_not_found');
    },
  };
}

export function createFanSourcesStore(db: Database, reads: FanSourceReads): AsOwner {
  return (userId, creatorId, fn) =>
    withTenantMember(db, creatorId, userId, async (tx, scope) => {
      if (scope !== 'owner') throw new FanSourcesError('forbidden');
      // `creators` is the tenant root, without RLS: a creator that does not exist is refused, not a foreign key error.
      const [creator] = await tx.select({ id: creators.id }).from(creators).where(eq(creators.id, creatorId));
      if (creator === undefined) throw new FanSourcesError('forbidden');
      return fn(sessionOf(tx, creatorId, reads));
    });
}
