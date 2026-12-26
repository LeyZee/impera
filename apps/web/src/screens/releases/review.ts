import type { HerReleaseReview, ReleaseReview, ReleaseReviewPart } from '@impera/contracts';

import { PART_WORDS } from './model';

import { addDays, dayOf, daysFrom, longDay, weekdayOf } from '@/scheduling/time';
import type { IconName } from '@/shell/icons';

/*
 * What the screens say of what followed a release (ADR 0205 § 8), pure. It is what came after, never what the release
 * caused, and a figure is written only when the server read it whole.
 */

const EUROS = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
});
export const wholeEuros = (minor: number): string => EUROS.format(minor / 100);

const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'] as const;
const many = (count: number, one: string, more: string): string => (count > 1 ? more : one);
const counted = (count: number, one: string, more: string): string =>
  `${count === 0 ? 'aucun' : String(count)} ${many(count, one, more)}`;
const capital = (text: string): string => text.charAt(0).toLocaleUpperCase('fr') + text.slice(1);

/** « de la robe rouge », « du pull bleu »: a title starts with its article. */
const ofTitle = (title: string): string =>
  /^le /iu.test(title)
    ? `du ${title.slice(3)}`
    : /^les /iu.test(title)
      ? `des ${title.slice(4)}`
      : `de ${title}`;

/** « samedi », « aujourd’hui », « demain »; a day further than this week says its date. */
function dayWord(day: string, today: string): string {
  if (day === today) return 'aujourd’hui';
  if (day === addDays(today, 1)) return 'demain';
  if (day === addDays(today, -1)) return 'hier';
  return Math.abs(daysFrom(today, day)) < 7 ? (WEEKDAYS[weekdayOf(day) - 1] ?? '') : longDay(day);
}

/** One line while its days run, or while Impera reads her messages no more. */
export function waitingWords(
  review: ReleaseReview,
  zone: string,
  now: Date,
): { readonly title: string; readonly detail: string; readonly stopped: boolean } {
  const today = dayOf(now, zone);
  if (review.state === 'stopped')
    return {
      title: `Le bilan ${ofTitle(review.title)} attend les messages de Reveal`,
      detail: `Impera ne lit plus ceux de ${review.creatorName}${review.lastReadAt === null ? '' : ` depuis ${dayWord(dayOf(review.lastReadAt, zone), today)}`}. Il se fera dès qu’ils reviennent`,
      stopped: true,
    };
  const over = Date.parse(review.endsAt) <= now.getTime();
  return {
    title:
      review.wrote === 0
        ? `Personne n’a encore écrit depuis ${review.title}`
        : `${counted(review.wrote, 'fan a', 'fans ont')} écrit depuis ${review.title}`,
    detail: `Chez ${review.creatorName}. Le bilan arrive ${over ? 'dans un instant' : dayWord(dayOf(review.endsAt, zone), today)}`,
    stopped: false,
  };
}

export const daysAfter = (days: number): string =>
  days === 1 ? 'le lendemain' : `${String(days)} jours après`;
const forDays = (days: number): string => (days === 1 ? 'un jour' : `${String(days)} jours`);

export interface ReviewWords {
  readonly title: string;
  readonly figure: string;
  /** The words in ink, then the quiet ones that follow them. */
  readonly strong: string;
  readonly rest: string;
}

/** The figure and its sentence: an amount once her sales are read, the fans who wrote until then. */
export function figureOf(review: ReleaseReview): ReviewWords {
  const { wrote, money } = review;
  const title = capital(review.title);
  if (money === null)
    return {
      title,
      figure: counted(wrote, 'fan', 'fans').replace(/^aucun/u, '0'),
      strong: many(wrote, 'a écrit', 'ont écrit'),
      rest: '. Ses ventes sur ces jours ne sont pas encore lues',
    };
  const figure = wholeEuros(money.netMinor);
  if (wrote === 0) return { title, figure, strong: 'Personne n’a écrit', rest: '' };
  if (money.buyers === 0)
    return {
      title,
      figure,
      strong: `${counted(wrote, 'fan a', 'fans ont')} écrit`,
      rest: wrote === 1 ? ' et n’a rien acheté' : ', aucun n’a acheté',
    };
  const refunded =
    money.refundedMinor === 0 ? '' : `. ${wholeEuros(money.refundedMinor)} remboursés, déjà retirés`;
  return {
    title,
    figure,
    strong: `${counted(money.buyers, 'fan a', 'fans ont')} acheté`,
    rest: `, sur ${String(wrote)} qui ${many(wrote, 'a', 'ont')} écrit${refunded}`,
  };
}

