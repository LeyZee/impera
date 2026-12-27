import {
  customDepositMinor,
  customOrderKind,
  infoWanted,
  ticketStart,
  type CreatorCustomOrder,
  type CustomFormat,
  type CustomOrderKind,
} from '@impera/contracts';

import { slotSaid, ticketTitle } from '@/ask-her/ticket/model';
import { euros } from '@/creators/custom-prices/model';
import type { OrderStand } from '@/fan-orders/OrderLine';
import { orderName } from '@/fan-orders/words';
import { clockAt, dayOf, dayWordOf, lengthOf, untilOf } from '@/scheduling/time';

/*
 * Her fans' orders as her app says them (maquette « Suivi » validée par Charles le 25/12): what is hers to do, what
 * waits on somebody else, what is over; the four steps of one of them, and her share. Pure, so each sentence is tested
 * once.
 */

export const kindOf = (order: Pick<CreatorCustomOrder, 'format'>): CustomOrderKind =>
  customOrderKind(order.format);

/** A call or a video call: she meets him, at an hour. */
export const isLive = (order: Pick<CreatorCustomOrder, 'format'>): boolean =>
  kindOf(order) === 'cam' || kindOf(order) === 'call';

/** A format with a name of its own, which its kind does not say. */
const OWN_NAMES: Partial<Record<CustomFormat, string>> = {
  reaction_video: 'Vidéo de réaction',
  rating: 'Note de sa photo',
};
const ownName = (order: Pick<CreatorCustomOrder, 'format'>): string | undefined =>
  order.format === null ? undefined : OWN_NAMES[order.format];

/** « Cam de 1 h »: its name in the list. */
export const nameOf = (order: Pick<CreatorCustomOrder, 'format' | 'minutes' | 'ticket'>): string =>
  ownName(order) ??
  orderName(
    kindOf(order),
    order.minutes,
    order.ticket?.content.kind === 'photo' ? order.ticket.content.count : 1,
  );

/** « Une cam de 1 h, ce soir à 21 h 30 », « Une vidéo de 5 min, rien que pour lui »: its title once opened. */
export function titleOf(
  order: Pick<CreatorCustomOrder, 'format' | 'minutes' | 'ticket' | 'cam' | 'state'>,
  zone: string,
  now: Date,
): string {
  // Once booked, the hour of the agenda is the true one; paid and freed since, the ticket's is no longer hers.
  const freed = order.state === 'deposit_paid' || order.state === 'cancelled';
  if (order.ticket !== null && order.cam === null) return ticketTitle(order.ticket, zone, now, freed);
  if (order.format === 'rating') return 'Une note sur sa photo';
  if (order.format === 'reaction_video') return 'Une vidéo de réaction';
  const kind = kindOf(order);
  if (kind === 'other') return 'Une demande à préciser';
  if (kind === 'photo') return 'Une photo rien que pour lui';
  const length = order.minutes === null ? '' : ` de ${lengthOf(order.minutes * 60_000)}`;
  if (kind === 'video') return `Une vidéo${length} rien que pour lui`;
  const what = `${kind === 'cam' ? 'Une cam' : 'Un appel'}${length}`;
  return order.cam === null ? what : `${what}, ${slotSaid(order.cam.startsAt, zone, now)}`;
}

/** Whether an answer is hers to give: what she asked back waits on the chatter first. */
export const asksHer = (order: Pick<CreatorCustomOrder, 'step' | 'ticket'>): boolean =>
  order.step === 'decide' && (order.ticket === null || infoWanted(order.ticket) === null);

/** A cam of tonight he wants to pay now, while the answer is hers to give. */
export const isPressing = (order: Pick<CreatorCustomOrder, 'step' | 'ticket'>): boolean =>
  asksHer(order) && order.ticket?.urgent === true;

/** Her paid cam: not begun, going on, or over with nothing said of it. */
export function camMoment(
  order: Pick<CreatorCustomOrder, 'step' | 'cam'>,
  now: Date,
): 'ahead' | 'on' | 'over' | null {
  if (order.step !== 'todo' || order.cam === null) return null;
  if (Date.parse(order.cam.startsAt) > now.getTime()) return 'ahead';
  return Date.parse(order.cam.endsAt) > now.getTime() ? 'on' : 'over';
}

/**
 * Whether the next gesture on it is hers now: an answer, something paid to make, or a cam over whose outcome she has
 * not said. A cam to come is in her agenda; one paid with no hour yet waits on the agency.
 */
export function waitsOnHer(order: CreatorCustomOrder, now: Date): boolean {
  if (order.step === 'decide') return asksHer(order);
  return awaitsDrop(order) || camMoment(order, now) === 'over';
}

