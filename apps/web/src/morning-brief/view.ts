import type {
  ConversationId,
  CreatorId,
  FanWaitingPage,
  MorningBrief,
  MorningBriefCreator,
} from '@impera/contracts';

import { waitedOf } from '@/inbox/model';
import { deOf } from '@/lib/utils';
import { wholeEuros } from '@/screens/dashboard/agency/Objectives';
import { shiftDay } from '@/screens/dashboard/agency/period';
import { frNumber } from '@/screens/dashboard/agency/view';
import { unansweredOf } from '@/screens/fans/api';

/* What « Ton point du matin » says (ADR 0202), worded from the server's figures and the fans who wait right now. */

const at = (day: string): Date => new Date(`${day}T12:00:00Z`);
const utc = (options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat =>
  new Intl.DateTimeFormat('fr-FR', { ...options, timeZone: 'UTC' });
const LONG_DAY = utc({ weekday: 'long', day: 'numeric', month: 'long' });
const WEEKDAY = utc({ weekday: 'long' });
const MONTH = utc({ month: 'long' });
const DAY_MONTH = utc({ day: 'numeric', month: 'long' });

const plural = (n: number, one: string, many: string): string => `${frNumber(n)}\u00a0${n > 1 ? many : one}`;
export const salesText = (n: number): string => (n === 0 ? 'Aucune vente' : plural(n, 'vente', 'ventes'));

/** « Hier, dimanche 20 décembre ». */
export const yesterdayText = (day: string): string =>
  `Hier, ${LONG_DAY.format(at(day)).replace(/ 1 /u, ' 1er ')}`;

/** « dimanche 20 décembre », a column's own day. */
export const dayText = (day: string): string => LONG_DAY.format(at(day)).replace(/ 1 /u, ' 1er ');

/** « 15 € de moins qu'un dimanche moyen »; null when nothing compares. */
export function againstUsual(brief: Pick<MorningBrief, 'day' | 'totalMinor' | 'usual'>): string | null {
  if (brief.usual === null) return null;
  const weekday = WEEKDAY.format(at(brief.day));
  const usual = brief.usual.weeks === 1 ? `${weekday} dernier` : `un ${weekday} moyen`;
  const gap = Math.round(brief.totalMinor / 100) - Math.round(brief.usual.averageMinor / 100);
  if (gap === 0) return `Autant que ${usual}`.replace('que un', 'qu’un');
  const than = brief.usual.weeks === 1 ? `que ${usual}` : `qu’${usual}`;
  return `${wholeEuros(Math.abs(gap) * 100)} de ${gap > 0 ? 'plus' : 'moins'} ${than}`;
}

/** « Il faut 80 € par jour pour l'objectif de décembre », to the euro above so that the days add up to it. */
export function paceText(pace: MorningBrief['pace']): string | null {
  if (pace === null) return null;
  if (pace.perDayMinor === 0) return 'Objectif atteint';
  const perDay = wholeEuros(Math.ceil(pace.perDayMinor / 100) * 100);
  return `Il faut ${perDay} par jour pour l’objectif ${deOf(MONTH.format(at(pace.month)))}`;
}

/** « 21 h 40 », « hier, 21 h 40 », « 18 décembre, 21 h 40 »: when the sales were last read, in their own zone. */
function readMoment(
  iso: string,
  brief: Pick<MorningBrief, 'day' | 'timeZone'>,
): { readonly day: string; readonly time: string } {
  const moment = new Date(iso);
  const { timeZone } = brief;
  const day = moment.toLocaleDateString('fr-CA', { timeZone });
  const time = moment
    .toLocaleTimeString('fr-FR', { timeZone, hour: 'numeric', minute: '2-digit' })
    .replace(':', '\u00a0h\u00a0');
  return { day, time };
}

/** What the reading of the sales leaves out; null once yesterday is whole and the key still reads. */
export function readingText(brief: Pick<MorningBrief, 'day' | 'timeZone' | 'reading'>): string | null {
  const { complete, stopped, lastReadAt } = brief.reading;
  if (complete && !stopped) return null;
  if (lastReadAt === null)
    return stopped ? 'Les ventes ne remontent plus.' : 'Les ventes n’ont pas encore été lues.';
  const { day, time } = readMoment(lastReadAt, brief);
  const today = shiftDay(brief.day, 1);
  if (stopped) {
    const since =
      day === today
        ? `aujourd’hui, ${time}`
        : day === brief.day
          ? `hier, ${time}`
          : `le ${DAY_MONTH.format(at(day))}, ${time}`;
    return `Les ventes ne remontent plus depuis ${since}.`;
  }
  const until = day === brief.day ? `jusqu’à ${time}` : `jusqu’au ${DAY_MONTH.format(at(day))}, ${time}`;
  return `Ventes lues ${until}. La lecture suivante complète le total.`;
}

/** The fans of one creator who wait now, and the one who waits longest; null while they are not read. */
export interface Waits {
  readonly count: number;
  /** « 28 h »; null when his line is not among those read. */
  readonly longest: string | null;
  /** His conversation, for the line and the button to open on. */
  readonly conversationId: ConversationId | null;
}
export function waitsOf(page: FanWaitingPage | undefined, creatorId: CreatorId, now: Date): Waits | null {
  if (page === undefined) return null;
  const count = unansweredOf(page, creatorId);
  let oldest: { readonly at: number; readonly conversationId: ConversationId | null } | null = null;
  for (const item of page.items) {
    if (item.creatorId !== creatorId || !item.unanswered || item.waitingSince === null) continue;
    const since = Date.parse(item.waitingSince);
    if (oldest === null || since < oldest.at) oldest = { at: since, conversationId: item.conversationId };
  }
  return {
    count,
    longest:
      oldest === null || count === 0
        ? null
        : waitedOf(Math.max(1, Math.floor((now.getTime() - oldest.at) / 60_000))),
    conversationId: count === 0 ? null : (oldest?.conversationId ?? null),
  };
}

/** « 10 fans attendent », « aucun fan n'attend ». */
export const waitingText = (count: number): string =>
  count === 0
    ? 'aucun fan n’attend'
    : count === 1
      ? '1\u00a0fan attend'
      : `${frNumber(count)}\u00a0fans attendent`;

/** The first word of her name: what a button and a sentence have room for. */
export const firstNameOf = (name: string): string => name.trim().split(/\s+/u)[0] ?? name;

/** The one gesture put forward this morning; null when nothing waits, « C'est vu » then stands alone. */
export type Gesture =
  | { readonly kind: 'key'; readonly label: string }
  | {
      readonly kind: 'fans';
      readonly label: string;
      /** Whether it reaches every waiting fan; false when it names one creator while others wait elsewhere. */
      readonly all: boolean;
      /** Her oldest waiting fan; null opens the list of all. */
      readonly fan: { readonly creatorId: CreatorId; readonly conversationId: ConversationId } | null;
    };

export function gestureOf(
  brief: Pick<MorningBrief, 'reading' | 'creators'>,
  page: FanWaitingPage | undefined,
  now: Date,
): Gesture | null {
  if (brief.reading.stopped) return { kind: 'key', label: 'Remettre la clé' };
  const total = page?.counts.unanswered ?? 0;
  if (total === 0) return null;
  const waiting = brief.creators
    .map((creator) => ({ creator, waits: waitsOf(page, creator.creatorId, now) }))
    .filter(({ waits }) => (waits?.count ?? 0) > 0);
  const hers =
    waiting.find(({ creator }) => creator.silent) ?? waiting.find(({ waits }) => waits?.count === total);
  const id = hers?.waits?.conversationId ?? null;
  const fan =
    hers === undefined || id === null ? null : { creatorId: hers.creator.creatorId, conversationId: id };
  // With one creator, her name says nothing: the count does.
  const label =
    hers === undefined || brief.creators.length < 2
      ? `Répondre à ${plural(total, 'fan', 'fans')}`
      : `Répondre aux fans ${deOf(firstNameOf(hers.creator.name))}`;
  return { kind: 'fans', label, all: hers === undefined || hers.waits?.count === total, fan };
}

/** The most lines before the others fold in one; a creator without a sale is never folded. */
const LINES = 3;

/** The lines shown, and the others in one; a single one left is shown, it would take the same room. */
export function linesOf(creators: readonly MorningBriefCreator[]): {
  readonly shown: readonly MorningBriefCreator[];
  readonly rest: { readonly names: string; readonly revenueMinor: number } | null;
} {
  const kept = Math.max(LINES, creators.filter((one) => one.silent).length);
  if (creators.length <= kept + 1) return { shown: creators, rest: null };
  const folded = creators.slice(kept);
  const names = folded.map((one) => firstNameOf(one.name));
  const listed = names.length <= 3 ? names : [...names.slice(0, 2), String(names.length - 2)];
  const last = listed.at(-1) ?? '';
  return {
    shown: creators.slice(0, kept),
    rest: {
      names: `${listed.slice(0, -1).join(', ')} et ${names.length <= 3 ? last : `${last}\u00a0autres`}`,
      revenueMinor: folded.reduce((sum, one) => sum + one.revenueMinor, 0),
    },
  };
}

/** What Lyah did since midnight, after her name: « a répondu à 14 fans de Lina et fait 2 ventes. »; null when nothing. */
export function agentSince(brief: Pick<MorningBrief, 'since' | 'creators'>): string | null {
  if (brief.since === null) return null;
  const { conversations, sales, creatorIds } = brief.since.agent;
  const sold = sales === 0 ? null : plural(sales, 'vente', 'ventes');
  if (conversations === 0) return sold === null ? null : `a fait ${sold}.`;
  const only =
    creatorIds.length === 1 ? brief.creators.find((one) => one.creatorId === creatorIds[0]) : undefined;
  const whose =
    brief.creators.length < 2
      ? ''
      : only !== undefined
        ? ` ${deOf(firstNameOf(only.name))}`
        : creatorIds.length > 1
          ? ` de ${String(creatorIds.length)}\u00a0créatrices`
          : '';
  const answered = `a répondu à ${plural(conversations, 'fan', 'fans')}${whose}`;
  return sold === null ? `${answered}.` : `${answered} et fait ${sold}.`;
}
