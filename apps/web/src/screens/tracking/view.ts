import type { ConversationMode, ConversationState, ConversationSummary } from '@impera/contracts';

import { AGE_BADGES } from './age-badge';

import { DESIRE_BAND_LABELS } from '@/agent/desire';
import { clockAt, readerZone } from '@/scheduling/time';

/** The labels of `nv-status--<state>` (docs/design/README.md, « Pastilles d'état »). */
export const STATE_LABELS: Readonly<Record<ConversationState, string>> = {
  idle: 'Rien à faire',
  pending: 'Message reçu',
  drafting: 'Lyah écrit',
  awaiting_approval: 'Réponse prête',
  sending: 'Envoi en cours',
  human: 'Un humain répond',
  paused: 'En pause',
  error: 'Pas parti',
};

/** The reader's pill has room for the whole sentence: what to do about a send that failed (CHAT-12). */
export const READER_STATE_LABELS: Readonly<Record<ConversationState, string>> = {
  ...STATE_LABELS,
  error: 'Pas parti : à envoyer dans Reveal',
};

/** The design system's class for a state: its values use `_`, the classes `-`. */
export const statusClass = (state: ConversationState): string => `nv-status--${state.replaceAll('_', '-')}`;

/**
 * His last message has no answer yet: written after the last message that left, or nothing left at all. What the
 * server reads for « Sans réponse » in « À traiter » (`last_inbound_at > last_outbound_at`), so that the list and the
 * reader never say « Rien à faire » while a fan waits (recette 05/11, PRO-03).
 */
export function fanWaits(
  conversation: Pick<ConversationSummary, 'lastInboundAt' | 'lastOutboundAt'>,
): boolean {
  const { lastInboundAt, lastOutboundAt } = conversation;
  if (lastInboundAt === null) return false;
  return lastOutboundAt === null || Date.parse(lastInboundAt) > Date.parse(lastOutboundAt);
}

/**
 * Who acts on a conversation, the way Suivi groups its list (recette 05/11, CHAT-22): « À toi » when a person must act
 * (a draft to decide, the hand a person holds, a send that failed, a fan nobody will answer), the agent while it is on
 * it, nothing to do otherwise.
 */
export type Hand = 'yours' | 'touched' | 'agent' | 'care' | 'quiet';

/**
 * `touched`: he only touched a ready-made phrase and waits for a person, under those who wrote (Charles, 24/12);
 * `care`: nothing to do but he is in the care mode, grouped apart from the quiet ones (Design, recette du
 * 21/11).
 */
export const HANDS: readonly Hand[] = ['yours', 'touched', 'agent', 'care', 'quiet'];

export const HAND_TITLES: Readonly<Record<Hand, string>> = {
  yours: 'À toi',
  touched: 'Ont touché une phrase',
  agent: 'Lyah s’en occupe',
  care: 'Mode soin',
  quiet: 'Rien à faire',
};

/** The hand the code took from Lyah and no person took yet (recette L02-13). */
export const NOBODY_ANSWERS = 'Personne ne répond';

/** Where a conversation stands for the person reading, in a word, and the pill that says it. */
export interface Situation {
  readonly hand: Hand;
  readonly label: string;
  /** The design system's pill (`nv-status--…`). */
  readonly pill: string;
}

/**
 * The conversation's situation for this reader. A human hand he holds is « Tu as la main » (`heldBy`, EQ-13). For a
 * member whose scope is `self` (a chatter, ADR 0024), another person's hand is nothing for him to do: it goes with the
 * quiet ones, still said; whoever reads the whole creator finds every human hand under « À toi » (CHAT-22). An idle or
 * paused conversation whose fan waits is « Sans réponse »: the agent only answers a new message, so a person must
 * (PRO-03, CHAT-25).
 */
