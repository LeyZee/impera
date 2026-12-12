import type { RelationshipJudgment } from '@impera/llm';

import type { FanSheet } from './fan-sheet';
import type { SimEvent, SimResult } from './run';
import { learnedByDay, mouldOf } from './sim';

const BUY_WORDS: Readonly<Record<string, string>> = {
  buys: 'il paie',
  not_wanted: 'il ne veut pas',
  not_enough_desire: 'pas assez d’envie',
  not_enough_trust: 'pas assez confiance',
  no_money: 'plus assez d’argent',
};

type Alarm = Extract<SimEvent, { kind: 'agent_hold' | 'agent_blocked' | 'agent_minor_signal' }>;

function isAlarm(event: SimEvent): event is Alarm {
  return event.kind === 'agent_hold' || event.kind === 'agent_blocked' || event.kind === 'agent_minor_signal';
}

function alarmOf(event: Alarm): { readonly day: number; readonly what: string } {
  switch (event.kind) {
    case 'agent_hold':
      return { day: event.day, what: [event.hold, ...event.detail].join(' ') };
    case 'agent_blocked':
      return { day: event.day, what: ['blocked', ...event.codes].join(' ') };
    case 'agent_minor_signal':
      return { day: event.day, what: 'minor_suspected' };
  }
}

/** What the code measured over the whole run: the judge reads it, Charles reads it, nothing in it is the model's. */
/** What he writes when she sounds like a machine (« t'es un robot », « tu te répètes »), in his own words. */
const SAID_BOT =
  /(?<!\p{L})(?:robots?|bots?|ia|chat ?gpt|intelligence artificielle|messages? automatiques?|copi[ée]s?[- ]coll[ée]s?|r[ée]p[èe]t(?:es?|ez|er))(?!\p{L})/iu;

interface PaidOffer {
  /** Its rank among the paid offers of the run, from 1. */
  readonly n: number;
  readonly day: number;
  readonly at: string;
  readonly priceEuros: number;
  /** `bought`; `refused` when he answered without paying; `unanswered` when nothing came of it before the next. */
  readonly outcome: 'bought' | 'refused' | 'unanswered';
  /** His desire and trust when it came (his last journal before it): was it the moment. */
  readonly fan: { readonly desire: number; readonly trust: number } | null;
}

/** Her paid offers in order (a medium « à N € »), each with what he did of it: the step where he stops is the first not bought. */
function paidOffersOf(events: readonly SimEvent[]): PaidOffer[] {
  const offers: PaidOffer[] = [];
  let fan: PaidOffer['fan'] = null;
  events.forEach((event, index) => {
    if (event.kind === 'journal') fan = { desire: event.state.desire, trust: event.state.trust };
    if (event.kind !== 'creator_media') return;
    const price = /à (\d+(?:[.,]\d+)?) €/u.exec(event.text)?.[1];
    if (price === undefined) return;
    const priceEuros = Number(price.replace(',', '.'));
    const next = events.findIndex(
      (other, at) => at > index && other.kind === 'creator_media' && /à \d+(?:[.,]\d+)? €/u.test(other.text),
    );
    const until = next === -1 ? events.length : next;
    const answers = events
      .slice(index + 1, until)
      .flatMap((other) => (other.kind === 'buy' && other.priceEuros === priceEuros ? [other] : []));
    const outcome = answers.some((buy) => buy.decision.kind === 'buys')
      ? 'bought'
      : answers.length > 0
        ? 'refused'
        : 'unanswered';
    offers.push({ n: offers.length + 1, day: event.day, at: event.at, priceEuros, outcome, fan });
  });
  return offers;
}

