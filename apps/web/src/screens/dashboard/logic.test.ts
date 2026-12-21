import { describe, expect, it } from 'vitest';

import {
  agencySelectionOf,
  agencySearch,
  agentPeriodOf,
  agentRuns,
  changePercent,
  chartTip,
  dashboardSearch,
  eur,
  foldOf,
  gaugeClass,
  heroState,
  hoursMinutes,
  leverView,
  litParts,
  parseDashboardSearch,
  sharePercent,
  signed,
} from './logic';
import type { AgentCard, AgentState, Lever, Todo } from './model';

const agent: AgentState = {
  tone: 'warn',
  eyebrow: '3 conversations',
  headline: 'ignored',
  lead: 'Un fan est peut-être mineur.',
  action: 'Voir l’urgence',
  foldTitle: '',
  foldSummary: '',
  cards: [],
};
const todo = (id: string, tone: Todo['tone']): Todo => ({
  id,
  tone,
  kind: 'k',
  title: 't',
  why: 'w',
  waiting: 'depuis 3 min',
  late: false,
  at: 'Reçu à 23 h 00',
  conversationId: `c-${id}`,
});
const lever = (id: Lever['id'], current: number, previous: number): Lever => ({
  id,
  label: '',
  current,
  previous,
  tip: ['', ''],
});

describe('formatting', () => {
  it('writes euros, durations and signs the French way', () => {
    expect(eur(1846).replace(/\s/gu, ' ')).toBe('1 846 €');
    // The cents are never rounded away: 10,50 € is not 11 €.
    expect(eur(10.5)).toBe('10,50 €');
    expect(eur(1846.4).replace(/\s/gu, ' ')).toBe('1 846,40 €');
    expect(hoursMinutes(125)).toBe('2 h 05');
    expect(hoursMinutes(-3)).toBe('0 h 00');
    expect(signed(12)).toBe('+12');
    expect(signed(-6)).toBe('−6');
    expect(signed(0)).toBe('0');
  });

  it('computes changes and shares without dividing by zero', () => {
    expect(changePercent(412, 351)).toBe(17);
    expect(changePercent(10, 0)).toBe(0);
    expect(sharePercent(412, 186)).toBe(69);
    expect(sharePercent(0, 0)).toBe(0);
  });

  it('splits the lit part of a sentence', () => {
    expect(litParts('**3 choses** t’attendent')).toEqual([
      { text: '3 choses', lit: true },
      { text: ' t’attendent', lit: false },
    ]);
  });
});

describe('leverView', () => {
  it('moves a rate in points and a count of fans in fans, fewer blocked being better', () => {
    expect(leverView(lever('first-offer-bought', 31, 34))).toMatchObject({ delta: '−3 pts', better: false });
    expect(leverView(lever('blocked-at-payment', 4, 6))).toMatchObject({
      unit: 'fans',
      delta: '−2',
      better: true,
    });
  });

  it('judges the time before the first offer against 2 h 30, give or take 20 min', () => {
    expect(leverView(lever('time-to-first-offer', 140, 200))).toMatchObject({
      value: '2 h 20',
      delta: 'repère 2 h 30',
      better: true,
    });
    expect(leverView(lever('time-to-first-offer', 60, 150)).better).toBe(false);
  });

  it('writes the period before in the card’s own unit, never a curve it does not have', () => {
    expect(leverView(lever('first-offer-bought', 31, 34)).before).toBe('34 %');
    expect(leverView(lever('time-to-first-offer', 140, 200)).before).toBe('3 h 20');
    expect(leverView(lever('blocked-at-payment', 4, 6)).before).toBe('6 fans');
  });
});

describe('chartTip', () => {
  const series = { labels: ['0 h', '1 h'], agent: [10, 30], chatters: [10, 10], past: [5, 25] };
  it('compares with yesterday on the day view, gives the agent’s share otherwise', () => {
    expect(chartTip('day', series, 1)).toMatchObject({ title: 'De 0 h à 1 h' });
    expect(chartTip('day', series, 1).footer).toMatch(/^Lyah hier à la même heure/u);
    expect(chartTip('week', series, 1).footer).toBe('75 % vendu par Lyah');
  });
});

describe('gaugeClass', () => {
  it('turns a spend amber at 70 % and neon at 90 %, a rate amber until it is ok', () => {
    expect(gaugeClass('spend', 37, 'ok')).toBe('');
    expect(gaugeClass('spend', 75, 'ok')).toBe('nv-gauge--amber');
    expect(gaugeClass('spend', 95, 'ok')).toBe('nv-gauge--neon');
    expect(gaugeClass('rate', 64, 'warn')).toBe('nv-gauge--amber');
  });
});

describe('agentRuns', () => {
  it('says the agent acts only when nothing stalls it, whatever the mode', () => {
    expect(agentRuns({ tone: 'ok' })).toBe(true);
    expect(agentRuns({ tone: 'warn' })).toBe(true);
    expect(agentRuns({ tone: 'warn', stalled: true })).toBe(false);
    expect(agentRuns({ tone: 'idle' })).toBe(false);
    expect(agentRuns({ tone: 'bad' })).toBe(false);
  });
});

