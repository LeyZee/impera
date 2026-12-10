import type {
  ContentRequest,
  CreatorAgenda,
  CreatorSuggestion,
  CreatorTask,
  CreatorWeek,
  DayLine,
  DeliveryLine,
  HerDay,
  HerShootDay,
  ShootItem,
} from '@impera/contracts';

import { planOf } from './model';
import { dayMinutes, lineMinutes, NEED_WORDS } from './week-model';

import { addDays, dayOf, mondayOf, weekdayOf } from '@/scheduling/time';

/*
 * « Ta semaine » (maquette « Sa semaine », 06/12, validée par Charles et Design): one list, one card a day, of
 * everything asked of her that day: her shooting, her tasks, the agency's requests and suggestions, her delivery; and,
 * today, the essentials of her day. Pure: read from her week, her day, her agenda and her open requests.
 */

/** One line of a day. A line she drops is never ticked by hand: her drop ticks it (`passive`). */
export type WeekLine =
  | {
      readonly kind: 'shoot';
      readonly key: string;
      readonly item: ShootItem;
      readonly day: HerShootDay;
      readonly minutes: number | null;
    }
  | { readonly kind: 'daily'; readonly key: string; readonly line: DayLine }
  | { readonly kind: 'task'; readonly key: string; readonly task: CreatorTask; readonly done: boolean }
  | { readonly kind: 'suggestion'; readonly key: string; readonly suggestion: CreatorSuggestion }
  | { readonly kind: 'request'; readonly key: string; readonly request: ContentRequest }
  | { readonly kind: 'delivery'; readonly key: string; readonly line: DeliveryLine };

export interface WeekDay {
  readonly day: string;
  readonly isToday: boolean;
  /** Her shooting day, when it is one. */
  readonly shoot: HerShootDay | null;
  readonly lines: readonly WeekLine[];
  /** Today only: the lines of her day past the essentials, folded under « Si tu as le temps ». */
  readonly bonus: number;
  /** About how long the day's shooting takes, from her rhythm; `null` when nothing says. */
  readonly minutes: number | null;
}

export interface WeekSources {
  readonly monday: string;
  readonly today: string;
  readonly agenda: CreatorAgenda;
  readonly week: CreatorWeek | undefined;
  /** The week that ends, on her Sunday before the week shown: its delivery is due today. */
  readonly previous: CreatorWeek | undefined;
  readonly day: HerDay | undefined;
  readonly requests: readonly ContentRequest[];
}

/**
 * The Monday her list shows: the week of `shown`; on her Sunday with no day asked, the week that comes (constat M2 du
 * 06/12: her week arrives on Sunday, the day she would otherwise read the one that ends).
 */
export function listMonday(shown: string, today: string, asked: boolean): string {
  if (!asked && shown === today && weekdayOf(today) === 7) return addDays(today, 1);
  return mondayOf(shown);
}

/** Whether a line is done. */
export function isDone(line: WeekLine): boolean {
  switch (line.kind) {
    case 'shoot':
      return line.item.done;
    case 'daily':
      return line.line.done >= line.line.target;
    case 'task':
      return line.done;
    case 'delivery':
      return line.line.received >= line.line.asked;
    case 'suggestion':
    case 'request':
      return false;
  }
}

/** Whether her drop ticks the line, never her hand (Design, 06/12). */
export function isPassive(line: WeekLine): boolean {
  if (line.kind === 'request' || line.kind === 'delivery') return true;
  if (line.kind === 'daily') return line.line.source === 'drop';
  return false;
}

/** Whether the line counts in her progress: a suggestion still to accept is not hers yet. */
const counts = (line: WeekLine): boolean => line.kind !== 'suggestion';

/** Her days: today first when it falls before the week shown, then each day of the week. */
export function weekDaysOf(sources: WeekSources): WeekDay[] {
  const { monday, today } = sources;
  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const shown = today < monday && addDays(today, 1) === monday ? [today, ...days] : days;
  return shown.map((day) => buildDay(sources, day));
}

function buildDay(sources: WeekSources, day: string): WeekDay {
  const { agenda, today } = sources;
  const week = day < sources.monday ? sources.previous : sources.week;
  const shoot =
    week?.shootDays.find((one) => one.day === day && one.state !== 'declined' && one.items.length > 0) ??
    null;
  // Her week's own tasks (its shooting days, its delivery) are its lines, never a second time as tasks.
  const held = new Set<string>([
    ...(week?.shootDays.flatMap((one) => [one.suggestionId, one.taskId ?? '']) ?? []),
    ...(week?.delivery === null || week?.delivery === undefined
      ? []
      : [week.delivery.suggestionId, week.delivery.taskId ?? '']),
  ]);
  const lines: WeekLine[] = [];
  let bonus = 0;
  if (day === today && sources.day?.day === today) {
    for (const line of sources.day.lines) {
      if (line.essential) lines.push({ kind: 'daily', key: `daily:${line.item}`, line });
      else bonus += 1;
    }
  }
  if (shoot !== null)
    for (const item of shoot.items)
      lines.push({
        kind: 'shoot',
        key: `shoot:${item.id}`,
        item,
        day: shoot,
        minutes: lineMinutes(item, week?.kinds ?? {}),
      });
  // What the agency asks her to drop that day comes before her tasks: it is what is expected of her (constat M1).
  for (const request of sources.requests)
    if (request.dueOn === day) lines.push({ kind: 'request', key: `request:${request.id}`, request });
  const plan = planOf(agenda, day);
  for (const { task, done } of [...plan.todo, ...plan.timed.filter((one) => !one.carried)]) {
    if (held.has(task.id)) continue;
    // Her routines repeat each day: they show on today only, where she ticks them.
    if (task.when.kind === 'routine' && day !== today) continue;
    lines.push({ kind: 'task', key: `task:${task.id}`, task, done });
  }
  for (const suggestion of plan.suggestions) {
    if (held.has(suggestion.id)) continue;
    lines.push({ kind: 'suggestion', key: `suggestion:${suggestion.id}`, suggestion });
  }
  const delivery = week?.delivery;
  if (delivery !== null && delivery !== undefined && delivery.state !== 'declined') {
    if (dayOf(delivery.dueAt, agenda.timeZone) === day)
      for (const line of delivery.lines)
        if (line.asked > 0) lines.push({ kind: 'delivery', key: `delivery:${line.need}`, line });
  }
  return {
    day,
    isToday: day === today,
    shoot,
    lines,
    bonus,
    minutes: shoot === null ? null : dayMinutes(shoot, week?.kinds ?? {}),
  };
}

