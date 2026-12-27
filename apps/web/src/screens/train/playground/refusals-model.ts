import type {
  PlaygroundRefusal,
  PlaygroundRefusals,
  PlaygroundState,
  RefusalState,
  RejectReason,
} from '@impera/contracts';

import { euros } from './logic';
import { inSentence } from './model';

/** « Rejouer tes refus » in words: what the list says of itself, and what each refusal became. */

const count = (n: number, one: string, many: string): string => `${String(n)} ${n > 1 ? many : one}`;

const inState = (refusals: readonly PlaygroundRefusal[], state: RefusalState): PlaygroundRefusal[] =>
  refusals.filter((r) => r.state === state);

/** Those not settled: what the button of the rate's bar counts. */
export const openRefusals = (view: PlaygroundRefusals | undefined): number =>
  view?.refusals.filter((r) => r.state !== 'settled').length ?? 0;

/** « Voir tes 5 refus », « Voir ton refus »; null, no button at all. */
export function seeRefusals(view: PlaygroundRefusals | undefined): string | null {
  const open = openRefusals(view);
  return open === 0 ? null : open === 1 ? 'Voir ton refus' : `Voir tes ${String(open)} refus`;
}

export interface RefusalsHead {
  readonly title: string;
  /** The result, read in big; the count alone stays quiet beside « Tes refus ». */
  readonly isResult: boolean;
  readonly note: string | null;
  /** The one paid action, its cost beside it. */
  readonly run: {
    readonly label: string;
    readonly ids: readonly string[];
    readonly cost: string;
    readonly isRetry: boolean;
  } | null;
}

export function headOf(view: PlaygroundRefusals): RefusalsHead {
  const { refusals, replayCostEur } = view;
  const of = (state: RefusalState): PlaygroundRefusal[] => inState(refusals, state);
  const ready = of('ready');
  const failed = of('failed');
  const settled = of('settled').length;
  const refused = of('refused').length;
  const writing = of('writing').length;
  const toJudge = of('to_judge').length;
  const total = refusals.length;
  const cost = (n: number): string => `Environ ${euros(n * replayCostEur)}`;
  const ids = (list: readonly PlaygroundRefusal[]): string[] => list.map((r) => r.id);

  const progress = [
    refused > 0 ? count(refused, 'encore refusé', 'encore refusés') : null,
    toJudge > 0 ? `${String(toJudge)} à juger` : null,
    writing > 0 ? `${String(writing)} en route` : null,
  ]
    .filter((bit) => bit !== null)
    .join(', ');

  // She changed: what she could answer otherwise comes first, whatever the last replay said.
  if (ready.length > 0 && writing === 0)
    return {
      title: 'Tes refus',
      isResult: false,
      note: toJudge > 0 ? progress : 'Lyah a changé depuis. Vois si elle répond mieux.',
      run: {
        label: ready.length === 1 ? 'Rejouer ton refus' : `Rejouer les ${String(ready.length)}`,
        ids: ids(ready),
        cost: cost(ready.length),
        isRetry: false,
      },
    };
  const retry =
    failed.length > 0 && writing === 0
      ? {
          label: failed.length === 1 ? 'Relancer la ratée' : `Relancer les ${String(failed.length)} ratées`,
          ids: ids(failed),
          cost: `${cost(failed.length)}${toJudge + settled + refused > 0 ? ', les autres sont gardées' : ''}`,
          isRetry: true,
        }
      : null;
  if (writing + failed.length + settled + refused + toJudge === 0)
    return {
      title: 'Tes refus',
      isResult: false,
      note: 'Lyah n’a pas changé depuis. Tu pourras les rejouer quand elle aura changé.',
      run: null,
    };
  const answered = toJudge + settled + refused;
  return {
    title:
      settled + refused > 0
        ? `${count(settled, 'réglé', 'réglés')} sur ${String(total)}`
        : writing > 0
          ? 'Elle répond…'
          : failed.length > 0
            ? `${count(answered, 'rejouée', 'rejouées')} sur ${String(total)}`
            : `${String(toJudge)} à juger`,
    isResult: true,
    // « 5 à juger » is said once.
    note: settled + refused + writing + failed.length === 0 || progress === '' ? null : progress,
    run: retry,
  };
}

const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

export function reasonWords(reason: RejectReason, reasons: PlaygroundState['rejectReasons']): string {
  return capital(reasons.find((r) => r.id === reason)?.label ?? reason);
}

/** The reason he gave before comes first: the same fault is what a refusal repeats most. */
export function reasonsFrom(
  before: RejectReason,
  reasons: PlaygroundState['rejectReasons'],
): PlaygroundState['rejectReasons'] {
  return [...reasons.filter((r) => r.id === before), ...reasons.filter((r) => r.id !== before)];
}

/** At the end of a line of the list; null leaves its day there. */
export function stateWords(state: RefusalState): string | null {
  switch (state) {
    case 'writing':
      return 'Elle écrit…';
    case 'failed':
      return 'Ratée';
    case 'to_judge':
      return 'À juger';
    case 'settled':
      return 'Réglé';
    case 'refused':
      return 'Encore refusé';
    case 'ready':
    case 'unchanged':
      return null;
  }
}

/** What a verdict did, said where the gestures were. */
export function verdictWords(refusal: PlaygroundRefusal): string {
  if (refusal.state === 'refused') return 'Encore refusé. Il reste dans ta liste.';
  const what = refusal.correction === null ? 'Cette réponse' : 'Ta version';
  if (refusal.exampleBlockedBy.length > 0)
    return `Réglé. ${what} n’entre pas dans ses exemples : ${refusal.exampleBlockedBy.map(inSentence).join(', ')}.`;
  return refusal.isExample ? `Réglé. ${what} lui sert maintenant d’exemple.` : 'Réglé.';
}

/** The next answer to judge, after this one in the list, then from its top. */
export function nextToJudge(refusals: readonly PlaygroundRefusal[], id: string): string | null {
  const at = refusals.findIndex((r) => r.id === id);
  const after = [...refusals.slice(at + 1), ...refusals.slice(0, Math.max(0, at))];
  return after.find((r) => r.state === 'to_judge')?.id ?? null;
}
