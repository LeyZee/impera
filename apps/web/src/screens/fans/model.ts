import type {
  AgencyPeriod,
  ConversationSummary,
  CreatorId,
  CreatorTodo,
  FanListFilter,
  FanListItem,
  FanListSort,
  FanListState,
  FanPaid,
  FanPurchase,
} from '@impera/contracts';

import { taskOf, type Task } from '@/screens/tracking/view';

/** The filters, « Tous » first, as the chips say them (ADR 0124 § 2). */
export function filterLabel(filter: FanListFilter, lapsedDays: number): string {
  const labels: Readonly<Record<FanListFilter, string>> = {
    all: 'Tous',
    big_payers: 'Gros payeurs',
    lapsed: `Ont décroché (${String(lapsedDays)}\u00a0j)`,
    payers: 'Payeurs',
    never_paid: 'N’ont jamais payé',
    unanswered: 'Sans réponse',
    no_ai: 'Sans Lyah',
    age_check: 'Âge à vérifier',
  };
  return labels[filter];
}

/** One sentence when a filter keeps nobody, said as a fact. */
export const EMPTY_LINES: Readonly<Record<FanListFilter, string>> = {
  all: 'Aucun fan pour l’instant : ils arrivent ici dès qu’ils écrivent sur Reveal.',
  big_payers: 'Aucun fan n’a payé sur la période.',
  lapsed: 'Aucun fan n’a décroché.',
  payers: 'Aucun fan n’a encore payé.',
  never_paid: 'Tous ses fans ont déjà payé.',
  unanswered: 'Personne n’attend de réponse.',
  no_ai: 'Lyah répond à tous ses fans.',
  age_check: 'Aucun âge à vérifier.',
};

export const SORT_LABELS: Readonly<Record<FanListSort, string>> = {
  waiting: 'Qui attend d’abord',
  last_message: 'Dernier message',
  paid: 'Payé depuis toujours',
  last_payment: 'Dernier paiement',
};

export const PERIOD_LABELS: Readonly<Partial<Record<AgencyPeriod, string>>> = {
  week: '7\u00a0jours',
  month: '30\u00a0jours',
  quarter: '90\u00a0jours',
};

/** His states with Suivi's words, the urgent in red, the warnings in amber (ADR 0124 § 1); care in the blue it has there. */
export const STATE_WORDS: Readonly<
  Record<FanListState, { readonly label: string; readonly tone: 'bad' | 'warn' | 'info' }>
> = {
  age_disputed: { label: 'Âge contesté', tone: 'bad' },
  age_doubt: { label: 'Âge à vérifier', tone: 'warn' },
  age_hint: { label: 'Âge à vérifier', tone: 'warn' },
  do_not_contact: { label: 'Ne plus lui écrire', tone: 'bad' },
  care: { label: 'Mode soin', tone: 'info' },
  sales_frozen: { label: 'Ventes gelées', tone: 'warn' },
};

/** Nobody writes to him because of his age: never for a weak signal alone (ADR 0178 § 7). */
const ageStops = (item: Pick<FanListItem, 'states'>): boolean =>
  item.states.includes('age_disputed') || item.states.includes('age_doubt');

/** Two states at most on a line, the urgent first; the others counted (« +2 »). */
export function shownStates(states: readonly FanListState[]): {
  shown: FanListState[];
  more: number;
} {
  const ordered = [...states].sort(
    (a, b) => Number(STATE_WORDS[a].tone !== 'bad') - Number(STATE_WORDS[b].tone !== 'bad'),
  );
  return { shown: ordered.slice(0, 2), more: Math.max(0, ordered.length - 2) };
}

const EUROS = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const DOLLARS = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD' });

/** What he paid, one line a currency as it is; « — » for nothing (never a converted guess). */
export function paidLines(paid: FanPaid): string[] {
  const parts = [
    ...(paid.eurMinor === 0 ? [] : [EUROS.format(paid.eurMinor / 100)]),
    ...(paid.usdMinor === 0 ? [] : [DOLLARS.format(paid.usdMinor / 100)]),
  ];
  return parts.length === 0 ? ['—'] : parts;
}

const DAY_MONTH = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const DAY_MONTH_YEAR = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

/** « il y a 12 min », « il y a 3 h », « il y a 4 j », then « 16 nov. » (with the year when it is another); « — ». */
export function shortWhen(at: string | null, now: Date): string {
  if (at === null) return '—';
  const then = new Date(at);
  const minutes = Math.max(0, Math.floor((now.getTime() - then.getTime()) / 60_000));
  if (minutes < 60) return minutes < 1 ? 'à l’instant' : `il y a ${String(minutes)}\u00a0min`;
  if (minutes < 24 * 60) return `il y a ${String(Math.floor(minutes / 60))}\u00a0h`;
  const days = Math.floor(minutes / (24 * 60));
  if (days < 7) return `il y a ${String(days)}\u00a0j`;
  return then.getFullYear() === now.getFullYear() ? DAY_MONTH.format(then) : DAY_MONTH_YEAR.format(then);
}

