import type { DashboardTone, LyahPillar, LyahPillarKey, LyahToday } from '@impera/contracts';

import { type CreatorLine, lyahSummaryOf } from './creator-lines';
import { euros, frNumber } from './view';

import type { LyahMood } from '@/shell/mascot/mood';

/** The five questions, in the monitor's words (maquette « moniteur de Lyah », validée le 06/12). */
const LABELS: Readonly<Record<LyahPillarKey, string>> = {
  responds: 'Répond',
  pleases: 'Plaît',
  sells: 'Vend',
  profitable: 'Rentable',
  safe: 'Sûre',
};

/** The dot's class for a tone: green, amber, red. */
export const TONE_CLASS: Readonly<Record<DashboardTone, string>> = {
  ok: 'nv-tone--ok',
  warn: 'nv-tone--warn',
  bad: 'nv-tone--bad',
};

export interface PillarLine {
  readonly key: LyahPillarKey;
  readonly label: string;
  /** `null`: not read yet, a grey dot. */
  readonly tone: DashboardTone | null;
  /** What the light reads, in words; « pas encore mesuré » when the server cannot read it yet. */
  readonly value: string;
}

/** A light's figure, in its own unit (the contract's `value`), said short. */
function valueOf(key: LyahPillarKey, value: number | null): string {
  if (value === null) return key === 'profitable' ? 'rien dépensé' : '—';
  const n = Math.round(value);
  switch (key) {
    case 'responds':
      // The fans who wait for Lyah herself; those handed to a person are « À toi »'s, not counted (fil moniteur, 10/12).
      return n === 0
        ? 'personne n’attend Lyah'
        : `${frNumber(n)} ${n === 1 ? 'fan attend' : 'fans attendent'} Lyah`;
    case 'sells':
      return euros(n);
    case 'profitable':
      return `${frNumber(value, { maximumFractionDigits: 1 })} € pour 1 €`;
    case 'pleases':
    case 'safe':
      return frNumber(n);
  }
}

/**
 * Green says measured and good (Design 10/12): a light with nothing behind it (no sale and no conversation, no AI
 * spent) stays grey, whatever its state, never a green over an empty night.
 */
function measured(pillar: LyahPillar & { available: true }, active: boolean): boolean {
  if (pillar.value === null) return false;
  if (pillar.key === 'sells' || pillar.key === 'profitable') return active;
  return true;
}

export function pillarLines(pillars: readonly LyahPillar[], active: boolean): PillarLine[] {
  return pillars.map((pillar) =>
    pillar.available
      ? {
          key: pillar.key,
          label: LABELS[pillar.key],
          tone: measured(pillar, active) ? pillar.state : null,
          value: valueOf(pillar.key, pillar.value),
        }
      : { key: pillar.key, label: LABELS[pillar.key], tone: null, value: 'pas encore mesuré' },
  );
}

/** Her face follows the lights (Charles, 06/12): at rest when all is well, calling when one is amber or red. */
export function moodOf(state: DashboardTone): LyahMood {
  return state === 'ok' ? 'idle' : 'needs_you';
}

/** The hour from which a window reads as a night. */
const EVENING = 18;

/** « cette nuit, depuis 18 h »: where the night read starts, in the reader's hours. */
export function sinceLabel(from: string): string {
  const hour = new Date(from).getHours();
  // « cette nuit » only for a window opened in the evening: a night that starts at noon reads as a mistake (Design 10/12).
  return `${hour >= EVENING ? 'cette nuit, ' : ''}depuis ${String(hour)} h`;
}

/**
 * The night's figures the lights do not already say: the conversations she held, what her AI cost. Her sales and what
 * they bring back for one euro of AI are the lights « Vend » and « Rentable », not said twice.
 */
export function nightFigures(today: LyahToday): { readonly label: string; readonly value: string }[] {
  // An empty night says so in its sentence: two zeros under it say nothing more (Design 10/12).
  if (today.conversations === 0 && today.aiCostMinor === 0) return [];
  return [
    { label: 'Conversations', value: frNumber(today.conversations) },
    { label: 'Coût IA', value: euros(today.aiCostMinor) },
  ];
}

export interface NightVerdict {
  /** `null`: a grey dot (she is paused, nothing to judge). */
  readonly tone: DashboardTone | null;
  readonly text: string;
  readonly mood: LyahMood;
  readonly calm: boolean;
}

/** A state in the middle of a sentence: « En attente de scripts » → « en attente de scripts ». */
function lower(text: string): string {
  return `${text.charAt(0).toLowerCase()}${text.slice(1)}`;
}

/**
 * Why she does not run, from what the creators' table already reads (Design 10/12): the chip says one word, the card
 * says of what, without a full stop. One reason for all: « Lyah en attente de scripts » ; else each reason with its
 * creators, « Lyah en attente de scripts pour A, de sa persona pour B ».
 */
function stoppedSentence(word: string, lines: readonly CreatorLine[]): string {
  const groups = new Map<string, string[]>();
  for (const line of lines) {
    if (line.lyah === null || line.lyah.tone === 'ok') continue;
    groups.set(line.lyah.text, [...(groups.get(line.lyah.text) ?? []), line.name]);
  }
  const reasons = [...groups.entries()];
  const only = reasons[0];
  if (only === undefined) return `Lyah ${lower(word)}`;
  if (reasons.length === 1) return `Lyah ${lower(only[0])}`;
  const shown = reasons.slice(0, 3).map(([text, names], index) => {
    const said = lower(text);
    // « en attente de scripts pour A, de sa persona pour B »: the shared words once.
    const short = index > 0 && said.startsWith('en attente ') ? said.slice('en attente '.length) : said;
    return `${short} pour ${names.join(' et ')}`;
  });
  const more = reasons.length - shown.length;
  return `Lyah ${shown.join(', ')}${more > 0 ? ` et ${String(more)} autre${more > 1 ? 's' : ''}` : ''}`;
}

/**
 * The card's sentence and dot. One state on the page (Design 10/12): while Lyah does not run (no key, paused, out of
 * her hours, an outage), the chip at the top of the page says so, and the card says the same in the same colour, with
 * its reason, in place of the night's sentence; once she runs for at least one creator, the server's reading of the
 * night.
 */
export function nightVerdict(today: LyahToday, lines: readonly CreatorLine[]): NightVerdict {
  const running = lyahSummaryOf(lines);
  if (running !== null && running.tone !== 'ok' && !running.text.startsWith('active')) {
    const tone = running.tone === 'calm' ? null : running.tone;
    return {
      tone,
      text: stoppedSentence(running.text, lines),
      mood: tone === null ? 'idle' : 'needs_you',
      calm: tone === null,
    };
  }
  return { tone: today.state, text: today.headline, mood: moodOf(today.state), calm: today.state === 'ok' };
}
