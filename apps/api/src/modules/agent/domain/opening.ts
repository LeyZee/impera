import {
  OPENING_DODGES_MAX,
  OPENING_NOTCHES,
  desireBandOf,
  type FanAvailabilityRecord,
  type FlirtLever,
  type OpeningNotch,
} from '@impera/contracts';

import { NO_SALE_RISKS } from './policy';

/**
 * The switch she makes herself (méthode, glossary « Switch »): when he does not go there by himself once her delay in
 * the CRM is past, she glides from the ordinary conversation to the intimate by flirting, never announced, one notch at
 * a time, each notch waiting for his answer. He follows: the next notch. He dodges or cools: back to her ordinary tone,
 * no other try that day. Code holds the notch, the lever, the day and his lights; the words are hers (CLAUDE.md rule
 * 3). Whether she may open at all stays `sexualizationDecision`'s (age, delay, nothing explicit, a purchase pause); his
 * desire score is no condition of it (Charles 25/12/2026): her hint is what warms a shy fan.
 */

export type OpeningRecord = NonNullable<FanAvailabilityRecord['opening']>;

/**
 * His lights before and during her switch. `red`: nothing sexual (at work, someone near, sad or angry, a risk, money
 * trouble). `orange`: he is short, elsewhere, tired or leaving; she stays light and tries another day. `green`: she may
 * go a notch up.
 */
export type OpeningLight = 'green' | 'orange' | 'red';

const RED_SIGNALS: readonly string[] = ['busy_now', 'someone_nearby', 'discomfort'];
const ORANGE_SIGNALS: readonly string[] = [
  'cold_reply',
  'changes_subject',
  'slows_down',
  'tired',
  'leaving_soon',
  'says_goodnight',
];
const RED_SENTIMENTS: readonly string[] = ['negative', 'frustrated'];
const RED_INTENTS: readonly string[] = ['distress', 'complaint'];

/** His lights on his last message, from the brain's reading only. */
export function openingLightOf(brief: {
  readonly intent: string;
  readonly sentiment: string;
  readonly risks: readonly string[];
  readonly desireSignals?: readonly string[] | undefined;
}): OpeningLight {
  const signals = brief.desireSignals ?? [];
  if (
    brief.risks.some((risk) => NO_SALE_RISKS.includes(risk)) ||
    RED_SENTIMENTS.includes(brief.sentiment) ||
    RED_INTENTS.includes(brief.intent) ||
    signals.some((signal) => RED_SIGNALS.includes(signal))
  )
    return 'red';
  return signals.some((signal) => ORANGE_SIGNALS.includes(signal)) ? 'orange' : 'green';
}

const DAY_MS = 86_400_000;

