import type {
  AgencyPeriod,
  FanHolder,
  FanListFilter,
  FanListItem,
  FanListPage,
  FanListSort,
  FanListState,
  FanPaid,
  FanPurchase,
} from '@impera/contracts';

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
  };
  return labels[filter];
}

/** « Sans réponse » and « Sans Lyah » first, after « Tous »: the two counts the verdict reads (écran des fans, 27/11). */
export const FILTERS: readonly FanListFilter[] = [
  'all',
  'unanswered',
  'no_ai',
  'big_payers',
  'payers',
  'never_paid',
  'lapsed',
];

/** One sentence when a filter keeps nobody, said as a fact. */
export const EMPTY_LINES: Readonly<Record<FanListFilter, string>> = {
  all: 'Aucun fan pour l’instant : ils arrivent ici dès qu’ils écrivent sur Reveal.',
  big_payers: 'Aucun fan n’a payé sur la période.',
  lapsed: 'Aucun fan n’a décroché.',
  payers: 'Aucun fan n’a encore payé.',
  never_paid: 'Tous ses fans ont déjà payé.',
  unanswered: 'Personne n’attend de réponse.',
  no_ai: 'Lyah répond à tous ses fans.',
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
  do_not_contact: { label: 'Ne plus lui écrire', tone: 'bad' },
  care: { label: 'Mode soin', tone: 'info' },
  sales_frozen: { label: 'Ventes gelées', tone: 'warn' },
};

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

