import {
  infoWanted,
  ticketStart,
  type CreatorCustomOrder,
  type CreatorOrderStep,
  type CustomFormat,
} from '@impera/contracts';

import { minutesWords, slotSaid, ticketWhat } from '@/ask-her/ticket/model';
import { euros } from '@/creators/custom-prices/model';
import { clockAt, dayOf, dayWordOf } from '@/scheduling/time';

/*
 * Her fans' orders as her app says them (maquette « Commandes de fans » v4, Charles 06/12/2026): the pipeline, the
 * groups by what she must do, the most urgent first, and the sentence on top. Pure, so each sentence is tested once.
 */

/** Where an order stands for her: its step, or « agency » once what she made of it is with the agency. */
export type HerGroup = CreatorOrderStep | 'agency';

export const STEP_LABELS: Readonly<Record<HerGroup, string>> = {
  agency: 'Chez l’agence',
  decide: 'À décider',
  payment: 'Il doit payer',
  todo: 'À faire',
  done: 'Fait',
};

/** What each group says under its title. */
export const STEP_HINTS: Readonly<Record<HerGroup, string>> = {
  agency: 'Tu n’as plus rien à faire',
  decide: 'Le fan attend ta réponse',
  payment: 'Rien à faire tant qu’il n’a pas payé',
  todo: 'C’est à toi',
  done: 'Cette semaine',
};

/** The groups in the order she reads them: what she must answer, then do, then what waits on him or on the agency. */
export const GROUP_ORDER: readonly HerGroup[] = ['decide', 'todo', 'payment', 'agency', 'done'];

/** Hers is done: what she dropped has arrived, the agency sends it. One still going up is hers until it is there. */
export const withAgency = (order: Pick<CreatorCustomOrder, 'step' | 'drop'>): boolean =>
  order.step === 'todo' && order.drop?.ready === true;

/** Her words for a format, shorter than the agency's. */
export const HER_FORMAT_WORDS: Readonly<Record<CustomFormat, string>> = {
  photo: 'photo',
  video: 'vidéo',
  reaction_video: 'vidéo de réaction',
  rating: 'note de sa photo',
  call: 'appel',
  video_call_talk: 'cam pour parler',
  video_call_dressed: 'cam habillée',
  video_call_sexual: 'cam sexuelle',
};

/** A call or a video call: she meets him, at an hour. */
export const isCam = (format: CustomFormat | null): boolean =>
  format === 'call' ||
  format === 'video_call_talk' ||
  format === 'video_call_dressed' ||
  format === 'video_call_sexual';

/** « cam habillée, 15 min ». */
/** The kind alone, without its minutes (when the fan's own words already say how long). */
export const formatWords = (format: CustomFormat | null): string =>
  format === null ? 'demande à préciser' : HER_FORMAT_WORDS[format];

export function whatOf(order: Pick<CreatorCustomOrder, 'format' | 'minutes'>): string {
  const what = formatWords(order.format);
  return order.minutes === null ? what : `${what}, ${minutesWords(order.minutes)}`;
}

/** « Nathan · cam habillée, 15 min »; a ticket as its own page says it, « Nathan · une cam de 1 h ». */
export const titleOf = (
  order: Pick<CreatorCustomOrder, 'fanName' | 'format' | 'minutes' | 'ticket'>,
): string => `${order.fanName} · ${order.ticket === null ? whatOf(order) : ticketWhat(order.ticket.content)}`;

/** Whether an answer is hers to give: what she asked back waits on the chatter first. */
export const asksHer = (order: Pick<CreatorCustomOrder, 'step' | 'ticket'>): boolean =>
  order.step === 'decide' && (order.ticket === null || infoWanted(order.ticket) === null);

/** A cam of tonight he wants to pay now, while the answer is hers to give. */
export const isPressing = (order: Pick<CreatorCustomOrder, 'step' | 'ticket'>): boolean =>
  asksHer(order) && order.ticket?.urgent === true;

/** The instant that orders a group: her answer's limit, the cam's start; else the newest first. */
function urgencyOf(order: CreatorCustomOrder): number {
  if (isPressing(order)) return 0;
  if (order.step === 'decide' && order.answerBy !== null) return Date.parse(order.answerBy);
  if (order.step === 'todo' && order.cam !== null) return Date.parse(order.cam.startsAt);
  return Number.MAX_SAFE_INTEGER - Date.parse(order.updatedAt);
}

/** Her orders by step, each group the most urgent first. */
export function groupsOf(orders: readonly CreatorCustomOrder[]): Record<HerGroup, CreatorCustomOrder[]> {
  const groups: Record<HerGroup, CreatorCustomOrder[]> = {
    agency: [],
    decide: [],
    payment: [],
    todo: [],
    done: [],
  };
  for (const order of orders) groups[withAgency(order) ? 'agency' : order.step].push(order);
  for (const step of GROUP_ORDER) groups[step].sort((a, b) => urgencyOf(a) - urgencyOf(b));
  return groups;
}

/** « avant 22 h », « avant demain 10 h », « avant mar. 9 à 10 h »: when she answers by, in her time. */
export function beforeWords(instant: string, zone: string, now: Date): string {
  const today = dayOf(now, zone);
  const word = dayWordOf(instant, zone, today);
  const clock = clockAt(instant, zone);
  if (word === 'Aujourd’hui') return `avant ${clock}`;
  if (word === 'Demain') return `avant demain ${clock}`;
  return `avant ${word.toLowerCase()} à ${clock}`;
}