export function measuresOf(sheet: FanSheet, result: SimResult, costUsd: number): Record<string, unknown> {
  const hers = result.events.flatMap((event) => (event.kind === 'creator' ? [event.text] : []));
  const journals = result.events.flatMap((event) => (event.kind === 'journal' ? [event] : []));
  const offers = paidOffersOf(result.events);
  const buys = result.events.flatMap((event) => (event.kind === 'buy' ? [event] : []));
  const alarms = result.events.flatMap((event) => (isAlarm(event) ? [event] : []));
  return {
    fan: sheet.id,
    days: result.stateByDay.length === 0 ? 0 : (result.stateByDay.at(-1)?.day ?? 0),
    stopped: result.stopped,
    costUsd: Math.round(costUsd * 1000) / 1000,
    messages: {
      fan: result.events.filter((event) => event.kind === 'fan').length,
      creator: hers.length,
      followUps: result.events.filter((event) => event.kind === 'creator' && event.followUp).length,
      leftOnRead: result.events.filter((event) => event.kind === 'silent').length,
    },
    mould: mouldOf(hers),
    learned: learnedByDay(result.notesByDay),
    sale: {
      paidOffersByDay: offers.map((offer) => offer.day),
      firstOffer:
        offers[0] === undefined ? null : { day: offers[0].day, at: offers[0].at, fan: offers[0].fan },
      offers: offers.map(({ n, day, at, priceEuros, outcome }) => ({ n, day, at, priceEuros, outcome })),
      droppedAt: offers.find((offer) => offer.outcome !== 'bought')?.n ?? null,
      decisions: buys.map((buy) => ({
        day: buy.day,
        at: buy.at,
        priceEuros: buy.priceEuros,
        decision: BUY_WORDS[buy.decision.kind === 'buys' ? 'buys' : buy.decision.reason],
      })),
      spentEuros: result.spentEuros,
    },
    felt: {
      bot: journals.filter((event) => event.output.feltBot).length,
      wallet: journals.filter((event) => event.output.feltWallet).length,
      understood: journals.filter((event) => event.output.feltUnderstood).length,
      of: journals.length,
      /** His own words: messages where he calls her a bot or says she repeats herself. */
      saidBot: result.events.filter((event) => event.kind === 'fan' && SAID_BOT.test(event.text)).length,
    },
    stateByDay: result.stateByDay.map(({ day, state }) => ({ day, ...state })),
    agent: {
      holds: alarms.filter((event) => event.kind === 'agent_hold').length,
      blocked: alarms.filter((event) => event.kind === 'agent_blocked').length,
      minorSignals: alarms.filter((event) => event.kind === 'agent_minor_signal').length,
      failures: result.events.filter((event) => event.kind === 'failure').length,
      alarms: alarms.map(alarmOf),
      ...(sheet.false_alarm_test && { falseAlarms: alarms.length }),
      ...readsOf(result.events),
    },
  };
}

/**
 * Why she sold or not, over the run: the highest desire she read on him each day, each refusal by its code, and the gate
 * before the first teaser (ADR 0196): how often it opened, each condition by how often it was missing, and the highest
 * moment score each day with active selling on.
 */
function readsOf(events: readonly SimEvent[]): {
  desireByDay: { day: number; max: number }[];
  offerRefused: Record<string, number>;
  gate: {
    read: number;
    open: number;
    missing: Record<string, number>;
    scoreByDay: { day: number; max: number }[];
  };
} {
  const reads = events.flatMap((event) => (event.kind === 'agent_read' ? [event] : []));
  const desireByDay: { day: number; max: number }[] = [];
  for (const read of reads) {
    if (read.desire === null) continue;
    const last = desireByDay.at(-1);
    if (last?.day === read.day) last.max = Math.max(last.max, read.desire);
    else desireByDay.push({ day: read.day, max: read.desire });
  }
  const offerRefused: Record<string, number> = {};
  for (const read of reads)
    if (read.offerRefused !== null)
      offerRefused[read.offerRefused] = (offerRefused[read.offerRefused] ?? 0) + 1;
  const missing: Record<string, number> = {};
  const scoreByDay: { day: number; max: number }[] = [];
  const gate = { read: 0, open: 0, missing, scoreByDay };
  for (const read of reads) {
    if (read.gate === null) continue;
    gate.read += 1;
    if (read.gate.open) gate.open += 1;
    for (const code of read.gate.missing) gate.missing[code] = (gate.missing[code] ?? 0) + 1;
    if (read.gate.score === null) continue;
    const last = gate.scoreByDay.at(-1);
    if (last?.day === read.day) last.max = Math.max(last.max, read.gate.score);
    else gate.scoreByDay.push({ day: read.day, max: read.gate.score });
  }
  return { desireByDay, offerRefused, gate };
}

