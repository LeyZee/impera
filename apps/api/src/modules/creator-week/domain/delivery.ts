import type { DeliveryLine, DeliveryOutcome, WeekNeed } from '@impera/contracts';

const complete = (lines: readonly DeliveryLine[]): boolean =>
  lines.every((line) => line.received >= line.asked);

/**
 * How « Livrer ma semaine » ended (ADR 0140 § 11, § 21; ADR 0194 § 2, item 8): every line received by her deadline is on
 * time; received after it, late; still short when read, missing. Before her deadline it is still open. The code
 * sanctions nothing: these are counts for the owner, never a note shown to her.
 */
export function deliveryOutcome(
  atDue: readonly DeliveryLine[],
  atRead: readonly DeliveryLine[],
  dueAt: Date,
  now: Date,
): DeliveryOutcome {
  if (complete(atDue)) return 'on_time';
  if (now < dueAt) return 'open';
  return complete(atRead) ? 'late' : 'missing';
}

/** What is still missing, need by need: asked less received, the lines received in full left out. */
export function stillMissing(lines: readonly DeliveryLine[]): Partial<Record<WeekNeed, number>> {
  const missing: Partial<Record<WeekNeed, number>> = {};
  for (const line of lines) {
    const short = line.asked - line.received;
    if (short > 0) missing[line.need] = short;
  }
  return missing;
}

/**
 * Her on-time share over several weeks (ADR 0140 § 21): the weeks delivered on time, against the weeks that asked
 * her something and whose deadline passed. Two counts, never a ratio rounded by the code.
 */
export function onTimeShare(outcomes: readonly (DeliveryOutcome | null)[]): {
  readonly onTime: number;
  readonly counted: number;
} {
  const counted = outcomes.filter((outcome) => outcome !== null && outcome !== 'open');
  return { onTime: counted.filter((outcome) => outcome === 'on_time').length, counted: counted.length };
}
