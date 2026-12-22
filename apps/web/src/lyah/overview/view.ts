import {
  calendarDayAt,
  type LyahCutCount,
  type LyahNight,
  type LyahOverview,
  type LyahPeriod,
  type Responder,
} from '@impera/contracts';

import { dayMonth } from '@/scheduling/time';
import { wholeEuros } from '@/screens/dashboard/agency/Objectives';
import type { Missing } from '@/screens/dashboard/agency/lyah-band';
import { cumulative } from '@/screens/dashboard/agency/owner';
import { shortDate } from '@/screens/dashboard/agency/period';
import { euros, frNumber, percentText } from '@/screens/dashboard/agency/view';
import type { QuayStep } from '@/shell/figures/quay/Quay';

/*
 * Lyah › Aperçu as the screen says it (maquettes « moniteur de Lyah », 06/12, et « Le canal », 22/12): pure, from the server's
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
  return dayMonth(calendarDayAt(new Date(from), timeZone));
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
  lyah: 'Lyah seule',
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

/** The last 24 hours in a line: « 70 appels, aucun échec »; the fallback model only when it served. */
export function healthLine(health: LyahOverview['health']): string {
  const calls = health.reduce((total, hour) => total + hour.calls, 0);
  const failed = health.reduce((total, hour) => total + hour.failed, 0);
  const fallback = health.reduce((total, hour) => total + hour.fallback, 0);
  if (calls === 0) return 'Aucun appel depuis 24 heures';
  const failures = failed === 0 ? 'aucun échec' : `${frNumber(failed)} ${failed === 1 ? 'échec' : 'échecs'}`;
  return [
    `${frNumber(calls)} ${calls === 1 ? 'appel' : 'appels'}`,
    failures,
    ...(fallback === 0 ? [] : [`${frNumber(fallback)} en secours`]),
  ].join(', ');
}

/** The verb of each thing she waits for. */
export const GIVE: Readonly<Record<Missing['what'], string>> = {
  scripts: 'Donner',
  persona: 'Activer',
  session: 'Reconnecter',
};

/** She has not worked a night yet: no sale and no call paid in what the server reads. */
export function neverWorked(data: Pick<LyahOverview, 'nights'>): boolean {
  return data.nights.every((night) => night.salesMinor === 0 && night.aiCostMinor === 0);
}

/** « 12 € d'IA », then what is left once it is paid; a period that cost more than it sold says so. */
export function keptWord(summary: Pick<LyahOverview['summary'], 'salesMinor' | 'aiCostMinor'>): {
  readonly cost: string;
  readonly kept: string;
} {
  const left = summary.salesMinor - summary.aiCostMinor;
  return {
    cost: `${wholeEuros(summary.aiCostMinor)} d’IA`,
    kept:
      left > 0
        ? `, soit ${wholeEuros(left)} gagnés`
        : summary.aiCostMinor > 0
          ? ', pas encore remboursés'
          : '',
  };
}

export const conversationsWord = (count: number): string =>
  `${frNumber(count)} ${count > 1 ? 'conversations' : 'conversation'}`;

const NIGHTS: Readonly<Record<LyahPeriod, number>> = { night: 1, week: 7, month: 30 };

/** Her sales as « Le canal » draws them: their running total over the period's nights, the one in progress last. */
export function salesQuay(
  data: Pick<LyahOverview, 'nights' | 'period'>,
  timeZone: string,
): {
  readonly nights: readonly LyahNight[];
  readonly drawing: {
    readonly label: string;
    readonly steps: readonly QuayStep[];
    readonly names: { readonly now: string; readonly before: string };
    readonly axis: readonly string[];
  };
} {
  const nights = data.nights.slice(-NIGHTS[data.period]);
  const totals = cumulative(nights.map((night) => night.salesMinor));
  const name = (PERIODS.find((one) => one.value === data.period)?.label ?? '').toLocaleLowerCase('fr');
  // A week names each of its nights; a month its first alone, a night nothing but itself.
  const dated = data.period === 'week' ? nights.slice(0, -1) : nights.slice(0, -1).slice(0, 1);
  return {
    nights,
    drawing: {
      label: `Ventes de Lyah cumulées, ${name} : ${euros(totals.at(-1) ?? 0)}`,
      steps: nights.map((night, i) => ({
        key: night.from,
        title: nightTitle(night.from, timeZone),
        total: totals[i] ?? 0,
      })),
      names: { now: name, before: '' },
      axis: [
        ...dated.map((night, i) =>
          i === 0
            ? shortDate(calendarDayAt(new Date(night.from), timeZone))
            : nightLabel(night.from, timeZone),
        ),
        'ce soir',
      ],
    },
  };
}

/** The best night, without opening them all; `null` before any sale. */
export function bestNightWord(nights: readonly LyahNight[], timeZone: string): string | null {
  const best = nights.reduce<LyahNight | null>(
    (top, night) => (night.salesMinor > (top?.salesMinor ?? 0) ? night : top),
    null,
  );
  return best === null
    ? null
    : `La meilleure : ${nightTitle(best.from, timeZone)}, ${wholeEuros(best.salesMinor)}`;
}

/** Who sells the most with her; without a sale, how many creators she is read for. */
export function creatorsWord(creators: LyahOverview['creators']): string | null {
  const first = creators[0];
  if (first === undefined) return null;
  return first.salesMinor > 0
    ? `${first.name} en tête, ${wholeEuros(first.salesMinor)}`
    : `${String(creators.length)} ${creators.length > 1 ? 'créatrices' : 'créatrice'}, aucune vente`;
}

/** Her share of the conversations beside the chatters'. */
export function teamWord({ ai, human }: LyahOverview['team']): string | null {
  const total = ai.conversations + human.conversations;
  return total === 0
    ? null
    : `Elle tient ${percentText(Math.round((ai.conversations / total) * 100))} des conversations`;
}

/** How many times the code cut her; `null` while it is not read, or when it never did. */
export function cutsWord(byCode: readonly LyahCutCount[] | undefined): string | null {
  const total = byCode?.reduce((sum, one) => sum + one.cuts, 0) ?? 0;
  return total === 0 ? null : `${frNumber(total)} ${total > 1 ? 'coupures' : 'coupure'} sur la période`;
}
