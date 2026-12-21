import { snoozeRefusal, type CreatorTodo, type InboxLevel, type InboxSnooze } from '@impera/contracts';

import type { TodoItem, TodoTone } from '@/screens/dashboard/todo';

/**
 * « À toi » (ADR 0188): what waits on the reader, one line per gesture, at one of three levels, in one list. Lot 1
 * gathers the lines the Dashboard already read (« Ils t'attendent », « À faire », « Elle n'a pas encore répondu »)
 * into this one model; the server composes them at lot 2. A line closes when its object is settled, never by a tick.
 */

export type InboxLine =
  /** A line of « À faire »: where it is settled, its members, its detail. */
  | { readonly kind: 'todo'; readonly key: string; readonly level: InboxLevel; readonly item: TodoItem }
  /** The fans who wait, summed up on one line (Charles, 06/12): the queue itself stays in Messages › À répondre. */
  | {
      readonly kind: 'fans';
      readonly key: 'fans-waiting';
      readonly level: 'urgent';
      readonly count: number;
      readonly oldest: CreatorTodo;
    }
  /** A grave fan (a possible minor, consent, distress): never summed up, always its own red line. */
  | { readonly kind: 'grave-fan'; readonly key: string; readonly level: 'urgent'; readonly todo: CreatorTodo }
  /** What her creators wrote to the agency, answered in place. */
  | {
      readonly kind: 'messages';
      readonly key: 'creator-messages';
      readonly level: 'today';
      readonly count: number;
    }
  /** The questions her creators have not answered, answered in their place. */
  | {
      readonly kind: 'decisions';
      readonly key: 'owner-decisions';
      readonly level: InboxLevel;
      readonly count: number;
    };

/**
 * Each level's name, and only what is true today beside it: the ringing by level and the morning summary come with
 * lot 2, and a line never promises what the code does not do (Design, 11/12).
 */
export const LEVEL_WORDS: Readonly<
  Record<InboxLevel, { readonly name: string; readonly hint: string | null }>
> = {
  urgent: { name: 'Urgent', hint: null },
  today: { name: 'Aujourd’hui', hint: 'avant ce soir' },
  later: { name: 'Quand tu peux', hint: null },
};

/** Red is urgent, amber is before tonight, plain waits for the morning (ADR 0188 § 2). */
export function levelOfTone(tone: TodoTone): InboxLevel {
  if (tone === 'danger') return 'urgent';
  if (tone === 'warn') return 'today';
  return 'later';
}

export interface InboxSources {
  readonly todos: readonly TodoItem[];
  /** « À traiter » of every creator followed, as the server orders it: the gravest, then the longest waiting. */
  readonly fans: readonly CreatorTodo[];
  readonly messages: number;
  readonly decisions: { readonly count: number; readonly endsSoon: boolean };
}

const ORDER: readonly InboxLevel[] = ['urgent', 'today', 'later'];

/** Every line, urgent first; inside a level, the order its source gave. */
export function inboxLines(sources: InboxSources): InboxLine[] {
  const lines: InboxLine[] = [];
  for (const todo of sources.fans.filter((one) => one.tone === 'bad'))
    lines.push({
      kind: 'grave-fan',
      key: `fan:${todo.creatorId}:${todo.conversationId}:${todo.kind}`,
      level: 'urgent',
      todo,
    });
  const waiting = sources.fans.filter((one) => one.tone !== 'bad');
  const oldest = waiting.reduce<CreatorTodo | undefined>(
    (longest, todo) =>
      longest === undefined || todo.waitingMinutes > longest.waitingMinutes ? todo : longest,
    undefined,
  );
  if (oldest !== undefined)
    lines.push({ kind: 'fans', key: 'fans-waiting', level: 'urgent', count: waiting.length, oldest });
  if (sources.decisions.count > 0)
    lines.push({
      kind: 'decisions',
      key: 'owner-decisions',
      level: sources.decisions.endsSoon ? 'today' : 'later',
      count: sources.decisions.count,
    });
  if (sources.messages > 0)
    lines.push({ kind: 'messages', key: 'creator-messages', level: 'today', count: sources.messages });
  for (const item of sources.todos)
    lines.push({ kind: 'todo', key: item.key, level: levelOfTone(item.tone), item });
  return ORDER.flatMap((level) => lines.filter((line) => line.level === level));
}