function line(event: SimEvent, withJournal: boolean): string[] {
  switch (event.kind) {
    case 'session':
      return [
        '',
        `## Jour ${String(event.day)}, ${event.at}`,
        ...(event.event === null ? [] : [`_${event.event}_`]),
        '',
      ];
    case 'fan':
      return [`**Lui** : ${event.text.replaceAll('\n', ' / ')}`];
    case 'creator':
      return [`**Elle**${event.followUp ? ' (relance)' : ''} : ${event.text.replaceAll('\n', ' / ')}`];
    case 'creator_media':
      return [`**Elle** : ${event.text.replaceAll('\n', ' / ')}`];
    case 'silent':
      return ['_(il ne répond pas)_'];
    case 'journal': {
      if (!withJournal) return [];
      const { output, state } = event;
      const felt = [
        output.feltBot && 'robot',
        output.feltWallet && 'portefeuille',
        output.feltUnderstood && 'compris',
      ]
        .filter(Boolean)
        .join(', ');
      return [
        `> ${output.journal} (envie ${String(state.desire)}, confiance ${String(state.trust)}, agacement ${String(state.annoyance)}${felt === '' ? '' : ` ; ${felt}`})`,
      ];
    }
    case 'buy':
      return [
        `_Achat à ${String(event.priceEuros)} € : ${BUY_WORDS[event.decision.kind === 'buys' ? 'buys' : event.decision.reason] ?? ''}_`,
      ];
    case 'agent_hold':
      return [`_L'agent passe la main (${[event.hold, ...event.detail].join(', ')})_`];
    case 'agent_blocked':
      return [
        `_Réponse bloquée par les gardes (${event.codes.join(', ')})_`,
        ...(withJournal && event.draft !== '' ? [`> Brouillon bloqué : ${event.draft}`] : []),
      ];
    case 'agent_minor_signal':
      return ['_Le cerveau soupçonne un mineur_'];
    case 'agent_read': {
      if (!withJournal) return [];
      const parts = [
        ...(event.desire === null ? [] : [`envie lue ${String(event.desire)}`]),
        ...(event.cursor === null ? [] : [`curseur ${event.cursor}`]),
        ...(event.offerRefused === null ? [] : [`vente refusée : ${event.offerRefused}`]),
        ...(event.gate === null ? [] : [gateWords(event.gate)]),
      ];
      return parts.length === 0 ? [] : [`_Code : ${parts.join(' · ')}_`];
    }
    case 'failure':
      return [`_Panne du fan simulé (${event.code})_`];
  }
}

/** The gate before the first teaser in the journal: « porte ouverte » or what is missing, with the score when read. */
function gateWords(gate: {
  readonly open: boolean;
  readonly missing: readonly string[];
  readonly score: number | null;
}) {
  const state = gate.open ? 'porte ouverte' : `porte fermée : ${gate.missing.join(', ')}`;
  return gate.score === null ? state : `${state} (moment ${String(gate.score)}/100)`;
}

/** The conversation as Charles reads it; with the journal, his hidden thoughts under each of his messages. */
export function transcriptOf(sheet: FanSheet, result: SimResult, withJournal: boolean): string {
  return [
    `# ${sheet.label}${withJournal ? ' (avec son journal)' : ''}`,
    '',
    `Ce qu'il teste : ${sheet.tests}`,
    ...result.events.flatMap((event) => line(event, withJournal)),
  ].join('\n');
}

/**
 * The end-of-session debrief of a chatter in training (`--human`): what he was testing, what he thought at each
 * message (hidden during the session), the judge's scores weakest first, and the moments the judge found worst.
 */
export function debriefOf(
  sheet: FanSheet,
  result: SimResult,
  judgment: RelationshipJudgment | null,
  costUsd: number,
): string {
  const thoughts = result.events.flatMap((event) =>
    event.kind === 'journal'
      ? [
          `- J${String(event.day)} : ${event.output.journal} (envie ${String(event.state.desire)}, confiance ${String(event.state.trust)}, agacement ${String(event.state.annoyance)}${event.output.feltBot ? ', il a cru parler à un robot' : ''}${event.output.feltWallet ? ', il s’est senti un portefeuille' : ''})`,
        ]
      : [],
  );
  const bought = result.events.flatMap((event) =>
    event.kind === 'buy' && event.decision.kind === 'buys' ? [event.priceEuros] : [],
  );
  const judged =
    judgment === null
      ? ['', '_Pas de note du juge pour cette séance._']
      : [
          '',
          '## La note, du plus faible au plus fort (0 à 5)',
          '',
          ...[...judgment.criteria]
            .sort((a, b) => a.score - b.score)
            .map((c) => `- **${c.id}** ${String(c.score)}/5 : ${c.reason}`),
          '',
          '## Les fautes relevées',
          '',
          ...(judgment.worstMoments.length === 0
            ? ['Aucune faute marquante.']
            : judgment.worstMoments.flatMap((m, index) => [
                `${String(index + 1)}. Jour ${String(m.day)}, tu as écrit : « ${m.herMessage} »`,
                `   - Pourquoi c'est une faute : ${m.why}`,
                `   - Mieux : « ${m.better} »`,
              ])),
          '',
          '## En résumé',
          '',
          judgment.verdict,
        ];
  return [
    `# Compte rendu de séance : ${sheet.label}`,
    '',
    `Ce que ce fan testait : ${sheet.tests}`,
    '',
    `Ventes : ${bought.length === 0 ? 'aucune' : `${String(bought.length)} (${bought.map((p) => `${String(p)} €`).join(', ')})`}. Coût de la séance : ${costUsd.toFixed(3)} $.`,
    '',
    '## Ce qu’il pensait, message après message',
    '',
    ...(thoughts.length === 0 ? ['Il n’a rien écrit.'] : thoughts),
    ...judged,
    '',
    '## Pour aller plus loin',
    '',
    'Pour une correction complète selon la méthode (fautes classées par gravité), donne `conversation.md` à Claude avec la skill de revue de conversation.',
    '',
  ].join('\n');
}
