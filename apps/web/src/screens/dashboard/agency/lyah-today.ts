import type { DashboardTone, LyahPillar, LyahPillarKey, LyahToday } from '@impera/contracts';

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
      return n === 0 ? 'personne n’attend' : `${frNumber(n)} ${n === 1 ? 'fan attend' : 'fans attendent'}`;
    case 'sells':
      return euros(n);
    case 'profitable':
      return `${frNumber(value, { maximumFractionDigits: 1 })} € pour 1 €`;
    case 'pleases':
    case 'safe':
      return frNumber(n);
  }
}

export function pillarLines(pillars: readonly LyahPillar[]): PillarLine[] {
  return pillars.map((pillar) =>
    pillar.available
      ? {
          key: pillar.key,
          label: LABELS[pillar.key],
          tone: pillar.state,
          value: valueOf(pillar.key, pillar.value),
        }
      : { key: pillar.key, label: LABELS[pillar.key], tone: null, value: 'pas encore mesuré' },
  );
}

/** Her face follows the lights (Charles, 06/12): at rest when all is well, calling when one is amber or red. */
export function moodOf(state: DashboardTone): LyahMood {
  return state === 'ok' ? 'idle' : 'needs_you';
}

/** « depuis 18 h »: where the night read starts, in the reader's hours. */
export function sinceLabel(from: string): string {
  return `depuis ${String(new Date(from).getHours())} h`;
}

/**
 * The night's figures the lights do not already say: the conversations she held, what her AI cost. Her sales and what
 * they bring back for one euro of AI are the lights « Vend » and « Rentable », not said twice.
 */
export function nightFigures(today: LyahToday): { readonly label: string; readonly value: string }[] {
  return [
    { label: 'Conversations', value: frNumber(today.conversations) },
    { label: 'Coût IA', value: euros(today.aiCostMinor) },
  ];
}
