import type { LyahToday } from '@impera/contracts';

import type { CreatorLine } from './creator-lines';
import { nightVerdict, sinceLabel, stoppedOf } from './lyah-today';
import { euros, frNumber } from './view';

/*
 * Lyah's band on the owner's Dashboard (« Le canal », Charles 22/12): what she does now, or what she lacks to start,
 * and the one gesture that gives it to her. Pure: the sentences, from the lines the creators' table already reads.
 */

/** Something of a creator's that Lyah waits for, and where it is given. */
export interface Missing {
  readonly creatorId: string;
  readonly what: 'scripts' | 'persona' | 'session';
  readonly name: string;
}

const THING: Readonly<Record<Missing['what'], string>> = {
  scripts: 'les scripts',
  persona: 'la persona',
  session: 'la session Reveal',
};
const GESTURE: Readonly<Record<Missing['what'], string>> = {
  scripts: 'Donner les scripts',
  persona: 'Activer la persona',
  session: 'Reconnecter la session',
};
const COUNT = ['une', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'] as const;

/** « Les scripts de Lina », the thing said on its own line. */
export function missingThing(missing: Missing): string {
  const text = `${THING[missing.what]} ${ofName(missing.name)}`;
  return text.charAt(0).toLocaleUpperCase('fr') + text.slice(1);
}

/** « Il lui manque deux choses ». */
export function missingCount(missing: readonly Missing[]): string {
  const count = COUNT[missing.length - 1] ?? String(missing.length);
  return `Il lui manque ${count} ${missing.length > 1 ? 'choses' : 'chose'}`;
}

export interface LyahBand {
  readonly title: string;
  readonly detail: string | null;
  /** The gesture that unblocks her first; null when nothing is missing. */
  readonly action: (Pick<Missing, 'creatorId' | 'what'> & { readonly label: string }) | null;
}

export function missingOf(lines: readonly CreatorLine[]): Missing[] {
  const what = { idle: 'persona', no_scripts: 'scripts', expired: 'session' } as const;
  return lines.flatMap((line) => {
    const kind = line.lyah?.kind;
    return kind === 'idle' || kind === 'no_scripts' || kind === 'expired'
      ? [{ creatorId: line.creatorId, name: line.name, what: what[kind] }]
      : [];
  });
}

function ofName(name: string): string {
  return /^[aeiouyhàâéèêëîïôöùûü]/iu.test(name) ? `d’${name}` : `de ${name}`;
}

/** « les scripts de Lina, la persona de Maya et 2 autres ». */
function missingWords(missing: readonly Missing[]): string {
  const shown = missing.slice(0, 3).map((one) => `${THING[one.what]} ${ofName(one.name)}`);
  const more = missing.length - shown.length;
  return `${shown.join(', ')}${more > 0 ? ` et ${String(more)} ${more > 1 ? 'autres' : 'autre'}` : ''}`;
}

/** Her name stands just before the sentence: « Lyah » is not said twice. */
function afterName(text: string): string {
  const rest = text.replace(/^Lyah /u, '');
  return rest.charAt(0).toLocaleUpperCase('fr') + rest.slice(1);
}

/** `null` while neither her night nor her state is read: the band is left out. */
export function lyahBandOf(today: LyahToday | undefined, lines: readonly CreatorLine[]): LyahBand | null {
  const missing = missingOf(lines);
  const first = missing[0];
  const action =
    first === undefined ? null : { creatorId: first.creatorId, what: first.what, label: GESTURE[first.what] };
  const stopped = stoppedOf(lines);
  if (stopped !== null) {
    if (first === undefined) return { title: afterName(stopped.text), detail: null, action };
    return {
      title: missingCount(missing),
      detail: missingWords(missing),
      action,
    };
  }
  if (today === undefined) return null;
  const quiet = today.conversations === 0 && today.aiCostMinor === 0;
  return {
    title: afterName(nightVerdict(today, lines).text),
    detail:
      first !== undefined
        ? `Il lui manque encore ${missingWords(missing)}`
        : quiet
          ? null
          : `${frNumber(today.conversations)} ${today.conversations > 1 ? 'conversations' : 'conversation'}, ${euros(today.salesMinor)} de ventes, ${euros(today.aiCostMinor)} d’IA, ${sinceLabel(today.window.from)}`,
    action,
  };
}
