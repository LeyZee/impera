import {
  isCleared,
  isTextBox,
  isTonight,
  limitHits,
  TicketContentSchema,
  TICKET_ORDER,
  ticketStart,
  ticketTexts,
  type CustomTicket,
  type TeamTicket,
  type TicketBox,
  type TicketCleared,
  type TicketContent,
  type TicketHit,
  type TicketKind,
  type TicketTextKey,
  type TicketTone,
  type TicketWhen,
} from '@impera/contracts';

import { momentWords } from '../words';

import { euros } from '@/creators/custom-prices/model';
import type { OrderStand } from '@/fan-orders/OrderLine';
import { orderName } from '@/fan-orders/words';
import { clockAt, dayOf, dayWordOf, lengthOf } from '@/scheduling/time';

/*
 * « Pour lui seul » as the screens say it (ADR 0211; maquette validée par Charles le 24/12): the boxes a chatter fills
 * and she reads, what is still missing, where it stands. Pure, so each sentence is tested once. What to ask the fan and
 * her prices come from the server: nothing of the agency is written here.
 */

export const KIND_WORDS: Readonly<Record<TicketKind, string>> = {
  photo: 'Une photo',
  video: 'Une vidéo',
  cam: 'Une cam',
};

export const BOX_LABELS: Readonly<Record<TicketBox, string>> = {
  minutes: 'Combien de temps',
  slot: 'Le créneau',
  count: 'Combien de photos',
  tone: 'Quel genre',
  story: 'Comment ça se passe',
  pose: 'La pose',
  outfit: 'La tenue',
  main: 'Ce qui compte le plus pour lui',
  words: 'Un prénom ou des mots à dire',
  place: 'L’endroit',
  when: 'Pour quand',
};

/** How to write a box: she reads it as it is, so it speaks to her. */
export const boxHint = (box: TicketTextKey, kind: TicketKind, name: string): string =>
  ({
    story:
      kind === 'cam'
        ? `Écris-le pour ${name}, du début à la fin : « Tu lui racontes ta journée… »`
        : `Écris-le pour ${name}, du début à la fin : « Tu rentres, tu poses ton sac… »`,
    pose: `Écris-le pour ${name} : « De dos, tu te retournes »`,
    outfit: `Écris-le pour ${name} : « Ta chemise blanche »`,
    main: 'La seule chose à ne pas rater : un geste, un ton, une musique',
    words: `Écrits comme ${name} doit les prononcer`,
    place: `Écris-le pour ${name} : « Sur ton canapé »`,
  })[box];

/** The boxes that take more than a line. */
export const isLong = (box: TicketBox): boolean => box === 'story' || box === 'pose' || box === 'main';

export const TONE_WORDS: Readonly<Record<TicketTone, string>> = {
  talk: 'Discuter',
  dressed: 'Habillée',
  soft: 'Douce',
  suggestive: 'Suggestive',
  sexual: 'Sexuelle',
};
export const WHEN_WORDS: Readonly<Record<TicketWhen, string>> = {
  tomorrow: 'Demain',
  week: 'Cette semaine',
  no_rush: 'Il n’est pas pressé',
};
export const ANY_WORDS = 'Peu importe pour lui';

/* ---- A ticket being filled ---- */

/** What is filled so far; `null` in a text: it does not matter to him. */
export type TicketValues = Partial<Record<TicketTextKey, string | null>> & {
  readonly minutes?: number;
  readonly count?: number;
  startsAt?: string;
  readonly tone?: TicketTone;
  readonly when?: TicketWhen;
};

export interface TicketDraft {
  /** The order's: the same ticket sent twice is written once. */
  readonly id: string;
  readonly values: TicketValues;
  readonly cleared: readonly TicketCleared[];
}

export function filled(box: TicketBox, values: TicketValues): boolean {
  if (box === 'slot') return values.startsAt !== undefined;
  const value = values[box];
  return value === null || (typeof value === 'string' ? value.trim() !== '' : value !== undefined);
}

