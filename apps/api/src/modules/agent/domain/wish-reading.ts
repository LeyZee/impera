import { contentWords, EMPTY_DESIRE_MAP, fantasyMatchOf } from './fantasy-match';
import { withoutForbiddenThemes } from './forbidden-themes';
import { isPlayable, type PlatformScriptView } from './script-run';

/**
 * How « Envies des fans » (Charles, 04/12/2026) reads an envie of a fan's card: with the agent's own words, so that a
 * script « covers » an envie exactly when the fantasy score would put it forward for him. Free, deterministic.
 */

/** An envie's grouping key: its meaningful words as compared, in order; empty when it has none. */
export function wishKeyOf(item: string): string {
  return [...contentWords(item)].sort().join(' ');
}

/** The script meets the envie as the fantasy score reads it (its words, then its description and media sheets). */
export function scriptMeetsWish(script: PlatformScriptView, item: string): boolean {
  return (fantasyMatchOf(script, { ...EMPTY_DESIRE_MAP, outfits: [item] })?.matches.length ?? 0) > 0;
}

/** His card's envies without what touches a forbidden theme (Sécurité, #1043): never counted, never shown. */
export function wishItemsKept(items: {
  readonly outfits: readonly string[];
  readonly desires: readonly string[];
}): { readonly outfits: readonly string[]; readonly desires: readonly string[] } {
  const kept = withoutForbiddenThemes({ ...items, wordsThatWork: [] });
  return { outfits: kept.outfits, desires: kept.desires };
}

/** Her scripts the agent may ever offer: described, validated, inside her limits, without fault. */
export function playableScripts(catalogue: readonly PlatformScriptView[]): readonly PlatformScriptView[] {
  return catalogue.filter(isPlayable);
}
