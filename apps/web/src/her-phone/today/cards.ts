import type {
  ContentRequest,
  CreatorCustomOrder,
  CreatorDecision,
  DayLine,
  RedoneDrop,
} from '@impera/contracts';

import { isLate, waitsOnHer } from '@/screens/orders/model';
import type { TodoLine } from '@/screens/today/day/todo';

/*
 * « Pour toi » on her phone (maquette validée par Charles le 24/12): one card at a time, one thing on each, whatever
 * screen it lives on. What is late first, then what someone waits for, then what is for today. Pure.
 */

export type Card =
  | {
      readonly kind: 'line';
      readonly key: string;
      readonly line: TodoLine;
      readonly request: ContentRequest | null;
    }
  | { readonly kind: 'decision'; readonly key: string; readonly decision: CreatorDecision }
  | {
      readonly kind: 'order';
      readonly key: string;
      readonly order: CreatorCustomOrder;
      readonly late: boolean;
    }
  | { readonly kind: 'redo'; readonly key: string; readonly redone: RedoneDrop }
  | { readonly kind: 'essential'; readonly key: string; readonly line: DayLine };

/** A decision answered on the card itself: a few short words to touch. Longer ones open their sheet. */
export const answersOnCard = (decision: CreatorDecision): boolean =>
  decision.layout === 'buttons' && decision.answers.length <= 2;

/** The one card whose button is lit: the first that asks for one gesture, never a question's own answers. */
export const litOf = (cards: readonly Card[]): string | null =>
  cards.find((card) => card.kind !== 'decision' || !answersOnCard(card.decision))?.key ?? null;

export function cardsOf({
  lines,
  requests,
  decisions,
  orders,
  redone,
  essential,
  now,
}: {
  /** `todoOf`'s, the late first, without the orders: they have their own cards. */
  lines: readonly TodoLine[];
  requests: readonly ContentRequest[];
  decisions: readonly CreatorDecision[];
  orders: readonly CreatorCustomOrder[];
  /** What the agency asked her to shoot again without a request of its own. */
  redone: readonly RedoneDrop[];
  /** The first essential of her day still to do: alone when nothing else waits. */
  essential: DayLine | undefined;
  now: Date;
}): Card[] {
  const lineCard = (line: TodoLine): Card => {
    const { go } = line;
    const asked = go.to === 'content' ? requests.find((one) => one.id === go.request) : undefined;
    return { kind: 'line', key: line.key, line, request: asked ?? null };
  };
  const ordered = (late: boolean): Card[] =>
    orders
      .filter((order) => waitsOnHer(order, now) && isLate(order, now) === late)
      // Someone who waits for a yes comes before what is already hers to make.
      .sort((a, b) => Number(b.step === 'decide') - Number(a.step === 'decide'))
      .map((order) => ({ kind: 'order', key: order.id, order, late }));
  const cards: Card[] = [
    ...lines.filter((line) => line.late).map(lineCard),
    ...ordered(true),
    ...decisions.map((decision): Card => ({ kind: 'decision', key: decision.id, decision })),
    ...ordered(false),
    ...redone.map((one): Card => ({ kind: 'redo', key: one.dropId, redone: one })),
    ...lines.filter((line) => !line.late).map(lineCard),
  ];
  return cards.length > 0 || essential === undefined
    ? cards
    : [{ kind: 'essential', key: essential.item, line: essential }];
}
