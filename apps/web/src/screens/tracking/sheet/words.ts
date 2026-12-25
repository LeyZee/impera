import {
  DAY_PART_STARTS,
  FAN_TIER_WORDS,
  type DayPart,
  type FanPurchaseLine,
  type FanSales,
  type FanStanding,
  type SaleType,
} from '@impera/contracts';

import { euros } from '../flags-model';

import { dayOf, monthDay } from '@/scheduling/time';
import { shortWhen } from '@/screens/fans/model';
import { SALE_TYPE_WORDS } from '@/screens/sales/earnings-view';

/* His sheet in words. Pure functions: the server counts and decides what is a habit, the screen only says it. */

/** « 12 €, 26 € »: whole euros, for an average nobody counts in cents. */
const wholeEuros = (minor: number): string => euros(Math.round(minor / 100) * 100);

/** « 11 déc. », on the reader's clock. */
export const onDay = (at: string, timeZone?: string): string =>
  monthDay(dayOf(at, timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone));

/** « dépensés, très bon payeur »; before any purchase, « Nouveau » or nothing. */
export function standingWords(standing: FanStanding): string | null {
  const tier = standing.tier === null ? null : FAN_TIER_WORDS[standing.tier];
  if (standing.spentMinor === 0) return tier;
  return tier === null ? 'dépensés' : `dépensés, ${tier.toLocaleLowerCase('fr')}`;
}

/** « Passé sur Reveal il y a 3 j »: his last visit there, whether or not he read her. */
export function lastVisitWords(at: string, now: Date): string {
  const when = shortWhen(at, now);
  // Past a week it is a date: « Passé sur Reveal le 16 nov. ».
  return `Passé sur Reveal ${/^\d/u.test(when) ? `le ${when}` : when}`;
}

/** « 7 achetés sur 9 proposés, depuis qu’Impera lit ses messages »; `null` when nothing was offered to him. */
export function offersWords({ offered, bought }: FanSales['offers']): string | null {
  if (offered === 0) return null;
  const s = (count: number): string => (count > 1 ? 's' : '');
  return `${String(bought)} acheté${s(bought)} sur ${String(offered)} proposé${s(offered)}, depuis qu’Impera lit ses messages`;
}

/**
 * What he bought, by its nature: a media unlocked in his conversation and one unlocked from a Mass DM are told apart
 * here, since only the first one answers to him.
 */
export const purchaseWords = (type: SaleType): string =>
  type === 'ppv' ? 'Média privé' : type === 'mass_dm' ? 'Mass DM' : SALE_TYPE_WORDS[type];

/** « 11 déc., média privé, 20 € »: a name of its own keeps its capitals. */
export function purchaseLine(line: FanPurchaseLine, timeZone?: string): string {
  const what = purchaseWords(line.type);
  const said = line.type === 'mass_dm' ? what : what.charAt(0).toLocaleLowerCase('fr') + what.slice(1);
  return `${onDay(line.at, timeZone)}, ${said}, ${euros(line.amountMinor)}`;
}

/** « De 12 à 45 €, 26 € en moyenne »; one price only, « 12 € à chaque fois ». */
export function pricesWords({ min, max, average }: NonNullable<FanSales['prices']>): string {
  if (min === max) return `${euros(min)} à chaque fois`;
  return `De ${euros(min).replace(/\u00a0€$/u, '')} à ${euros(max)}, ${wholeEuros(average)} en moyenne`;
}

const PREFERS_WORDS = { image: 'des photos', video: 'des vidéos', audio: 'des vocaux' } as const;
const MISSED_WORDS = { image: 'Photo', video: 'Vidéo', audio: 'Vocal' } as const;

/** « des vidéos, 6 sur 7 ». */
export const prefersWords = ({ media, bought, of }: NonNullable<FanSales['prefers']>): string =>
  `${PREFERS_WORDS[media]}, ${String(bought)} sur ${String(of)}`;

/** « Photo à 20 €, le 11 déc. ». */
export const missedWords = (missed: NonNullable<FanSales['missed']>, timeZone?: string): string =>
  `${missed.media === null ? 'Média' : MISSED_WORDS[missed.media]} à ${euros(missed.amountMinor)}, le ${onDay(missed.at, timeZone)}`;

/** « la nuit, après 23 h ». */
export const usualTimeWords = (part: DayPart): string =>
  ({
    morning: 'le matin',
    afternoon: 'l’après-midi',
    evening: 'le soir',
    night: `la nuit, après ${String(DAY_PART_STARTS.night)}\u00a0h`,
  })[part];
