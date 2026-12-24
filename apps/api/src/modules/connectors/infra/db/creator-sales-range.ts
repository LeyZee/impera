import { calendarDayAt, type CreatorSalesRow } from '@impera/contracts';
import { withCreatorAccount, type Database } from '@impera/db';

import { SALES_FEED_TIME_ZONES } from '../../domain/sale-days';
import type { TotalsRange } from '../../domain/sales-totals';

import { creatorSalesReads } from './creator-sales-reads';

/** What a creator's own account reads of her sales over days, both included: counts and her part, never a line. */
export interface CreatorSalesRange {
  /** The day of her oldest sale, in the platform's zone; null without one. */
  readonly since: string | null;
  readonly rows: readonly Pick<CreatorSalesRow, 'day' | 'currency' | 'saleType' | 'sales' | 'creatorMinor'>[];
}

export type ReadCreatorSalesRange = (userId: string, range: TotalsRange) => Promise<CreatorSalesRange>;

/** Her sales by day, in her own account (`withCreatorAccount`), as her screen Gains counts them. */
export function createCreatorSalesRange(db: Database): ReadCreatorSalesRange {
  return (userId, range) =>
    withCreatorAccount(db, userId, async (tx) => {
      const first = await creatorSalesReads.firstSaleAt(tx);
      if (first === null) return { since: null, rows: [] };
      const { rows } = await creatorSalesReads.salesOf(tx, range);
      return { since: calendarDayAt(first, SALES_FEED_TIME_ZONES.reveal), rows };
    });
}
