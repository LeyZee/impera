import type {
  ContentIdeaList,
  CreatorOverview,
  CreatorProgress,
  CreatorRhythm,
  CreatorTodoCount,
} from '@impera/contracts';

import type { CreatorSheet } from '../search';

import { requestOf } from './model';

import { MODE_LABEL } from '@/agent/mode';

/*
 * Her Aperçu (« ok maquette fiche », Charles, 12/12): how she is in five seconds, in words. Pure, so that the sheet only
 * lays it out and the tests read it without a browser. Red is kept for what stops her fans' answers, amber for what
 * waits; a day of her week is ink when done, amber when missed, never green nor red.
 */

/** A line of « À traiter », the same row as the Dashboard's: where it is settled, or nothing to open. */
export interface ApercuTodo {
  readonly key: string;
  readonly tone: 'danger' | 'warn' | 'neutral';
  readonly title: string;
  readonly detail: string | null;
  /** The sheet of hers where it is settled; `null` for what is settled elsewhere (the extension). */
  readonly sheet: CreatorSheet | null;
  readonly where: string;
}

const plural = (n: number, one: string, many: string): string => `${String(n)} ${n === 1 ? one : many}`;

/** What waits on her now, the gravest first: nothing when nothing does, and the card is not drawn. */
export function apercuTodos({
  card,
  count,
  readyToCopy,
  today,
}: {
  card: CreatorOverview | undefined;
  count: CreatorTodoCount | undefined;
  readyToCopy: number;
  today: string;
}): readonly ApercuTodo[] {
  const lines: ApercuTodo[] = [];
  const expired = card?.expiredSessions ?? [];
  if (expired.length > 0)
    lines.push({
      key: 'session',
      tone: 'danger',
      title: 'Session Reveal expirée',
      detail: 'Rien n’est lu ni envoyé tant qu’elle n’est pas reconnectée depuis l’extension.',
      sheet: null,
      where: 'Extension',
    });
  if (count !== undefined && count.todos > 0)
    lines.push({
      key: 'fans',
      tone: count.grave > 0 ? 'danger' : 'warn',
      title: `${plural(count.todos, 'conversation à traiter', 'conversations à traiter')}${
        count.grave > 0 ? `, dont ${plural(count.grave, 'urgente', 'urgentes')}` : ''
      }`,
      detail: null,
      sheet: 'fans',
      where: 'Fans',
    });
  const request = card?.requests == null ? null : requestOf(card.requests, today);
  if (request?.late === true)
    lines.push({
      key: 'requests',
      tone: 'warn',
      title: `${request.value} en retard`,
      detail: request.note,
      sheet: 'requests',
      where: 'Semaine',
    });
  if (readyToCopy > 0)
    lines.push({
      key: 'copy',
      tone: 'neutral',
      title: `${plural(readyToCopy, 'script à copier', 'scripts à copier')} dans Reveal`,
      detail: null,
      sheet: 'copy',
      where: 'Contenu',
    });
  return lines;
}

/** One day of her week, as a box: done (ink, a tick), missed (amber), today (ringed), to come (an outline). */
export interface ApercuDay {
  readonly day: string;
  readonly letter: string;
  readonly state: 'done' | 'missed' | 'none' | 'ahead';
  readonly today: boolean;
  /** What a screen reader says of it. */
  readonly words: string;
}

const LETTERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'] as const;
const NAMES = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'] as const;

/** Her week from her « Où elle en est »: its title in words, then a box a day, no words under them. */
export function apercuWeek(progress: CreatorProgress): {
  readonly title: string;
  readonly days: readonly ApercuDay[];
} {
  const days = progress.days.map((day, index): ApercuDay => {
    const name = NAMES[index] ?? '';
    const asked = day.essentialsAsked > 0;
    const state = day.ahead
      ? 'ahead'
      : !asked
        ? 'none'
        : day.essentialsDone >= day.essentialsAsked
          ? 'done'
          : 'missed';
    const today = day.day === progress.today;
    return {
      day: day.day,
      letter: LETTERS[index] ?? '',
      state,
      today,
      words: `${name}${today ? ' (aujourd’hui)' : ''} : ${
        state === 'ahead'
          ? 'à venir'
          : state === 'none'
            ? 'rien de demandé'
            : state === 'done'
              ? 'fait'
              : today
                ? `${String(day.essentialsDone)} sur ${String(day.essentialsAsked)}, en cours`
                : 'manqué'
      }`,
    };
  });
  // Today is not missed while it runs: it counts once done.
  const done = days.filter((day) => day.state === 'done').length;
  const missed = days.filter((day) => day.state === 'missed' && !day.today).length;
  const title =
    done === 0 && missed === 0
      ? 'Rien de fait ni de manqué pour l’instant'
      : missed === 0
        ? plural(done, 'jour fait', 'jours faits')
        : `${plural(done, 'jour fait', 'jours faits')}, ${String(missed)} ${missed === 1 ? 'manqué' : 'manqués'}`;
  return { title, days };
}

/** A line of « Lyah pour elle »: what the header above does not say (Design, 12/12). A tone only when it is wrong. */
export interface ApercuLyahRow {
  readonly key: 'mode' | 'persona' | 'reveal';
  readonly label: string;
  readonly value: string;
  readonly tone: 'warn' | 'bad' | null;
}

/** Her mode as set, whether a persona is active, and her Reveal session. */
export function apercuLyahRows(card: CreatorOverview, hasPersona: boolean): readonly ApercuLyahRow[] {
  const expired = card.expiredSessions.includes('reveal');
  return [
    {
      key: 'mode',
      label: 'Mode',
      value: card.globalStop ? 'Arrêt pour toutes' : MODE_LABEL[card.mode],
      tone: null,
    },
    {
      key: 'persona',
      label: 'Persona',
      value: hasPersona ? 'Active' : 'Aucune active',
      tone: hasPersona ? null : 'warn',
    },
    {
      key: 'reveal',
      label: 'Reveal',
      value: expired ? 'Session expirée' : 'Session à jour',
      tone: expired ? 'bad' : null,
    },
  ];
}

/** The summary of « Ce qu'on lui demande », folded in Semaine: how many are open, and late. */
export function requestsSum(requests: CreatorOverview['requests'] | undefined, today: string): string | null {
  if (requests == null) return null;
  if (requests.open === 0) return 'Rien d’ouvert';
  const late = requestOf(requests, today)?.late === true;
  return `${plural(requests.open, 'ouverte', 'ouvertes')}${late ? ', la première en retard' : ''}`;
}

/** The summary of « Les idées du jour »: how many wait to be validated today. */
export function ideasSum(list: ContentIdeaList | undefined): string | null {
  if (list === undefined) return null;
  const proposed = list.items.filter((idea) => idea.state === 'proposed').length;
  return proposed === 0 ? 'Aucune à valider' : plural(proposed, 'à valider', 'à valider');
}

/** The summary of « Tournage »: whether her rhythm is set. */
export function shootSum(rhythm: CreatorRhythm | null | undefined): string | null {
  if (rhythm === undefined) return null;
  return rhythm === null ? 'Rythme pas encore réglé' : 'Rythme réglé';
}
