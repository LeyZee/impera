import { PUSH_TITLE_MAX, type PushMessage } from '@impera/contracts';

import { spanText } from './words';

/**
 * What of the planning is told to whom (ADR 0045 § 4), pure: a shift given, moved or taken away, to the member it
 * concerns; one that changes hands tells both. Changes made in a row are one notification, sent once the row is over,
 * so a bulk planning rings once and a move undone rings nothing.
 */

interface Placed {
  readonly memberId: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
}

/** One line of the journal on a shift, with the shift as it stands now. */
export interface PlanningEntry {
  readonly id: string;
  readonly at: Date;
  readonly by: string | null;
  readonly shiftId: string;
  readonly action: 'create' | 'update' | 'cancel';
  /** Where it stood before the change; `null` for a shift just created. */
  readonly before: Placed | null;
  readonly now: Placed & { readonly cancelled: boolean };
  readonly creatorName: string;
}

type ChangeKind = 'given' | 'moved' | 'removed';

export interface PlanningChange {
  readonly kind: ChangeKind;
  readonly creatorName: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
}

export interface PlanningNotice {
  readonly memberId: string;
  /** The last change of the row: the same at every run that sees the row again. */
  readonly key: string;
  readonly changes: readonly PlanningChange[];
  /** Whoever made every change of the row; `null` when several did. Never told of their own planning. */
  readonly by: string | null;
}

/** A row of changes is over once nothing moved for this long: past the seconds a move may be undone in. */
const PLANNING_SETTLED_MS = 60_000;

/** The entries in rows: two changes closer than the settling time belong to the same one. */
function rowsOf(entries: readonly PlanningEntry[]): PlanningEntry[][] {
  const rows: PlanningEntry[][] = [];
  for (const entry of entries) {
    const row = rows.at(-1);
    const last = row?.at(-1);
    if (
      row !== undefined &&
      last !== undefined &&
      entry.at.getTime() - last.at.getTime() < PLANNING_SETTLED_MS
    )
      row.push(entry);
    else rows.push([entry]);
  }
  return rows;
}

const membersOf = (entry: PlanningEntry): readonly string[] =>
  entry.before === null || entry.before.memberId === entry.now.memberId
    ? [entry.now.memberId]
    : [entry.before.memberId, entry.now.memberId];

const sameTimes = (a: Placed, b: Placed): boolean =>
  a.startsAt.getTime() === b.startsAt.getTime() && a.endsAt.getTime() === b.endsAt.getTime();

/** What a row did to one shift for one member, from before its first change to where it stands now. */
function changeFor(memberId: string, entries: readonly PlanningEntry[]): PlanningChange | null {
  const [first] = entries;
  if (first === undefined) return null;
  const held = first.before?.memberId === memberId ? first.before : null;
  const holds = !first.now.cancelled && first.now.memberId === memberId ? first.now : null;
  const told = (kind: ChangeKind, shift: Placed): PlanningChange => ({
    kind,
    creatorName: first.creatorName,
    startsAt: shift.startsAt,
    endsAt: shift.endsAt,
  });
  if (held === null) return holds === null ? null : told('given', holds);
  if (holds === null) return told('removed', held);
  return sameTimes(held, holds) ? null : told('moved', holds);
}

/**
 * The notices of the rows over at `at`. A shift changed again in a later row is told by that one, with where it then
 * stands; a shift already over is told to nobody.
 */
export function planningNotices(entries: readonly PlanningEntry[], at: Date): PlanningNotice[] {
  const ordered = entries.toSorted((a, b) => a.at.getTime() - b.at.getTime() || a.id.localeCompare(b.id));
  const lastOf = new Map(ordered.map((entry) => [entry.shiftId, entry.id]));
  const notices: PlanningNotice[] = [];
  for (const memberId of new Set(ordered.flatMap(membersOf))) {
    for (const row of rowsOf(ordered.filter((entry) => membersOf(entry).includes(memberId)))) {
      const last = row.at(-1);
      if (last === undefined || at.getTime() - last.at.getTime() < PLANNING_SETTLED_MS) continue;
      const changes = [...new Set(row.map((entry) => entry.shiftId))].flatMap((shiftId) => {
        const ofShift = row.filter((entry) => entry.shiftId === shiftId);
        if (ofShift.at(-1)?.id !== lastOf.get(shiftId)) return [];
        const change = changeFor(memberId, ofShift);
        return change === null || change.endsAt.getTime() <= at.getTime() ? [] : [change];
      });
      if (changes.length === 0) continue;
      const authors = new Set(row.map((entry) => entry.by));
      notices.push({
        memberId,
        key: last.id,
        changes: changes.toSorted((a, b) => a.startsAt.getTime() - b.startsAt.getTime()),
        by: authors.size === 1 ? last.by : null,
      });
    }
  }
  return notices;
}

const TITLES: Readonly<Record<ChangeKind, string>> = {
  given: 'Nouveau shift',
  moved: 'Shift déplacé',
  removed: 'Shift retiré',
};

/** « 2 ajoutés, 1 retiré ». */
function countsText(changes: readonly PlanningChange[]): string {
  const words: Readonly<Record<ChangeKind, string>> = {
    given: 'ajouté',
    moved: 'déplacé',
    removed: 'retiré',
  };
  return (['given', 'moved', 'removed'] as const)
    .flatMap((kind) => {
      const count = changes.filter((change) => change.kind === kind).length;
      return count === 0 ? [] : [`${String(count)} ${words[kind]}${count > 1 ? 's' : ''}`];
    })
    .join(', ');
}

/** One change says which shift; several say how many, the planning shows them. */
export function planningMessage(
  changes: readonly PlanningChange[],
  timeZone: string,
  url: string,
): PushMessage {
  const [only, ...others] = changes;
  if (only !== undefined && others.length === 0)
    return {
      title: `${TITLES[only.kind]} · ${only.creatorName}`.slice(0, PUSH_TITLE_MAX),
      body: `${only.kind === 'moved' ? 'Il est maintenant ' : ''}${spanText(only, timeZone)}.`,
      url,
    };
  return { title: 'Ton planning a changé', body: `Shifts : ${countsText(changes)}.`, url };
}
