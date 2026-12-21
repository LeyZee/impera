import { isDay, type AgencySelection } from './agency/period';
import type { AgentCard, AgentState, Lever, Period, SalesSeries, Todo, Tone } from './model';

import type { AgentMode } from '@/agent/mode';

/* Pure helpers of the Dashboard: formatting and the few decisions the screen makes on its data. */

/** The period in the address (`/?periode=7j`): a reload or a shared link keeps it; today is the address with none. */
export interface DashboardSearch {
  /** `jour`, `90j`: the agency's periods (ADR 0078), where the address without one reads 7 days. */
  readonly periode?: '7j' | '30j' | '90j' | 'jour';
  /** The creator shown (recette 05/11, PRO-28): a shared link opens hers; without it, the one followed on the device. */
  readonly creatrice?: string;
  /** The agency's days (ADR 0146): a day, a week, a month (the address with none) or the days chosen. */
  readonly vue?: 'jour' | 'semaine' | 'mois' | 'perso';
  /** A day of the period read, or the first and last days chosen. */
  readonly date?: string;
  readonly du?: string;
  readonly au?: string;
  /** A day of the period compared with; none, the one just before. */
  readonly vs?: string;
}

const PERIOD_PARAMS = { week: '7j', month: '30j' } as const satisfies Partial<Record<Period, string>>;

/** Anything else in the address than a known period reads as today. */
export function parseDashboardSearch(search: Record<string, unknown>): DashboardSearch {
  const { periode, creatrice, vue, date, du, au, vs } = search;
  return {
    ...(periode === '7j' || periode === '30j' || periode === '90j' || periode === 'jour' ? { periode } : {}),
    ...(typeof creatrice === 'string' && /^[0-9a-f-]{36}$/iu.test(creatrice) ? { creatrice } : {}),
    ...(vue === 'jour' || vue === 'semaine' || vue === 'mois' || vue === 'perso' ? { vue } : {}),
    ...(isDay(date) ? { date } : {}),
    ...(isDay(du) ? { du } : {}),
    ...(isDay(au) ? { au } : {}),
    ...(isDay(vs) ? { vs } : {}),
  };
}

/** The agent's period, for an account without the agency's figures: three months read as 30 days. */
export const periodOf = (search: DashboardSearch): Period =>
  search.periode === '7j' ? 'week' : search.periode === '30j' || search.periode === '90j' ? 'month' : 'day';

export const dashboardSearch = (period: Period, creatrice?: string): DashboardSearch => ({
  ...(period === 'day' ? {} : { periode: PERIOD_PARAMS[period] }),
  ...(creatrice === undefined ? {} : { creatrice }),
});

const UNIT_OF = { jour: 'day', semaine: 'week', mois: 'month' } as const;
const VUE_OF = { day: 'jour', week: 'semaine', month: 'mois' } as const;

/**
 * The agency's days (ADR 0146): the month running when the address names none. An older link's `periode` opens its
 * nearest unit; days chosen without both ends read as the month.
 */
export function agencySelectionOf(search: DashboardSearch): AgencySelection {
  const compare = search.vs === undefined ? {} : { compareAt: search.vs };
  if (search.vue === 'perso') {
    if (search.du !== undefined && search.au !== undefined && search.du <= search.au) {
      return { unit: 'custom', from: search.du, to: search.au, ...compare };
    }
    return { unit: 'month' };
  }
  const unit =
    search.vue !== undefined
      ? UNIT_OF[search.vue]
      : search.periode === 'jour'
        ? 'day'
        : search.periode === '7j'
          ? 'week'
          : 'month';
  return { unit, ...(search.date === undefined ? {} : { at: search.date }), ...compare };
}

export const agencySearch = (selection: AgencySelection, creatrice?: string): DashboardSearch => ({
  ...(selection.unit === 'custom'
    ? { vue: 'perso', du: selection.from, au: selection.to }
    : {
        ...(selection.unit === 'month' ? {} : { vue: VUE_OF[selection.unit] }),
        ...(selection.at === undefined ? {} : { date: selection.at }),
      }),
  ...(selection.compareAt === undefined ? {} : { vs: selection.compareAt }),
  ...(creatrice === undefined ? {} : { creatrice }),
});

/** The agent's blocks know three rolling periods: a month or days chosen read as the last 30 days (ADR 0078 § 3). */
export const agentPeriodOf = (selection: AgencySelection): Period =>
  selection.unit === 'day' ? 'day' : selection.unit === 'week' ? 'week' : 'month';

/** « 1 846 € », « 10,50 € »: the cents only when there are some, never rounded away (ADR 0011: exact money). */
export function eur(value: number): string {
  const cents = Math.round(value * 100);
  const digits = cents % 100 === 0 ? 0 : 2;
  return `${(cents / 100).toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })} €`;
}

/** « 2 h 05 » from minutes. */
export function hoursMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  return `${String(Math.floor(total / 60))} h ${String(total % 60).padStart(2, '0')}`;
}

