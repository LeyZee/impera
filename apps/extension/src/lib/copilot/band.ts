import type { CopilotAssist } from '@impera/contracts';

import type { PanelCut } from './assist';
import type { Standing } from './standing';

/**
 * The header's lines on how one may write to him (maquette du 24/12): in red what forbids the sale, in amber what holds
 * it back, then the signals not to miss (ADR 0141 § 4), in quiet ink. Each is said once in the panel, here.
 */
export interface BandLines {
  readonly stops: readonly string[];
  readonly cares: readonly string[];
  readonly signals: readonly string[];
}

/** A cut's name, when only the server says it: the words of `standingOf`. */
const CUT_WORDS: Readonly<
  Record<Exclude<PanelCut, 'age_check'>, { readonly red: boolean; readonly words: string }>
> = {
  age_doubt: { red: true, words: 'Âge contesté' },
  do_not_contact: { red: true, words: 'Ne plus lui écrire' },
  care: { red: false, words: 'Fan fragile' },
  care_exit: { red: false, words: 'Fan fragile qui va mieux' },
  sales_frozen: { red: true, words: 'Ventes gelées' },
  limits_unread: { red: false, words: 'Impossible de lire ses limites pour l’instant' },
};

export function bandLines(standing: Standing, assist: CopilotAssist | null, cut: PanelCut | null): BandLines {
  // A weak doubt on his age has its own alert too, amber.
  const named = cut === null || cut === 'age_check' ? null : CUT_WORDS[cut];
  const unread = CUT_WORDS.limits_unread.words;
  // An older fragile flag is said by « Fan fragile qui va mieux » alone.
  const cares = standing.cares.filter((words) => cut !== 'care_exit' || words !== CUT_WORDS.care.words);
  const add = (lines: readonly string[], red: boolean): string[] =>
    named?.red !== red || lines.includes(named.words) ? [...lines] : [named.words, ...lines];
  // A real doubt on his age has its own alert under the header.
  const contested = standing.ageCheck?.level === 'real' ? CUT_WORDS.age_doubt.words : null;
  // Under a cut no signal pushes to write or to sell (§ 9).
  const lively = cut === null ? assist : null;
  return {
    stops: add(standing.stops, true).filter((words) => words !== contested),
    // Not read is said whatever else cuts: it is why nothing may be copied.
    cares: standing.unread && cut !== 'limits_unread' ? [...add(cares, false), unread] : add(cares, false),
    signals: [
      ...(lively?.signals.followUpDue === true ? ['Relance due'] : []),
      ...(lively?.sale?.offerPending === true ? ['Offre sans réponse'] : []),
    ],
  };
}
