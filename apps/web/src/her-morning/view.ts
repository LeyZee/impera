import type { CreatorMorning, SaleType } from '@impera/contracts';

import { deOf } from '@/lib/utils';
import { clockAt } from '@/scheduling/time';
import { SALES_ZONE } from '@/screens/sales/earnings-view';
import { amountOf } from '@/screens/sales/view';

/* What « Ton matin » says, worded from the server's figures: good news or nothing, never less than usual, never zero. */

const at = (day: string): Date => new Date(`${day}T12:00:00Z`);
const utc = (options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat =>
  new Intl.DateTimeFormat('fr-FR', { ...options, timeZone: 'UTC' });
const LONG_DAY = utc({ weekday: 'long', day: 'numeric', month: 'long' });
const WEEKDAY = utc({ weekday: 'long' });
const MONTH = utc({ month: 'long' });

/** « mardi 22 décembre », a column's own day. */
export const dayText = (day: string): string => LONG_DAY.format(at(day)).replace(/ 1 /u, ' 1er ');

const SHORT_MONTH = utc({ month: 'short' });
/** « mardi 22 déc » and « embre »: what a narrow phone keeps of the day, a full stop in place of the rest. */
export function dayParts(day: string): { readonly kept: string; readonly rest: string } {
  const text = dayText(day);
  const cut = MONTH.format(at(day)).length - SHORT_MONTH.format(at(day)).replace('.', '').length;
  return cut === 0 ? { kept: text, rest: '' } : { kept: text.slice(0, -cut), rest: text.slice(-cut) };
}

const monthBefore = (day: string): string => {
  const first = at(`${day.slice(0, 7)}-01`);
  first.setUTCDate(0);
  return MONTH.format(first);
};

/** To the euro: a comparison is read at a glance; her own amounts stay exact. */
const roundly = (minor: number): number => Math.round(minor / 100) * 100;

export interface Beside {
  /** Said first, in green: « 16 € de plus ». */
  readonly gain: string | null;
  readonly text: string;
}

/**
 * The one line under her amount: a record, a month passed, what it is above an ordinary day of that name; otherwise the
 * seven days before, for scale. Below usual is never said (Charles, 24/12). Null when none of it can be.
 */
export function besideText(morning: CreatorMorning): Beside | null {
  const { day, creatorMinor, currency } = morning;
  if (!morning.complete) return lateText(morning);
  if (morning.passedLastMonth) return { gain: null, text: `Tu as dépassé ${monthBefore(day)}` };
  if (morning.bestOfMonth) return { gain: null, text: `Ta meilleure journée ${deOf(MONTH.format(at(day)))}` };
  const gap = morning.usualMinor === null ? 0 : roundly(creatorMinor) - roundly(morning.usualMinor);
  if (gap > 0)
    return {
      gain: `${amountOf(gap, currency)} de plus`,
      text: `qu’un ${WEEKDAY.format(at(day))} moyen`,
    };
  const week = morning.days.slice(0, -1).reduce((sum, one) => sum + one.creatorMinor, 0);
  return week > 0 ? { gain: null, text: `${amountOf(roundly(week), currency)} les 7 jours d’avant` } : null;
}

const lateText = ({ lastReadAt }: CreatorMorning): Beside => ({
  gain: null,
  text:
    lastReadAt === null
      ? 'Tes ventes arrivent.'
      : `Ventes lues jusqu’à ${clockAt(lastReadAt, SALES_ZONE)}. La suite arrive.`,
});

type Sort = 'media' | 'tip' | 'subscriber' | 'renewal' | 'other';
const SORT: Readonly<Record<SaleType, Sort>> = {
  ppv: 'media',
  mass_dm: 'media',
  paid_message: 'media',
  tip: 'tip',
  subscription: 'subscriber',
  renewal: 'renewal',
  payment_link: 'other',
  boudoir: 'other',
  other: 'other',
};
const SORT_WORDS: Readonly<Record<Sort, readonly [string, string]>> = {
  media: ['média', 'médias'],
  tip: ['pourboire', 'pourboires'],
  subscriber: ['nouvel abonné', 'nouveaux abonnés'],
  renewal: ['réabonnement', 'réabonnements'],
  other: ['autre vente', 'autres ventes'],
};

/** « 2 médias et 1 pourboire »; null without a sale. */
export function soldText(sold: CreatorMorning['sold']): string | null {
  const counts = new Map<Sort, number>();
  for (const { saleType, count } of sold)
    counts.set(SORT[saleType], (counts.get(SORT[saleType]) ?? 0) + count);
  const said = [...counts].map(
    ([sort, count]) => `${String(count)}\u00a0${SORT_WORDS[sort][count > 1 ? 1 : 0]}`,
  );
  const last = said.at(-1);
  if (last === undefined) return null;
  return said.length === 1 ? last : `${said.slice(0, -1).join(', ')} et ${last}`;
}

/** « Cette nuit, déjà 12 € pour toi »; past noon the night is over, the day has sold. Null without a sale since. */
export function sinceText(morning: CreatorMorning, hour: number): string | null {
  if (morning.sinceMidnightMinor <= 0) return null;
  const amount = amountOf(morning.sinceMidnightMinor, morning.currency);
  return `${hour < 12 ? 'Cette nuit' : 'Aujourd’hui'}, déjà ${amount} pour toi`;
}