export function situationOf(
  conversation: Pick<ConversationSummary, 'state' | 'lastInboundAt' | 'lastOutboundAt' | 'heldBy'> &
    Partial<Pick<ConversationSummary, 'ageMuted' | 'ageState' | 'touched'>>,
  selfScope = false,
): Situation {
  const { state } = conversation;
  const pill = statusClass(state);
  // Nobody writes to a fan whose age waits on a person (ADR 0178): never « Tu as la main » on his line (Design, 04/12).
  // The owner and a manager have it to settle; a chatter has nothing to do but wait.
  // In the reader's badge's words and tint (Design, 04/12); a doubt from an older server that only says it is muted.
  const age = conversation.ageState ?? (conversation.ageMuted === true ? 'doubt' : null);
  if (age !== null) return { hand: selfScope ? 'quiet' : 'yours', ...AGE_BADGES[age] };
  if (state === 'awaiting_approval') return { hand: 'yours', label: STATE_LABELS[state], pill };
  if (
    conversation.touched === true &&
    (state === 'idle' || state === 'paused' || (state === 'human' && conversation.heldBy === null))
  )
    return { hand: 'touched', label: 'Sans réponse', pill: statusClass('awaiting_approval') };
  if (state === 'human') {
    if (conversation.heldBy === 'you') return { hand: 'yours', label: 'Tu as la main', pill };
    // A handoff nobody took: no human answers him yet, never « Un humain répond » (recette L02-13).
    if (conversation.heldBy === null) return { hand: 'yours', label: NOBODY_ANSWERS, pill };
    const theirs = selfScope;
    return { hand: theirs ? 'quiet' : 'yours', label: STATE_LABELS[state], pill };
  }
  if (state === 'error') return { hand: 'yours', label: 'Pas parti', pill };
  if ((state === 'idle' || state === 'paused') && fanWaits(conversation))
    return { hand: 'yours', label: 'Sans réponse', pill: statusClass('awaiting_approval') };
  if (state === 'pending' || state === 'drafting' || state === 'sending')
    return { hand: 'agent', label: STATE_LABELS[state], pill };
  return { hand: 'quiet', label: STATE_LABELS[state], pill };
}

/** A draft held by the emergency stop: nothing to decide until it is lifted, said in amber (recette CHAT-07). */
export const STOP_SITUATION: Situation = {
  hand: 'yours',
  label: 'Arrêt actif',
  pill: statusClass('awaiting_approval'),
};

/**
 * His care mode said by the reader's pill (ADR 0088, Design 21/11): when nothing is to be done, « Mode soin » in the
 * care banner's calm blue, never « Rien à faire » above a banner that says why each answer waits for a person. A
 * situation where someone acts keeps its words.
 */
export function withCare(situation: Situation, care: boolean): Situation {
  if (!care || situation.hand !== 'quiet') return situation;
  return { hand: 'care', label: 'Mode soin', pill: 'tr-status--care' };
}

/** The states that agree with how many they are, as a title says them after its count: « À toi 4 réponses prêtes ». */
const MANY_LABELS: Readonly<Record<string, string>> = {
  [STATE_LABELS.awaiting_approval]: 'réponses prêtes',
  [STATE_LABELS.error]: 'pas partis',
};

/**
 * The state every line of a group says alike, said once by the group's title instead (PIL-10: « Un humain répond » on
 * thirty lines): the label when two lines or more all say it, null when one differs.
 */
export function sharedLabel(labels: readonly string[]): string | null {
  const [first] = labels;
  if (first === undefined || labels.length < 2) return null;
  if (!labels.every((label) => label === first)) return null;
  return MANY_LABELS[first] ?? `${first.charAt(0).toLowerCase()}${first.slice(1)}`;
}

/** Those who touched a phrase, who waits longest first, as « À répondre » lists them; the others stay as they came. */
const inOrder = <T extends { readonly conversation: ConversationSummary }>(
  hand: Hand,
  lines: readonly T[],
): readonly T[] =>
  hand === 'touched'
    ? lines.toSorted((a, b) => lastMessageAt(a.conversation) - lastMessageAt(b.conversation))
    : lines;

/**
 * The lines split by who acts, each group in the order it came; an empty group is left out. A fan in the care mode
 * with nothing to do goes under « Mode soin », never « Rien à faire » (Design 21/11), for whoever may read his care
 * mode (`care`: never a creator, ADR 0063).
 */
export function groupByHand<T extends { readonly conversation: ConversationSummary }>(
  lines: readonly T[],
  selfScope = false,
  care = true,
): { readonly hand: Hand; readonly lines: readonly T[] }[] {
  const handOf = (conversation: ConversationSummary): Hand =>
    withCare(situationOf(conversation, selfScope), care && conversation.careSince !== null).hand;
  return HANDS.map((hand) => ({
    hand,
    lines: inOrder(
      hand,
      lines.filter((l) => handOf(l.conversation) === hand),
    ),
  })).filter((group) => group.lines.length > 0);
}

export interface Line {
  readonly conversation: ConversationSummary;
  /** Whose conversation it is: every read and decision names the creator. */
  readonly creatorId: string;
  /** Whose fan he is: shown only when the account sees several creators. */
  readonly creatorName: string;
}

/**
 * When a line was last written in, as « Il y a … » says it: his last message, else ours, else the conversation's
 * change (a fan who never wrote). Never its change alone: a background job touching a conversation would lift it.
 */
const lastMessageAt = ({ lastInboundAt, lastOutboundAt, updatedAt }: ConversationSummary): number =>
  Date.parse(lastInboundAt ?? lastOutboundAt ?? updatedAt);

