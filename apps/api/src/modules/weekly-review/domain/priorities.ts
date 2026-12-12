import type { OwnerPriorityId } from '@impera/contracts';

/** A priority as stored: its place in the week's list, or `null` once taken out of it (kept, never deleted). */
export interface StoredPriority {
  readonly id: OwnerPriorityId;
  readonly position: number | null;
  readonly text: string;
}

/** What a new list does to the stored ones: new rows, rows rewritten, rows taken out. */
export interface PriorityPlan {
  readonly insert: readonly {
    readonly id: OwnerPriorityId;
    readonly position: number;
    readonly text: string;
  }[];
  readonly update: readonly {
    readonly id: OwnerPriorityId;
    readonly position: number | null;
    readonly text: string;
  }[];
}

/**
 * The week's list as he leaves it (ADR 0194 § 2, item 3), pure: each `id` takes its place in the order given, a new
 * one is added, a known one keeps its answer and takes the new text, one left out leaves the list but stays. Rows
 * already as asked are left alone, so a replay writes nothing.
 */
export function planPriorities(
  stored: readonly StoredPriority[],
  wanted: readonly { readonly id: OwnerPriorityId; readonly text: string }[],
): PriorityPlan {
  const known = new Map(stored.map((row) => [row.id, row]));
  const kept = new Set(wanted.map((row) => row.id));
  const insert: PriorityPlan['insert'][number][] = [];
  const update: PriorityPlan['update'][number][] = [];
  // Out first, so that a place freed is free before another row takes it.
  for (const row of stored) {
    if (!kept.has(row.id) && row.position !== null)
      update.push({ id: row.id, position: null, text: row.text });
  }
  wanted.forEach((row, index) => {
    const position = index + 1;
    const before = known.get(row.id);
    if (before === undefined) insert.push({ id: row.id, position, text: row.text });
    else if (before.position !== position || before.text !== row.text)
      update.push({ id: row.id, position, text: row.text });
  });
  return { insert, update };
}

/** Whether a day is a Monday (`YYYY-MM-DD`): a week is named by its Monday. */
export const isMonday = (day: string): boolean => new Date(`${day}T00:00:00Z`).getUTCDay() === 1;
