import { normalise } from '@impera/contracts';

/**
 * He asks her to tell him a fantasy, hers or his, or what she would do to him, in his own words (avenant du 03/12,
 * méthode § 10.22; fan simulé, semaine 1: she refused to the end and he left). Read by code in French and English, so
 * that the voice plays it through instead of holding back.
 */
const ASKS_IT_TOLD = new RegExp(
  [
    '\\b(dis|raconte|decris|ecris|explique|avoue)[- ]?(moi|le moi)\\b.{0,40}\\b(fantasmes?|ce que tu (me |lui )?(ferais|feras|fais|voudrais|veux|aimerais|imagines))\\b',
    "\\b(c'?est quoi|quel est|quels sont) (ton|tes) (plus gros |pire |vrai )?fantasmes?\\b",
    '\\b(avec|en reprenant|dis[- ]le avec) mes (propres )?mots\\b',
    "\\btell me (your fantas(y|ies)|what you('d| would) do)\\b",
    '\\bin my (own )?words\\b',
  ].join('|'),
  'u',
);

export function asksHerToTellIt(fanText: string): boolean {
  return ASKS_IT_TOLD.test(normalise(fanText));
}