/** Every creator's conversations in one list, the most recent message first, as the time under each pseudo reads. */
export function mergeConversations(
  lists: readonly {
    readonly creatorId: string;
    readonly creatorName: string;
    readonly items: readonly ConversationSummary[];
  }[],
): Line[] {
  return lists
    .flatMap(({ creatorId, creatorName, items }) =>
      items.map((conversation) => ({ conversation, creatorId, creatorName })),
    )
    .sort((a, b) => lastMessageAt(b.conversation) - lastMessageAt(a.conversation));
}

/** « 5 min », « 3 h », « 2 j »: past a day, days, as everywhere in Suivi. */
export function duration(minutes: number): string {
  if (minutes < 60) return `${String(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${String(hours)} h`;
  return `${String(Math.floor(hours / 24))} j`;
}

/** « il y a 5 min », « il y a 3 h », « il y a 2 j » ; nothing for a conversation he never wrote in. */
export function lastMessageAgo(iso: string | null, now: Date): string | null {
  if (iso === null) return null;
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'à l’instant';
  return `il y a ${duration(minutes)}`;
}

/** The mode every line shares, said once above the list; null when they differ and each line says its own. */
export function sharedMode(lines: readonly Line[]): ConversationMode | null {
  const modes = new Set(lines.map((l) => l.conversation.mode));
  const [only] = modes;
  return modes.size === 1 && only !== undefined ? only : null;
}

/** What the mode means for the person reading, in one sentence. */
export const MODE_MEANINGS: Readonly<Record<ConversationMode, string>> = {
  copilot: 'En copilote : chaque réponse de Lyah attend ton accord.',
  auto: 'En automatique : Lyah répond seule.',
};

/** The emoji of a desire band that says something, before its word (D-03: a category is an emoji). */
export const DESIRE_BAND_EMOJIS = { playful: '😏', hot: '🔥' } as const;

/**
 * The line under the fan's name, short enough never to be cut: when he last wrote (« Il y a 14 min »), then the band of
 * his desire score, its emoji and its word, when it says something, « 😏 joueur » or « 🔥 chaud » (P3-12, D-03);
 * « neutre » goes without saying. Never its number, never a colour: the list is no heat map. The mode is said in the
 * reader, the creator beside his pseudo.
 */
export function subline(
  conversation: ConversationSummary,
  now: Date,
): { readonly text: string; readonly band: string | null } {
  const ago = lastMessageAgo(conversation.lastInboundAt, now);
  return {
    text: ago === null ? 'Pas encore écrit' : `${ago.charAt(0).toUpperCase()}${ago.slice(1)}`,
    band:
      conversation.desire === null || conversation.desire.band === 'neutral'
        ? null
        : `${DESIRE_BAND_EMOJIS[conversation.desire.band]} ${DESIRE_BAND_LABELS[conversation.desire.band]}`,
  };
}

/** A pseudo as the search compares it: without case nor accents. */
const folded = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr-FR').trim();

/**
 * The lines whose fan's pseudo holds what was typed, without case nor accents; all of them while nothing is typed. It
 * searches the conversations already read, the most recent ones: the screen says so when there are more.
 */
export function searchLines<T extends { readonly conversation: ConversationSummary }>(
  lines: readonly T[],
  query: string,
): readonly T[] {
  const wanted = folded(query);
  if (wanted === '') return lines;
  return lines.filter((l) => folded(l.conversation.fanDisplayName).includes(wanted));
}

/**
 * The list narrowed to the fans behind a group of « À traiter » (recette 27/11, G14, PRO-10): a click on « IA de retour
 * · 20 fans » shows these twenty, in the list's own order and search.
 */
export function onlyConversations<T extends { readonly conversation: ConversationSummary }>(
  lines: readonly T[],
  conversationIds: readonly string[],
): readonly T[] {
  const wanted = new Set(conversationIds);
  return lines.filter((l) => wanted.has(l.conversation.id));
}

/**
 * The outage said above « À traiter » (recette 27/11, A9, PARC-04): since when, in the zone given (hers, or the
 * reader's when her creators do not share one), and who answers meanwhile.
 */
export function outageWords(outage: { readonly since: string | null }, timeZone: string): string {
  return outage.since === null
    ? 'Lyah indisponible, un humain répond.'
    : `Lyah indisponible depuis ${clockAt(outage.since, timeZone)}, un humain répond.`;
}

/** The clock an outage is said at: her creators' zone when they share one, the reader's otherwise (A9). */
export function outageZone(timezones: readonly string[]): string {
  const zones = new Set(timezones);
  const [only] = zones;
  return zones.size === 1 && only !== undefined ? only : readerZone();
}

