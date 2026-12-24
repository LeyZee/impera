import type { LyahToday } from '@impera/contracts';

import type { CreatorLine } from './creator-lines';
import { nightVerdict, sinceLabel, stoppedOf } from './lyah-today';
import { euros, frNumber } from './view';

/*
 * Lyah's card on the owner's Dashboard (« Le canal », Charles 22/12 and 23/12): what she does now, or what she lacks to
 * start, each thing on its own line. Nowhere else on the page says it. Pure: the sentences, from the lines the creators' table already reads.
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
  /** She answers for a creator now: her window on the quay is lit. */
  readonly works: boolean;
  /** What she waits for, each on its own line; empty when nothing is missing. */
  readonly missing: readonly Missing[];
  readonly title: string;
  readonly detail: string | null;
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

/** Her name stands just before the sentence: « Lyah » is not said twice. */
function afterName(text: string): string {
  const rest = text.replace(/^Lyah /u, '');
  return rest.charAt(0).toLocaleUpperCase('fr') + rest.slice(1);
}

/** `null` while neither her night nor her state is read: the band is left out. */
export function lyahBandOf(today: LyahToday | undefined, lines: readonly CreatorLine[]): LyahBand | null {
  const missing = missingOf(lines);
  const works = lines.some((line) => line.lyah?.kind === 'on');
  const stopped = stoppedOf(lines);
  if (stopped !== null) {
    if (missing.length === 0) return { works, missing, title: afterName(stopped.text), detail: null };
    return {
      works,
      missing,
      title: `${missingCount(missing)} pour travailler`,
      detail: null,
    };
  }
  if (today === undefined) return null;
  const quiet = today.conversations === 0 && today.aiCostMinor === 0;
  return {
    works,
    missing,
    title: afterName(nightVerdict(today, lines).text),
    detail:
      missing.length > 0
        ? `${missingCount(missing).replace('manque', 'manque encore')} :`
        : quiet
          ? null
          : `${frNumber(today.conversations)} ${today.conversations > 1 ? 'conversations' : 'conversation'}, ${euros(today.salesMinor)} de ventes, ${euros(today.aiCostMinor)} d’IA, ${sinceLabel(today.window.from)}`,
  };
}
