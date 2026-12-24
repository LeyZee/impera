import {
  calendarDayAt,
  CUSTOM_DETAIL_MAX,
  quoteCustomOrder,
  ticketFormat,
  type CustomDetails,
  type CustomPriceGrid,
  type CustomQuote,
  type TicketContent,
  type TicketDay,
  type TicketQuote,
  type TicketTone,
  type TicketWhen,
} from '@impera/contracts';

import type { CamInterval } from './cam';

/** « Pour lui seul » (ADR 0208), pure: where a cam fits, what her grid says of it, what the order keeps in short. */

const STEP_MS = 30 * 60_000;
const MINUTE_MS = 60_000;

/** When a cam of `minutes` may start in what is free of hers, every half hour from the start of each part. */
export function startsIn(parts: readonly CamInterval[], minutes: number): TicketDay[] {
  return parts.flatMap(({ startsAt, endsAt }) => {
    const starts: string[] = [];
    for (let at = startsAt.getTime(); at + minutes * MINUTE_MS <= endsAt.getTime(); at += STEP_MS)
      starts.push(new Date(at).toISOString());
    return starts.length === 0 ? [] : [{ from: startsAt.toISOString(), to: endsAt.toISOString(), starts }];
  });
}

/** The starts left once her days away are out: a cam that starts or ends on one waits for another day. */
export async function hereOnly(
  days: readonly TicketDay[],
  minutes: number,
  timeZone: string,
  away: (at: Date) => Promise<boolean>,
): Promise<TicketDay[]> {
  const known = new Map<string, boolean>();
  const awayOn = async (at: Date): Promise<boolean> => {
    const day = calendarDayAt(at, timeZone);
    const read = known.get(day) ?? (await away(at));
    known.set(day, read);
    return read;
  };
  const kept: TicketDay[] = [];
  for (const day of days) {
    const starts: string[] = [];
    for (const start of day.starts) {
      const at = new Date(start);
      const last = new Date(at.getTime() + minutes * MINUTE_MS - 1);
      if (!(await awayOn(at)) && !(await awayOn(last))) starts.push(start);
    }
    if (starts.length > 0) kept.push({ ...day, starts });
  }
  return kept;
}

export interface TicketAsk {
  readonly kind: TicketContent['kind'];
  readonly tone: TicketTone;
  readonly minutes?: number | undefined;
  readonly count?: number | undefined;
}

export const askOf = (content: TicketContent): TicketAsk =>
  content.kind === 'photo'
    ? { kind: 'photo', tone: content.tone, count: content.count }
    : { kind: content.kind, tone: content.tone, minutes: content.minutes };

/** Her grid's word on it, several photos at the price of each. Null while she has no grid. */
export function gridQuote(grid: CustomPriceGrid | null, ask: TicketAsk): CustomQuote | null {
  if (grid === null) return null;
  const quote = quoteCustomOrder(grid, {
    format: ticketFormat({ kind: ask.kind, tone: ask.tone }),
    supplements: [],
    ...(ask.minutes === undefined ? {} : { minutes: ask.minutes }),
  });
  const count = ask.kind === 'photo' ? (ask.count ?? 1) : 1;
  return quote.kind === 'price' && count > 1
    ? {
        ...quote,
        totalMinor: quote.totalMinor * count,
        lines: quote.lines.map((line) => ({ ...line, amountMinor: line.amountMinor * count })),
      }
    : quote;
}

export const shownQuote = (quote: CustomQuote | null): TicketQuote => ({
  declined: quote?.kind === 'declined',
  quoteMinor: quote?.kind === 'price' ? quote.totalMinor : null,
});

const WHENS: Readonly<Record<TicketWhen, string>> = {
  tomorrow: 'Demain',
  week: 'Cette semaine',
  no_rush: 'Il n’est pas pressé',
};

const short = (text: string): string =>
  text.length <= CUSTOM_DETAIL_MAX ? text : `${text.slice(0, CUSTOM_DETAIL_MAX - 1).trimEnd()}…`;
const some = (text: string | null | undefined): string | undefined =>
  text === null || text === undefined ? undefined : short(text);

/** The same ticket in the short boxes every reader of an order already knows (ADR 0159 § A.2). */
export function detailsOf(content: TicketContent, availability: string | null): CustomDetails {
  const boxes: Record<string, string | undefined> =
    content.kind === 'photo'
      ? {
          what: some(content.pose) ?? 'Pose libre',
          pose: some(content.pose),
          photo_count: String(content.count),
          outfit: some(content.outfit),
          when: WHENS[content.when],
        }
      : content.kind === 'video'
        ? {
            what: short(content.story),
            duration: `${String(content.minutes)} min`,
            outfit: some(content.outfit),
            words: some(content.words),
            when: WHENS[content.when],
          }
        : {
            what: short(content.story),
            duration: `${String(content.minutes)} min`,
            outfit: some(content.outfit),
            ...(availability === null ? {} : { availability }),
          };
  return Object.fromEntries(Object.entries(boxes).filter(([, value]) => value !== undefined));
}

/** The minutes an order keeps: a photo has none. */
export const minutesOf = (content: TicketContent): number | null =>
  content.kind === 'photo' ? null : content.minutes;

/** « jeudi 24 décembre, 21:30 », on her clock: the hour he chose, for whoever reads the order in short. */
export const hourWords = (at: Date, timeZone: string): string =>
  `${at.toLocaleDateString('fr-FR', { timeZone, weekday: 'long', day: 'numeric', month: 'long' })}, ${at.toLocaleTimeString('fr-FR', { timeZone, hour: '2-digit', minute: '2-digit' })}`;