export const missingOf = (kind: TicketKind, values: TicketValues): TicketBox[] =>
  TICKET_ORDER[kind].filter((box) => !filled(box, values));

/** The whole ticket, or `null` while a box is empty. */
export function contentOf(kind: TicketKind, values: TicketValues): TicketContent | null {
  const boxes = TICKET_ORDER[kind].map((box) =>
    box === 'slot' ? ['startsAt', values.startsAt] : [box, values[box]],
  );
  const read = TicketContentSchema.safeParse({ kind, ...Object.fromEntries(boxes) });
  return read.success ? read.data : null;
}

/** The texts of this kind alone: what was written for another one stays there. */
const textsOf = (kind: TicketKind, values: TicketValues) =>
  ticketTexts(
    Object.fromEntries(TICKET_ORDER[kind].filter(isTextBox).map((box) => [box, values[box] ?? null])),
  );

/** The words of a draft that touch her limits and that he has not answered for. */
export const openHits = (
  kind: TicketKind,
  { values, cleared }: Pick<TicketDraft, 'values' | 'cleared'>,
  limits: readonly string[],
): TicketHit[] => limitHits(textsOf(kind, values), limits).filter((hit) => !isCleared(hit, cleared));

/** « « rencontre » est dans ses limites »: the limit is named only when it says more than the word. */
export const hitWords = ({ word, limit }: TicketHit): string =>
  limit.trim().toLowerCase() === word.toLowerCase()
    ? `« ${word} » est dans ses limites`
    : `« ${word} » touche à ses limites : ${limit.charAt(0).toLowerCase()}${limit.slice(1)}`;

/** Minutes a fan wrote, « 1 h 30 », « 20 min »; `null` when he says no length. */
export function minutesIn(text: string): number | null {
  const read = /(\d{1,3})\s*(heures?|h|minutes?|min)(?![\p{L}])\s*(\d{2})?/iu.exec(text);
  if (read === null) return null;
  const [, count = '0', unit = '', more = '0'] = read;
  const minutes = unit.toLowerCase().startsWith('h') ? Number(count) * 60 + Number(more) : Number(count);
  return minutes > 0 ? minutes : null;
}

/** His last words worth taking up in a box: neither a length nor a question. */
export const reusable = (lines: readonly string[]): string | null =>
  lines.findLast((line) => minutesIn(line) === null && line.trim().length > 24 && !/\?\s*$/u.test(line)) ??
  null;

/** Taken up after what is already written, never in its place. */
export function takenUp(before: string | null | undefined, words: string): string {
  const written = (before ?? '').trim();
  if (written.includes(words)) return written;
  return written === '' ? words : `${written}${/[.!?…]$/u.test(written) ? '' : '.'} ${words}`;
}

/* ---- What it says once written ---- */

export const minutesWords = (minutes: number): string => lengthOf(minutes * 60_000);

/** « Ce soir », « Cette nuit », « Demain », « Vendredi 26 décembre », on her clock. */
export function dayWords(instant: string, zone: string, now: Date): string {
  if (isTonight(new Date(instant), now, zone))
    return dayOf(instant, zone) === dayOf(now, zone) ? 'Ce soir' : 'Cette nuit';
  return dayWordOf(instant, zone, dayOf(now, zone));
}
/** « Ce soir, 21 h 30 ». */
export const slotWords = (instant: string, zone: string, now: Date): string =>
  `${dayWords(instant, zone, now)}, ${clockAt(instant, zone)}`;
/** « ce soir à 21 h 30 », inside a sentence. */
export const slotSaid = (instant: string, zone: string, now: Date): string => {
  const day = dayWords(instant, zone, now);
  return `${day.charAt(0).toLowerCase()}${day.slice(1)} à\u00a0${clockAt(instant, zone)}`;
};

