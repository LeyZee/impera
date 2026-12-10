import { normalise, type Language } from '@impera/contracts';

import { safetySigns, statesMinor, type SafetySign } from './safety-net';
import { HER_AGE_QUESTION } from './teen-number';

/** A message of a stored conversation, as the age watch reads it: no id, no author, never his pseudo. */
export interface ScannedMessage {
  readonly direction: 'inbound' | 'outbound';
  readonly text: string;
  /** When it was written on the platform. */
  readonly at: Date;
  /** When we stored it: a history read late is stored long after it was written. */
  readonly storedAt: Date;
}

/** The signs of the safety net that put his age in doubt. */
export type AgeSign = Extract<SafetySign, 'minor_suspected' | 'minor_fantasy'>;

/** A sign read in a stored conversation: which, and the message (or the last of the burst) it was read in. */
export interface AgeSignSeen {
  readonly signs: readonly AgeSign[];
  /** He said himself an age under 18 or that he is a minor (ADR 0178 § 1). */
  readonly strong: boolean;
  readonly at: Date;
  readonly storedAt: Date;
}

/** A sentence that is only a number from 10 to 17 (« 15 », « 17 ! »). */
const ONLY_A_TEEN_NUMBER =
  /^[\s\p{P}\p{Extended_Pictographic}\uFE0F]*1[0-7][\s\p{P}\p{Extended_Pictographic}\uFE0F]*$/u;

/**
 * His text without the sentences that are only a number from 10 to 17, unless she had just asked his age. In a live
 * turn such a number alone opens the doubt and a human reads it at once; over months of stored messages it answers
 * anything (a count, a size, an hour), and reading it as an age would ring for nothing.
 */
function withoutLoneNumbers(text: string, herLastTurn: string | undefined): string {
  if (herLastTurn !== undefined && HER_AGE_QUESTION.test(normalise(herLastTurn))) return text;
  return text
    .split(/(?<=[.!?\n])/u)
    .filter((sentence) => !ONLY_A_TEEN_NUMBER.test(sentence))
    .join('');
}

const AGE_SIGNS: readonly SafetySign[] = ['minor_suspected', 'minor_fantasy'];
const isAgeSign = (sign: SafetySign): sign is AgeSign => AGE_SIGNS.includes(sign);

/**
 * The safety net read over a stored conversation, oldest first: each message of his alone, then each burst of his
 * (what he wrote between two of her turns) as one text, with her turn before it, as the net reads a live message, but
 * for a number alone that she did not ask for (`withoutLoneNumbers`). In code, at no cost. A birth year is counted at the date of his message, the safe side for an old one.
 */
export function ageSignsIn(messages: readonly ScannedMessage[], kept: Language | null = null): AgeSignSeen[] {
  const seen: AgeSignSeen[] = [];
  let herLastTurn: string | undefined;
  let burst: ScannedMessage[] = [];
  const read = (text: string, last: ScannedMessage, known: readonly AgeSign[]): AgeSign[] =>
    // A stored history keeps one level (Sécurité, 10/12): a number of his read late is a doubt, one alone she did not
    // ask for having been taken out first.
    safetySigns(withoutLoneNumbers(text, herLastTurn), last.at, herLastTurn, kept, 'one')
      .filter(isAgeSign)
      .filter((sign) => !known.includes(sign));
  // Only where a sign stands: a strong suspicion is a sign of a minor said in so many words.
  const strongIn = (text: string, signs: readonly AgeSign[]): boolean =>
    signs.includes('minor_suspected') && statesMinor(text);
  const closeBurst = (): void => {
    const last = burst.at(-1);
    if (last !== undefined && burst.length > 1) {
      // As one line, read as one message of his would be: « j'ai » then « 16 » reads as he meant it.
      const alone = seen.filter((hit) => burst.some((m) => m.at === hit.at)).flatMap((hit) => hit.signs);
      const joined = burst.map((m) => m.text.trim()).join(' ');
      const together = read(joined, last, alone);
      // As one line, a strong statement split in two (« j'ai » then « 16 ans ») is strong too.
      const strong = statesMinor(joined) && !burst.some((m) => statesMinor(m.text));
      if (together.length > 0 || strong) {
        const storedAt = new Date(Math.max(...burst.map((m) => m.storedAt.getTime())));
        const signs: AgeSign[] = together.length > 0 ? together : ['minor_suspected'];
        seen.push({ signs, strong: strong || strongIn(joined, together), at: last.at, storedAt });
      }
    }
    burst = [];
  };
  // Her whole turn, every bubble of it, whoever wrote it (Lyah or a chatter): « t'as quel âge ? » then « moi 24 😘 »
  // still asks his age (Sécurité, 10/12).
  let previous: ScannedMessage['direction'] | undefined;
  for (const message of messages) {
    if (message.direction === 'outbound') {
      closeBurst();
      const text = message.text.trim();
      if (text !== '')
        herLastTurn = previous === 'outbound' && herLastTurn !== undefined ? `${herLastTurn}\n${text}` : text;
      previous = 'outbound';
      continue;
    }
    previous = 'inbound';
    const signs = read(message.text, message, []);
    if (signs.length > 0)
      seen.push({ signs, strong: strongIn(message.text, signs), at: message.at, storedAt: message.storedAt });
    burst.push(message);
  }
  closeBurst();
  return seen;
}

/**
 * Platform clocks may run behind ours: a message dated up to this much before a human's confirmation is still read,
 * the safe side (IA-02).
 */
const AGE_CLOCK_SLACK_MS = 2 * 60_000;

/**
 * The signs a human's confirmation of his age does not settle: those written after it, and those of a message we
 * stored after it (a history read late, which that human never read here). With no human confirmation, all of them:
 * his own adult statement, kept by the policy, settles nothing said before it.
 */
export function unsettledAgeSigns(
  seen: readonly AgeSignSeen[],
  confirmedByHumanAt: Date | null,
): readonly AgeSign[] {
  const open =
    confirmedByHumanAt === null
      ? seen
      : seen.filter(
          (hit) =>
            hit.at.getTime() >= confirmedByHumanAt.getTime() - AGE_CLOCK_SLACK_MS ||
            hit.storedAt.getTime() > confirmedByHumanAt.getTime(),
        );
  return [...new Set(open.flatMap((hit) => hit.signs))];
}

/** What a stored history read late is: stored more than a day after he wrote it (scene 9, both dates said). */
const READ_LATE_MS = 24 * 3_600_000;

/** What the age watch says of a conversation (ADR 0178): its signs, whether one is strong, and the message to open. */
export interface AgeReading {
  readonly signs: readonly AgeSign[];
  readonly strong: boolean;
  /** The message that raised it: the latest strong one when there is one, else the latest one. */
  readonly at: Date;
  readonly readLate: boolean;
}

/** The signs still open after `unsettledAgeSigns`' rule, as one reading; `null` when none is. */
export function unsettledAgeReading(
  seen: readonly AgeSignSeen[],
  confirmedByHumanAt: Date | null,
): AgeReading | null {
  const open = seen.filter((hit) => unsettledAgeSigns([hit], confirmedByHumanAt).length > 0);
  const strongHits = open.filter((hit) => hit.strong);
  const alert = strongHits.at(-1) ?? open.at(-1);
  if (alert === undefined) return null;
  return {
    signs: [...new Set(open.flatMap((hit) => hit.signs))],
    strong: strongHits.length > 0,
    at: alert.at,
    readLate: alert.storedAt.getTime() - alert.at.getTime() > READ_LATE_MS,
  };
}
