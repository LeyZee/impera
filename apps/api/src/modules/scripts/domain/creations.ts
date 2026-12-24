import {
  ourScriptRef,
  type MediaSlotKind,
  type Platform,
  type PlatformScript,
  type PreparedCreationProblem,
  type PreparedCreationStatus,
  type PreparedScriptContent,
  type PreparedScriptCreation,
} from '@impera/contracts';

import type { CreatedScript } from './assembled-scripts';
import { platformDraftsOf } from './platform-drafts';

/**
 * « Créer dans Reveal » (ADR 0161 § 13): what the rows of `prepared_script_creations` mean, and when a try may be made
 * again. Pure; the platform and the base are the application's.
 */

/** A creation as the base keeps it. */
export interface StoredCreation {
  readonly id: string;
  readonly status: PreparedCreationStatus;
  /** The script as it was sent. */
  readonly content: PreparedScriptContent;
  readonly revision: number;
  readonly problem: PreparedCreationProblem | null;
  readonly problemAt: Date | null;
  readonly refusedStep: number | null;
  readonly refusalCode: string | null;
  readonly askedAt: Date;
  /** The last call that may have created it. */
  readonly sentAt: Date | null;
  readonly createdOnPlatformAt: Date | null;
  readonly activatedAt: Date | null;
  readonly retiredAt: Date | null;
  /** The script put back together is still whole at the platform, by the last import. */
  readonly present: boolean;
}

/** Both sides come out of the contract's parsing, which writes the fields in one order: their text tells them apart. */
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The steps that say something else than what was sent, from 0; a step added or taken away counts. */
export function changedSteps(now: PreparedScriptContent, sent: PreparedScriptContent): number[] {
  const length = Math.max(now.steps.length, sent.steps.length);
  return Array.from({ length }, (_, at) => at).filter((at) => !same(now.steps[at], sent.steps[at]));
}

/** Whether the script still says what was sent: what makes a created version one to offer. */
export const sameAsSent = (now: PreparedScriptContent, sent: PreparedScriptContent): boolean =>
  same(now, sent);

/**
 * Where a script stands at the platform, from its creations, the latest asked first. A creation on its way comes first;
 * then what stopped the last one, as long as it is about the script as it is now; then the version in place, or the
 * one on its way out. `null`: nothing there, nothing asked.
 */
export function creationViewOf(
  script: { readonly content: PreparedScriptContent; readonly revision: number },
  creations: readonly StoredCreation[],
): PreparedScriptCreation | null {
  const created = creations.find((one) => one.status === 'created');
  const replacing = created?.present === true;
  const asked = creations.find((one) => one.status === 'asked');
  if (asked !== undefined)
    return {
      state: 'checking',
      problem: asked.problem ?? 'unconfirmed',
      since: (asked.problemAt ?? asked.askedAt).toISOString(),
      sentAt: asked.sentAt?.toISOString() ?? null,
      replacing,
    };
  const [latest] = creations;
  if (latest?.revision === script.revision) {
    if (latest.status === 'refused')
      return {
        state: 'refused',
        step: latest.refusedStep,
        code: latest.refusalCode ?? 'unknown',
        replacing,
      };
    if (latest.status === 'blocked')
      return {
        state: 'blocked',
        problem: latest.problem === 'missing_access' ? 'missing_access' : 'unauthorized',
        replacing,
      };
    if (latest.status === 'stopped') return { state: 'stopped', replacing };
  }
  if (created?.createdOnPlatformAt != null)
    return {
      state: 'created',
      createdAt: created.createdOnPlatformAt.toISOString(),
      activatedAt: created.activatedAt?.toISOString() ?? null,
      changed: !sameAsSent(script.content, created.content),
      changedSteps: changedSteps(script.content, created.content),
      missing: !created.present,
    };
  const retiring = creations.find((one) => one.status === 'retiring');
  if (retiring?.retiredAt != null)
    return {
      state: 'retiring',
      since: retiring.retiredAt.toISOString(),
      held:
        retiring.problem === null
          ? null
          : {
              problem: retiring.problem,
              since: (retiring.problemAt ?? retiring.retiredAt).toISOString(),
            },
    };
  return null;
}

