import type {
  CreatorId,
  DeliveryRecord,
  LyahRange,
  OwnerReviewSettings,
  OwnerWeekAhead,
  StockCategory,
  WeekBuyerBand,
  WeekChatter,
} from '@impera/contracts';

import { euros } from '@/screens/dashboard/agency/view';

/*
 * « Ta semaine » (ADR 0194, maquette v3.2 validée le 11/12): what the screen says of a frozen week, pure. The server
 * computed every figure; here they are only put into words. Nothing is ranked, nothing is guessed.
 */

const DAY_MS = 86_400_000;

/** A calendar day `YYYY-MM-DD` moved by `days`, read in UTC so that no zone shifts it. */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

const dayMonth = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const dayOnly = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', timeZone: 'UTC' });
const short = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'numeric', timeZone: 'UTC' });
const weekday = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', timeZone: 'UTC' });
const at = (day: string): Date => new Date(`${day}T00:00:00Z`);

/** « 7 au 13 décembre », « 30 novembre au 6 décembre »: the week from its Monday to its Sunday. */
export function weekSpan(monday: string): string {
  const sunday = addDays(monday, 6);
  const sameMonth = monday.slice(0, 7) === sunday.slice(0, 7);
  return `${(sameMonth ? dayOnly : dayMonth).format(at(monday))} au ${dayMonth.format(at(sunday))}`;
}

/** « Lundi »: a day of the week read. */
export function dayName(day: string): string {
  const name = weekday.format(at(day));
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
}
/** « L »: a day under its column. */
export const dayInitial = (day: string): string => dayName(day).charAt(0);

/** « 7/12 »: a week's Monday under its column. */
export const shortDay = (day: string): string => short.format(at(day));

/** « Lundi 14/12 »: the day the week after `monday` starts, when it was frozen. */
export function readyDay(monday: string): string {
  const next = addDays(monday, 7);
  return `${dayName(next)} ${short.format(at(next))}`;
}

/**
 * What « Ta semaine » says on the Aperçu when no week was just frozen: what it waits for, or that the past ones are
 * there; the page's subject alone when a read failed, never a state it does not know.
 */
export function weekLine(
  weeks: readonly string[] | undefined,
  settings: Pick<OwnerReviewSettings, 'reviewHour'> | null | undefined,
): string {
  if (weeks !== undefined && weeks.length > 0) return 'Tes semaines passées';
  if (weeks === undefined || settings === undefined) return 'Le bilan du lundi';
  return (settings?.reviewHour ?? null) === null
    ? 'Choisis l’heure du lundi'
    : 'Ton premier bilan arrive lundi';
}

/** Where the week stands against its objective: its share, rounded, and what is missing (0 once reached). */
export function againstObjective(
  revenueMinor: number,
  objectiveMinor: number | null,
): { readonly percent: number; readonly missingMinor: number } | null {
  if (objectiveMinor === null || objectiveMinor <= 0) return null;
  return {
    percent: Math.round((revenueMinor / objectiveMinor) * 100),
    missingMinor: Math.max(0, objectiveMinor - revenueMinor),
  };
}