/** Paid, hers to make, and nothing of it dropped yet: a cam is lived, never dropped. */
export const awaitsDrop = (order: CreatorCustomOrder): boolean =>
  order.step === 'todo' && order.drop === null && order.cam === null && !isLive(order);

/** Hers is done: what she dropped has arrived, the agency sends it. One still going up is hers until it is there. */
const withAgency = (order: Pick<CreatorCustomOrder, 'step' | 'drop'>): boolean =>
  order.step === 'todo' && order.drop?.ready === true;

/** A made order past its time to deliver, nothing of it dropped yet. */
export const isLate = (order: CreatorCustomOrder, now: Date): boolean =>
  awaitsDrop(order) && order.deliverBy !== null && Date.parse(order.deliverBy) <= now.getTime();

/** To make again, and still in time: once late, « En retard » is what it says. */
export const isRedo = (order: CreatorCustomOrder, now: Date): boolean =>
  awaitsDrop(order) && order.redo !== null && !isLate(order, now);

/** How long is left before `instant`: « encore 2 jours », « encore 5 h », « moins d’une heure »; null once past. */
export function leftWords(instant: string, now: Date): string | null {
  const left = Date.parse(instant) - now.getTime();
  if (left <= 0) return null;
  const hours = Math.floor(left / 3_600_000);
  if (hours >= 48) return `encore ${String(Math.floor(hours / 24))} jours`;
  if (hours >= 1) return `encore ${String(hours)} h`;
  return 'moins d’une heure';
}

/** « avant 22 h », « avant demain 10 h », « avant jeudi 7 mars à 10 h »: a limit, in her time. */
export function beforeWords(instant: string, zone: string, now: Date): string {
  const word = dayWordOf(instant, zone, dayOf(now, zone));
  const clock = clockAt(instant, zone);
  if (word === 'Aujourd’hui') return `avant ${clock}`;
  if (word === 'Demain') return `avant demain ${clock}`;
  return `avant ${word.toLowerCase()} à\u00a0${clock}`;
}

/**
 * Where it stands, whose turn it is, and until when. `opened`: its title says the hour of the cam already, so the line
 * under it says how long she has to answer, then how far the cam is.
 */
export function standOf(order: CreatorCustomOrder, zone: string, now: Date, opened = false): OrderStand {
  const hers = (lead: string, rest: string | null): OrderStand => ({ lead, rest, look: 'full' });
  const theirs = (lead: string, rest: string | null): OrderStand => ({ lead, rest, look: 'soft' });
  const over = (lead: string, rest: string | null): OrderStand => ({ lead, rest, look: 'off' });
  const until = (instant: string | null): string | null =>
    instant === null ? null : beforeWords(instant, zone, now);
  switch (order.step) {
    case 'decide': {
      if (!asksHer(order)) return theirs('On lui demande ce qu’il te manque', null);
      if (opened) return hers('À toi de répondre', until(order.answerBy));
      const start = order.ticket === null ? null : ticketStart(order.ticket);
      const evening = start === null ? null : `pour ${slotSaid(start, zone, now)}`;
      return hers('À toi de répondre', isPressing(order) ? evening : (until(order.answerBy) ?? evening));
    }
    case 'payment':
      return theirs('Il doit payer', until(order.payBy));
    case 'todo': {
      const moment = camMoment(order, now);
      if (moment === 'over') return hers('À toi de dire', 'elle est finie');
      if (moment === 'on') return hers('C’est maintenant', null);
      if (order.cam !== null)
        return hers(
          'À faire',
          opened
            ? untilOf(Date.parse(order.cam.startsAt) - now.getTime())
            : slotSaid(order.cam.startsAt, zone, now),
        );
      if (isLive(order)) return theirs('Payé', 'ton équipe cale l’heure avec lui');
      // Hers is done once it has arrived; one still going up is hers until it is there.
      if (withAgency(order)) return theirs('Déposée', 'l’agence la lui envoie');
      if (order.drop !== null) return hers('En route', 'vers l’agence');
      if (isLate(order, now)) return { ...hers('En retard', 'à déposer dès que tu peux'), warn: true };
      if (isRedo(order, now)) return { ...hers('À refaire', 'l’agence t’a laissé un mot'), warn: true };
      return hers('À faire', order.lateTold ? 'l’agence est prévenue' : until(order.deliverBy));
    }
    case 'done':
      if (order.state === 'delivered') {
        const word = dayWordOf(order.updatedAt, zone, dayOf(now, zone));
        return over('Terminée', `${word.charAt(0).toLowerCase()}${word.slice(1)}`);
      }
      if (order.state === 'creator_no') return over('Fermée', 'tu as dit non');
      return over('Fermée', order.state === 'expired' ? 'il n’a pas payé' : null);
  }
}