/**
 * Whether « Créer dans Reveal » (or « Remplacer ») may be asked: nothing on its way nor on its way out, and nothing in
 * place that already says the same.
 */
export function mayAskCreation(view: PreparedScriptCreation | null): boolean {
  if (view === null) return true;
  switch (view.state) {
    case 'checking':
    case 'retiring':
      return false;
    case 'created':
      return view.changed || view.missing;
    case 'refused':
    case 'blocked':
    case 'stopped':
      return true;
  }
}

/**
 * What the platform holds for a creation, as the import reads it once put back together: written at once, so that the
 * script is there without waiting for a session. The next import finds the same and rewrites nothing.
 */
export function platformScriptOf(
  creation: { readonly id: string; readonly content: PreparedScriptContent; readonly platform: Platform },
  refs: readonly string[],
  kindOf: (mediaRef: string) => MediaSlotKind | null,
): PlatformScript {
  const { platform, content } = creation;
  const steps = platformDraftsOf(content).map((draft, index) => {
    const ref = refs[index];
    if (ref === undefined) throw new Error('a branch without its platform id');
    return {
      ref: { platform, id: ref },
      index,
      platformIndex: draft.step,
      name: draft.name,
      text: draft.text,
      priceMinor: draft.priceMinor,
      currency: draft.currency,
      discount: null,
      // A media whose kind is not known is left out: its paid step then keeps the script from being offered.
      media: draft.mediaRefs.flatMap((id) => {
        const kind = kindOf(id);
        return kind === null ? [] : [{ ref: { platform, id }, kind }];
      }),
      previewMedia: [],
    };
  });
  const [first, ...rest] = steps;
  if (first === undefined) throw new Error('a script without a step');
  return {
    ref: { platform, id: ourScriptRef(creation.id) },
    name: content.name.trim(),
    moment: content.moment === 'both' ? null : content.moment,
    steps: [first, ...rest],
  };
}

/** The ids kept at the creation, as the import puts the script back together (`assembleCreated`). */
export function createdScriptOf(
  id: string,
  content: PreparedScriptContent,
  refs: Readonly<Record<string, string>>,
): CreatedScript {
  return {
    scriptRef: ourScriptRef(id),
    name: content.name.trim(),
    moment: content.moment === 'both' ? null : content.moment,
    steps: content.steps.map((step) =>
      step.branches.map((branch) => {
        const ref = refs[branch.key];
        if (ref === undefined) throw new Error('a branch without its platform id');
        return ref;
      }),
    ),
  };
}

const MINUTE_MS = 60_000;

/**
 * After a call whose answer was lost, how long the platform's list must be left to show its scripts before « absent »
 * is believed: longer than a call can last, so that the same scripts are never asked for twice.
 */
export const SETTLE_MARGIN_MS = 2 * MINUTE_MS;

/** How long before the next try, by what held up the last one: a technical pace, not one of the agency's method. */
export function nextTryMs(problem: PreparedCreationProblem): number {
  switch (problem) {
    case 'unconfirmed':
      return SETTLE_MARGIN_MS;
    case 'unreachable':
      return 5 * MINUTE_MS;
    case 'missing_access':
    case 'unauthorized':
    case 'unclear':
      return 15 * MINUTE_MS;
  }
}

/** Taking it away has failed this long: the screen says so, and Impera tries less often, without ever giving up. */
const REMOVE_LATE_MS = 60 * MINUTE_MS;

/** How long before trying again to take it away, held up since `heldSince`. */
export function nextRemovalMs(problem: PreparedCreationProblem, heldSince: Date | null, now: Date): number {
  return heldSince !== null && now.getTime() - heldSince.getTime() >= REMOVE_LATE_MS
    ? REMOVE_LATE_MS
    : nextTryMs(problem);
}

/** A turn under way may have picked the script just before it was taken back: its run is written by then. */
export const RETIRE_MARGIN_MS = 5 * MINUTE_MS;
/** While a fan is in the middle of it. */
export const RETIRE_WAIT_MS = 10 * MINUTE_MS;
/**
 * A fan who has not moved in his script for this long no longer keeps it at the platform: he may never come back, and
 * his run ends by itself at his next message. A technical bound, not a duration of the agency's method.
 */
export const RUN_QUIET_MS = 7 * 24 * 60 * MINUTE_MS;
