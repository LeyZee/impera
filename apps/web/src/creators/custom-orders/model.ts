import {
  CUSTOM_DETAIL_KEYS,
  customDepositMinor,
  isPerMinute,
  type CustomDetailKey,
  type CustomOrderDrop,
  type CustomOrderState,
  type CustomOrderView,
} from '@impera/contracts';

import { euros, FORMAT_LABELS } from '../custom-prices/model';

import { clockOf, dayWordOf, minuteOf } from '@/scheduling/time';

/*
 * His custom order as the screens say it (ADR 0159 § A): where it stands, its steps up to delivery, what he asked.
 * Pure, so each sentence is tested once and the dashboard and her sheet say the same.
 */

/** The colour of a state: amber waits on her, blue runs, green is done, grey is closed. Red is kept for urgencies. */
export type OrderTone = 'warn' | 'info' | 'ok' | 'muted';

export const STATE_LABELS: Readonly<Record<CustomOrderState, string>> = {
  gathering: 'Elle lui pose ses questions',
  awaiting_creator: 'Attend sa réponse',
  creator_yes: 'Elle a dit oui',
  creator_no: 'Elle a refusé',
  deposit_paid: 'Acompte reçu',
  delivered: 'Envoyée',
  expired: 'Pas payée à temps',
  cancelled: 'Annulée',
};

export const STATE_TONES: Readonly<Record<CustomOrderState, OrderTone>> = {
  gathering: 'info',
  awaiting_creator: 'warn',
  creator_yes: 'info',
  creator_no: 'muted',
  deposit_paid: 'info',
  delivered: 'ok',
  expired: 'muted',
  cancelled: 'muted',
};

export const DETAIL_LABELS: Readonly<Record<CustomDetailKey, string>> = {
  what: 'Ce qu’il veut',
  when: 'Pour quand',
  name_to_say: 'Prénom ou mot',
  pose: 'Pose',
  outfit: 'Tenue',
  written_text: 'Texte écrit',
  photo_count: 'Nombre de photos',
  duration: 'Durée',
  scenario: 'Déroulé',
  words: 'Ce qu’elle dit',
  photo_received: 'Sa photo',
  tone: 'Ton',
  availability: 'Ses disponibilités',
  instagram: 'Son Instagram',
};

export interface OrderStep {
  readonly label: string;
  readonly done: boolean;
}

/** Whether her price asks a deposit: known once she said yes; before, a video or a call will. */
function takesDeposit(order: Pick<CustomOrderView, 'format' | 'depositMinor' | 'priceMinor'>): boolean {
  if (order.priceMinor !== null) return order.depositMinor !== null;
  // Any price gives the same answer: the rule is the format's (`customDepositMinor`).
  return customDepositMinor(order.format, 10_000) !== null;
}

/** Her price asks it all before: a call or a video call (`customDepositMinor`). */
function paidInFull(order: Pick<CustomOrderView, 'format' | 'depositMinor' | 'priceMinor'>): boolean {
  if (order.priceMinor !== null) return order.depositMinor === order.priceMinor;
  return customDepositMinor(order.format, 10_000) === 10_000;
}

/** Its last step: a cam is held, anything else is sent. */
const sentWord = (order: Pick<CustomOrderView, 'format'>): string => (isCam(order) ? 'Faite' : 'Envoyée');

/**
 * The steps up to delivery, each done or not: Demande, Son oui, Acompte (when her price asks one), Envoyée. A closed
 * order (refused, cancelled, expired) shows its steps as they stood.
 */
export function stepsOf(order: CustomOrderView): OrderStep[] {
  const rank: Readonly<Record<CustomOrderState, number>> = {
    gathering: 0,
    awaiting_creator: 1,
    creator_no: 1,
    expired: order.priceMinor === null ? 1 : 2,
    cancelled: order.priceMinor === null ? 1 : 2,
    creator_yes: 2,
    deposit_paid: 3,
    delivered: 4,
  };
  const reached = rank[order.state];
  const steps: { label: string; at: number }[] = [
    { label: 'Demande', at: 1 },
    { label: 'Son oui', at: 2 },
    // Paid in full before (a call, a video call): the step says « Payé », not a deposit.
    ...(takesDeposit(order) ? [{ label: paidInFull(order) ? 'Payé' : 'Acompte', at: 3 }] : []),
    { label: sentWord(order), at: 4 },
  ];
  return steps.map((step) => ({ label: step.label, done: reached >= step.at }));
}

