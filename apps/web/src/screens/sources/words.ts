import type { FanBoostKind, LinkPlacement, TrackingLinkPlacement } from '@impera/contracts';

import { euros, exactEuros, frNumber } from '@/screens/dashboard/agency/view';

/** The words, the colours and the figures of Diffusion › Sources, the same on every part of it. Pure. */

/** The networks a visitor comes from, finer than the sources the money is compared by. */
export type Net = 'instagram' | 'x' | 'threads' | 'tiktok' | 'telegram' | 'reddit' | 'other';

export const SOURCE_NAME: Readonly<Record<TrackingLinkPlacement, string>> = {
  instagram: 'Instagram',
  x: 'X',
  telegram: 'Telegram',
  tiktok: 'TikTok',
  reddit: 'Reddit',
  other: 'Autre réseau',
};

export const NET_OF: Readonly<Record<LinkPlacement, Net>> = {
  bio: 'instagram',
  story_highlight: 'instagram',
  story_daily: 'instagram',
  x: 'x',
  threads: 'threads',
  tiktok: 'tiktok',
  telegram_channel: 'telegram',
  other_network: 'other',
};

/** A place beside its network's mark; whole where it stands alone. */
export const PLACE_SHORT: Readonly<Record<LinkPlacement, string>> = {
  bio: 'Bio',
  story_highlight: 'À la une',
  story_daily: 'Stories',
  x: 'X',
  threads: 'Threads',
  tiktok: 'TikTok',
  telegram_channel: 'Telegram',
  other_network: 'Autre',
};
export const PLACE_NAME: Readonly<Record<LinkPlacement, string>> = {
  bio: 'Instagram, bio',
  story_highlight: 'Instagram, à la une',
  story_daily: 'Instagram, stories',
  x: 'X',
  threads: 'Threads',
  tiktok: 'TikTok',
  telegram_channel: 'Canal Telegram',
  other_network: 'Autre réseau',
};

/** A place inside a sentence. */
export const PLACE_SAID: Readonly<Record<LinkPlacement, string>> = {
  bio: 'la bio Instagram',
  story_highlight: 'les stories à la une',
  story_daily: 'les stories Instagram',
  x: 'X',
  threads: 'Threads',
  tiktok: 'TikTok',
  telegram_channel: 'le canal Telegram',
  other_network: 'l’autre réseau',
};

/** One colour per network on the whole screen; the grey says « neither one nor the other », hatched when unknown. */
export const NET_COLOUR: Readonly<Record<Net, string>> = {
  instagram: 'var(--nv-series-1)',
  telegram: 'var(--nv-series-2)',
  tiktok: 'var(--nv-series-3)',
  x: 'var(--nv-series-4)',
  threads: 'var(--nv-ink-muted)',
  reddit: 'var(--nv-ink-muted)',
  other: 'var(--nv-ink-muted)',
};
export const UNLINKED_COLOUR = 'var(--nv-ink-faint)';

export const BOOST_NAME: Readonly<Record<FanBoostKind, string>> = {
  feed: 'Feed',
  discover: 'Discover',
  stories: 'Stories',
};

/** « 1 fan », « 1 012 fans ». */
export const counted = (count: number, one: string, many = `${one}s`): string =>
  `${frNumber(count)}\u00a0${Math.abs(count) < 2 ? one : many}`;

/** « 593 € »: an amount to compare at a glance, its cents in the tip. */
export const wholeEuros = (cents: number): string => euros(Math.round(cents / 100) * 100);
/** « 13 € », « 12,50 € »: no cents where there are none. */
export const plainEuros = (cents: number): string =>
  cents % 100 === 0 ? wholeEuros(cents) : exactEuros(cents);
export { exactEuros, frNumber };

/**
 * « 1 sur 10 », « 9 sur 10 », « presque tous »: a part in words anyone pictures; null when there is nothing to divide,
 * or when more came out than went in (two readings that do not cover the same days).
 */
export function ratioWords(part: number, whole: number): string | null {
  if (whole <= 0 || part > whole) return null;
  const share = part / whole;
  if (part === 0) return 'aucun';
  if (share >= 0.95) return 'presque tous';
  if (share >= 0.475 && share <= 0.525) return '1 sur 2';
  if (share > 0.35) return `${String(Math.round(share * 10))} sur 10`;
  return `1 sur ${frNumber(Math.round(1 / share))}`;
}

const capital = (words: string): string => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;

/** « 1 sur 10 clique », « Presque tous cliquent ». */
export function ratioSentence(part: number, whole: number, one: string, many: string): string | null {
  const words = ratioWords(part, whole);
  if (words === null) return null;
  if (words === 'aucun') return `Aucun ne ${one}`;
  const several = words === 'presque tous' || !words.startsWith('1 ');
  return `${capital(words)} ${several ? many : one}`;
}

/** « X, Threads et le canal ». */
export function listed(words: readonly string[]): string {
  const last = words.at(-1);
  if (last === undefined) return '';
  return words.length === 1 ? last : `${words.slice(0, -1).join(', ')} et ${last}`;
}

const LONG_DAY = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const PLAIN_DAY = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long' });
const at = (day: string): Date => new Date(`${day}T12:00:00Z`);
const firsts = (words: string): string => words.replace(/\b1 (?=\p{L})/u, '1er ').replace(/ /gu, '\u00a0');

/** « Samedi 26 décembre ». */
export const longDay = (day: string): string => capital(firsts(LONG_DAY.format(at(day))));
/** « 26 décembre ». */
export const plainDay = (day: string): string => firsts(PLAIN_DAY.format(at(day)));

/** « il y a 12 min », « il y a 3 h », « il y a 2 jours ». */
export function agoWords(iso: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return `il y a ${String(minutes)}\u00a0min`;
  if (minutes < 24 * 60) return `il y a ${String(Math.floor(minutes / 60))}\u00a0h`;
  return `il y a ${counted(Math.floor(minutes / 1440), 'jour')}`;
}