export interface ReviewLine {
  readonly key: string;
  readonly icon: IconName | null;
  readonly title: string;
  readonly detail: string;
  readonly result: string | null;
  readonly quiet: boolean;
}

const NOT_COUNTED: Readonly<
  Record<Exclude<ReleaseReviewPart['state'], 'counted'>, readonly [string, string]>
> = {
  set_aside: ['écartée avant la sortie', 'écarté avant la sortie'],
  not_online: ['pas sortie', 'pas sorti'],
  unconfirmed: ['personne n’a dit si elle est en ligne', 'personne n’a dit s’il est en ligne'],
};

function partLine(part: ReleaseReviewPart): ReviewLine {
  const { name, icon, feminine } = PART_WORDS[part.kind];
  const line = { key: part.kind, icon };
  if (part.state !== 'counted')
    return {
      ...line,
      title: name,
      detail: NOT_COUNTED[part.state][feminine ? 0 : 1],
      result: null,
      quiet: true,
    };
  const { wrote, quiet, bought } = part;
  const none = wrote === 0;
  const did = `${none ? 'n’a' : many(wrote, 'a', 'ont')} ${part.kind === 'story' ? 'répondu à la story' : 'écrit après le Mass DM'}`;
  const back =
    part.kind === 'story' || quiet === null || quiet === 0
      ? ''
      : `, dont ${String(quiet)} qui ne ${many(quiet, 'parlait', 'parlaient')} plus`;
  return {
    ...line,
    title: capital(counted(wrote, 'fan', 'fans')),
    detail: `${did}${back}`,
    result: bought === null || bought === 0 ? null : `${String(bought)} ${many(bought, 'a', 'ont')} acheté`,
    quiet: none,
  };
}

/** Under the figure: each part, those who did both, who left. */
export function linesOf(review: ReleaseReview): ReviewLine[] {
  const lines = review.parts.map(partLine);
  if (review.both > 0)
    lines.push({
      key: 'both',
      icon: null,
      title: `${String(review.both)} ${many(review.both, 'a', 'ont')} fait les deux`,
      detail: review.both === 1 ? 'il compte une seule fois' : 'ils comptent une seule fois',
      result: null,
      quiet: true,
    });
  if (review.unsubscribed !== null) {
    const { count, usual } = review.unsubscribed;
    lines.push({
      key: 'left',
      icon: 'fans',
      title: capital(counted(count, 'désabonné', 'désabonnés')),
      detail: `en ${forDays(review.days)}, contre ${String(usual)} d’habitude`,
      result: null,
      quiet: false,
    });
  }
  return lines;
}

/** How it is counted, and what nobody can know. */
export const ruleOf = (days: number): { readonly text: string; readonly aside: string } => ({
  text: `Les fans qui ont répondu à la story ou écrit après le Mass DM, pendant ${forDays(days)}, et ce qu’ils ont acheté ensuite, hors abonnements : net Reveal, remboursements déduits. Un achat compte pour une seule sortie, la dernière.`,
  aside: 'Certains auraient acheté sans elle. Reveal ne donne ni les vues ni les j’aime du post.',
});

/** Hers: her fans, never an amount. */
export function herWordsOf(review: HerReleaseReview): ReviewWords & { readonly eyebrow: string } {
  const { wrote, quiet } = review;
  const back =
    quiet === null || quiet === 0
      ? ''
      : wrote === 1
        ? ' et ne te parlait plus'
        : `, dont ${String(quiet)} qui ne te ${many(quiet, 'parlait', 'parlaient')} plus`;
  return {
    eyebrow: `${capital(review.title)}, ${daysAfter(review.days)}`,
    title: capital(review.title),
    figure: counted(wrote, 'fan', 'fans'),
    strong: many(wrote, 't’a écrit', 't’ont écrit'),
    rest: back,
  };
}
