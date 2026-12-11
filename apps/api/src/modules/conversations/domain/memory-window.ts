import type { CardReadRow } from './card-read-window';

/**
 * The evening a memory reads (ADR 0198 § 2.2): the messages after `after` (all of them before any memory), at most the
 * newest `window`. What lies before the window is never read here: the catch-up of an old history is its own pass,
 * costed and asked for (§ 6). Null when none of them is his: there is nothing of him to remember.
 */
export function memoryWindow<Id>(
  rows: readonly CardReadRow<Id>[],
  after: { readonly id: Id } | null,
  window: number,
): { readonly ids: readonly Id[] } | null {
  const start = after === null ? 0 : rows.findIndex((row) => row.id === after.id) + 1;
  // A cursor no longer among the rows (a message gone) reads as no memory yet: the newest window only.
  const since = after !== null && start === 0 ? rows : rows.slice(start);
  const kept = since.slice(-window);
  if (!kept.some((row) => row.fromFan)) return null;
  return { ids: kept.map((row) => row.id) };
}
