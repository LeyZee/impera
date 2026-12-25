/**
 * His state tonight decides her gesture, his profile only her words (avenant du 24/12/2026 à l'ADR 0156). The brain
 * reads it on two signs at least; code decides what it changes. Drained by his day, he is first a tired man: she is
 * attentive and gives him a good time, she starts no sale and no switch herself, and follows him if he goes there
 * (Charles, 24/12/2026, 20 h 11). Playful or tender, only her tone follows. The emotional bores him:
 * her discovery gets shorter and goes through his desires, her first-sale settings unchanged.
 */

/** How he is tonight, as the brain read it (`hisEvening` of the brief). */
type HisEvening = 'drained' | 'playful' | 'tender' | 'hot';

export const DRAINED_HINT =
  "il est vidé par sa journée ce soir : attentive, à l'écoute, fais-lui passer un bon moment ; tu ne lances ni vente ni sexe, mais s'il y va de lui-même, tu le suis";
const EVENING_HINTS: Readonly<Record<Exclude<HisEvening, 'drained' | 'hot'>, string>> = {
  playful: 'il est joueur ce soir : suis son jeu, avec légèreté',
  tender: 'il est tendre ce soir : réponds avec douceur, sans le brusquer',
};
export const PREFERS_HEAT_HINT =
  'le perso le lasse : pas de question sur sa vie, au plus une courte, par ses envies (ce qu’il aime, ce qui lui plaît)';

interface HisState {
  /** Drained by his day and he leads nothing: no script moves, no switch at this message. */
  readonly drained: boolean;
  /** Said to the voice beside the brief. */
  readonly hints: readonly string[];
}

/**
 * What his state tonight changes at this message. Care (ADR 0088) and a sexual turn already lead her answer: the
 * discovery hint stays out of them.
 */
export function hisStateOf(
  reading:
    { readonly hisEvening?: HisEvening | undefined; readonly prefersHeat?: boolean | undefined } | undefined,
  facts: { readonly care: boolean; readonly sexualTurn: boolean; readonly heLeads?: boolean },
): HisState {
  if (reading === undefined || facts.care) return { drained: false, hints: [] };
  const evening = reading.hisEvening;
  const drained = evening === 'drained';
  return {
    drained: drained && facts.heLeads !== true,
    hints: [
      ...(drained
        ? [DRAINED_HINT]
        : evening === 'playful' || evening === 'tender'
          ? [EVENING_HINTS[evening]]
          : []),
      ...(reading.prefersHeat === true && !drained && !facts.sexualTurn ? [PREFERS_HEAT_HINT] : []),
    ],
  };
}