/** What is done of her week shown, and of all: the ring. Today before the week does not fill it (Design, 06/12). */
export function weekProgress(days: readonly WeekDay[], monday: string): { done: number; total: number } {
  const lines = days.filter((day) => day.day >= monday).flatMap((day) => day.lines.filter(counts));
  return { done: lines.filter(isDone).length, total: lines.length };
}

/** « 1 sur 3 » of one day. */
export function dayProgress(day: WeekDay): { done: number; total: number } {
  const lines = day.lines.filter(counts);
  return { done: lines.filter(isDone).length, total: lines.length };
}

/** The days open at first: today, and her next shooting day not done (maquette « Sa semaine »). */
export function openAtFirst(days: readonly WeekDay[], today: string): ReadonlySet<string> {
  const open = new Set<string>();
  if (days.some((day) => day.day === today)) open.add(today);
  const next = days.find((day) => day.day >= today && day.shoot?.items.some((item) => !item.done) === true);
  if (next !== undefined) open.add(next.day);
  return open;
}

/** The words of a line: what it is, and a short second line. */
export function lineWords(line: WeekLine): { readonly title: string; readonly sub: string | null } {
  switch (line.kind) {
    case 'shoot':
      return { title: line.item.label, sub: null };
    case 'daily':
      return { title: line.line.label, sub: null };
    case 'task':
      return { title: line.task.title, sub: line.task.purpose };
    case 'suggestion':
      return { title: line.suggestion.title, sub: 'Proposé par l’agence' };
    case 'request':
      return { title: requestTitle(line.request), sub: 'Demandé par l’agence' };
    case 'delivery': {
      const got = Math.min(line.line.received, line.line.asked);
      return {
        title: NEED_WORDS[line.line.need],
        sub: `${String(got)} sur ${String(line.line.asked)} déposés`,
      };
    }
  }
}

/** « Une séance boudoir », « Un script »: what a request asks, in her words. */
export function requestTitle(request: ContentRequest): string {
  return REQUEST_WORDS[request.category] ?? 'Un contenu';
}

const REQUEST_WORDS: Partial<Readonly<Record<ContentRequest['category'], string>>> = {
  feed_shoot: 'Une séance boudoir',
  feed_video: 'Une vidéo du jour',
  script: 'Un script',
  mass_dm: 'Des photos pour les relances',
  reveal_story: 'Une story Reveal',
  instagram_story: 'Des stories Instagram',
  instagram_reel: 'Un Reel Instagram',
  instagram_post: 'Une photo Instagram',
  telegram_post: 'Un post Telegram',
  whale_gift: 'Des cadeaux',
  voice_beep: 'Un vocal',
  voice_real: 'Un vocal',
  sale_video: 'Une vidéo à vendre',
};

/**
 * A folded day on one line: its first thing (« Tournage » on a shooting day, « Déposer ta semaine » on her delivery's),
 * and what else, short (« + 1 », Design 06/12).
 */
export function daySummary(day: WeekDay): { readonly title: string; readonly sub: string | null } {
  if (day.shoot !== null) {
    const shoot = day.lines.filter((line) => line.kind === 'shoot');
    const rest = day.lines.length - shoot.length;
    const things = `${String(shoot.length)} ${shoot.length > 1 ? 'choses' : 'chose'} à tourner`;
    return { title: 'Tournage', sub: rest === 0 ? things : `${things} · + ${String(rest)}` };
  }
  if (day.lines.some((line) => line.kind === 'delivery')) {
    const rest = day.lines.filter((line) => line.kind !== 'delivery').length;
    return { title: 'Déposer ta semaine', sub: rest === 0 ? null : `+ ${String(rest)}` };
  }
  const first = day.lines[0];
  if (first === undefined) return { title: 'Journée libre', sub: null };
  const words = lineWords(first);
  const rest = day.lines.length - 1;
  const sub = [words.sub, rest === 0 ? null : `+ ${String(rest)}`].filter((one) => one !== null).join(' · ');
  return { title: words.title, sub: sub === '' ? null : sub };
}

/** The suggestions of the days shown she can accept with « C'est bon pour moi »: dated ones, not over. */
export function toAcceptOf(days: readonly WeekDay[], today: string): CreatorSuggestion[] {
  return days
    .filter((day) => day.day >= today)
    .flatMap((day) => day.lines)
    .flatMap((line) =>
      line.kind === 'suggestion' && line.suggestion.when !== null ? [line.suggestion] : [],
    );
}
