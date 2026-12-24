import {
  snoozeRefusal,
  type CreatorId,
  type CreatorSummary,
  type CreatorTodo,
  type FanWaitingPage,
  type InboxLevel,
  type InboxSnooze,
} from '@impera/contracts';

import { lengthOf } from '@/scheduling/time';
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
      readonly oldest: Pick<CreatorTodo, 'creatorName' | 'waitingMinutes'>;
    }
  /** A grave fan (consent, distress): never summed up, always its own red line. */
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
 * What a line says of its level (« Le canal », 22/12): the word at its right for what is urgent or due today, and for
 * the rest a quiet line under a title that has none. A line never promises what the code does not do (Design, 11/12).
 */
export const LEVEL_WORDS: Readonly<
  Record<InboxLevel, { readonly word: string | null; readonly hint: string | null }>
> = {
  urgent: { word: 'Urgent', hint: null },
  today: { word: 'Avant ce soir', hint: null },
  later: { word: null, hint: 'quand tu peux' },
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
  /** Every fan without an answer, as Messages and the menu count them; null while it is not read. */
  readonly unanswered: FanWaitingPage | null;
  /** The creators on Arrêt; null while their modes are not read. */
  readonly stopped: ReadonlySet<CreatorId> | null;
  readonly creators: readonly Pick<CreatorSummary, 'id' | 'displayName'>[];
  readonly now: Date;
  readonly messages: number;
  readonly decisions: { readonly count: number; readonly endsSoon: boolean };
}

const ORDER: readonly InboxLevel[] = ['urgent', 'today', 'later'];

/**
 * The fans' line. « À traiter » leaves out those a person holds: the count is Messages', a grave fan aside for having
 * his own line, or the Dashboard said 26 beside a menu that said 28 (recette 24/12). On Arrêt only the grave ones stay
 * (choix de Charles, 28/10), as « À traiter » already does. Until both are read, « À traiter ».
 */
function fansLine({ fans, unanswered, stopped, creators, now }: InboxSources): InboxLine | null {
  const line = { kind: 'fans', key: 'fans-waiting', level: 'urgent' } as const;
  const grave = new Set<string | null>(
    fans.filter((one) => one.tone === 'bad').map((one) => one.conversationId),
  );
  const page = stopped === null ? null : unanswered;
  const runs = ({ creatorId }: { readonly creatorId: CreatorId }): boolean =>
    stopped?.has(creatorId) !== true;
  const queue = (page?.items ?? []).filter((one) => one.unanswered && runs(one));
  const count =
    (page?.perCreator ?? []).filter(runs).reduce((sum, one) => sum + one.unanswered, 0) -
    queue.filter((one) => grave.has(one.conversationId)).length;
  const oldest = queue
    .flatMap((one) => {
      const creatorName = creators.find((creator) => creator.id === one.creatorId)?.displayName;
      return grave.has(one.conversationId) || one.waitingSince === null || creatorName === undefined
        ? []
        : [{ creatorName, since: Date.parse(one.waitingSince) }];
    })
    .toSorted((a, b) => a.since - b.since)[0];
  if (count > 0 && oldest !== undefined) {
    const waitingMinutes = Math.max(0, Math.floor((now.getTime() - oldest.since) / 60_000));
    return { ...line, count, oldest: { creatorName: oldest.creatorName, waitingMinutes } };
  }
  const waiting = fans.filter((one) => one.tone !== 'bad');
  const [longest] = waiting.toSorted((a, b) => b.waitingMinutes - a.waitingMinutes);
  return longest === undefined ? null : { ...line, count: waiting.length, oldest: longest };
}

/**
 * A fan who has a line of his own: grave, and something to do about it. His age is not (Charles, 24/12): everything is
 * cut already, it is said on his conversation and in the list « Âge à vérifier » of her fans.
 */
export const hasOwnLine = (one: CreatorTodo): boolean => one.tone === 'bad' && one.kind !== 'minor';

/** Every line, urgent first; inside a level, the order its source gave. */
export function inboxLines(sources: InboxSources): InboxLine[] {
  const lines: InboxLine[] = [];
  for (const todo of sources.fans.filter(hasOwnLine))
    lines.push({
      kind: 'grave-fan',
      key: `fan:${todo.creatorId}:${todo.conversationId}:${todo.kind}`,
      level: 'urgent',
      todo,
    });
  const fans = fansLine(sources);
  if (fans !== null) lines.push(fans);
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

/**
 * The list cut for the eye (« ok maquette », Charles 23/12): the first line in large, alone; every other urgent one
 * right under it, never behind a tap; the rest folded, the paperwork last. Nothing is dropped, only folded. `led`:
 * another card already gives the first thing to do, so none is in large here.
 */
export function inboxFold(
  lines: readonly InboxLine[],
  led = false,
): {
  readonly lead: InboxLine | null;
  readonly urgent: readonly InboxLine[];
  readonly more: readonly InboxLine[];
  readonly chores: readonly InboxLine[];
} {
  const chores = lines.filter(isChore);
  const kept = lines.filter((line) => !isChore(line));
  const lead = led ? null : (kept[0] ?? null);
  const rest = lead === null ? kept : kept.slice(1);
  return {
    lead,
    urgent: rest.filter((line) => line.level === 'urgent'),
    more: rest.filter((line) => line.level !== 'urgent'),
    chores,
  };
}

/** « 7 autres, dont 2 avant ce soir », « 3 autres, rien ne presse »: what the fold holds, said on its head. */
export function foldWords(folded: readonly InboxLine[], alone: boolean): string {
  const soon = folded.filter((line) => line.level === 'today').length;
  const count = folded.length;
  const head = alone
    ? `${String(count)} ${count > 1 ? 'choses' : 'chose'} à voir`
    : count > 1
      ? `${String(count)} autres`
      : 'Une autre';
  if (soon === 0) return `${head}, rien ne presse`;
  return count === 1 ? `${head}, avant ce soir` : `${head}, dont ${String(soon)} avant ce soir`;
}

/** What the counter says: Urgent and Aujourd'hui only, « Quand tu peux » never makes a number (ADR 0188 § 2). */
export function inboxCount(lines: readonly InboxLine[]): number {
  return lines.filter((line) => line.level !== 'later').length;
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

/** « 45 min », « 5 h 30 », « 32 h »: how long someone has waited; past ten hours the minutes say nothing. */
export function waitedOf(minutes: number): string {
  return lengthOf((minutes < 600 ? minutes : Math.floor(minutes / 60) * 60) * 60_000);
}
