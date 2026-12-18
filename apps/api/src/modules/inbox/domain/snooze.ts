import { snoozeRefusal } from '@impera/contracts';

import { SnoozeRefused } from './errors';

/** A « Plus tard » holds when it is ahead and within the limit (ADR 0188 § 4); otherwise refused, said in French. */
export function checkSnooze(until: Date, now: Date): void {
  const refusal = snoozeRefusal(until, now);
  if (refusal !== null) throw new SnoozeRefused(refusal);
}
