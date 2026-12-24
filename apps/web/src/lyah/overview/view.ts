import {
  calendarDayAt,
  type LyahCuts,
  type LyahNight,
  type LyahOverview,
  type LyahPeriod,
  type Responder,
} from '@impera/contracts';

import { clockAt, dayMonth } from '@/scheduling/time';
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

/** « 37 € pour 1 € », as the light Rentable says it; a decimal under 10 €, where rounding would lie (« 0,4 € »). */
export function ratioText(salesPerAiEuro: number | null): string {
  return salesPerAiEuro === null
    ? 'rien dépensé'
    : `${frNumber(salesPerAiEuro, { maximumFractionDigits: salesPerAiEuro < 10 ? 1 : 0 })}\u00a0€ pour 1\u00a0€`;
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

/** The last 24 hours in a line that fits a phone: « Aucun échec en 24 h »; the calls are in `callsLine`. */
export function healthLine(health: LyahOverview['health']): string {
  if (health.every((hour) => hour.calls === 0)) return 'Aucun appel en 24\u00a0h';
  const failed = health.reduce((total, hour) => total + hour.failed, 0);
  if (failed === 0) return 'Aucun échec en 24\u00a0h';
  return `${frNumber(failed)} ${failed === 1 ? 'échec' : 'échecs'} en 24\u00a0h`;
}

/** Under the line, over the hours: « 70 appels, dont 2 en secours »; the fallback model only when it served. */
export function callsLine(health: LyahOverview['health']): string {
  const calls = health.reduce((total, hour) => total + hour.calls, 0);
  const fallback = health.reduce((total, hour) => total + hour.fallback, 0);
  return [
    `${frNumber(calls)} ${calls === 1 ? 'appel' : 'appels'}`,
    ...(fallback === 0 ? [] : [`dont ${frNumber(fallback)} en secours`]),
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
  // In whole euros, as both are read: 76 € less 2 € leaves 74 €, never 75 €.
  const euro = (minor: number): number => Math.round(minor / 100) * 100;
  const left = euro(summary.salesMinor) - euro(summary.aiCostMinor);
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

const NIGHTS: Readonly<Record<Exclude<LyahPeriod, 'night'>, number>> = { week: 7, month: 30 };
const HOUR_MS = 3_600_000;

/**
 * Her sales as « Le canal » draws them: their running total over the period's nights, the one in progress last; over the
 * night in progress, hour by hour.
 */
export function salesQuay(
  data: Pick<LyahOverview, 'nights' | 'period' | 'tonight'>,
  timeZone: string,
): {
  /** What the tip adds to each step's total. */
  readonly more: readonly (readonly (readonly [string, string])[])[];
  readonly drawing: {
    readonly label: string;
    readonly steps: readonly QuayStep[];
    readonly names: { readonly now: string; readonly before: string };
    readonly axis: readonly string[];
  };
} {
  const name = (PERIODS.find((one) => one.value === data.period)?.label ?? '').toLocaleLowerCase('fr');
  const drawn = (steps: readonly QuayStep[], axis: readonly string[]) => ({
    label: `Ventes de Lyah cumulées, ${name} : ${euros(steps.at(-1)?.total ?? 0)}`,
    steps,
    names: { now: name, before: '' },
    axis,
  });
  if (data.period === 'night') {
    const totals = cumulative(data.tonight.map((hour) => hour.salesMinor));
    const clock = (at: number): string => clockAt(new Date(at), timeZone);
    return {
      more: data.tonight.map((hour) => [['Cette heure-là', wholeEuros(hour.salesMinor)]]),
      drawing: drawn(
        data.tonight.map((hour, i) => {
          const from = Date.parse(hour.from);
          return {
            key: hour.from,
            title: `${clock(from)} – ${clock(from + HOUR_MS)}`,
            total: totals[i] ?? 0,
          };
        }),
        [clock(Date.parse(data.tonight[0]?.from ?? '')), 'maintenant'],
      ),
    };
  }
  const nights = data.nights.slice(-NIGHTS[data.period]);
  const totals = cumulative(nights.map((night) => night.salesMinor));
  // A week names each of its nights; a month its first alone.
  const dated = nights.slice(0, data.period === 'week' ? -1 : 1);
  return {
    more: nights.map((night) => [
      ['Cette nuit-là', wholeEuros(night.salesMinor)],
      ['Coût IA', wholeEuros(night.aiCostMinor)],
    ]),
    drawing: drawn(
      nights.map((night, i) => ({
        key: night.from,
        title: nightTitle(night.from, timeZone),
        total: totals[i] ?? 0,
      })),
      [
        ...dated.map((night, i) =>
          i === 0
            ? shortDate(calendarDayAt(new Date(night.from), timeZone))
            : nightLabel(night.from, timeZone),
        ),
        'ce soir',
      ],
    ),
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

/**
 * How many times the code cut her; `null` while it is not read, or when it never did. The cuts themselves, never the sum
 * of the counts by code: one cut carries several codes (recette 24/12, 10 cuts said « 20 coupures »).
 */
export function cutsWord(read: Pick<LyahCuts, 'cuts' | 'truncated'> | undefined): string | null {
  const total = read?.cuts.length ?? 0;
  if (total === 0) return null;
  const count = `${frNumber(total)} ${total > 1 ? 'coupures' : 'coupure'}`;
  return read?.truncated === true ? `Plus de ${count} sur la période` : `${count} sur la période`;
}