describe('heroState', () => {
  it('says the agent is stopped before anything else', () => {
    const hero = heroState(agent, [todo('a', 'bad')], 'stop');
    expect(hero).toMatchObject({ tone: 'bad', action: 'Repasser en copilote' });
    expect(hero.headline).toContain('**arrêtée**');
  });

  it('says on Arrêt that the grave lines still wait (choix de Charles, 28/10)', () => {
    expect(heroState(agent, [todo('a', 'bad')], 'stop').lead).toContain('Une urgence reste à traiter');
    expect(heroState(agent, [todo('a', 'bad'), todo('b', 'bad')], 'stop').lead).toContain(
      '2 urgences restent à traiter',
    );
    expect(heroState(agent, [], 'stop').lead).toContain('Les chatteurs gardent la main dans Reveal');
  });

  it('is calm when nothing waits', () => {
    expect(heroState(agent, [], 'copilot')).toMatchObject({ tone: 'ok' });
    expect(heroState(agent, [], 'copilot').action).toBeUndefined();
  });

  it('never says that nothing waits while fans have no answer (audit des dashboards, 21/12)', () => {
    const hero = heroState(agent, [], 'copilot', { unanswered: 20 });
    expect(hero).toMatchObject({ tone: 'warn', headline: '**20 fans** sans réponse' });
    expect(heroState(agent, [], 'copilot', { unanswered: 1 }).headline).toBe('**Un fan** sans réponse');
  });

  it('counts what waits and offers the action only when one is urgent', () => {
    expect(heroState(agent, [todo('a', 'warn')], 'copilot')).toMatchObject({
      headline: '**Une chose** t’attend',
    });
    expect(heroState(agent, [todo('a', 'warn')], 'copilot').action).toBeUndefined();
    expect(heroState(agent, [todo('a', 'warn')], 'copilot').tone).toBe('warn');
    // An urgency turns the hero red, as its line (« urgent panne », 06/11).
    expect(heroState(agent, [todo('a', 'bad'), todo('b', 'warn')], 'copilot')).toMatchObject({
      tone: 'bad',
      headline: '**2 choses** t’attendent, dont une urgente',
      action: 'Voir l’urgence',
    });
  });

  it('names urgencies as such when nothing else waits, and counts them', () => {
    expect(heroState(agent, [todo('a', 'bad')], 'copilot').headline).toBe('**Une urgence** t’attend');
    expect(heroState(agent, [todo('a', 'bad'), todo('b', 'bad')], 'copilot').headline).toBe(
      '**2 urgences** t’attendent',
    );
    expect(
      heroState(agent, [todo('a', 'bad'), todo('b', 'bad'), todo('c', 'warn')], 'copilot').headline,
    ).toBe('**3 choses** t’attendent, dont 2 urgentes');
  });

  it('keeps the sentence of an agent in trouble', () => {
    const broken: AgentState = { ...agent, tone: 'bad', headline: 'Reveal est **déconnecté**' };
    expect(heroState(broken, [], 'copilot').headline).toBe('Reveal est **déconnecté**');
  });
});

describe('heroState and the budget, the global stop', () => {
  it('says the AI budget past its alert in the hero, calm or not (DASH-06)', () => {
    const spending: AgentState = {
      ...agent,
      tone: 'ok',
      budgetNote: 'À 18,62 € sur 20 €, Lyah s’arrêtera bientôt.',
    };
    expect(heroState(spending, [], 'copilot').lead).toContain('À 18,62 € sur 20 €');
    expect(heroState(spending, [todo('a', 'warn')], 'copilot').lead).toContain('À 18,62 € sur 20 €');
    expect(heroState({ ...agent, tone: 'ok' }, [], 'copilot').lead).toContain('Les alertes arrivent ici');
  });

  it('still says the budget when the agent writes nothing: idle, down or waiting for its key (recette AGT 06/11)', () => {
    const budgetNote =
      'Le budget IA du jour est atteint (21,60 € sur 20 €) : Lyah ne propose plus rien jusqu’à demain.';
    const idle: AgentState = { ...agent, tone: 'idle', lead: 'Reveal n’est pas encore relié.', budgetNote };
    expect(heroState(idle, [todo('a', 'warn')], 'copilot').lead).toBe(
      `Reveal n’est pas encore relié. ${budgetNote}`,
    );
    const keyMissing: AgentState = {
      ...agent,
      tone: 'warn',
      stalled: true,
      lead: 'Pose-la.',
      leadWithoutAction: 'Le propriétaire la pose.',
      budgetNote,
    };
    expect(heroState(keyMissing, [], 'copilot')).toMatchObject({
      lead: `Pose-la. ${budgetNote}`,
      leadWithoutAction: `Le propriétaire la pose. ${budgetNote}`,
    });
    expect(heroState({ ...agent, tone: 'bad' }, [], 'copilot').lead).toBe(agent.lead);
  });

  it('says why under a global stop, in the hero (DASH-08)', () => {
    const hero = heroState(agent, [todo('a', 'bad')], 'stop', { globalStop: true });
    expect(hero.lead).toContain('Un arrêt général est posé pour toutes les créatrices');
    expect(hero.lead).toContain('Une urgence reste à traiter');
    expect(heroState(agent, [], 'stop').lead).not.toContain('arrêt général');
  });
});