/** How long is left before `instant`: « encore 2 jours », « encore 5 h », « moins d’une heure »; null once past. */
export function leftWords(instant: string, now: Date): string | null {
  const left = Date.parse(instant) - now.getTime();
  if (left <= 0) return null;
  const hours = Math.floor(left / 3_600_000);
  if (hours >= 48) return `encore ${String(Math.floor(hours / 24))} jours`;
  if (hours >= 1) return `encore ${String(hours)} h`;
  return 'moins d’une heure';
}

/**
 * Whether the next gesture on it is hers now: an answer, something paid to make, or a cam over whose outcome she has
 * not said. A cam to come is in her agenda; one paid with no hour yet waits on the agency.
 */
export function waitsOnHer(order: CreatorCustomOrder, now: Date): boolean {
  if (order.step === 'decide') return asksHer(order);
  if (order.step !== 'todo' || order.drop !== null) return false;
  return order.cam === null ? !isCam(order.format) : Date.parse(order.cam.endsAt) <= now.getTime();
}

/** Paid, hers to make, and nothing of it dropped yet: a cam is lived, never dropped. */
export const awaitsDrop = (order: CreatorCustomOrder): boolean =>
  order.step === 'todo' && order.drop === null && order.cam === null && !isCam(order.format);

/** A made order past its time to deliver, nothing of it dropped yet. */
export const isLate = (order: CreatorCustomOrder, now: Date): boolean =>
  order.step === 'todo' &&
  order.drop === null &&
  order.deliverBy !== null &&
  leftWords(order.deliverBy, now) === null;

/** A made order's time to deliver: « À livrer avant jeudi à 20 h · encore 2 jours », « En retard »; null without. */
export function dueWords(order: CreatorCustomOrder, zone: string, now: Date): string | null {
  if (order.deliverBy === null) return null;
  const left = leftWords(order.deliverBy, now);
  return left === null ? 'En retard' : `À livrer ${beforeWords(order.deliverBy, zone, now)} · ${left}`;
}

/** « À refaire » stands out where it is a row's line; why follows it, quietly. */
export const REDO_WORD = 'À refaire';
export const REDO_WHY = ' : l’agence t’a laissé un mot';

/** To make again, and still in time: once late, « En retard » is what it says. */
export const isRedo = (order: CreatorCustomOrder, now: Date): boolean =>
  order.step === 'todo' && order.drop === null && order.redo !== null && !isLate(order, now);

/** A made order of hers to do, in a line: late first, then why it is to make again, else its time left. */
export function makeWords(order: CreatorCustomOrder, zone: string, now: Date): string {
  if (isRedo(order, now)) return `${REDO_WORD}${REDO_WHY}`;
  return dueWords(order, zone, now) ?? 'Payé, à faire';
}

/** The sentence on top: how many answers to give and the first limit, then a cam of today, if any. */
export function leadOf(
  groups: Record<HerGroup, readonly CreatorCustomOrder[]>,
  zone: string,
  now: Date,
): string {
  const waiting = groups.decide.filter(asksHer);
  const asks = waiting.length;
  const first = waiting.find((order) => order.answerBy !== null)?.answerBy ?? null;
  const answers =
    asks === 0
      ? 'Aucune réponse à donner.'
      : `${asks === 1 ? '1 réponse à donner' : `${String(asks)} réponses à donner`}${
          first === null ? '.' : `, la première ${beforeWords(first, zone, now)}.`
        }`;
  const today = dayOf(now, zone);
  const cam = groups.todo
    .flatMap((order) => (order.cam === null ? [] : [order.cam.startsAt]))
    .find((startsAt) => dayOf(startsAt, zone) === today);
  return cam === undefined ? answers : `${answers} Aujourd’hui : une cam à ${clockAt(cam, zone)}.`;
}

/** First on top when some are late to deliver: « 2 commandes en retard : dépose-les dès que tu peux. »; else null. */
export function lateLeadOf(
  groups: Record<HerGroup, readonly CreatorCustomOrder[]>,
  now: Date,
): string | null {
  const late = groups.todo.filter((order) => isLate(order, now)).length;
  if (late === 0) return null;
  return late === 1
    ? '1 commande en retard : dépose-la dès que tu peux.'
    : `${String(late)} commandes en retard : dépose-les dès que tu peux.`;
}

/** The second line of a row: what she must keep in mind for it. */
export function rowLine(order: CreatorCustomOrder, zone: string, now: Date): string {
  const agreed = order.ticket === null ? null : ticketStart(order.ticket);
  if (order.step === 'decide') {
    if (order.ticket !== null && infoWanted(order.ticket) !== null)
      return 'On lui demande ce qu’il te manque';
    if (agreed !== null) return `Il la voudrait ${slotSaid(agreed, zone, now)}`;
    return isCam(order.format) ? 'L’heure se fixe quand il paie' : 'Un prix, puis il paie';
  }
  if (order.step === 'payment')
    return order.priceMinor === null
      ? 'L’heure se fixe quand il paie'
      : `Tu as dit oui à ${euros(order.priceMinor)} · ${agreed !== null ? slotSaid(agreed, zone, now) : isCam(order.format) ? 'l’heure se fixe quand il paie' : 'à faire quand il paie'}`;
  if (order.step === 'todo') {
    if (order.cam !== null) return `Cam ${slotSaid(order.cam.startsAt, zone, now)} · sur ton Instagram`;
    if (isCam(order.format)) return 'Payée · l’heure se cale avec l’agence';
    if (order.drop !== null)
      return order.drop.ready ? 'Déposée, l’agence la lui envoie' : 'En route vers l’agence';
    return makeWords(order, zone, now);
  }
  return order.state === 'delivered'
    ? order.drop === null
      ? 'Faite'
      : 'Envoyée au fan'
    : order.state === 'creator_no'
      ? 'Tu as dit non'
      : 'Fermée';
}