export function holderLine(item: Pick<FanListItem, 'holder' | 'holderName'>): string {
  const words: Readonly<Record<FanHolder, string>> = {
    agent: 'Lyah',
    copilot: 'Copilote',
    human: item.holderName ?? 'Un humain',
    none: '—',
  };
  return words[item.holder];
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

/** « 1 fan », « 42 fans », with a thin space in the thousands. */
export function countLine(total: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(total)} ${total > 1 ? 'fans' : 'fan'}`;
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
 * gone). The thresholds are Charles's to set; until then the colour says who answers, never a number of minutes.
 */
export function waitOf(
  item: Pick<FanListItem, 'waitingSince' | 'holder' | 'hold'>,
  now: Date,
): { readonly text: string; readonly tone: Tone } {
  if (item.waitingSince === null) return { text: 'Répondu', tone: 'calm' };
  const forgotten =
    item.holder === 'human' && (item.hold === null || item.hold.away || item.hold.by === 'code');
  return { text: since(item.waitingSince, now), tone: forgotten ? 'bad' : 'warn' };
}

const AMOUNT: Readonly<Record<FanPurchase['currency'], Intl.NumberFormat>> = {
  EUR: new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }),
  USD: new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }),
};

/** « 25 € · il y a 2 j », « — » when he never bought. */
export function purchaseLine(purchase: FanPurchase | null, now: Date): string {
  if (purchase === null) return '—';
  return `${AMOUNT[purchase.currency].format(purchase.amountMinor / 100)} · ${shortWhen(purchase.at, now)}`;
}

/** « 1 sur 2 » (bought on played), « — » when none was played. */
export function scriptsLine(scripts: FanListItem['scripts']): string {
  return scripts.played === 0 ? '—' : `${String(scripts.bought)} sur ${String(scripts.played)}`;
}

/**
 * What the capsule at the end of his line does: `on` (the agent answers him, a click cuts it), `off` (a member holds
 * him, a click gives him back), `locked` (the code cut it, or his age is in doubt: it is given back from his
 * conversation, after reading it), `none` (no conversation yet).
 */
export type Capsule = 'on' | 'off' | 'locked' | 'none';

export function capsuleOf(item: Pick<FanListItem, 'holder' | 'hold' | 'states' | 'conversationId'>): Capsule {
  if (item.conversationId === null || item.holder === 'none') return 'none';
  if (item.holder !== 'human') return 'on';
  if (item.hold?.by === 'code' || item.states.includes('age_disputed')) return 'locked';
  return 'off';
}

/** Why a capsule is locked, as its tip says it. */
export function lockWhy(item: Pick<FanListItem, 'states'>): string {
  return item.states.includes('age_disputed')
    ? 'Son âge est à vérifier : Lyah ne lui répond plus tant qu’un humain ne l’a pas confirmé.'
    : 'C’est le code qui a coupé Lyah. Ouvre sa conversation et relis-la avant de la lui rendre.';
}

/**
 * The verdict, one sentence above the list (écran des fans, 27/11): red when someone waits and nobody will answer him,
 * amber when someone waits, green otherwise. The counts are the server's, for all her fans.
 */
/** The sentence above a list of fans: its colour, then what it says. */
export interface Verdict {
  readonly tone: 'bad' | 'warn' | 'good';
  readonly text: string;
  readonly sub: string | null;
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

export function verdictOf(page: Pick<FanListPage, 'counts' | 'items'>, now: Date): Verdict {
  const { unanswered, noAi } = page.counts;
  const noAiLine =
    noAi === 0 ? null : noAi === 1 ? '1 fan est sans Lyah.' : `${String(noAi)} fans sont sans Lyah.`;
  if (unanswered === 0) return { tone: 'good', text: 'Personne n’attend de réponse.', sub: noAiLine };
  const waiting = page.items.filter((item) => item.waitingSince !== null);
  const forgotten = waiting.filter((item) => waitOf(item, now).tone === 'bad');
  const first = forgotten[0] ?? waiting[0];
  const text =
    unanswered === 1 && first !== undefined && first.waitingSince !== null
      ? `${first.displayName} attend depuis ${since(first.waitingSince, now)}.`
      : // « sans réponse », never « attendent »: the Dashboard's « N fans t'attendent » counts those a person must
        // answer, a word for each count (recette L02-20).
        `${String(unanswered)} fans sans réponse.`;
  const alone = forgotten[0];
  const sub =
    alone === undefined
      ? noAiLine
      : forgotten.length > 1
        ? `${String(forgotten.length)} d’entre eux n’ont personne pour leur répondre.`
        : unanswered === 1
          ? 'Personne ne lui répond : ouvre-le, ou rends-le à Lyah.'
          : `Personne ne répond à ${alone.displayName} : ouvre-le, ou rends-le à Lyah.`;
  return { tone: forgotten.length > 0 ? 'bad' : 'warn', text, sub };
}

/** Who takes care of a line of « À répondre »: the group it is under (« ok maquette », Charles 23/12). */
export type AnswerGroup = 'nobody' | 'ready' | 'lyah' | 'human' | 'calm';

/** Lyah at work, beside her answers that are ready: her violet, quieter. */
const LYAH_ON_IT = 'color-mix(in oklab, var(--nv-mean-lyah) 50%, var(--nv-surface-raised))';

export const ANSWER_GROUPS: readonly {
  readonly key: AnswerGroup;
  /** The group's title. */
  readonly title: string;
  /** What each of its lines says under the wait. */
  readonly says: string;
  readonly colour: string;
}[] = [
  { key: 'nobody', title: 'Personne ne répond', says: 'sans réponse', colour: 'var(--nv-danger)' },
  { key: 'ready', title: 'Une réponse est prête', says: 'réponse prête', colour: 'var(--nv-mean-lyah)' },
  { key: 'lyah', title: 'Lyah s’en occupe', says: 'avec Lyah', colour: LYAH_ON_IT },
  { key: 'human', title: 'Quelqu’un a la main', says: 'pris en main', colour: 'var(--nv-mean-team)' },
  { key: 'calm', title: 'Répondus, mais sans Lyah', says: 'répondu', colour: 'var(--nv-mean-other)' },
];

export function answerGroupOf(
  item: Pick<FanListItem, 'waitingSince' | 'holder' | 'hold' | 'conversationId'>,
  now: Date,
  /** The conversations where Lyah's answer waits for a yes. */
  ready: ReadonlySet<string> = new Set(),
): AnswerGroup {
  if (item.waitingSince === null) return 'calm';
  if (item.conversationId !== null && ready.has(item.conversationId)) return 'ready';
  if (waitOf(item, now).tone === 'bad') return 'nobody';
  return item.holder === 'human' ? 'human' : 'lyah';
}