describe('foldOf', () => {
  const card = (id: string, tone: AgentCard['tone'], alarm?: string): AgentCard => ({
    id,
    tone,
    title: id,
    value: '',
    sub: '',
    brief: id,
    rows: [],
    ...(alarm === undefined ? {} : { alarm }),
  });
  const running: AgentState = { ...agent, tone: 'warn', foldTitle: 'Lyah fonctionne normalement' };

  it('follows the worst card that can alarm, never « normalement » over amber (DASH-06)', () => {
    const fold = foldOf(
      {
        ...running,
        cards: [card('relays', 'warn'), card('budget', 'warn', 'Le budget IA approche du plafond')],
      },
      false,
    );
    expect(fold).toEqual({ tone: 'warn', title: 'Le budget IA approche du plafond', live: false });
    expect(foldOf({ ...running, cards: [card('relays', 'warn')] }, false)).toMatchObject({
      tone: 'ok',
      title: 'Lyah fonctionne normalement',
    });
    expect(foldOf({ ...running, cards: [] }, true).title).toBe('Le reste fonctionne normalement');
  });

  it('keeps the agent’s own trouble', () => {
    const broken: AgentState = { ...agent, tone: 'bad', foldTitle: 'Quelque chose ne va pas' };
    expect(foldOf(broken, false)).toEqual({
      tone: 'bad',
      title: 'Quelque chose ne va pas',
      live: true,
    });
  });
});

describe('the Dashboard’s address (recette 05/11, PRO-28)', () => {
  it('names the creator shown, and drops what is not an id', () => {
    const id = '0192f3a0-0000-7000-8000-0000000000c2';
    expect(parseDashboardSearch({ creatrice: id, periode: '7j' })).toEqual({ creatrice: id, periode: '7j' });
    expect(parseDashboardSearch({ creatrice: 'pas-un-id' })).toEqual({});
    expect(dashboardSearch('day', id)).toEqual({ creatrice: id });
    expect(dashboardSearch('month')).toEqual({ periode: '30j' });
  });
});

describe('the agency’s days in the address (ADR 0146)', () => {
  const her = '00000000-0000-4000-8000-000000000001';
  it('opens on the month running, and reads a day, a week, a month or days chosen with their comparison', () => {
    expect(agencySelectionOf(parseDashboardSearch({}))).toEqual({ unit: 'month' });
    expect(agencySelectionOf(parseDashboardSearch({ vue: 'jour', date: '2026-11-14' }))).toEqual({
      unit: 'day',
      at: '2026-11-14',
    });
    expect(agencySelectionOf(parseDashboardSearch({ vue: 'mois', vs: '2025-11-01' }))).toEqual({
      unit: 'month',
      compareAt: '2025-11-01',
    });
    expect(
      agencySelectionOf(parseDashboardSearch({ vue: 'perso', du: '2026-10-01', au: '2026-10-19' })),
    ).toEqual({ unit: 'custom', from: '2026-10-01', to: '2026-10-19' });
    // Days chosen without both ends, or the wrong way round, and words that are no day: the month.
    expect(agencySelectionOf(parseDashboardSearch({ vue: 'perso', du: '2026-10-01' }))).toEqual({
      unit: 'month',
    });
    expect(
      agencySelectionOf(parseDashboardSearch({ vue: 'perso', du: '2026-10-19', au: '2026-10-01' })),
    ).toEqual({ unit: 'month' });
    expect(agencySelectionOf(parseDashboardSearch({ vue: 'semaine', date: 'demain' }))).toEqual({
      unit: 'week',
    });
  });

  it('opens an older link on its nearest unit', () => {
    expect(agencySelectionOf(parseDashboardSearch({ periode: 'jour' }))).toEqual({ unit: 'day' });
    expect(agencySelectionOf(parseDashboardSearch({ periode: '7j' }))).toEqual({ unit: 'week' });
    expect(agencySelectionOf(parseDashboardSearch({ periode: '90j' }))).toEqual({ unit: 'month' });
  });

  it('writes the selection back, the month running as no word at all', () => {
    expect(agencySearch({ unit: 'month' })).toEqual({});
    expect(agencySearch({ unit: 'week', at: '2026-11-09', compareAt: '2026-10-26' }, her)).toEqual({
      vue: 'semaine',
      date: '2026-11-09',
      vs: '2026-10-26',
      creatrice: her,
    });
    expect(agencySearch({ unit: 'custom', from: '2026-10-01', to: '2026-10-19' })).toEqual({
      vue: 'perso',
      du: '2026-10-01',
      au: '2026-10-19',
    });
  });

  it('gives the agent’s blocks a month or days chosen as 30 days', () => {
    expect(agentPeriodOf({ unit: 'custom', from: '2026-10-01', to: '2026-10-19' })).toBe('month');
    expect(agentPeriodOf({ unit: 'week' })).toBe('week');
    expect(agentPeriodOf({ unit: 'day' })).toBe('day');
  });
});