/** The same in one line of plain words, for the lists that lead here: « À refaire, l’agence t’a laissé un mot ». */
export function standLine(order: CreatorCustomOrder, zone: string, now: Date): string {
  const { lead, rest } = standOf(order, zone, now);
  return rest === null ? lead : `${lead}, ${rest}`;
}

/** The first comes first: what cannot wait, what is past its time, then by its limit or its hour. */
function urgencyOf(order: CreatorCustomOrder, now: Date): readonly [number, number] {
  const moment = camMoment(order, now);
  const by = order.answerBy ?? order.payBy ?? order.cam?.startsAt ?? order.deliverBy;
  const time = by === null ? Number.MAX_SAFE_INTEGER - Date.parse(order.updatedAt) : Date.parse(by);
  if (isPressing(order)) return [0, time];
  if (moment === 'on' || moment === 'over' || isLate(order, now)) return [1, time];
  return [2, time];
}

export interface OrderGroups {
  /** « À toi ». */
  readonly hers: readonly CreatorCustomOrder[];
  /** « Rien à faire pour toi ». */
  readonly theirs: readonly CreatorCustomOrder[];
  /** « Terminées cette semaine », the latest first. */
  readonly over: readonly CreatorCustomOrder[];
}

export function groupsOf(orders: readonly CreatorCustomOrder[], zone: string, now: Date): OrderGroups {
  const looks = (look: OrderStand['look']): CreatorCustomOrder[] =>
    orders
      .filter((order) => standOf(order, zone, now).look === look)
      .sort((a, b) => {
        if (look === 'off') return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
        const [first, one] = urgencyOf(a, now);
        const [second, other] = urgencyOf(b, now);
        return first - second || one - other;
      });
  return { hers: looks('full'), theirs: looks('soft'), over: looks('off') };
}

/** How many of « À toi » wait on her answer, and how many are hers to do: what the ways to the page say of it. */
export function hersCount(
  orders: readonly CreatorCustomOrder[],
  zone: string,
  now: Date,
): { readonly decide: number; readonly todo: number } {
  const { hers } = groupsOf(orders, zone, now);
  const decide = hers.filter((order) => order.step === 'decide').length;
  return { decide, todo: hers.length - decide };
}

/* ---- Her share ---- */

/** What she keeps of a price, to the euro; `null` while none of her sales says her part. */
export const shareOf = (priceMinor: number | null, shareBps: number | null): string | null =>
  priceMinor === null || shareBps === null
    ? null
    : euros(Math.round((priceMinor * shareBps) / 1_000_000) * 100);

/** Her price, or the one her grid proposes while she has not answered. */
export const priceOf = (
  order: Pick<CreatorCustomOrder, 'priceMinor' | 'suggestedMinor' | 'ticket'>,
): number | null => order.priceMinor ?? order.suggestedMinor ?? order.ticket?.quoteMinor ?? null;

/** Nothing of it is paid yet: its amount is only a promise. */
export const isPromise = (order: Pick<CreatorCustomOrder, 'state'>): boolean =>
  order.state === 'gathering' || order.state === 'awaiting_creator' || order.state === 'creator_yes';

/** Her share in the list: none on an order that closed without money. */
export const listShareOf = (order: CreatorCustomOrder): string | null =>
  order.step === 'done' && order.state !== 'delivered' ? null : shareOf(priceOf(order), order.shareBps);

/* ---- Its steps ---- */

export interface OrderSteps {
  readonly names: readonly string[];
  /** The one going on, from 0; past the last once it is all done. */
  readonly at: number;
}

/** What he pays before she starts, by her price, or by the format's rule while she has not set it. */
const paysFirst = (order: Pick<CreatorCustomOrder, 'format' | 'priceMinor' | 'depositMinor'>): boolean =>
  order.priceMinor === null ? customDepositMinor(order.format, 10_000) !== null : order.depositMinor !== null;

/** « Réponse, Paiement, La cam, Terminée », and where it is; `null` once closed: it has no steps any more. */
export function stepsOf(
  order: Pick<CreatorCustomOrder, 'format' | 'priceMinor' | 'depositMinor' | 'step' | 'state' | 'drop'>,
): OrderSteps | null {
  if (order.step === 'done' && order.state !== 'delivered') return null;
  const kind = kindOf(order);
  const names = [
    'Réponse',
    ...(paysFirst(order) ? ['Paiement'] : []),
    kind === 'cam' ? 'La cam' : kind === 'call' ? 'L’appel' : 'Dépôt',
    'Terminée',
  ];
  // What she dropped has arrived: her part is behind, the agency's is left.
  const made = names.length - (order.drop?.ready === true ? 1 : 2);
  const at = { decide: 0, payment: 1, todo: made, done: names.length }[order.step];
  return { names, at };
}
