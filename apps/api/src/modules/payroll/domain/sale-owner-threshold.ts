import type { Currency } from '@impera/contracts';

import { mulDivRound, RATE_SCALE } from './rounding';

/**
 * Who may settle a sale (Charles, 27/11/2026, carte « écarts de ventes »): an active manager settles it, but a sale
 * whose net goes over the threshold the owner enters in the CRM is the owner's alone. The threshold is a setting,
 * never written in the code (CLAUDE.md, rule 8 bis): without one, the rule is off and a manager settles every sale, as
 * before. Pure.
 *
 * `thresholdMinor` is in euro cents. A sale in another currency is converted at the newest rate known
 * (`rateMicros`, euros for one unit in millionths); without a rate, pay never guesses: the sale is the owner's.
 */
export function ownerSettlesSale(
  sale: { readonly netMinor: number; readonly currency: Currency },
  thresholdMinor: number | null,
  rateMicros: number | null,
): boolean {
  if (thresholdMinor === null) return false;
  const magnitude = Math.abs(sale.netMinor);
  if (sale.currency === 'EUR') return magnitude > thresholdMinor;
  if (rateMicros === null || rateMicros <= 0) return true;
  return mulDivRound(magnitude, rateMicros, RATE_SCALE) > thresholdMinor;
}