/** A duration, short: « 12 min », « 3 h », « 2 j ». */
export function since(at: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(at).getTime()) / 60_000));
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `${String(minutes)}\u00a0min`;
  if (minutes < 24 * 60) return `${String(Math.floor(minutes / 60))}\u00a0h`;
  return `${String(Math.floor(minutes / (24 * 60)))}\u00a0j`;
}

export type Tone = 'bad' | 'warn' | 'calm';

/**
 * Who answers him, in a few words (écran des fans, 27/11): the agent, the agent with a chatter checking, a member since
 * when, or the code. Red when nobody answers him: the member who holds him has no shift under way.
 */
export function whoLine(
  item: Pick<FanListItem, 'holder' | 'holderName' | 'hold'>,
  now: Date,
): { readonly text: string; readonly tone: Tone | null } {
  if (item.holder === 'agent') return { text: 'Lyah répond', tone: null };
  if (item.holder === 'copilot') return { text: 'Lyah, un chatteur valide', tone: null };
  if (item.holder === 'chatters') return { text: 'Pas confié à Lyah', tone: null };
  if (item.holder === 'none') return { text: 'Pas encore de conversation', tone: null };
  const hold = item.hold;
  if (hold?.by === 'code') {
    // « depuis à l'instant » never (L01-37).
    const span = since(hold.since, now);
    return {
      text: span === 'à l’instant' ? 'Coupée par le code à l’instant' : `Coupée par le code depuis ${span}`,
      tone: 'warn',
    };
  }
  const who = item.holderName ?? 'Un humain';
  if (hold === null) return { text: `${who} a la main`, tone: null };
  if (hold.away) return { text: `${who} a la main, mais n’est plus en poste`, tone: 'bad' };
  const span = since(hold.since, now);
  return { text: span === 'à l’instant' ? `${who}, à l’instant` : `${who} depuis ${span}`, tone: null };
}

/**
 * Since when he waits: amber while he waits, red when nobody will answer him (no agent, or the member who holds him is
 * gone, or he is not entrusted to her: Design, 24/12). The thresholds are Charles's to set; until then the colour says who answers, never a number of minutes.
 */
export function waitOf(
  item: Pick<FanListItem, 'waitingSince' | 'holder' | 'hold' | 'states' | 'touched'>,
  now: Date,
): { readonly text: string; readonly tone: Tone } {
  // Nobody writes to him: he is neither waiting nor answered (ADR 0178 § 8).
  if (ageStops(item)) return { text: 'À l’arrêt', tone: 'calm' };
  if (item.waitingSince === null) return { text: 'Répondu', tone: 'calm' };
  // A phrase he touched: the agent rests until he writes, whoever is said to hold him (« ok maquette », 24/12).
  const forgotten =
    item.touched ||
    item.holder === 'chatters' ||
    (item.holder === 'human' && (item.hold === null || item.hold.away || item.hold.by === 'code'));
  return { text: since(item.waitingSince, now), tone: forgotten ? 'bad' : 'warn' };
}

const AMOUNT: Readonly<Record<FanPurchase['currency'], Intl.NumberFormat>> = {
  EUR: new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }),
  USD: new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }),
};

/** « 25 € · il y a 2 j », « — » when he never bought. */
function purchaseLine(purchase: FanPurchase | null, now: Date): string {
  if (purchase === null) return '—';
  return `${AMOUNT[purchase.currency].format(purchase.amountMinor / 100)} · ${shortWhen(purchase.at, now)}`;
}

/** Under his name: his last purchase and how many of the scripts played he bought. */
export function boughtWords(item: Pick<FanListItem, 'lastPurchase' | 'scripts'>, now: Date): string {
  const { played, bought } = item.scripts;
  const last =
    item.lastPurchase === null
      ? 'N’a encore rien acheté'
      : `Dernier achat : ${purchaseLine(item.lastPurchase, now)}`;
  if (played === 0) return last;
  return `${last}, ${String(bought)} ${bought > 1 ? 'scripts achetés' : 'script acheté'} sur ${String(played)}`;
}

/**
 * What the capsule at the end of his line does: `on` (the agent answers him, a click cuts it), `off` (a member holds
 * him, a click gives him back), `locked` (the code cut it, or his age is in doubt: it is given back from his
 * conversation, after reading it), `none` (no conversation yet).
 */
export type Capsule = 'on' | 'off' | 'locked' | 'none';