/** What he asked, in a few words: « Vidéo pour lui · 3 min ». */
export function headlineOf(order: Pick<CustomOrderView, 'format' | 'minutes'>): string {
  const format = order.format === null ? 'Demande à préciser' : FORMAT_LABELS[order.format];
  return order.minutes === null ? format : `${format} · ${String(order.minutes)} min`;
}

/** The details he gave, in the order of the contract, labelled; `toHer`, as she reads them in her own space. */
export function detailLines(
  order: Pick<CustomOrderView, 'details'>,
  toHer = false,
): { label: string; value: string }[] {
  return CUSTOM_DETAIL_KEYS.flatMap((key) => {
    const value = order.details[key];
    return value === undefined
      ? []
      : [{ label: toHer && key === 'words' ? 'Ce que tu dis' : DETAIL_LABELS[key], value }];
  });
}

/** The price her grid proposes, prefilled in « Elle accepte à … € »; null when the grid gives none. */
export function proposedMinor(order: Pick<CustomOrderView, 'card'>): number | null {
  const quote = order.card?.quote;
  return quote?.kind === 'price' && quote.totalMinor >= 100 ? quote.totalMinor : null;
}

/** What the grid says on the card, for her to read before answering. */
export function quoteLine(order: Pick<CustomOrderView, 'card'>): string {
  const quote = order.card?.quote ?? null;
  if (quote === null) return 'Sa grille ne propose pas de prix.';
  if (quote.kind === 'price') return `Sa grille propose ${euros(quote.totalMinor)}.`;
  if (quote.kind === 'declined') return 'Sa grille dit qu’elle ne le fait pas.';
  return 'Hors de sa grille : à elle de fixer le prix.';
}

/** Said as paid only once he paid: an order closed before that never reads « payés ». */
const upfrontWords = (state: CustomOrderView['state']): string =>
  state === 'deposit_paid' || state === 'delivered'
    ? 'payés d’avance'
    : state === 'creator_yes'
      ? 'à payer d’avance'
      : 'd’avance';

/** Her price and what he pays first: « 50 € · acompte 25 € », « 50 € à payer d’avance », « 20 € à la livraison ». */
export function priceLine(
  order: Pick<CustomOrderView, 'state' | 'priceMinor' | 'depositMinor'>,
): string | null {
  if (order.priceMinor === null) return null;
  if (order.depositMinor === null) return `${euros(order.priceMinor)} à la livraison`;
  if (order.depositMinor === order.priceMinor)
    return `${euros(order.priceMinor)} ${upfrontWords(order.state)}`;
  return `${euros(order.priceMinor)} · acompte ${euros(order.depositMinor)}`;
}

export type OrderAction =
  | { readonly kind: 'decide' }
  /** « Ce n'était pas l'acompte »: a payment the code read alone on his tip, set back to her yes (ADR 0159 § 5). */
  | { readonly kind: 'undo'; readonly label: string }
  | {
      readonly kind: 'advance';
      readonly to: 'deposit_paid' | 'delivered' | 'cancelled';
      readonly label: string;
    };

/** Paid whole or by a deposit: the undo names which one his tip was read as. */
const notItsPayment = (order: CustomOrderView): string =>
  order.depositMinor === order.priceMinor ? 'Ce n’était pas son paiement' : 'Ce n’était pas l’acompte';

/** What the owner can do next on it; on a closed one, only that he paid after all. */
export function actionsOf(order: CustomOrderView): OrderAction[] {
  const cancel = { kind: 'advance', to: 'cancelled', label: 'Annuler' } as const;
  const paid = {
    kind: 'advance',
    to: 'deposit_paid',
    label: order.depositMinor === order.priceMinor ? 'Paiement reçu' : 'Acompte reçu',
  } as const;
  const deliver = {
    kind: 'advance',
    to: 'delivered',
    label: isCam(order) ? 'Marquer faite' : 'Marquer envoyée',
  } as const;
  switch (order.state) {
    case 'gathering':
    case 'awaiting_creator':
      return [{ kind: 'decide' }];
    case 'creator_yes':
      return order.depositMinor === null ? [deliver, cancel] : [paid, deliver, cancel];
    case 'deposit_paid':
      return [
        deliver,
        ...(order.depositByTip ? [{ kind: 'undo', label: notItsPayment(order) } as const] : []),
        cancel,
      ];
    // Closed by itself, he pays after all: a person says so.
    case 'expired':
      return order.depositMinor === null ? [] : [paid];
    case 'creator_no':
    case 'delivered':
    case 'cancelled':
      return [];
  }
}

