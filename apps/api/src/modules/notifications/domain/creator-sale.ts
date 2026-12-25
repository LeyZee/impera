import { shortAmount, type Currency, type NotificationRequest, type PushMessage } from '@impera/contracts';

/**
 * What a creator's phone says of a fresh sale (CRM-04 lot d2, ADR 0042 § 7), pure: her part (`modelRevenue` on Reveal)
 * and nothing else. Never the fan, nor who sold, nor the agent (ADR 0021, ADR 0042 § 2), nor the price the fan paid.
 */

/** Her Ventes screen, the tab of her bar (ADR 0042 § 8). */
const SALES_SCREEN = '/ventes';

/** Her sales of the day so far, this one included, as her screen counts them; null when they could not be read. */
export interface SalesDay {
  /** The day in the sales' zone, one banner each. */
  readonly day: string;
  readonly sales: number;
  readonly creatorMinor: number;
}

/**
 * The words of one sale: `message` when it rings, `grouped` when it only updates the day's banner. The first of the day
 * says so; after sales kept for the night, the next one is « une nouvelle vente », with the day's total. An amount of
 * zero is never said.
 */
export function creatorSaleWords(
  sale: { readonly creatorMinor: number; readonly currency: Currency; readonly big: boolean },
  day: SalesDay,
): {
  readonly message: PushMessage;
  readonly grouped: NonNullable<NotificationRequest['grouped']>;
} {
  const amount = (minor: number): string => shortAmount(minor, sale.currency);
  const hers = sale.creatorMinor > 0 ? `${amount(sale.creatorMinor)} pour toi` : null;
  const several = day.sales > 1 && day.creatorMinor > 0;
  const total = several ? `${amount(day.creatorMinor)} aujourd’hui` : null;
  const at = { url: SALES_SCREEN, tag: `sales:${day.day}` };
  const said = (title: string, body: string | null): PushMessage => ({
    title,
    ...(body !== null && { body }),
    ...at,
  });
  const ringing =
    sale.big && hers !== null
      ? said(`Belle vente, ${hers}`, total === null ? null : `${total}, en ${String(day.sales)} ventes`)
      : said(
          day.sales === 1 ? 'Première vente du jour' : 'Une nouvelle vente',
          hers === null || total === null ? hers : `${hers}, ${total}`,
        );
  return {
    message: ringing,
    grouped: several
      ? { title: `${String(day.sales)} ventes aujourd’hui`, body: `${amount(day.creatorMinor)} pour toi` }
      : { title: ringing.title, ...(ringing.body !== undefined && { body: ringing.body }) },
  };
}