/** The change against the week before, in % rounded; `null` when the week before has nothing to compare to. */
export function change(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** « +7 % », « −8 % », « 0 % ». */
export function changeText(value: number): string {
  if (value === 0) return '0 %';
  return `${value > 0 ? '+' : '−'}${String(Math.abs(value))} %`;
}

/** An amount per hour of shift, in cents; `null` without a minute or without the amount. */
export function perHour(amountMinor: number | null, minutes: number): number | null {
  if (amountMinor === null || minutes <= 0) return null;
  return Math.round((amountMinor * 60) / minutes);
}

/** « 9 €/h ». */
export const perHourText = (cents: number): string => `${euros(cents)}/h`;

/** A chatter's line: what he sold an hour against what he cost an hour (the maquette's bar and its mark). */
export function chatterHour(member: WeekChatter): {
  readonly soldMinor: number | null;
  readonly costMinor: number | null;
} {
  return {
    soldMinor: perHour(member.netEurMinor, member.minutes),
    costMinor: perHour(member.commissionMinor, member.minutes),
  };
}

/** The team's shifts in a few words: what went wrong first, never who (« 1 shift pas pris »). */
export function shiftsSaid(members: readonly WeekChatter[]): string {
  const sum = (pick: (one: WeekChatter) => number): number =>
    members.reduce((total, one) => total + pick(one), 0);
  const missed = sum((one) => one.missed);
  const late = sum((one) => one.late);
  if (missed > 0) return plural(missed, 'shift pas pris', 'shifts pas pris');
  if (late > 0) return plural(late, 'shift en retard', 'shifts en retard');
  const shifts = sum((one) => one.shifts);
  return shifts === 0 ? 'aucun shift' : `${plural(shifts, 'shift', 'shifts')} à l’heure`;
}

/** The creators' week in a few words: what is missing first, then late, then all in time. */
export function deliveriesSaid(
  creators: readonly { readonly weeks: readonly DeliveryRecord[] }[],
  monday: string,
): string {
  const outcomes = creators.map((one) => deliveryOf(one.weeks, monday).week?.outcome ?? null);
  const count = (outcome: 'missing' | 'late'): number => outcomes.filter((one) => one === outcome).length;
  if (count('missing') > 0) return plural(count('missing'), 'semaine pas livrée', 'semaines pas livrées');
  if (count('late') > 0) return plural(count('late'), 'semaine en retard', 'semaines en retard');
  return outcomes.some((one) => one !== null) ? 'à l’heure' : 'rien demandé';
}

/** Her delivery: the week reviewed, and her rate on time over the weeks that asked her something and are closed. */
export function deliveryOf(
  weeks: readonly DeliveryRecord[],
  monday: string,
): {
  readonly week: DeliveryRecord | null;
  readonly onTimePercent: number | null;
  readonly counted: number;
} {
  const closed = weeks.filter((one) => one.outcome !== null && one.outcome !== 'open');
  const onTime = closed.filter((one) => one.outcome === 'on_time').length;
  return {
    week: weeks.find((one) => one.week === monday) ?? null,
    onTimePercent: closed.length === 0 ? null : Math.round((onTime / closed.length) * 100),
    counted: closed.length,
  };
}

export const DELIVERY_LABELS = {
  on_time: 'Livré à l’heure',
  late: 'Livré en retard',
  missing: 'Pas livré',
  open: 'En cours',
} as const;

/** The bands' names from his bounds: « Moins de 7 € », « 7 à 23 € », « Plus de 23 € ». */
export function bandLabels(bands: readonly WeekBuyerBand[]): string[] {
  return bands.map((band, i) => {
    const below = i === 0 ? null : (bands[i - 1]?.upToMinor ?? null);
    if (band.upToMinor === null) return below === null ? 'Tous' : `Plus de ${euros(below)}`;
    if (below === null) return `Jusqu’à ${euros(band.upToMinor)}`;
    return `${euros(below)} à ${euros(band.upToMinor)}`;
  });
}

/** Lyah against the team over the week: sales per fan she wrote to, and the AI's cost per sale she made. */
export function lyahAgainstTeam(range: LyahRange): {
  readonly ai: {
    readonly perFanMinor: number | null;
    readonly costPerSaleMinor: number | null;
    readonly salesMinor: number;
  };
  readonly human: { readonly perFanMinor: number | null; readonly salesMinor: number };
} {
  const sum = (pick: (one: LyahRange['creators'][number]) => number): number =>
    range.creators.reduce((total, one) => total + pick(one), 0);
  const aiFans = sum((one) => one.ai.conversations);
  const aiSales = sum((one) => one.ai.salesEurMinor);
  const aiCount = sum((one) => one.ai.sales);
  const humanFans = sum((one) => one.human.conversations);
  const humanSales = sum((one) => one.human.salesEurMinor);
  return {
    ai: {
      perFanMinor: aiFans === 0 ? null : Math.round(aiSales / aiFans),
      costPerSaleMinor: aiCount === 0 ? null : Math.round(sum((one) => one.aiCostEurMinor) / aiCount),
      salesMinor: aiSales,
    },
    human: {
      perFanMinor: humanFans === 0 ? null : Math.round(humanSales / humanFans),
      salesMinor: humanSales,
    },
  };
}

export interface AheadLine {
  readonly key: string;
  /** Who it is about. */
  readonly title: string;
  readonly text: string;
  readonly creatorId: CreatorId;
  /** Where one acts on it. */
  readonly to: 'planning' | 'stock' | 'scripts';
}

const STOCK_WORDS: Readonly<Record<Exclude<StockCategory['status'], 'ok'>, string>> = {
  empty: 'vide',
  low: 'bas',
  short: 'court',
};

/** « 1 fan », « 12 fans ». */
export const plural = (count: number, one: string, many: string): string =>
  `${String(count)} ${count < 2 ? one : many}`;

/** « La semaine qui vient » in lines: places to fill, a coffre under its target, scripts run out. */
export function aheadLines(ahead: OwnerWeekAhead, nameOf: (creatorId: string) => string): AheadLine[] {
  const lines: AheadLine[] = [];
  if (ahead.toFill.state === 'read')
    for (const one of ahead.toFill.data.creators)
      if (one.places > 0)
        lines.push({
          key: `fill-${one.creatorId}`,
          title: nameOf(one.creatorId),
          text: `${plural(one.places, 'place', 'places')} sans chatteur sur ${plural(one.slots, 'créneau', 'créneaux')}`,
          creatorId: one.creatorId,
          to: 'planning',
        });
  if (ahead.stock.state === 'read')
    for (const one of ahead.stock.data) {
      const worst = one.categories.find((category) => category.status === 'empty') ?? one.categories[0];
      if (worst === undefined || worst.status === 'ok') continue;
      lines.push({
        key: `stock-${one.creatorId}`,
        title: nameOf(one.creatorId),
        text: `Coffre ${STOCK_WORDS[worst.status]}, ${plural(one.categories.length, 'catégorie', 'catégories')} sous l’objectif`,
        creatorId: one.creatorId,
        to: 'stock',
      });
    }
  if (ahead.scriptsExhausted.state === 'read')
    for (const one of ahead.scriptsExhausted.data.creators)
      if (one.conversations > 0)
        lines.push({
          key: `scripts-${one.creatorId}`,
          title: nameOf(one.creatorId),
          text: `Lyah n’a plus de script à ouvrir dans ${plural(one.conversations, 'conversation', 'conversations')}`,
          creatorId: one.creatorId,
          to: 'scripts',
        });
  return lines;
}

/** « Planning rempli, scripts disponibles »: only what was read is said to hold; null when nothing was. */
export function aheadHolds(ahead: OwnerWeekAhead): string | null {
  const held = [
    ...(ahead.toFill.state === 'read' ? ['planning rempli'] : []),
    ...(ahead.stock.state === 'read' ? ['coffres au niveau'] : []),
    ...(ahead.scriptsExhausted.state === 'read' ? ['scripts disponibles'] : []),
  ].join(', ');
  return held === '' ? null : `${held.charAt(0).toLocaleUpperCase('fr')}${held.slice(1)}.`;
}

/** « 1 000 € », « 7,50 € »: what he types for a band's bound, back in cents; `null` when it is not an amount. */
export function centsOf(text: string): number | null {
  const clean = text.replace(/\s|€/gu, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/u.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}
