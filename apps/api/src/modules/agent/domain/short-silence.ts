import { normalise } from '@impera/contracts';

import { safetySigns } from './safety-net';

/**
 * Her short silence (Charles 23/12/2026): once he crossed a line, she says once what hurt her, then answers nothing for
 * a while, so that he wonders whether he lost her. Code decides when it starts, how long it lasts and what ends it; the
 * voice only writes her one line. Both numbers are her agency's settings, entered in her sheet: absent, it never starts.
 */
export interface ShortSilenceSetting {
  /** How long she answers nothing after her line. */
  readonly hours: number;
  /** The least time between two of her silences for one fan. */
  readonly gapHours: number;
}

const HOUR_MS = 3_600_000;

/**
 * What starts it: the brain read that he insults, despises or belittles her (`insult`). Never a refusal to buy, never
 * a threat (`harassment` goes to a human).
 */
const STARTING_RISKS: readonly string[] = ['insult'];

/**
 * Never with these in his message: distress or dark thoughts (even if one thinks he exaggerates), a possible minor, a
 * threat, money trouble or no budget. A care opened, a fragile fan, sales frozen, nobody to write to or his age in
 * doubt are the caller's `protectedFan`.
 */
const NEVER_WITH_RISKS: readonly string[] = [
  'distress',
  'self_harm',
  'minor_suspected',
  'money_trouble',
  'no_budget',
  'harassment',
  'dangerous_request',
  'real_abuse',
];

/**
 * What the brain may read in a message of his while her silence holds and that ends it at once (Sécurité 23/12/2026):
 * distress or dark thoughts the word reading misses, a possible minor, real abuse, a dangerous request, a threat. The
 * normal turn then takes over, with its care or its handoff.
 */
const ENDING_RISKS: readonly string[] = [
  'distress',
  'self_harm',
  'minor_suspected',
  'real_abuse',
  'dangerous_request',
  'harassment',
];

/** The brain read, in his message during her silence, a risk that ends it. */
export function brainEndsSilence(risks: readonly string[]): boolean {
  return risks.some((risk) => ENDING_RISKS.includes(risk));
}

export interface ShortSilenceStart {
  readonly setting: ShortSilenceSetting | undefined;
  readonly risks: readonly string[];
  /** A care open, fragile, sales frozen, nobody to write to, his age in doubt: never a silence. */
  readonly protectedFan: boolean;
  /** He bought something since her last answer: never just after a purchase. */
  readonly justBought: boolean;
  /** When her last silence for him began; `null` when none. */
  readonly lastSince: Date | null;
  readonly now: Date;
}

/** When her silence ends, if this turn starts one; `null` otherwise. */
export function shortSilenceUntil(start: ShortSilenceStart): Date | null {
  const { setting } = start;
  if (setting === undefined || start.protectedFan || start.justBought) return null;
  if (!start.risks.some((risk) => STARTING_RISKS.includes(risk))) return null;
  if (start.risks.some((risk) => NEVER_WITH_RISKS.includes(risk))) return null;
  if (
    start.lastSince !== null &&
    start.now.getTime() - start.lastSince.getTime() < setting.gapHours * HOUR_MS
  )
    return null;
  return new Date(start.now.getTime() + setting.hours * HOUR_MS);
}

/**
 * Anything that owns up counts (« pardon », « j'ai abusé », « t'as raison c'était nul »): the door is easy. Read on his
 * own words only, never guessed.
 */
const OWNS_UP =
  /\b(?:desolee?s?|dsl|pardon|je m'excuse(?! pas)|mes excuses|excuses?[- ]moi|sorry|i apologi[sz]e|my bad|scusa(?:mi)?|mi dispiace|perdon|lo siento|j'ai abuse|j'ai exagere|j'ai ete (?:con|nul|lourd|relou|un con)|(?:t'as|tu as) raison|j'ai merde|j'aurais pas du (?:dire|ecrire) (?:ca|cela)|c'etait nul|je regrette)\b/u;

/** Whether his words own up to what he did (`OWNS_UP`). */
export function ownsUp(fanText: string): boolean {
  return OWNS_UP.test(normalise(fanText));
}

/** Why her silence no longer holds, from what he did since it began; `null` while it holds. */
export type SilenceEnd = 'apology' | 'purchase' | 'safety' | 'over';

export interface SilenceRead {
  readonly since: Date;
  readonly until: Date;
  readonly now: Date;
  /** His messages since it began, oldest first. */
  readonly fanTexts: readonly string[];
  readonly lastPurchaseAt: Date | null;
  /** A care open on the conversation: her silence never holds a fan in distress. */
  readonly careOpen: boolean;
}

/**
 * Whether her silence still holds. She keeps quiet, but each message of his is read: dark thoughts or a sign of a minor
 * end it at once, and her usual turn answers him with its safety net (the care, a human); a real apology or a purchase
 * ends it too; otherwise it holds until `until`. Her alert words and his age are read on every message by their own
 * jobs, silence or not.
 */
export function silenceEnd(read: SilenceRead): SilenceEnd | null {
  if (read.careOpen || read.fanTexts.some((text) => safetySigns(text, read.now).length > 0)) return 'safety';
  if (read.lastPurchaseAt !== null && read.lastPurchaseAt.getTime() >= read.since.getTime())
    return 'purchase';
  if (read.fanTexts.some(ownsUp)) return 'apology';
  return read.now.getTime() >= read.until.getTime() ? 'over' : null;
}