/** « +12 », « −6 » (true minus sign), « 0 » */
export function signed(value: number): string {
  if (value === 0) return '0';
  return `${value > 0 ? '+' : '−'}${String(Math.abs(value))}`;
}

/** Change of `current` against `before`, in rounded %; 0 when there was nothing before. */
export function changePercent(current: number, before: number): number {
  return before > 0 ? Math.round(((current - before) / before) * 100) : 0;
}

/** Share of `part` in `part + rest`, in rounded %. */
export function sharePercent(part: number, rest: number): number {
  const total = part + rest;
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

/** The benchmark of the corpus: the first offer lands about 2 h 30 after the fan's first message. */
const FIRST_OFFER_MINUTES = 150;
const FIRST_OFFER_SLACK = 20;

export interface LeverView {
  readonly value: string;
  readonly unit: string;
  /** What the delta pill says: an evolution with its unit, or the benchmark. */
  readonly delta: string;
  readonly better: boolean;
  /** The same figure over the period before, as the card writes it under its value: the only other point it has. */
  readonly before: string;
}

/**
 * How a corpus lever reads. A rate moves in points, a count of fans in fans; the time before the first offer
 * has no « shorter is better »: it is good within 20 min of 2 h 30, and its pill shows the benchmark.
 */
export function leverView(lever: Lever): LeverView {
  const diff = lever.current - lever.previous;
  switch (lever.id) {
    case 'first-offer-bought':
      return {
        value: String(lever.current),
        unit: '%',
        delta: `${signed(diff)} pts`,
        better: diff >= 0,
        before: `${String(lever.previous)} %`,
      };
    case 'time-to-first-offer':
      return {
        value: hoursMinutes(lever.current),
        unit: '',
        delta: `repère ${hoursMinutes(FIRST_OFFER_MINUTES)}`,
        better: Math.abs(lever.current - FIRST_OFFER_MINUTES) <= FIRST_OFFER_SLACK,
        before: hoursMinutes(lever.previous),
      };
    case 'blocked-at-payment':
      return {
        value: String(lever.current),
        unit: 'fans',
        delta: signed(diff),
        better: diff <= 0,
        before: `${String(lever.previous)} fans`,
      };
  }
}

export interface ChartTip {
  readonly title: string;
  readonly agent: string;
  readonly chatters: string;
  readonly footer: string;
}

/** The chart tip at point `i`: what the agent and the chatters sold, then yesterday or the agent's share. */
export function chartTip(period: Period, series: SalesSeries, i: number): ChartTip {
  const agent = series.agent[i] ?? 0;
  const chatters = series.chatters[i] ?? 0;
  const label = series.labels[i] ?? '';
  const past = series.past?.[i];
  return {
    title: period === 'day' ? `De 0 h à ${label}` : label,
    agent: eur(agent),
    chatters: eur(chatters),
    footer:
      period === 'day' && past !== undefined
        ? `Lyah hier à la même heure : ${eur(past)}`
        : `${String(sharePercent(agent, chatters))} % vendu par Lyah`,
  };
}

/** Splits a state sentence on its **lit** part. */
export function litParts(sentence: string): { text: string; lit: boolean }[] {
  return sentence
    .split('**')
    .map((text, i) => ({ text, lit: i % 2 === 1 }))
    .filter((part) => part.text !== '');
}

/** The gauge modifier of a spend (budget rule of the design system) or of a rate (its tone). */
export function gaugeClass(kind: 'spend' | 'rate', value: number, tone: Tone): string {
  if (kind === 'rate') return tone === 'ok' ? '' : 'nv-gauge--amber';
  if (value >= 90) return 'nv-gauge--neon';
  return value >= 70 ? 'nv-gauge--amber' : '';
}

export interface Hero {
  readonly tone: Tone;
  readonly headline: string;
  readonly lead: string;
  readonly action?: string;
  readonly actionTo?: AgentState['actionTo'];
  readonly actionStrong?: AgentState['actionStrong'];
  readonly leadWithoutAction?: AgentState['leadWithoutAction'];
}

/** What the hero knows beyond the agent and its list. */
export interface HeroContext {
  /** An operator's global switch holds every creator: the hero says why the agent stops (DASH-08). */
  readonly globalStop?: boolean;
  /** Her fans « sans réponse », as the menu counts them: with an empty list, the hero says them. */
  readonly unanswered?: number;
}

/**
 * The agent acts: Reveal is read and a voice answers. Not linked yet, disconnected, no longer read, its key missing or
 * its voice down: whatever the mode, nothing runs.
 */
export const agentRuns = (agent: Pick<AgentState, 'tone' | 'stalled'>): boolean =>
  agent.tone !== 'bad' && agent.tone !== 'idle' && agent.stalled !== true;

const modeLead = (mode: AgentMode): string =>
  mode === 'auto' ? 'Lyah écrit seule' : 'Lyah propose, les chatteurs valident dans Reveal';

const GLOBAL_STOP_LEAD =
  'Un arrêt général est posé pour toutes les créatrices : seul le propriétaire peut le lever.';

/** A sentence, then the AI budget past its alert when there is one (DASH-06). */
const withBudget = (lead: string, agent: AgentState): string =>
  agent.budgetNote === undefined ? lead : lead === '' ? agent.budgetNote : `${lead} ${agent.budgetNote}`;

/**
 * The state sentence follows the « À traiter » list: how many things wait, and whether one is urgent. A stopped
 * agent says so first; an agent in trouble (`bad`) keeps its own sentence; an empty list is the calm sentence.
 */
export function heroState(
  agent: AgentState,
  todos: readonly Todo[],
  mode: AgentMode,
  { globalStop = false, unanswered = 0 }: HeroContext = {},
): Hero {
  if (mode === 'stop') {
    // On Arrêt the list keeps the grave lines only: said in the lead, the headline stays the stop. Under a global
    // stop the lead says first why, next to the sentence it explains, not in a corner of the screen (DASH-08).
    const urgent = todos.filter((todo) => todo.tone === 'bad').length;
    const why = globalStop ? GLOBAL_STOP_LEAD : 'Plus rien ne part en son nom.';
    return {
      tone: 'bad',
      headline: 'Lyah est **arrêtée**',
      lead:
        urgent === 0
          ? `${why} Les chatteurs gardent la main dans Reveal.`
          : `${why} ${urgent === 1 ? 'Une urgence reste' : `${String(urgent)} urgences restent`} à traiter quand même.`,
      action: 'Repasser en copilote',
    };
  }
  // An agent that writes nothing says so before what waits (Reveal, the voice, its key): its own sentence leads, and
  // the AI budget past its alert still follows it (DASH-06, recette AGT 06/11): the playground and the trend watch
  // spend it even while Reveal is not read.
  if (!agentRuns(agent)) {
    return {
      ...agent,
      lead: withBudget(agent.lead, agent),
      ...(agent.leadWithoutAction !== undefined && {
        leadWithoutAction: withBudget(agent.leadWithoutAction, agent),
      }),
    };
  }
  if (todos.length === 0) {
    // Nothing to decide, but fans wait for an answer: said, never « Rien ne t'attend » (audit des dashboards, 21/12).
    if (unanswered > 0)
      return {
        tone: 'warn',
        headline:
          unanswered === 1 ? '**Un fan** sans réponse' : `**${String(unanswered)} fans** sans réponse`,
        lead: withBudget(`${modeLead(mode)}.`, agent),
      };
    return {
      tone: 'ok',
      headline: 'Tout va bien. **Rien ne t’attend.**',
      lead: `${modeLead(mode)}. ${agent.budgetNote ?? 'Les alertes arrivent ici et sur ton téléphone.'}`,
    };
  }
  const urgent = todos.filter((todo) => todo.tone === 'bad').length;
  const waiting =
    todos.length === 1 ? '**Une chose** t’attend' : `**${String(todos.length)} choses** t’attendent`;
  if (urgent === 0) {
    return {
      tone: 'warn',
      headline: waiting,
      lead: withBudget('Rien d’urgent : Lyah continue sur les autres conversations.', agent),
    };
  }
  // Only urgencies: named as such. Otherwise how many of them are. Red, as the line it names (« urgent panne », 06/11).
  const headline =
    urgent === todos.length
      ? urgent === 1
        ? '**Une urgence** t’attend'
        : `**${String(urgent)} urgences** t’attendent`
      : `${waiting}, dont ${urgent === 1 ? 'une urgente' : `${String(urgent)} urgentes`}`;
  return {
    tone: 'bad',
    headline,
    lead: withBudget(agent.lead, agent),
    ...(agent.action === undefined ? {} : { action: agent.action }),
  };
}

export interface Fold {
  readonly tone: Tone;
  readonly title: string;
  /** Red: the dot beats, as the hero's orb. */
  readonly live: boolean;
}

const RANK: Readonly<Record<Tone, number>> = { bad: 2, warn: 1, ok: 0, idle: 0 };

/**
 * The title and dot of the « L’agent » fold: they follow the worst card that can alarm (Reveal read late, the voice,
 * waiting fans or blocked jobs, the budget), never « fonctionne normalement » over an amber card (DASH-06).
 */
export function foldOf(agent: AgentState, stopped: boolean): Fold {
  const own = agent.tone === 'bad' || agent.tone === 'idle' || agent.stalled === true;
  const worst = agent.cards
    .filter((card) => card.alarm !== undefined && RANK[card.tone] > 0)
    .reduce<AgentCard | null>(
      (pick, card) => (pick === null || RANK[card.tone] > RANK[pick.tone] ? card : pick),
      null,
    );
  const tone = own ? agent.tone : (worst?.tone ?? 'ok');
  const title = own
    ? agent.foldTitle
    : (worst?.alarm ?? (stopped ? 'Le reste fonctionne normalement' : agent.foldTitle));
  return { tone, title, live: tone === 'bad' };
}
