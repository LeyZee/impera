import type { AgeSignKind, CopilotCut, DesireBand, FanFlags, RejectReason } from '@impera/contracts';

/**
 * « Où on en est », in one line on top of the panel (ADR 0086 § 3.1): in red what forbids the sale, in amber what holds
 * it back, then his desire in words. The words are the CRM's own (Suivi, CHAT-23), said shorter: the panel is narrow.
 */

export interface Standing {
  /** Red: no offer at all (§ 10, red is kept for these). */
  readonly stops: readonly string[];
  /** Amber: it changes how one writes. */
  readonly cares: readonly string[];
  readonly band: DesireBand | null;
  /** His limits could not be read: said in amber, never as nothing to say. */
  readonly unread: boolean;
  /**
   * « Ne plus lui écrire »: nothing at all goes to him, so the panel offers no text to copy (recette du 16/11, EXT-05).
   * The other stops forbid an offer, not a word: their draft stays his to read and to send.
   */
  readonly noContact: boolean;
  /**
   * « Âge contesté », a real doubt: the panel cuts the sale and masks what is intimate by itself, closed by default
   * (ADR 0141 § 9). Never for a weak signal, under which the chatter goes on writing (Charles 10/12).
   */
  readonly ageDisputed: boolean;
  /** What raised a doubt on his age, and when he wrote it (lot 8 du plan bilan, 10/12): never his words. */
  readonly ageCheck: AgeCheck | null;
}

/**
 * A doubt on his age as the panel says it (Charles 10/12, two levels): `weak` is « Âge à vérifier », the chatter goes on
 * and may cut; `real` is the cut. `at` is when he wrote the message that raised it, to find it in Reveal; null when
 * no message did (a person, his card).
 */
export interface AgeCheck {
  readonly level: 'weak' | 'real';
  readonly at: Date | null;
  /** A weak signal's kind, said in words on the band; null when the server kept none. Never his words. */
  readonly sign: AgeSignKind | null;
}

/**
 * Why the panel offers no text to copy, or null when it may. Closed by default: limits that could not be read, or not
 * read yet, may hide « Ne plus lui écrire », so nothing is offered until they are (relecture de Bilan, PR du panneau).
 */
export type Withheld = 'no_contact' | 'age_doubt' | 'unread';

/**
 * « Âge contesté » withholds the text too (règle de Charles du 04/12, #1131 : au moindre doute, ni Lyah ni un chatteur
 * n'écrivent ; recette du 04/12, L11-01): a draft written before the doubt is never copied, only refused.
 */
export function withheldOf(standing: Standing | null, cuts: readonly CopilotCut[] = []): Withheld | null {
  if (standing === null) return 'unread';
  // The server's cuts forbid it too, so the buttons never contradict what the panel says to do. It cuts on any doubt on
  // his age; a weak one leaves the text to the chatter (Charles 10/12).
  if (standing.noContact || cuts.includes('do_not_contact')) return 'no_contact';
  if (standing.ageDisputed || (cuts.includes('age_doubt') && standing.ageCheck?.level !== 'weak'))
    return 'age_doubt';
  return standing.unread || cuts.includes('limits_unread') ? 'unread' : null;
}

export const DESIRE_WORDS: Readonly<Record<DesireBand, string>> = {
  neutral: 'neutre',
  playful: 'joueur',
  hot: 'chaud',
};

const euros = (minor: number): string =>
  new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(Math.floor(minor / 100));

export function standingOf(flags: FanFlags | 'unread', band: DesireBand | null): Standing {
  if (flags === 'unread')
    return { stops: [], cares: [], band, unread: true, noContact: false, ageDisputed: false, ageCheck: null };
  const stops: string[] = [];
  const cares: string[] = [];
  if (flags.doNotContact !== undefined) stops.push('Ne plus lui écrire');
  if (flags.salesFrozen !== undefined) stops.push('Ventes gelées');
  const age = flags.ageDisputed;
  // A weak signal forbids nothing to the chatter (Charles 10/12): its band says it, never a red stop.
  const disputed = age !== undefined && age.weak !== true;
  if (disputed) stops.push('Âge contesté');
  if (flags.fragile !== undefined) cares.push('Fan fragile');
  if (flags.noExplicit !== undefined) cares.push('Rien d’explicite');
  if (flags.spendingLimitMinor !== undefined) cares.push(`Plafond ${euros(flags.spendingLimitMinor)}\u00a0€`);
  return {
    stops,
    cares,
    band,
    unread: false,
    noContact: flags.doNotContact !== undefined,
    ageDisputed: disputed,
    ageCheck:
      age === undefined
        ? null
        : {
            level: disputed ? 'real' : 'weak',
            at: age.alert?.at === undefined ? null : new Date(age.alert.at),
            sign: age.sign ?? null,
          },
  };
}

/** The playground's closed list (ADR 0086 § 4), in the server's words (calibration.ts). */
export const REJECT_WORDS: Readonly<Record<RejectReason, string>> = {
  sounds_ai: 'Sonne IA',
  too_cold: 'Trop froide',
  out_of_character: 'Hors personnage',
  too_long: 'Trop long',
  too_early_sexual: 'Trop tôt sexuel',
  missed_sale: 'Vente ratée',
  forgot_fact: 'A oublié un fait',
  other: 'Autre',
};
