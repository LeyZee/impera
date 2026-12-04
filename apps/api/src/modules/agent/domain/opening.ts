import {
  OPENING_NOTCHES,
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
 * 3). Whether she may open at all stays `sexualizationDecision`'s (age, delay, heat, nothing explicit, a purchase pause).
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

/** Her day on her clock (`YYYY-MM-DD`): one try a day is counted on it. */
export function openingDayOf(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export interface OpeningReply {
  /** The record after his message: a dodge or his following stamped, the day's try closed. */
  readonly kept: OpeningRecord | null;
  /** She tried today already and he dodged or followed: no new switch of hers today. */
  readonly triedToday: boolean;
  /** Her switch goes on: the notch she wrote last, which he answered well. `null`: none going. */
  readonly going: OpeningNotch | null;
}

/**
 * His message read against her switch of the day: he followed her into it (he sexualizes himself), went on with her
 * (green), or dodged (anything else). A switch of another day is over.
 */
export function openingReplyOf(facts: {
  readonly previous: OpeningRecord | null;
  readonly now: Date;
  readonly timeZone: string;
  readonly light: OpeningLight;
  /** His message sexualizes, in his own words (`sexualizes`). */
  readonly heSexualizes: boolean;
}): OpeningReply {
  const { previous, now } = facts;
  if (previous?.day !== openingDayOf(now, facts.timeZone))
    return { kept: previous, triedToday: false, going: null };
  if (previous.dodgedAt !== null || previous.followedAt !== null)
    return { kept: previous, triedToday: true, going: null };
  if (facts.heSexualizes) return { kept: { ...previous, followedAt: now }, triedToday: true, going: null };
  if (facts.light !== 'green') return { kept: { ...previous, dodgedAt: now }, triedToday: true, going: null };
  return { kept: previous, triedToday: false, going: previous.notch };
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
  if (!facts.opens || reply.triedToday) return { notch: null, lever: null, written: reply.kept };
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
    },
  };
}
