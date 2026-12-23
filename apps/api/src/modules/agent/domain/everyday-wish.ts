import {
  normalise,
  type EverydayMedium,
  type EverydayReading,
  type EverydaySubjectId,
  type FanFlags,
} from '@impera/contracts';

import type { GuardSettings } from './guard-settings';
import { touchesTerm } from './guard-terms';
import { INTIMATE_PARTS } from './intimate-words';

/** What this rule reads of the brain's brief. */
interface EverydayBrief {
  readonly intent: string;
  readonly risks: readonly string[];
  readonly everydaySubject?: EverydayReading | undefined;
}

/** A subject of hers the brain may name. */
export interface KnownEverydaySubject {
  readonly id: EverydaySubjectId;
  readonly label: string;
}

/** What he would like to see of her, dressed and ordinary (ADR 0203): a subject she has, or a new one. */
export type EverydayWish =
  { readonly subjectId: EverydaySubjectId } | { readonly label: string; readonly medium: EverydayMedium };

/** Nudity and what comes close are the scripts' and the custom orders', never an everyday subject. */
const NOT_EVERYDAY = new RegExp(
  `\\b(?:${INTIMATE_PARTS}|nue?s?|nudes?|topless|a poil|sexy|sexuel\\w*|hot|coquin\\w*|lingerie|culottes?|strings?|soutien gorge|deshabill\\w*|porno\\w*|orgasme\\w*|masturb\\w*|sextoys?)\\b`,
);
/** A contact, a link or a number has no place in a name she reads. */
const CONTACT = /[@\d]|https?:|www\.|\.(?:com|fr|net|org|me)\b/i;

function named(
  reading: Extract<EverydayReading, { label: string }>,
  settings: Pick<GuardSettings, 'forbiddenTerms' | 'neverDo'>,
): EverydayWish | undefined {
  const { label, medium } = reading;
  const refused = [...settings.forbiddenTerms, ...(settings.neverDo ?? [])];
  return CONTACT.test(label) ||
    NOT_EVERYDAY.test(normalise(label)) ||
    refused.some((term) => touchesTerm(label, term))
    ? undefined
    : { label, medium };
}

/**
 * The everyday subject of his last message, as code keeps it (ADR 0203 § 2 and § 3): the brain names one, code refuses
 * what is not everyday, and asks nothing of her for a fan in care, in doubt on his age, whose sales are frozen, whom she
 * no longer writes to, nor on a message that carries a risk or speaks of sex.
 */
export function everydayWishOf(
  brief: EverydayBrief | undefined,
  turn: {
    /** Her subjects as this turn gave them to the brain, each with the short id it answers with. */
    readonly subjects: readonly (KnownEverydaySubject & { readonly ref: string })[];
    readonly care: boolean;
    readonly flags: FanFlags | undefined;
    readonly settings: Pick<GuardSettings, 'forbiddenTerms' | 'neverDo'>;
  },
): EverydayWish | undefined {
  const reading = brief?.everydaySubject;
  if (brief === undefined || reading === undefined) return undefined;
  const { flags } = turn;
  const held =
    turn.care ||
    brief.risks.length > 0 ||
    brief.intent === 'sexting' ||
    flags?.ageDisputed !== undefined ||
    flags?.salesFrozen !== undefined ||
    flags?.doNotContact === true;
  if (held) return undefined;
  if ('label' in reading) return named(reading, turn.settings);
  const known = turn.subjects.find((subject) => subject.ref === reading.ref);
  return known === undefined ? undefined : { subjectId: known.id };
}