/**
 * The lines left once the reader's « Plus tard » are applied: a line put aside is back when its time is past, and an
 * urgent line is never hidden, even put aside from another screen (ADR 0188 § 4).
 */
export function shownLines(
  lines: readonly InboxLine[],
  snoozes: readonly InboxSnooze[],
  now: Date,
): InboxLine[] {
  const aside = new Set(
    snoozes.filter((snooze) => Date.parse(snooze.until) > now.getTime()).map((snooze) => snooze.key),
  );
  return lines.filter((line) => line.level === 'urgent' || !aside.has(line.key));
}

/**
 * The agency's paperwork (avis d'agence, Charles 21/12): VAT, shares at Reveal, the first transfer, documents, a
 * gone member's access. Real, but not the business of the day: folded under the list, apart, unless it is urgent, since
 * an urgent line is never hidden (ADR 0188 § 4). A backup that fails and sales left out of the figure are no paperwork:
 * they stay in the list (Design, 21/12).
 */
const CHORE_PREFIXES: readonly string[] = ['vat', 'share', 'first-payout', 'paper-', 'departure-reveal'];

export function isChore(line: InboxLine): boolean {
  return (
    line.kind === 'todo' &&
    line.level !== 'urgent' &&
    CHORE_PREFIXES.some((prefix) => line.item.key.startsWith(prefix))
  );
}

/** How many lines the list shows before « Voir les N autres »: three, or every urgent one if there are more. */
export const INBOX_FIRST = 3;

/**
 * The list cut for the eye (avis d'agence, 21/12): the first lines, then the rest behind one tap, and the paperwork
 * apart. Every urgent line is among the first; nothing is dropped, only folded.
 */
export function inboxFold(lines: readonly InboxLine[]): {
  readonly first: readonly InboxLine[];
  readonly more: readonly InboxLine[];
  readonly chores: readonly InboxLine[];
} {
  const chores = lines.filter(isChore);
  const rest = lines.filter((line) => !isChore(line));
  const least = Math.max(INBOX_FIRST, rest.filter((line) => line.level === 'urgent').length);
  // A single line left over is shown: « Voir l'autre » would take the very place of what it hides (Design, 21/12).
  const cut = rest.length === least + 1 ? rest.length : least;
  return { first: rest.slice(0, cut), more: rest.slice(cut), chores };
}

/** Whether a fold hides a line due today: its head then carries the amber dot, so folding never lowers the level. */
export function hidesToday(lines: readonly InboxLine[]): boolean {
  return lines.some((line) => line.level === 'today');
}

/** What the counter says: Urgent and Aujourd'hui only, « Quand tu peux » never makes a number (ADR 0188 § 2). */
export function inboxCount(lines: readonly InboxLine[]): number {
  return lines.filter((line) => line.level !== 'later').length;
}

/** The lines by level, the empty levels left out. */
export function inboxGroups(
  lines: readonly InboxLine[],
): { readonly level: InboxLevel; readonly lines: readonly InboxLine[] }[] {
  return ORDER.map((level) => ({ level, lines: lines.filter((line) => line.level === level) })).filter(
    (group) => group.lines.length > 0,
  );
}

export interface LaterChoice {
  readonly label: string;
  readonly until: Date;
}

/**
 * When a line put aside comes back, in the reader's own clock: tonight 20 h while it is ahead, tomorrow 8 h, and in
 * three days at 8 h when that holds within the limit (ADR 0188 § 4). A choice the server would refuse is never offered.
 */
export function laterChoices(now: Date): LaterChoice[] {
  const at = (days: number, hour: number): Date => {
    const day = new Date(now);
    day.setDate(day.getDate() + days);
    day.setHours(hour, 0, 0, 0);
    return day;
  };
  return [
    { label: 'Ce soir 20 h', until: at(0, 20) },
    { label: 'Demain 8 h', until: at(1, 8) },
    { label: 'Dans 2 jours', until: at(2, 8) },
  ].filter((choice) => snoozeRefusal(choice.until, now) === null);
}