/** How « Toutes les conversations » is ordered: the most recent first unless the reader asks for the hottest. */
export const LIST_ORDERS = ['recent', 'hot'] as const;
export type ListOrder = (typeof LIST_ORDERS)[number];

export const LIST_ORDER_LABELS: Readonly<Record<ListOrder, string>> = {
  recent: 'Récents',
  hot: 'Les plus chauds',
};

/**
 * The hottest first, then the most recent; a conversation without a score yet comes last. The lines arrive most
 * recent first and the sort is stable, so equal scores keep that order.
 */
export function orderLines<T extends { readonly conversation: ConversationSummary }>(
  lines: readonly T[],
  order: ListOrder,
): T[] {
  if (order === 'recent') return [...lines];
  return lines.toSorted(
    (a, b) => (b.conversation.desire?.score ?? -1) - (a.conversation.desire?.score ?? -1),
  );
}

const ORDER_KEY = 'impera.suivi.order';

/** The order chosen on this device, like the appearance; storage can throw, and the list is then most recent first. */
export function readListOrder(): ListOrder {
  try {
    const stored = window.localStorage.getItem(ORDER_KEY);
    return LIST_ORDERS.find((order) => order === stored) ?? 'recent';
  } catch {
    return 'recent';
  }
}

export function storeListOrder(order: ListOrder): void {
  try {
    window.localStorage.setItem(ORDER_KEY, order);
  } catch {
    // Not remembered: the choice lasts the visit.
  }
}

/** `/suivi?conversation=<id>`: the conversation the reader opens (the link of a Telegram alert, a line of the list). */
export interface TrackingSearch {
  readonly conversation?: string;
  /** The conversation open beside « À répondre » (owner, active manager), with `creatrice` (L07-11). */
  readonly fan?: string;
  /**
   * The creator the conversation belongs to, when the link knows it (the Dashboard's fan reader): Suivi opens it
   * even outside her 200 latest conversations and her « À traiter ».
   */
  readonly creatrice?: string;
  /**
   * The instant of the message that raised a doubt on his age (ADR 0178, scene 6): the reader opens on it, circled,
   * with the messages around. Kept only with its creator, since the context is read under her.
   */
  readonly alerte?: string;
  /** « À répondre » narrowed to one creator (her page « L'arrivée d'un fan »). */
  readonly chez?: string;
  /** « À répondre » narrowed to those who only touched a ready-made phrase. */
  readonly filtre?: 'phrase';
}

const isId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f-]{36}$/iu.test(value);

const isInstant = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/u.test(value) &&
  !Number.isNaN(Date.parse(value));

/**
 * Anything else in the address is ignored: a broken link opens the list, never an error.
 * A creator alone opens nothing.
 */
export function parseTrackingSearch(search: Record<string, unknown>): TrackingSearch {
  const { conversation, creatrice, alerte, fan, chez, filtre } = search;
  // « À répondre » keeps the line it opened in its address (recette 04/12, L07-11): the reload, « Précédent » and a link
  // sent to someone find it again. Its conversation and her creator, both needed to read it.
  if (!isId(conversation))
    return {
      ...(isId(fan) && isId(creatrice) ? { fan, creatrice } : {}),
      ...(isId(chez) ? { chez } : {}),
      ...(filtre === 'phrase' ? { filtre } : {}),
    };
  if (!isId(creatrice)) return { conversation };
  return isInstant(alerte) ? { conversation, creatrice, alerte } : { conversation, creatrice };
}

/** The most bubbles of a draft, and the longest bubble: what the server accepts (`ApproveDraftBodySchema`). */
const BUBBLES_MAX = 10;
const BUBBLE_MAX = 2_000;

/** One bubble per line; empty lines are left out. */
const linesOf = (text: string): string[] =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');

/** Why the retouched text cannot be sent, said under the field while the button is off; null when it can. */
export function bubblesProblem(text: string): string | null {
  const bubbles = linesOf(text);
  if (bubbles.length === 0) return 'Écris au moins une bulle.';
  if (bubbles.length > BUBBLES_MAX)
    return `${String(BUBBLES_MAX)} bulles au plus, une par ligne : il y en a ${String(bubbles.length)}.`;
  if (bubbles.some((b) => b.length > BUBBLE_MAX))
    return `${BUBBLE_MAX.toLocaleString('fr-FR')} caractères au plus par bulle.`;
  return null;
}

/**
 * One draft's bubbles as a person edits them: one bubble per line. `null` when the text is not a valid answer (no
 * bubble, more than 10, or one too long), so the button stays off instead of the server refusing it.
 */
export function bubblesFromText(text: string): string[] | null {
  return bubblesProblem(text) === null ? linesOf(text) : null;
}
