import {
  OWNER_REVIEW_UNMEASURED,
  OwnerWeeklyReviewSchema,
  type CreatorId,
  type DeliveryRecord,
  type LyahRange,
  type OwnerWeeklyReview,
  type OwnerWeekSales,
  type ScriptsExhausted,
  type StockCategory,
  type UserId,
  type WeekBuyers,
  type WeekCommissions,
  type WeekObjective,
  type WeekShifts,
  type WeekToFill,
} from '@impera/contracts';

import { chattersOf, marginOf, shortOf } from '../domain/assemble';
import { reviewWeek } from '../domain/week';

/** The owner reading, as the other modules' reads take him: his role is the database's to confirm. */
interface OwnerReader {
  readonly userId: UserId;
  readonly role: 'owner';
  readonly creatorIds: readonly CreatorId[];
}

/**
 * What the review reads of the other modules (ADR 0194 § 4, item 2), wired by the composition root through their
 * `index.ts`. Each answers `null` to anyone but the owner, and the review never reads a table of theirs.
 */
export interface WeeklyReviewSources {
  readonly creatorIds: () => Promise<readonly CreatorId[]>;
  readonly sales: (reader: OwnerReader, monday: string) => Promise<OwnerWeekSales | null>;
  readonly objective: (reader: OwnerReader, monday: string) => Promise<WeekObjective | null>;
  readonly buyers: (
    reader: OwnerReader,
    monday: string,
    bounds: readonly number[],
  ) => Promise<WeekBuyers | null>;
  readonly lyah: (
    userId: UserId,
    window: { readonly from: Date; readonly to: Date },
  ) => Promise<LyahRange | null>;
  readonly shifts: (
    userId: UserId,
    range: { readonly from: Date; readonly to: Date },
  ) => Promise<WeekShifts | null>;
  readonly commissions: (
    userId: UserId,
    week: { readonly monday: string; readonly from: Date; readonly to: Date },
  ) => Promise<WeekCommissions | null>;
  readonly deliveries: (
    creatorId: CreatorId,
    userId: UserId,
    lastWeek: string,
    count: number,
    now: Date,
  ) => Promise<DeliveryRecord[]>;
  readonly toFill: (
    userId: UserId,
    range: { readonly from: Date; readonly to: Date },
  ) => Promise<WeekToFill | null>;
  readonly stock: (creatorId: CreatorId, reader: OwnerReader) => Promise<readonly StockCategory[] | null>;
  readonly scriptsExhausted: (userId: UserId) => Promise<ScriptsExhausted | null>;
}

/** How many weeks of her delivery the review reads, the last one included: its rate « sur plusieurs semaines ». */
const DELIVERY_WEEKS = 8;

type Part<T> = { readonly state: 'read'; readonly data: T } | { readonly state: 'not_read' };
const part = <T>(data: T | null): Part<T> =>
  data === null ? { state: 'not_read' } : { state: 'read', data };

/**
 * One read of the review: what it gives, or `null` when it fails, so that one module down leaves its part « pas
 * encore mesurée » and never the whole review undone.
 */
async function tried<T>(
  read: () => Promise<T | null>,
  failed: (part: string, error: unknown) => void,
  name: string,
) {
  try {
    return await read();
  } catch (error) {
    failed(name, error);
    return null;
  }
}

/**
 * The review of the week from `monday` (ADR 0194 § 2), as the owner `userId` reads every module: computed by the code
 * alone, no AI (§ 3, item 1). `bounds` is his setting of the basket bands, `null` while unset (the buyers then are not
 * read).
 */
export async function computeReview(
  sources: WeeklyReviewSources,
  input: {
    readonly userId: UserId;
    readonly monday: string;
    readonly timeZone: string;
    readonly bounds: readonly number[] | null;
    readonly now: Date;
  },
  failed: (part: string, error: unknown) => void,
): Promise<OwnerWeeklyReview> {
  const { userId, monday, now, bounds } = input;
  const week = reviewWeek(monday, input.timeZone);
  const creatorIds = await sources.creatorIds();
  const reader: OwnerReader = { userId, role: 'owner', creatorIds };
  const attempt = <T>(name: string, read: () => Promise<T | null>) => tried(read, failed, name);

  const sales = await attempt('sales', () => sources.sales(reader, monday));
  const objective = await attempt('objective', () => sources.objective(reader, monday));
  const buyers =
    bounds === null ? null : await attempt('buyers', () => sources.buyers(reader, monday, bounds));
  const lyah = await attempt('lyah', () => sources.lyah(userId, week));
  const shifts = await attempt('shifts', () => sources.shifts(userId, week));
  const cost = await attempt('commissions', () => sources.commissions(userId, week));
  const deliveries = await attempt('deliveries', async () => {
    const lines = [];
    for (const creatorId of creatorIds)
      lines.push({
        creatorId,
        weeks: await sources.deliveries(creatorId, userId, monday, DELIVERY_WEEKS, now),
      });
    return lines;
  });
  const toFill = await attempt('to_fill', () => sources.toFill(userId, week.next));
  const stock = await attempt('stock', async () => {
    const lines = [];
    for (const creatorId of creatorIds) {
      const categories = await sources.stock(creatorId, reader);
      if (categories === null) return null;
      const short = shortOf(categories);
      if (short.length > 0) lines.push({ creatorId, categories: short });
    }
    return lines;
  });
  const exhausted = await attempt('scripts_exhausted', () => sources.scriptsExhausted(userId));

  return OwnerWeeklyReviewSchema.parse({
    week: monday,
    computedAt: now.toISOString(),
    objective: part(objective),
    sales: part(sales),
    margin: part(marginOf(sales, cost, lyah)),
    buyers: part(buyers),
    lyah: part(lyah),
    chatters: part(shifts === null && cost === null ? null : chattersOf(shifts, cost)),
    deliveries: part(deliveries),
    ahead: { toFill: part(toFill), stock: part(stock), scriptsExhausted: part(exhausted) },
    unmeasured: [...OWNER_REVIEW_UNMEASURED],
  });
}
