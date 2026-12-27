import type { NotificationOutcome, NotificationRequest } from '@impera/contracts';

import { creatorSaleWords, type SalesDay } from '../domain/creator-sale';
import type { ChoicesStore, CreatorSale, CreatorSaleSource } from '../domain/ports';

export interface CreatorSaleDeps {
  readonly sales: CreatorSaleSource;
  readonly choices: Pick<ChoicesStore, 'get'>;
  /** Her sales of the day in `currency`, read in her own account. */
  readonly salesDay: (userId: string, currency: CreatorSale['currency'], at: Date) => Promise<SalesDay>;
  readonly notify: (request: NotificationRequest, at: Date) => Promise<NotificationOutcome>;
}

/**
 * `notifications.creator_sale` (CRM-04 lot d2): each of her own accounts is told of the sale once, under its quiet
 * hours and what it chose of its sales, in her creator's time zone. An event that is not a sale of hers (gone, another
 * type) tells nobody. What became of each account's notification, in the order of the accounts.
 */
export async function notifyCreatorSale(
  deps: CreatorSaleDeps,
  eventId: string,
  at: Date,
): Promise<readonly NotificationOutcome[]> {
  const sale = await deps.sales.saleOf(eventId);
  if (sale === null) return [];
  const outcomes: NotificationOutcome[] = [];
  for (const userId of sale.accounts) {
    const { bigSaleMinor } = await deps.choices.get(userId);
    // Her amount is typed in euros: a sale in another currency is never compared to it.
    const big = bigSaleMinor !== null && sale.currency === 'EUR' && sale.creatorMinor >= bigSaleMinor;
    const words = creatorSaleWords({ ...sale, big }, await deps.salesDay(userId, sale.currency, at));
    outcomes.push(
      await deps.notify(
        {
          userId,
          reason: 'sale',
          objectKey: sale.saleId,
          timeZone: sale.timeZone,
          ...words,
          bigSale: big,
        },
        at,
      ),
    );
  }
  return outcomes;
}
