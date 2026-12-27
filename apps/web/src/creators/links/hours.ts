import {
  LINK_HOURS_SHOWN,
  LINK_PLACEMENTS,
  type AgencyLinkHour,
  type AgencyRedirectLink,
} from '@impera/contracts';

/*
 * Diffusion › Sources (INS-02 lot e3): what the hourly reading of her linked links says, made into
 * the screen's figures. Pure: the hours come from the server, `now` from the caller.
 */

const HOUR_MS = 3_600_000;
/** The columns drawn: the last day; the day before it is only compared with. */
export const HOURS_DRAWN = LINK_HOURS_SHOWN / 2;

export interface HourColumn {
  /** The hour's start, as the server wrote it. */
  readonly key: string;
  readonly hour: Date;
  /** Clicks by place, in `LINK_PLACEMENTS` order. */
  readonly clicks: readonly number[];
  readonly total: number;
  readonly pageviews: number;
  readonly robots: number;
  /** The hour still running: its count grows until it is closed. */
  readonly open: boolean;
}

export interface HoursView {
  readonly columns: readonly HourColumn[];
  /** Clicks over the last 24 hours, and over the 24 before them. */
  readonly clicks: number;
  readonly clicksBefore: number;
  readonly pageviews: number;
  readonly robots: number;
  /** The clicks of each linked link over the columns drawn, by its id. */
  readonly byLink: ReadonlyMap<string, number>;
}

const startOfHour = (at: Date): number => Math.floor(at.getTime() / HOUR_MS) * HOUR_MS;

/** The last day hour by hour, the day before summed, and what each link brought. Hours of an unknown link are left out. */
export function hoursView(
  hours: readonly AgencyLinkHour[],
  links: readonly AgencyRedirectLink[],
  now: Date,
): HoursView {
  const byId = new Map(links.map((link) => [link.id, link]));
  const last = startOfHour(now);
  const first = last - (HOURS_DRAWN - 1) * HOUR_MS;
  const columns = Array.from({ length: HOURS_DRAWN }, (_, i) => ({
    hour: new Date(first + i * HOUR_MS),
    clicks: LINK_PLACEMENTS.map(() => 0),
    pageviews: 0,
    robots: 0,
    open: false,
  }));
  const byLink = new Map<string, number>();
  let clicksBefore = 0;
  for (const row of hours) {
    const link = byId.get(row.linkId);
    if (link === undefined) continue;
    const at = Date.parse(row.hour);
    const i = Math.round((at - first) / HOUR_MS);
    if (i < 0) {
      if (i >= -HOURS_DRAWN) clicksBefore += row.clicks;
      continue;
    }
    const column = columns[i];
    if (column === undefined) continue;
    const p = link.placement === null ? -1 : LINK_PLACEMENTS.indexOf(link.placement);
    if (p >= 0) column.clicks[p] = (column.clicks[p] ?? 0) + row.clicks;
    column.pageviews += row.pageviews;
    column.robots += row.robots;
    column.open ||= !row.closed;
    byLink.set(link.id, (byLink.get(link.id) ?? 0) + row.clicks);
  }
  const drawn = columns.map((column) => ({
    ...column,
    key: column.hour.toISOString(),
    total: column.clicks.reduce((sum, value) => sum + value, 0),
  }));
  const sum = (pick: (column: HourColumn) => number): number =>
    drawn.reduce((total, column) => total + pick(column), 0);
  return {
    columns: drawn,
    clicks: sum((column) => column.total),
    clicksBefore,
    pageviews: sum((column) => column.pageviews),
    robots: sum((column) => column.robots),
    byLink,
  };
}

/** Her links as the list shows them: lit before switched off, then the most clicked first. */
export function ranked(
  links: readonly AgencyRedirectLink[],
  byLink: ReadonlyMap<string, number>,
): readonly AgencyRedirectLink[] {
  return [...links].sort(
    (one, other) =>
      Number(other.enabled) - Number(one.enabled) ||
      (byLink.get(other.id) ?? 0) - (byLink.get(one.id) ?? 0) ||
      one.name.localeCompare(other.name, 'fr'),
  );
}

/** The change against the day before, in whole percent; null when the day before had none to compare with. */
export function changePercent(now: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.round(((now - before) / before) * 100);
}

/** The share of robot visits among all visits, in whole percent. */
export function robotShare(pageviews: number, robots: number): number {
  const all = pageviews + robots;
  return all === 0 ? 0 : Math.round((robots / all) * 100);
}

export function clicksText(clicks: number): string {
  return clicks <= 1 ? `${String(clicks)} clic` : `${clicks.toLocaleString('fr-FR')} clics`;
}

/** « 14 h », in the reader's time. */
export function hourText(hour: Date, timeZone?: string): string {
  const value = new Intl.DateTimeFormat('fr-FR', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(
    hour,
  );
  return `${String(Number(value.replace(/\D/gu, '')))} h`;
}