/** Whole days from one of her days to another (`YYYY-MM-DD`). */
const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** Her day on her clock (`YYYY-MM-DD`): one try a day is counted on it. */
export function openingDayOf(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

const WARM_SIGNALS: readonly string[] = [
  'steers_to_intimate',
  'body_compliment',
  'asks_about_her_body',
  'states_desire',
  'hot_media_reaction',
  'roleplay',
];
const WARM_INTENTS: readonly string[] = ['flirt', 'sexting'];

/**
 * He answered her notch warmly: he plays along (flirt, arousal, a hot signal), a suggestive emoji, or he picks it up and
 * asks her back. A bare « ok » or « lol » is none of these: green, yet no reason to go a notch up (relecture Sécurité de
 * #1139).
 */
export function warmAnswerOf(
  brief: {
    readonly intent: string;
    readonly sentiment: string;
    readonly desireSignals?: readonly string[] | undefined;
  },
  measured: { readonly suggestiveEmojis: number; readonly asksBack?: boolean } | undefined,
): boolean {
  return (
    WARM_INTENTS.includes(brief.intent) ||
    brief.sentiment === 'aroused' ||
    (brief.desireSignals ?? []).some((signal) => WARM_SIGNALS.includes(signal)) ||
    (measured?.suggestiveEmojis ?? 0) > 0 ||
    measured?.asksBack === true
  );
}

export interface OpeningReply {
  /** The record after his message: a dodge or his following stamped, the day's try closed. */
  readonly kept: OpeningRecord | null;
  /**
   * He dodged her switch today: she does not open the intimate again today. Not when he followed her into it: then the
   * intimate is open, and nothing holds her back.
   */
  readonly triedToday: boolean;
  /** Her switch of the day is over, dodged or followed: no new notch of hers today. */
  readonly done: boolean;
  /** Her switch goes on: the notch she wrote last. `null`: none going. */
  readonly going: OpeningNotch | null;
  /** He answered that notch warmly: the next one may come. Otherwise she stays where she is on this message. */
  readonly climbs: boolean;
}

/**
 * His message read against her switch of the day: he followed her into it (he sexualizes himself), went on with her
 * (green, warm or not), or dodged (anything else). A switch of another day is over.
 */
export function openingReplyOf(facts: {
  readonly previous: OpeningRecord | null;
  readonly now: Date;
  readonly timeZone: string;
  readonly light: OpeningLight;
  /** His message sexualizes, in his own words (`sexualizes`). */
  readonly heSexualizes: boolean;
  /** He answered warmly (`warmAnswerOf`). */
  readonly warm: boolean;
  /** Her pause after his dodges in a row (`SexualizationLimits.switchPause`); absent, a try every day. */
  readonly pause?: { readonly afterDodges: number; readonly days: number } | undefined;
}): OpeningReply {
  const { previous, now, pause } = facts;
  const over = { going: null, climbs: false, done: true } as const;
  const today = openingDayOf(now, facts.timeZone);
  const fresh = { triedToday: false, done: false, going: null, climbs: false } as const;
  if (previous === null) return { kept: null, ...fresh };
  if (previous.day !== today) {
    // He goes there himself: his dodges in a row are over, whatever her pause.
    if (facts.heSexualizes && (previous.dodges ?? 0) > 0)
      return { kept: { ...previous, dodges: 0 }, ...fresh };
    // His last dodges in a row reached her count: she lets it rest so many days, the cursor closed as on a dodge.
    const resting =
      previous.dodgedAt !== null &&
      pause !== undefined &&
      (previous.dodges ?? 1) >= pause.afterDodges &&
      daysBetween(previous.day, today) <= pause.days;
    return resting ? { kept: previous, triedToday: true, ...over } : { kept: previous, ...fresh };
  }
  if (previous.dodgedAt !== null) return { kept: previous, triedToday: true, ...over };
  if (previous.followedAt !== null) return { kept: previous, triedToday: false, ...over };
  if (facts.heSexualizes)
    return { kept: { ...previous, followedAt: now, dodges: 0 }, triedToday: false, ...over };
  if (facts.light !== 'green')
    return {
      kept: { ...previous, dodgedAt: now, dodges: Math.min((previous.dodges ?? 0) + 1, OPENING_DODGES_MAX) },
      triedToday: true,
      ...over,
    };
  return { kept: previous, triedToday: false, done: false, going: previous.notch, climbs: facts.warm };
}

/** The levers that fit each notch: a light hint first, then an avowal, then a scene he builds with her. */
const LEVERS_OF: Readonly<Record<OpeningNotch, readonly FlirtLever[]>> = {
  allusion: [
    'moment',
    'innuendo',
    'tease',
    'guess',
    'callback',
    'reading',
    'challenge',
    'game',
    'seed',
    'compliment_back',
  ],
  avowal: ['troubled_avowal', 'callback', 'reading'],
  scene: ['hypothesis', 'guess', 'game'],
};

/**
 * The lever of this notch: one never used with him first, in the notch's order; when all were, the one used longest
 * ago. Turning his compliment back needs a compliment of his.
 */
export function leverFor(
  notch: OpeningNotch,
  used: readonly FlirtLever[],
  complimented: boolean,
): FlirtLever | null {
  const fitting = LEVERS_OF[notch].filter((lever) => lever !== 'compliment_back' || complimented);
  const fresh = fitting.find((lever) => !used.includes(lever));
  if (fresh !== undefined) return fresh;
  return used.find((lever) => fitting.includes(lever)) ?? null;
}

/** Used last, at the end: the order the next pick reads. */
const withUsed = (used: readonly FlirtLever[], lever: FlirtLever | null): FlirtLever[] =>
  lever === null ? [...used] : [...used.filter((one) => one !== lever), lever];

/**
 * Whether her first hint fits this message. No score is asked of him; it only must not come out of nowhere: on a calm
 * fan's first « coucou » of the day she answers first, and once he had his hot moment today a calm fan is left in
 * peace. He plays warmly, or his desire is up: it fits.
 */
export function hintFits(facts: {
  readonly desire: number;
  /** He answers warmly (`warmAnswerOf`). */
  readonly warm: boolean;
  /** She wrote to him already on her day. */
  readonly talkedToday: boolean;
  /** He went to the intimate himself today (`FanAvailabilityRecord.intimateDay`). */
  readonly intimateToday: boolean;
}): boolean {
  if (desireBandOf(facts.desire) !== 'neutral') return true;
  return !facts.intimateToday && (facts.warm || facts.talkedToday);
}

export interface OpeningTurn {
  /** The notch her answer writes, and its lever; `null` when she does not switch on this message. */
  readonly notch: OpeningNotch | null;
  readonly lever: FlirtLever | null;
  /** The record once her answer is written: kept only if the voice wrote it. */
  readonly written: OpeningRecord | null;
}

const nextNotch = (notch: OpeningNotch): OpeningNotch =>
  OPENING_NOTCHES[Math.min(OPENING_NOTCHES.indexOf(notch) + 1, OPENING_NOTCHES.length - 1)] ?? notch;

/**
 * Her notch on this message, once she may open (`opens`: the cursor is free and he does not go there himself, his
 * lights green): the next one of the switch going, or its first. The scene, once reached, goes on with his words and
 * no new lever, her script's offered teaser coming as its logical next.
 */
export function openingTurnOf(facts: {
  readonly reply: OpeningReply;
  readonly opens: boolean;
  readonly now: Date;
  readonly timeZone: string;
  /** He complimented her on this message: she may turn it back. */
  readonly complimented: boolean;
}): OpeningTurn {
  const { reply, now } = facts;
  // Not while she may not, once the day's switch is over, nor a notch up on a lukewarm answer: she waits for his.
  if (!facts.opens || reply.done || (reply.going !== null && !reply.climbs))
    return { notch: null, lever: null, written: reply.kept };
  const used = reply.kept?.levers ?? [];
  const going = reply.going;
  const notch: OpeningNotch = going === null ? 'allusion' : nextNotch(going);
  const lever = going === 'scene' ? null : leverFor(notch, used, facts.complimented);
  return {
    notch,
    lever,
    written: {
      day: openingDayOf(now, facts.timeZone),
      notch,
      at: now,
      dodgedAt: null,
      followedAt: null,
      levers: withUsed(used, lever),
      ...(reply.kept?.dodges !== undefined && { dodges: reply.kept.dodges }),
    },
  };
}