export function capsuleOf(item: Pick<FanListItem, 'holder' | 'hold' | 'states' | 'conversationId'>): Capsule {
  if (item.conversationId === null || item.holder === 'none') return 'none';
  if (item.holder === 'chatters') return 'locked';
  if (item.holder !== 'human') return 'on';
  if (item.hold?.by === 'code' || ageStops(item)) return 'locked';
  return 'off';
}

/** Why a capsule is locked, as its tip says it. */
export function lockWhy(item: Pick<FanListItem, 'states' | 'holder'>): string {
  if (ageStops(item))
    return 'Son âge est à vérifier : Lyah ne lui répond plus tant qu’un humain ne l’a pas confirmé.';
  return item.holder === 'chatters'
    ? 'Il n’est pas confié à Lyah. Ça se règle sur la fiche de la créatrice : Lyah, « Avec qui elle parle ».'
    : 'C’est le code qui a coupé Lyah. Ouvre sa conversation et relis-la avant de la lui rendre.';
}

/**
 * « À répondre » in the order one acts (audit des dashboards, 21/12): those who wait and whom nobody answers, then
 * those Lyah or a human is on, then the others; inside each, the server's order, who waits longest first.
 */
export function byUrgency<T extends FanListItem>(items: readonly T[], now: Date): T[] {
  const rank = (item: T): number =>
    item.waitingSince === null ? 2 : waitOf(item, now).tone === 'bad' ? 0 : 1;
  return items
    .map((item) => ({ item, rank: rank(item) }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ item }) => item);
}

/**
 * The order inside a group of « À répondre », the one of a chatter's list (Design, 24/12): who wrote last first; among
 * those who touched a phrase alone, who waits longest first.
 */
export function answerOrder<T extends Pick<FanListItem, 'waitingSince' | 'lastMessageAt'>>(
  items: readonly T[],
  touchedAlone: boolean,
): T[] {
  const at = (item: T): number => Date.parse(item.waitingSince ?? item.lastMessageAt ?? '') || 0;
  return items.toSorted((a, b) => (touchedAlone ? at(a) - at(b) : at(b) - at(a)));
}

/** Who takes care of a line of « À répondre »: the group it is under (« ok maquette », Charles 23/12). */
export type AnswerGroup = 'failed' | 'ready' | 'mine' | 'nobody' | 'lyah' | 'human' | 'calm';

/** The groups of a chatter's list, in the same order: one fan never stands in two places (Design, 24/12). */
export const ANSWER_GROUPS: readonly { readonly key: AnswerGroup; readonly title: string }[] = [
  { key: 'failed', title: 'Pas parti' },
  { key: 'ready', title: 'Une réponse est prête' },
  { key: 'mine', title: 'Tu as la main' },
  { key: 'nobody', title: 'Personne ne répond' },
  { key: 'lyah', title: 'Lyah s’en occupe' },
  { key: 'human', title: 'Quelqu’un a la main' },
  { key: 'calm', title: 'Répondus, mais sans Lyah' },
];

const GROUP_OF_TASK: Readonly<Record<Task, AnswerGroup | null>> = {
  failed: 'failed',
  ready: 'ready',
  mine: 'mine',
  nobody: 'nobody',
  // Said by its line, and by the filter: nobody answers him either.
  touched: 'nobody',
  lyah: 'lyah',
  theirs: 'human',
  care: null,
  quiet: null,
};

/**
 * His group is what his conversation says, so that the list and the conversation beside it never disagree. How long he
 * has waited does not move him: his time says it. Only without his conversation do the wait and who holds him decide.
 */
export function answerGroupOf(
  item: Pick<FanListItem, 'waitingSince' | 'holder' | 'hold' | 'states' | 'touched' | 'conversationId'>,
  now: Date,
  {
    summary,
    todo,
    outage = false,
  }: {
    readonly summary?: ConversationSummary | undefined;
    /** What « À traiter » says of him. */
    readonly todo?: CreatorTodo['kind'] | undefined;
    /** No model answers: she takes care of nobody. */
    readonly outage?: boolean;
  } = {},
): AnswerGroup {
  if (item.waitingSince === null) return 'calm';
  const said = summary === undefined ? null : GROUP_OF_TASK[taskOf(summary, outage)];
  if (said !== null) return said;
  if (todo === 'send_failed') return 'failed';
  if (todo === 'awaiting_approval') return 'ready';
  if (item.touched || waitOf(item, now).tone === 'bad') return 'nobody';
  if (item.holder === 'human') return 'human';
  return outage ? 'nobody' : 'lyah';
}

/** What « À répondre » is narrowed to: one creator, and those who only touched a ready-made phrase. */
export interface AnswerView {
  readonly creatorId: CreatorId | null;
  readonly touched: boolean;
}