/** The box as it reads once filled. */
export function boxWords(box: TicketBox, values: TicketValues, zone: string, now: Date): string {
  if (isTextBox(box)) return values[box] === null ? ANY_WORDS : (values[box] ?? '');
  switch (box) {
    case 'minutes':
      return values.minutes === undefined ? '' : minutesWords(values.minutes);
    case 'count':
      return values.count === undefined ? '' : photosWords(values.count);
    case 'slot':
      return values.startsAt === undefined ? '' : slotWords(values.startsAt, zone, now);
    case 'tone':
      return values.tone === undefined ? '' : TONE_WORDS[values.tone];
    case 'when':
      return values.when === undefined ? '' : WHEN_WORDS[values.when];
  }
}

const photosWords = (count: number): string => (count === 1 ? '1 photo' : `${String(count)} photos`);

/** « une cam de 1 h », « 3 photos »: what it is, inside a line. */
export function ticketWhat(content: TicketContent): string {
  if (content.kind === 'photo') return content.count === 1 ? 'une photo' : photosWords(content.count);
  return `${content.kind === 'cam' ? 'une cam' : 'une vidéo'} de ${minutesWords(content.minutes)}`;
}

/** « Cam de 1 h », « 2 photos »: its name in a list. */
export const ticketName = (content: TicketContent): string =>
  content.kind === 'photo'
    ? orderName('photo', null, content.count)
    : orderName(content.kind, content.minutes, 1);

/** « Une cam de 1 h, ce soir à 21 h 30 », « 3 photos rien que pour lui ». */
export function ticketTitle(
  ticket: Pick<CustomTicket, 'content' | 'herStartsAt'>,
  zone: string,
  now: Date,
  /** Paid, and its hour is no longer kept: only another one will be told. */
  hourGone = false,
): string {
  const { content } = ticket;
  if (content.kind === 'photo')
    return `${content.count === 1 ? 'Une photo' : photosWords(content.count)} rien que pour lui`;
  const length = minutesWords(content.minutes);
  if (content.kind === 'video') return `Une vidéo de ${length} rien que pour lui`;
  if (hourGone) return `Une cam de ${length}`;
  return `Une cam de ${length}, ${slotSaid(ticketStart(ticket) ?? content.startsAt, zone, now)}`;
}

/** What he wants, box by box, then what she asked and what he answered. */
export function briefLines(
  ticket: Pick<CustomTicket, 'content' | 'infos'>,
  zone: string,
  now: Date,
  boxes: 'all' | 'texts',
): { readonly label: string; readonly value: string }[] {
  const { content } = ticket;
  const values: TicketValues = content;
  return [
    ...TICKET_ORDER[content.kind]
      .filter((box) =>
        boxes === 'texts' ? isTextBox(box) : box === 'tone' || box === 'when' || isTextBox(box),
      )
      .map((box) => ({ label: BOX_LABELS[box], value: boxWords(box, values, zone, now) })),
    ...ticket.infos.flatMap((info) =>
      info.answer === null ? [] : [{ label: info.question, value: info.answer }],
    ),
  ];
}

/* ---- Where it stands, for whoever has the fan ---- */

/** What he must do next with it: answer her, sell, move on, or wait. */
export type TicketStage = 'waits' | 'info' | 'yes' | 'no' | 'hour' | 'paid' | 'closed';

export function stageOf(one: Pick<TeamTicket, 'state' | 'ticket' | 'needsHour'>): TicketStage {
  if (one.needsHour) return 'hour';
  if (one.state === 'awaiting_creator')
    return one.ticket.infos.some((info) => info.answer === null) ? 'info' : 'waits';
  if (one.state === 'creator_yes') return 'yes';
  if (one.state === 'creator_no') return 'no';
  return one.state === 'deposit_paid' ? 'paid' : 'closed';
}

