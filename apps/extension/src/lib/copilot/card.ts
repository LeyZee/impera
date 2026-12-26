import type { FanCardEntry } from '@impera/contracts';

/**
 * When the newest value of the card was noted, so that a value noted after the panel first read it is marked
 * « nouveau » (ADR 0086 § 10, EXT-14); `null` for a card with no value yet.
 */
export function newestOf(entries: readonly FanCardEntry[]): string | null {
  let newest: string | null = null;
  for (const { current } of entries)
    if (current !== null && (newest === null || Date.parse(current.observedAt) > Date.parse(newest)))
      newest = current.observedAt;
  return newest;
}