/** « Vidéo arrivée aujourd'hui à 14 h 10 »: what she dropped for this order. */
export function arrivedLine(
  order: Pick<CustomOrderView, 'format'>,
  drop: CustomOrderDrop,
  zone: string,
  today: string,
): string {
  const what = pieceOf(order);
  return drop.ready
    ? `${what} arrivée ${dayWordOf(drop.at, zone, today).toLowerCase()} à ${clockOf(minuteOf(drop.at, zone))}`
    : `${what} en route`;
}

/** What the fan still has to pay before it is sent; null once all is paid, or while nothing is. */
export function leftToAskMinor(
  order: Pick<CustomOrderView, 'state' | 'priceMinor' | 'depositMinor'>,
): number | null {
  if (order.state !== 'deposit_paid' || order.priceMinor === null || order.depositMinor === null) return null;
  const left = order.priceMinor - order.depositMinor;
  return left > 0 ? left : null;
}

/** « Photo », « Note », « Vidéo »: what she makes for him. */
export const pieceOf = (order: Pick<CustomOrderView, 'format'>): 'Photo' | 'Note' | 'Vidéo' =>
  order.format === 'photo' ? 'Photo' : order.format === 'rating' ? 'Note' : 'Vidéo';

/** Hers to make now: paid, or paid at its delivery from her yes on. */
export const isToMake = (order: Pick<CustomOrderView, 'state' | 'depositMinor'>): boolean =>
  order.state === 'deposit_paid' || (order.state === 'creator_yes' && order.depositMinor === null);

/** What she made for it has arrived: the agency sends it to him. */
export const isArrived = (order: Pick<CustomOrderView, 'state' | 'depositMinor' | 'drop'>): boolean =>
  isToMake(order) && order.drop?.ready === true;

/** A call or a video call: it takes her live, in one of her dispos cam (ADR 0159 § 5). */
export const isCam = (order: Pick<CustomOrderView, 'format'>): boolean =>
  order.format !== null && isPerMinute(order.format);

/**
 * When his cam happens, in her time (ADR 0159 § 5): the slot the code booked with his full payment, or why there is
 * none yet. Null for anything that is not a cam, or before he paid.
 */
export function camLine(
  order: Pick<CustomOrderView, 'format' | 'state' | 'cam' | 'paused'>,
  zone: string,
  today: string,
): { readonly booked: boolean; readonly text: string } | null {
  if (!isCam(order)) return null;
  if (order.state === 'creator_yes')
    return { booked: false, text: 'Le créneau se réserve dans ses dispos cam dès qu’il a tout payé' };
  if (order.state !== 'deposit_paid' && order.state !== 'delivered') return null;
  if (order.cam === null)
    return order.state === 'delivered'
      ? null
      : {
          booked: false,
          text: order.paused
            ? 'Payée, en pause : plus personne ne lui écrit'
            : 'Payée, pas encore d’heure convenue',
        };
  const start = clockOf(minuteOf(order.cam.startsAt, zone));
  const end = clockOf(minuteOf(order.cam.endsAt, zone));
  return { booked: true, text: `${dayWordOf(order.cam.startsAt, zone, today)} · ${start} – ${end}` };
}

/** A paid cam with no hour yet: nobody knows when it happens, so it comes before what runs by itself. A paused one waits for no
 * hour. */
export const awaitsCamTime = (order: Pick<CustomOrderView, 'format' | 'state' | 'cam' | 'paused'>): boolean =>
  isCam(order) && order.state === 'deposit_paid' && order.cam === null && !order.paused;

/** A paid cam nobody can bring forward: nobody writes to him any more, and the owner decides of it. */
export const isCamPaused = (order: Pick<CustomOrderView, 'format' | 'state' | 'cam' | 'paused'>): boolean =>
  isCam(order) && order.state === 'deposit_paid' && order.cam === null && order.paused;

/** Her state in words: « Payé » once a call or a video call is paid in full, never « Acompte reçu ». */
export function stateLabelOf(
  order: Pick<CustomOrderView, 'format' | 'state' | 'depositMinor' | 'priceMinor'>,
): string {
  if (order.state === 'deposit_paid' && order.priceMinor !== null && order.depositMinor === order.priceMinor)
    return 'Payé';
  if (order.state === 'delivered') return sentWord(order);
  return STATE_LABELS[order.state];
}