/** What he must say of the price, the amounts apart: they stand out. */
export function payWords(
  one: Pick<TeamTicket, 'priceMinor' | 'depositMinor'>,
): readonly (string | { readonly amount: string })[] {
  const { priceMinor, depositMinor } = one;
  if (priceMinor === null) return [];
  const price = { amount: euros(priceMinor) };
  if (depositMinor === null || depositMinor === 0) return ['Annonce ', price, ', payés à la livraison.'];
  return depositMinor >= priceMinor
    ? ['Annonce ', price, ' et demande-lui de payer d’avance.']
    : ['Annonce ', price, ' et demande ', { amount: euros(depositMinor) }, ' d’acompte.'];
}

/** One line under its name: what is new, or when she reads it. */
export function stageWords(one: TeamTicket, name: string, zone: string, now: Date, reader: string): string {
  switch (stageOf(one)) {
    case 'info':
      return `${name} demande une précision`;
    case 'yes':
      return one.ticket.herStartsAt === null
        ? `${name} dit oui${one.priceMinor === null ? '' : `, ${euros(one.priceMinor)}`}`
        : `${name} propose ${slotSaid(one.ticket.herStartsAt, zone, now)}`;
    case 'no':
      return `${name} dit non`;
    case 'hour':
      return 'Trouve une autre heure avec lui';
    case 'paid':
      return one.cam === null ? 'Payé' : `Calée ${slotSaid(one.cam.startsAt, zone, now)}`;
    case 'closed':
      if (one.state === 'delivered') return 'C’est fait';
      return one.state === 'expired' ? 'Fermée, il n’a pas payé' : 'Fermée';
    case 'waits':
      return one.readAt === null
        ? 'Son téléphone a sonné'
        : Date.parse(one.readAt) <= now.getTime()
          ? `${name} l’a reçue`
          : `${name} la reçoit ${momentWords(one.readAt, now, reader)}`;
  }
}

/**
 * The same, on his « Aujourd'hui », as a list of orders says it: his to do in ink, and until when. Off his shift
 * (`reads` false) nothing is his to do: whoever has the fan does it.
 */
export function standOf(
  one: TeamTicket,
  name: string,
  zone: string,
  now: Date,
  reader: string,
  reads = true,
): OrderStand {
  const before = (instant: string | null): string | null =>
    instant === null ? null : `avant ${limitWords(instant, zone, now)}`;
  const stage = stageOf(one);
  if (!reads && stage === 'hour')
    return { lead: 'Payé', rest: 'l’équipe cale l’heure avec lui', look: 'soft' };
  if (!reads && (stage === 'info' || stage === 'yes'))
    return { lead: stageWords(one, name, zone, now, reader), rest: null, look: 'soft' };
  switch (stage) {
    case 'info':
      return { lead: 'Demande-lui une précision', rest: `${name} en a besoin`, look: 'full' };
    case 'yes':
      return { lead: 'Fais-le payer', rest: before(one.payBy), look: 'full' };
    case 'hour':
      return { lead: 'Trouve une autre heure avec lui', rest: 'il a déjà payé', look: 'full' };
    case 'waits':
      return { lead: stageWords(one, name, zone, now, reader), rest: null, look: 'soft' };
    case 'paid': {
      const due = before(one.deliverBy);
      if (one.cam !== null)
        return { lead: 'Payé', rest: slotSaid(one.cam.startsAt, zone, now), look: 'soft' };
      return { lead: 'Payé', rest: due === null ? null : `à déposer ${due}`, look: 'soft' };
    }
    case 'no':
      return { lead: `${name} dit non`, rest: 'dis-le-lui avec tact', look: 'off' };
    case 'closed':
      return { lead: stageWords(one, name, zone, now, reader), rest: null, look: 'off' };
  }
}
/** « 20 h 30 » today, « demain 20 h », « jeudi 7 mars à 10 h ». */
export function limitWords(instant: string, zone: string, now: Date): string {
  const word = dayWordOf(instant, zone, dayOf(now, zone));
  const clock = clockAt(instant, zone);
  if (word === 'Aujourd’hui') return clock;
  return word === 'Demain' ? `demain ${clock}` : `${word.toLowerCase()} à\u00a0${clock}`;
}
