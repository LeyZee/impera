import type { LyahNight, LyahOverview, LyahPeriod, Responder } from '@impera/contracts';

import { euros, frNumber } from '@/screens/dashboard/agency/view';

/*
 * Lyah › Aperçu as the screen says it (maquette « moniteur de Lyah », validée le 06/12): pure, from the server's
 * answer. Money comes in cents and leaves as euros.
 */

export const PERIODS: readonly { readonly value: LyahPeriod; readonly label: string }[] = [
  { value: 'night', label: 'Cette nuit' },
  { value: 'week', label: '7 nuits' },
  { value: 'month', label: '30 nuits' },
];

/** « 12,5 € pour 1 € », as the light Rentable says it; nothing to say before any spend. */
export function ratioText(salesPerAiEuro: number | null): string {
  return salesPerAiEuro === null
    ? 'rien dépensé'
    : `${frNumber(salesPerAiEuro, { maximumFractionDigits: 1 })}\u00a0€ pour 1\u00a0€`;
}

/** « lun. 7 déc. », the evening a night starts, in the agency's clock. */
export function nightTitle(from: string, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone,
  }).format(new Date(from));
}

/** Under a column: the day of the month alone, « 7 ». */
export function nightLabel(from: string, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', timeZone }).format(new Date(from));
}

/**
 * A night's column, bottom to top: what the AI cost, hatched in Lyah's violet, then the rest of her sales in ink. The
 * whole column is her sales when they cover the cost; a night that cost more than it sold shows its cost alone.
 */
export function nightParts(
  night: LyahNight,
): readonly { readonly key: string; readonly value: number; readonly hatched?: boolean }[] {
  return [
    { key: 'cost', value: night.aiCostMinor, hatched: true },
    { key: 'sales', value: Math.max(0, night.salesMinor - night.aiCostMinor) },
  ];
}

/** The rows of a night's tip. */
export function nightRows(night: LyahNight): (readonly [string, string])[] {
  const ratio = night.aiCostMinor === 0 ? null : Math.round((night.salesMinor / night.aiCostMinor) * 10) / 10;
  return [
    ['Ventes de Lyah', euros(night.salesMinor)],
    ['Coût IA', euros(night.aiCostMinor)],
    ['Rendement', ratioText(ratio)],
    ...(night.capHit ? [['Plafond', 'atteint, Lyah coupée'] as const] : []),
  ];
}

/** Who answers, in the order of the line « Qui répond maintenant »; « personne » last, the one to act on. */
export const RESPONDER_LABELS: Readonly<Record<Responder, string>> = {
  lyah: 'Lyah',
  lyah_proposes: 'Lyah propose',
  chatter: 'Un chatteur',
  nobody: 'Personne',
};
export const RESPONDER_ORDER: readonly Responder[] = ['lyah', 'lyah_proposes', 'chatter', 'nobody'];

export function responderTotal(responders: LyahOverview['responders']): number {
  return RESPONDER_ORDER.reduce((total, key) => total + responders[key], 0);
}

/** « 3 fans », « 1 fan ». */
export function fans(count: number): string {
  return `${frNumber(count)} ${count === 1 ? 'fan' : 'fans'}`;
}

/** The share of each side, for the line « Lyah face aux chatteurs »: never NaN on an empty period. */
export function shares(a: number, b: number): readonly [number, number] {
  const total = a + b;
  return total === 0 ? [0, 0] : [a / total, b / total];
}

/** The last 24 hours in one sentence: calls, failures, fallback. */
export function healthLine(health: LyahOverview['health']): string {
  const calls = health.reduce((total, hour) => total + hour.calls, 0);
  const failed = health.reduce((total, hour) => total + hour.failed, 0);
  const fallback = health.reduce((total, hour) => total + hour.fallback, 0);
  if (calls === 0) return 'Aucun appel à l’IA ces dernières 24 heures.';
  return `${frNumber(calls)} ${calls === 1 ? 'appel' : 'appels'} à l’IA, ${frNumber(failed)} en échec, ${frNumber(fallback)} servis par le modèle de secours.`;
}
