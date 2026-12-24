import type {
  FanAvailabilityState,
  FanFlags,
  StaircaseSetting,
  Language,
  ScriptRunStatus,
  ScriptStart,
  ScriptStartBlock,
  ScriptStepKind,
  ScriptStepOutcome,
  StepPriceTrace,
} from '@impera/contracts';

import {
  chooseBranch,
  type BranchChosenBy,
  type BranchContext,
  type ScriptBranchView,
} from './branch-choice';
import type { ScriptCarriesView } from './fantasy-match';
import { activeSelling, offerDecision, sameEvening, type OfferBlock, type OfferContext } from './policy';
import type { DayPart } from './situation';
import { stepPriceChoice, type StepPriceChoice } from './step-price';
import type { StepTexts } from './step-texts';

/**
 * The run of a script with one fan (ADR 0098): the code keeps where he is, chooses the next step and its price, and
 * the voice only says them. Pure: a run and an event give the next run; a run and the moment give one closed decision.
 * What was already sent or bought to him is Reveal's to say (`getScriptHistory`, ADR 0018 § 5): a run holds only its
 * decision state, and is reconciled with that history before any decision.
 */

/** A step of a platform script as the agent reads it: offered (no price), paid, or a bridge (offered). */
interface PlatformScriptStepView {
  /** The step as the platform names it: what is sent (ADR 0112, a branch has no stable index). */
  readonly stepRef: string;
  readonly kind: ScriptStepKind;
  /** The platform's price in minor units, for a paid step only; `null` for an offered step or a bridge. */
  readonly priceMinor: number | null;
  /** The agency's instruction for this step (its card, ADR 0064), when the catalogue has one: the voice follows it. */
  readonly instruction?: string;
  /** What the step sends, from its media's descriptions (ADR 0083): the voice describes nothing else. */
  readonly mediaSheet?: string;
  /** The vault media the step sends, by their platform ref: a media he already received rules out a script (§ 6). */
  readonly mediaRefs: readonly string[];
  /**
   * What the step's media carry in the closed vocabulary, when the catalogue gives it (lot Scripts, after #1029): its
   * intensities set how frank she may be once he has seen it (`registerOf`). Absent today.
   */
  readonly carries?: ScriptCarriesView;
  /**
   * The agency's texts around its media (ADR 0112 § 4, § 9 bis), only when she plays them (`scriptTexts.enabled`).
   * Absent: none, the voice writes around the step alone as before.
   */
  readonly texts?: StepTexts;
  /**
   * His messages asked before this step when it is paid and follows a purchase (ADR 0112 § 9), as the agency set it,
   * only when she plays her texts; never below the code's own pace between two paid steps, which is also its default.
   */
  readonly rhythm?: number;
  /**
   * Its branches when it has several (ADR 0112 § A), in the agency's order, only when she plays the agency's texts:
   * then the fields above are its default branch's (its first, without one), and `mediaRefs` those of every branch, so
   * that a media he received through any of them rules the script out. Absent: a step of one branch.
   */
  readonly branches?: readonly ScriptBranchView[];
}

/**
 * The branch of a step the platform sends by `stepRef` (ADR 0112 § 12), as one step: the step itself when it has one
 * branch or the ref is none of its branches.
 */
export function branchViewOf(
  step: PlatformScriptStepView,
  stepRef: string | undefined,
): Pick<PlatformScriptStepView, 'stepRef' | 'kind' | 'priceMinor' | 'mediaRefs' | 'texts'> {
  const branch = stepRef === undefined ? undefined : step.branches?.find((each) => each.stepRef === stepRef);
  return branch ?? step;
}

/**
 * A script of her catalogue (`listPlatformScripts()`, ADR 0018 § 5, P6-01), as the agent reads it: a step is known by
 * its index (`stepIndex`), what the platform sends by.
 */
export interface PlatformScriptView {
  readonly scriptRef: string;
  /** Jour or Nuit on her clock; `null`, either. */
  readonly moment: DayPart | null;
  /** What the run is about, for the brain to pick the one that fits him (ADR 0098 § 6). */
  readonly description: string;
  readonly steps: readonly PlatformScriptStepView[];
  /** Every media of every step described and validated (ADR 0083). */
  readonly mediaValidated: boolean;
  /** Its description, what the brain picks on, validated by the agency (ADR 0100): never picked on an unchecked one. */
  readonly descriptionValidated: boolean;
  /** Something in it touches a limit of her persona. */
  readonly touchesLimits: boolean;
  /**
   * What it carries in the media's closed vocabulary, the union of its steps, when the catalogue gives it: read first
   * by the fantasy score (Charles 26/11). Absent today: the description and the media sheets are read.
   */
  readonly carriesAll?: ScriptCarriesView;
  /** The language its texts are written in (ADR 0168 § 8). Absent: French, as every script before its versions. */
  readonly language?: Language;
  /**
   * Its family: the script it is a version of in another language, or itself (`versionOf ?? id`). A family plays once
   * with him, whatever its language (ADR 0168 § 8). Absent: its own ref.
   */
  readonly family?: string;
  /**
   * No new fan gets it (ADR 0161 § 13): not activated yet, changed since it was created at the platform, or on its way
   * out. Still in her catalogue, so that a fan in the middle of it goes to its end. Absent: it may open.
   */
  readonly closedToNewFans?: boolean;
}

/** A script's language: French when it says none (ADR 0168 § 8). */
function languageOfScript(script: PlatformScriptView): Language {
  return script.language ?? 'french';
}

/** A script's family: the one it is a version of, or itself (ADR 0168 § 8). */
function familyOf(script: PlatformScriptView): string {
  return script.family ?? script.scriptRef;
}

/**
 * The families of her playable scripts written in one of these languages (ADR 0168 § 8), none given: in any. What
 * « enough scripts to sell » counts, a family once, never once per language. Played or not: her stock in them.
 */
export function playableFamiliesIn(
  catalogue: readonly PlatformScriptView[],
  languages: readonly Language[],
): number {
  const speaks = (script: PlatformScriptView) =>
    languages.length === 0 || languages.includes(languageOfScript(script));
  return new Set(catalogue.filter((script) => speaks(script) && isPlayable(script)).map(familyOf)).size;
}

/** Open to new fans, validated, clear of her limits, and with no fault: a script that may ever be offered. */
export function isPlayable(script: PlatformScriptView): boolean {
  return (
    script.closedToNewFans !== true &&
    script.mediaValidated &&
    script.descriptionValidated &&
    !script.touchesLimits &&
    platformScriptFaults(script).length === 0
  );
}

/**
 * His stock (ADR 0128 § 15): the families of her playable scripts in his language that are still new to him, by day
 * or by night, a family once. `played`: the scripts already run with him. A family he had one version of is spent in
 * every language. Read by the cadence's hourly job, never by the composer, which keeps `permittedScripts`.
 */
export function fanScriptStock(
  catalogue: readonly PlatformScriptView[],
  options: { readonly played: ReadonlySet<string>; readonly language: Language },
): number {
  const familyByRef = new Map(catalogue.map((script) => [script.scriptRef, familyOf(script)]));
  const playedFamilies = new Set([...options.played].map((ref) => familyByRef.get(ref) ?? ref));
  return new Set(
    catalogue
      .filter(
        (script) =>
          languageOfScript(script) === options.language &&
          !options.played.has(script.scriptRef) &&
          !playedFamilies.has(familyOf(script)) &&
          isPlayable(script),
      )
      .map(familyOf),
  ).size;
}

type PlatformScriptFault =
  'no_step' | 'paid_without_price' | 'price_on_free_step' | 'bridge_at_edge' | 'starts_with_bridge';

/** What makes a script unplayable: such a script is never offered. Empty: it is playable. */
export function platformScriptFaults(script: PlatformScriptView): PlatformScriptFault[] {
  const faults: PlatformScriptFault[] = [];
  const { steps } = script;
  if (steps.length === 0) return ['no_step'];
  for (const step of steps) {
    if (step.kind === 'paid' && (step.priceMinor === null || step.priceMinor <= 0))
      faults.push('paid_without_price');
    if (step.kind !== 'paid' && step.priceMinor !== null) faults.push('price_on_free_step');
  }
  if (steps[0]?.kind === 'bridge') faults.push('starts_with_bridge');
  if (steps.at(-1)?.kind === 'bridge') faults.push('bridge_at_edge');
  return faults;
}

/**
 * What Reveal says was sent to him and what he bought (`getScriptHistory(fanRef)`, ADR 0018 § 5), per script and step
 * index: the only source of truth for « already sent ». Reveal gives `SentScriptStep { stepRef, purchased }`, the
 * step's id unique on the account, with neither its script nor when it went: the adapter finds both script and index
 * by `stepRef` in her catalogue (`purchased` → `boughtStepIndexes`), and the time of a send is the core's own journal.
 */
export interface ScriptHistoryView {
  readonly scripts: readonly {
    readonly scriptRef: string;
    readonly sentStepIndexes: readonly number[];
    readonly boughtStepIndexes: readonly number[];
    /**
     * The `stepRef` of each step Reveal says it sent of this script (ADR 0112 § 12): which branch of a step went. Absent:
     * not read, a step's branch is then unknown.
     */
    readonly sentStepRefs?: readonly string[];
    /**
     * Its family (`PlatformScriptView.family`), for a script her catalogue no longer holds: a version replaced at the
     * platform (ADR 0161 § 13) rules out the ones after it. Absent: the catalogue's, or its own ref.
     */
    readonly family?: string;
  }[];
}

/** The branch of a step Reveal says went, among the step's own branches; `undefined` when it does not say. */
function sentBranchOf(
  step: PlatformScriptStepView,
  refs: readonly string[] | undefined,
): ScriptBranchView | undefined {
  if (step.branches === undefined || refs === undefined) return undefined;
  return step.branches.find((branch) => refs.includes(branch.stepRef));
}

/**
 * Every media Reveal's history says he received, through her catalogue: each step sent or bought, by script and index,
 * gives the media of that step. A step the catalogue no longer holds (script gone, index past its end) gives nothing:
 * what it sent is unknown, and only its own script is ruled out, by `playedScriptRefs` (§ 6).
 */
function receivedMediaRefs(
  catalogue: readonly PlatformScriptView[],
  history: ScriptHistoryView,
): ReadonlySet<string> {
  const byRef = new Map(catalogue.map((script) => [script.scriptRef, script]));
  const received = new Set<string>();
  for (const entry of history.scripts) {
    const script = byRef.get(entry.scriptRef);
    if (script === undefined) continue;
    for (const index of [...entry.sentStepIndexes, ...entry.boughtStepIndexes]) {
      const step = script.steps[index];
      if (step === undefined) continue;
      // The branch that went when Reveal says which (ADR 0112 § 11), else every branch of the step.
      for (const ref of (sentBranchOf(step, entry.sentStepRefs) ?? step).mediaRefs) received.add(ref);
    }
  }
  return received;
}

/** Every script Reveal says was already sent to him, a step at least: never replayed (§ 1). */
export function playedScriptRefs(history: ScriptHistoryView): ReadonlySet<string> {
  return new Set(
    history.scripts
      .filter((script) => script.sentStepIndexes.length > 0 || script.boughtStepIndexes.length > 0)
      .map((script) => script.scriptRef),
  );
}

interface StepRecord {
  readonly stepIndex: number;
  /** The branch taken (ADR 0112 § 12), when its step has several. */
  readonly stepRef?: string;
  readonly kind: ScriptStepKind;
  readonly outcome: ScriptStepOutcome;
  /** The price the decision was taken at; checked against the platform's at sending (`stepPriceCheck`). */
  readonly priceMinor: number | null;
  readonly sentAt: Date;
  /** When the outcome last changed. */
  readonly at: Date;
}

export interface ScriptRun {
  readonly scriptRef: string;
  readonly status: ScriptRunStatus;
  /** The steps sent, in order; the last one is the current step. */
  readonly steps: readonly StepRecord[];
  /** His messages in a row that ignore the paid step waiting: two make a refusal (Charles, 12/11). */
  readonly ignoredMessages: number;
  readonly startedAt: Date;
  readonly endedAt: Date | null;
}

export type ScriptRunEvent =
  /** `stepRef`: the branch sent, when its step has several (ADR 0112 § 12). */
  | { readonly type: 'step_sent'; readonly stepIndex: number; readonly stepRef?: string; readonly at: Date }
  | { readonly type: 'step_opened'; readonly stepIndex: number; readonly at: Date }
  | { readonly type: 'step_bought'; readonly stepIndex: number; readonly at: Date }
  /** The brain read a clear refusal of the step waiting. */
  | { readonly type: 'refused'; readonly at: Date }
  /** One message of his; `aboutTheStep`: the brain read that it answers the step waiting. */
  | { readonly type: 'fan_message'; readonly aboutTheStep: boolean; readonly at: Date }
  /** The hot session ended (his desire under her opening score): a run never resumes another session (§ 12). */
  | { readonly type: 'session_cooled'; readonly at: Date }
  /** A paid step left unopened past its follow-up (P6-02): the run stops there (§ 10). */
  | { readonly type: 'no_answer'; readonly at: Date }
  | { readonly type: 'human_took_over'; readonly at: Date }
  /** No branch of the next step applies to him and it has no default (ADR 0112 § 6): the run stops there. */
  | { readonly type: 'no_branch'; readonly at: Date };

type ScriptRunFault = 'run_closed' | 'not_next_step' | 'unknown_step' | 'nothing_waiting' | 'not_paid';

type ScriptRunResult =
  { readonly ok: true; readonly run: ScriptRun } | { readonly ok: false; readonly fault: ScriptRunFault };

const IGNORED_MESSAGES_FOR_REFUSAL = 2;

/** A new run, its first step not sent yet. */
export function openScriptRun(scriptRef: string, at: Date): ScriptRun {
  return { scriptRef, status: 'open', steps: [], ignoredMessages: 0, startedAt: at, endedAt: null };
}

const current = (run: ScriptRun): StepRecord | undefined => run.steps.at(-1);

/** A paid step sent or opened, neither bought nor refused: what his messages are counted against. */
export const paidWaiting = (run: ScriptRun): StepRecord | undefined => {
  const step = current(run);
  return step?.kind === 'paid' && (step.outcome === 'sent' || step.outcome === 'opened') ? step : undefined;
};

/** The index of the step that comes after what was sent, if the last one lets it go (§ 3, § 8). */
function nextStepIndex(run: ScriptRun, script: PlatformScriptView): number | 'done' | undefined {
  const last = current(run);
  if (last === undefined) return 0;
  // A paid step goes on only once bought; an offered step or a bridge once sent.
  if (last.outcome === 'refused') return undefined;
  if (last.kind === 'paid' && last.outcome !== 'bought') return undefined;
  return last.stepIndex + 1 < script.steps.length ? last.stepIndex + 1 : 'done';
}

/**
 * He bought every paid step of the script and only offered ones are left: her thanks (ADR 0098, avenant du 23/12/2026). They are the
 * end of what he paid for, so neither his desire falling nor « j'ai joui » keeps them from him; never a sale.
 */
export function onlyThanksLeft(run: ScriptRun, script: PlatformScriptView): boolean {
  const next = nextStepIndex(run, script);
  if (typeof next !== 'number' || !boughtAny(run)) return false;
  return script.steps
    .slice(next)
    .every((step) => [step, ...(step.branches ?? [])].every((branch) => branch.kind !== 'paid'));
}

const boughtAny = (run: ScriptRun): boolean => run.steps.some((step) => step.outcome === 'bought');

const withLast = (run: ScriptRun, change: (step: StepRecord) => StepRecord): ScriptRun => {
  const last = current(run);
  if (last === undefined) return run;
  return { ...run, steps: [...run.steps.slice(0, -1), change(last)] };
};

const ended = (run: ScriptRun, status: Exclude<ScriptRunStatus, 'open'>, at: Date): ScriptRun => ({
  ...run,
  status,
  endedAt: at,
  ignoredMessages: 0,
});

/** The run after one event; a fault leaves it as it was (the caller logs it, never forces it). */
export function applyScriptRunEvent(
  run: ScriptRun,
  script: PlatformScriptView,
  event: ScriptRunEvent,
): ScriptRunResult {
  if (run.status !== 'open') return { ok: false, fault: 'run_closed' };
  switch (event.type) {
    case 'step_sent': {
      const next = nextStepIndex(run, script);
      const step = typeof next === 'number' ? script.steps[next] : undefined;
      if (step === undefined || next !== event.stepIndex) return { ok: false, fault: 'not_next_step' };
      const branch = branchViewOf(step, event.stepRef);
      const record: StepRecord = {
        stepIndex: event.stepIndex,
        ...(step.branches !== undefined && { stepRef: branch.stepRef }),
        kind: branch.kind,
        outcome: 'sent',
        priceMinor: branch.priceMinor,
        sentAt: event.at,
        at: event.at,
      };
      return { ok: true, run: { ...run, steps: [...run.steps, record], ignoredMessages: 0 } };
    }
    case 'step_opened': {
      const last = current(run);
      if (last?.stepIndex !== event.stepIndex) return { ok: false, fault: 'unknown_step' };
      if (last.outcome !== 'sent') return { ok: true, run };
      return { ok: true, run: withLast(run, (step) => ({ ...step, outcome: 'opened', at: event.at })) };
    }
    case 'step_bought': {
      const last = current(run);
      if (last?.stepIndex !== event.stepIndex) return { ok: false, fault: 'unknown_step' };
      if (last.kind !== 'paid') return { ok: false, fault: 'not_paid' };
      if (last.outcome === 'bought') return { ok: true, run };
      const bought = withLast(run, (step) => ({ ...step, outcome: 'bought', at: event.at }));
      const after = { ...bought, ignoredMessages: 0 };
      return {
        ok: true,
        run: nextStepIndex(after, script) === 'done' ? ended(after, 'bought_out', event.at) : after,
      };
    }
    case 'refused': {
      if (paidWaiting(run) === undefined) return { ok: false, fault: 'nothing_waiting' };
      return { ok: true, run: refuse(run, event.at) };
    }
    case 'fan_message': {
      if (paidWaiting(run) === undefined) return { ok: true, run };
      if (event.aboutTheStep) return { ok: true, run: { ...run, ignoredMessages: 0 } };
      const ignored = run.ignoredMessages + 1;
      // He ignores the paid step and talks of something else two messages in a row: a refusal (Charles, 12/11).
      if (ignored >= IGNORED_MESSAGES_FOR_REFUSAL) return { ok: true, run: refuse(run, event.at) };
      return { ok: true, run: { ...run, ignoredMessages: ignored } };
    }
    case 'session_cooled':
    case 'no_answer':
      return { ok: true, run: ended(run, 'stalled', event.at) };
    case 'human_took_over':
      return { ok: true, run: ended(run, 'closed_by_human', event.at) };
    case 'no_branch':
      return { ok: true, run: ended(run, 'no_branch', event.at) };
  }
}

function refuse(run: ScriptRun, at: Date): ScriptRun {
  return ended(
    withLast(run, (step) => ({ ...step, outcome: 'refused', at })),
    'refused',
    at,
  );
}

/**
 * The run as Reveal's history says it is, before any decision (ADR 0018 § 5): where they disagree on what was sent or
 * bought, Reveal wins. A step Reveal says was sent and the run missed joins it (sent at `at`); one the run thinks sent
 * and Reveal does not know leaves it, so that it is decided again and sent under the same idempotency key; a step
 * Reveal says bought is bought. An ended run is left as it is: its refusal, stall or human's hand are its own, which
 * Reveal does not know, and what was sent to him is read from the history itself (`playedScriptRefs`).
 */
export function reconcileScriptRun(
  run: ScriptRun,
  script: PlatformScriptView,
  history: ScriptHistoryView,
  at: Date,
): ScriptRun {
  if (run.status !== 'open') return run;
  const seen = history.scripts.find((entry) => entry.scriptRef === run.scriptRef);
  const bought = new Set(seen?.boughtStepIndexes ?? []);
  const sent = new Set([...(seen?.sentStepIndexes ?? []), ...bought]);
  const lastSent = Math.max(-1, ...[...sent].filter((index) => index < script.steps.length));
  const byIndex = new Map(run.steps.map((step) => [step.stepIndex, step]));
  const steps: StepRecord[] = [];
  for (let index = 0; index <= lastSent; index += 1) {
    const step = script.steps[index];
    if (step === undefined) break;
    const known = byIndex.get(index);
    // Reveal wins on the branch too (ADR 0112 § 12): the one it says went, else the one the run took.
    const stepRef = sentBranchOf(step, seen?.sentStepRefs)?.stepRef ?? known?.stepRef;
    const branch = branchViewOf(step, stepRef);
    const sameBranch = known?.stepRef === stepRef;
    const outcome: ScriptStepOutcome =
      bought.has(index) && branch.kind === 'paid' ? 'bought' : (known?.outcome ?? 'sent');
    steps.push({
      stepIndex: index,
      ...(step.branches !== undefined && stepRef !== undefined && { stepRef }),
      kind: branch.kind,
      outcome,
      priceMinor: (sameBranch ? known?.priceMinor : undefined) ?? branch.priceMinor,
      sentAt: known?.sentAt ?? at,
      at: known?.outcome === outcome ? known.at : at,
    });
  }
  const reconciled = { ...run, steps };
  const last = current(reconciled);
  if (last === undefined || nextStepIndex(reconciled, script) !== 'done') return reconciled;
  if (last.outcome === 'bought') return ended(reconciled, 'bought_out', at);
  // It ends on an offered step (her thanks): over since that step went, or it would stay open and bar any other script.
  return ended(reconciled, boughtAny(reconciled) ? 'bought_out' : 'stalled', last.at);
}

/**
 * A run whose script left her catalogue, so that its steps cannot be reconciled one by one: the paid step it waits on
 * leaves it unless Reveal lists it as sent. A send that failed for good (its price changed, its media gone) never
 * reached him: he did not leave it, and she never teases him about it.
 */
export function withoutUnsentOffer(run: ScriptRun, history: ScriptHistoryView): ScriptRun {
  const waiting = run.status === 'open' ? paidWaiting(run) : undefined;
  if (waiting === undefined) return run;
  const seen = history.scripts.find((entry) => entry.scriptRef === run.scriptRef);
  return seen?.sentStepIndexes.includes(waiting.stepIndex) === true
    ? run
    : { ...run, steps: run.steps.slice(0, -1), ignoredMessages: 0 };
}

/**
 * An open run left on an earlier evening ends when that evening did (§ 12): it never resumes another session, and an
 * open run bars every other script. A paid step waiting for him keeps it open, he may still buy it, unless its script
 * left her catalogue (`script` undefined): nothing of it can be followed any more.
 */
export function endPastEvening(
  run: ScriptRun,
  script: PlatformScriptView | undefined,
  evening: { readonly now: Date; readonly cooldownHours: number; readonly timeZone: string | undefined },
): ScriptRun {
  if (run.status !== 'open') return run;
  if (script !== undefined && paidWaiting(run) !== undefined) return run;
  const lastAt = current(run)?.at ?? run.startedAt;
  if (sameEvening(evening.now, lastAt, evening.cooldownHours, evening.timeZone)) return run;
  const over = script !== undefined && onlyThanksLeft(run, script);
  return ended(run, over ? 'bought_out' : 'stalled', lastAt);
}

/** Whether every step of an open run is held (§ 7): sales frozen, a fragile fan, one not to write to, or care mode. */
export function scriptStepsHeld(flags: FanFlags, careMode: boolean): boolean {
  return careMode || flags.salesFrozen !== undefined || flags.fragile === true || flags.doNotContact === true;
}

/**
 * The scripts she may open with him (§ 6): of her moment on her clock, never sent to him by Reveal's history, no media
 * he already received, every media and the description validated, nothing that touches her limits, and playable. The
 * brain picks among these only, in the catalogue's order.
 */
export function permittedScripts(
  catalogue: readonly PlatformScriptView[],
  options: {
    readonly moment: DayPart;
    readonly history: ScriptHistoryView;
    /**
     * His language (ADR 0168 § 8): only a script written in it opens. Absent: French. `null`, a language code does
     * not read: no script opens.
     */
    readonly language?: Language | null;
    /**
     * What the staircase reads of him (ADR 0098, avenant du 27/11/2026): a script whose first paid step is above the
     * agency's cap on his biggest purchase before does not open. Absent: no cap.
     */
    readonly pricing?: StaircasePricing;
    /** What a structured branch condition reads of him (ADR 0112 § 5). Absent: no spend known, no branch taken. */
    readonly branch?: Omit<BranchContext, 'takenRefs'>;
  },
): PlatformScriptView[] {
  if (options.language === null) return [];
  const played = playedScriptRefs(options.history);
  const familyByRef = new Map(catalogue.map((script) => [script.scriptRef, familyOf(script)]));
  const familyPlayed = new Map(options.history.scripts.map((entry) => [entry.scriptRef, entry.family]));
  const playedFamilies = new Set(
    [...played].map((ref) => familyByRef.get(ref) ?? familyPlayed.get(ref) ?? ref),
  );
  const received = receivedMediaRefs(catalogue, options.history);
  const language = options.language ?? 'french';
  return catalogue.filter(
    (script) =>
      (script.moment === null || script.moment === options.moment) &&
      languageOfScript(script) === language &&
      !played.has(script.scriptRef) &&
      !playedFamilies.has(familyOf(script)) &&
      !script.steps.some((step) => step.mediaRefs.some((ref) => received.has(ref))) &&
      isPlayable(script) &&
      firstPaidStepFits(script, options.pricing) &&
      // A first step with no branch for him never opens (ADR 0112 § 11).
      stepChoiceOf(script.steps[0], { ...options.branch, takenRefs: new Set() }, received) !== 'no_branch',
  );
}

/** A step to send, as one branch, and how it was chosen when it has several. */
interface ChosenStep {
  readonly view: Pick<PlatformScriptStepView, 'stepRef' | 'kind' | 'priceMinor'>;
  readonly chosenBy?: BranchChosenBy;
}

/** The branch of a step that goes to him (ADR 0112 § 6); a step of one branch is itself. */
function stepChoiceOf(
  step: PlatformScriptStepView | undefined,
  context: BranchContext,
  received: ReadonlySet<string>,
): ChosenStep | 'no_branch' | undefined {
  if (step === undefined) return undefined;
  if (step.branches === undefined) return { view: step };
  const choice = chooseBranch(step.branches, context, received);
  return choice.kind === 'no_branch' ? 'no_branch' : { view: choice.branch, chosenBy: choice.chosenBy };
}

/** The index of a script's first paid step; `-1` when it has none. */
const firstPaidIndex = (script: PlatformScriptView): number =>
  script.steps.findIndex((step) => step.kind === 'paid');

/** The staircase at a script's start: its first paid step under the cap of his biggest purchase before (§ 5 ter). */
function firstPaidStepFits(script: PlatformScriptView, pricing: StaircasePricing | undefined): boolean {
  const price = script.steps[firstPaidIndex(script)]?.priceMinor ?? null;
  if (price === null) return true;
  return (
    stepPriceChoice({
      branchesMinor: [price],
      lastBoughtMinor: null,
      biggestPurchaseMinor: pricing?.biggestPurchaseMinor ?? null,
      setting: pricing?.setting,
    }).kind === 'offer'
  );
}

/**
 * Whether a script may still open with him at this message, whatever the brain reads in it (recette REV-13): never in
 * the care mode, never while a run is open (that message only moves it: an answer, a refusal, its next step), and
 * never when the policy refuses even a hot fan who asks for paid content himself (he is not to be written to, his
 * sales are frozen, his age is not confirmed). The brain is shown her scripts only then: the prompt says what the code
 * permits, the code still decides.
 */
export function mayOpenScript(input: {
  readonly offer: Omit<OfferContext, 'desire' | 'fanAsksForPaid' | 'risks'>;
  readonly latest: Pick<ScriptRun, 'status' | 'startedAt'> | null;
  readonly careMode: boolean;
}): boolean {
  if (input.careMode || input.latest?.status === 'open') return false;
  return offerDecision({
    ...input.offer,
    lastOfferAt: later(input.offer.lastOfferAt, input.latest?.startedAt ?? null),
    desire: Number.POSITIVE_INFINITY,
    fanAsksForPaid: true,
    risks: [],
  }).allowed;
}

/** What goes to `sendScriptStep(conversationRef, scriptRef, stepIndex, key)`, with the price it was decided at. */
export interface ScriptStepToSend {
  readonly scriptRef: string;
  readonly stepIndex: number;
  readonly stepRef: string;
  readonly kind: ScriptStepKind;
  readonly priceMinor: number | null;
  /** One key per conversation, script and step, never per branch: a replay never sends twice (ADR 0018 § 5). */
  readonly idempotencyKey: string;
  /** How its branch was chosen, when its step has several (ADR 0112 § 7). */
  readonly chosenBy?: BranchChosenBy;
}

/**
 * The price decided against the platform's at sending: a step whose price changed on Reveal is never sent, it is an
 * alert for the team (ADR 0098 § 5).
 */
export function stepPriceCheck(
  decided: Pick<ScriptStepToSend, 'priceMinor'>,
  platform: Pick<PlatformScriptStepView, 'priceMinor'>,
): 'send' | 'price_mismatch' {
  return decided.priceMinor === platform.priceMinor ? 'send' : 'price_mismatch';
}

/**
 * What the staircase of paid steps reads of him (ADR 0098, avenant du 27/11/2026): his biggest single purchase before
 * (`null` never), and the agency's setting for her. Absent: only the strict rise holds.
 */
export interface StaircasePricing {
  readonly biggestPurchaseMinor: number | null;
  readonly setting?: StaircaseSetting;
}

export interface NextScriptStepInput {
  readonly now: Date;
  /** The conversation on the platform: the idempotency key of a step names it. */
  readonly conversationRef: string;
  /** His latest run, open or ended, already reconciled with `history`, and its script; `null` when he never had one. */
  readonly latest: { readonly run: ScriptRun; readonly script: PlatformScriptView } | null;
  readonly catalogue: readonly PlatformScriptView[];
  /** Reveal's history of his scripts; `null` when it could not be read: then nothing is sold (ADR 0018 § 5). */
  readonly history: ScriptHistoryView | null;
  readonly moment: DayPart;
  /** His desire still at or above her opening score: the next step goes only in the same hot session (§ 12). */
  readonly hotSession: boolean;
  /** The brain's pick among the permitted scripts, by its ref; `null` when it picked none. */
  readonly brainPick: string | null;
  /** The policy's context; `lastOfferAt` is her last paid step to him, whatever the run. */
  readonly offer: OfferContext;
  /** ADR 0088: nothing sold to a fan in distress. */
  readonly careMode: boolean;
  /**
   * The gate before the first teaser (ADR 0103 § 11, `scriptStartGate`): closed, no script starts and the decision
   * waits on what is missing. Absent, as open: the evals and tests that predate it.
   */
  readonly startGate?: ScriptStart;
  /** His availability as code holds it: « non » pauses an open run, no step and no refusal counted (§ 12). */
  readonly availability?: FanAvailabilityState;
  /**
   * His language (ADR 0168 § 8): no script opens without a version in it. Absent: French. `null`, a language code does
   * not read: no script opens.
   */
  readonly language?: Language | null;
  /**
   * His messages since he bought the last paid step (passe 04, guide): the next paid step waits for a few of them,
   * kept in the tension. Absent, not counted: no wait (the evals and tests that predate it).
   */
  readonly hisMessagesSinceBought?: number;
  /**
   * What the staircase of paid steps reads of him (ADR 0098, avenant du 27/11/2026): his biggest single purchase before
   * (`null` never), and his tier in « Fans ». Absent: no cap, not a whale (the evals and tests that predate it).
   */
  readonly pricing?: StaircasePricing;
  /**
   * What he paid her in all, as Reveal says it (ADR 0112 § 5): read by a branch's condition on past spend. Absent:
   * unknown, such a condition never holds.
   */
  readonly spentMinor?: number;
}

/**
 * Between two paid steps, at least this many messages of his in the tension (guide: two to four), and after each
 * step she checks he liked it and is still hot; the next one goes only while his desire holds (`hotSession`).
 */
const MIN_MESSAGES_BETWEEN_PAID_STEPS = 2;

export type NoScriptReason =
  | OfferBlock
  | 'held'
  | 'no_history'
  | 'no_script'
  /** Her catalogue has scripts and none is left for him now (ADR 0150 § 9): the team adds one. */
  | 'scripts_exhausted'
  | 'no_pick'
  | 'cold_session'
  /** He just bought a paid step: a few messages in the tension before the next one (passe 04). */
  | 'in_tension'
  | 'price_mismatch'
  /** The staircase (avenant du 27/11/2026): nothing strictly above his last paid step, or over the start's cap. */
  | 'limit_reached'
  | 'capped_at_start';

export type ScriptStepDecision =
  | { readonly kind: 'none'; readonly reason: NoScriptReason; readonly stepPrice?: StepPriceTrace }
  | {
      readonly kind: 'start';
      readonly script: PlatformScriptView;
      readonly step: ScriptStepToSend;
      readonly stepPrice?: StepPriceTrace;
    }
  | { readonly kind: 'send_step'; readonly step: ScriptStepToSend; readonly stepPrice?: StepPriceTrace }
  | { readonly kind: 'wait'; readonly step: StepRecord }
  /** No script may start yet, or an open one pauses (ADR 0103 § 11-12): the first condition missing. */
  | { readonly kind: 'wait'; readonly reason: ScriptStartBlock }
  | { readonly kind: 'after_refusal'; readonly step: StepRecord }
  | {
      readonly kind: 'end';
      readonly status: Exclude<ScriptRunStatus, 'open' | 'refused'>;
      /** The paid step he left unopened when the run paused (ADR 0156 § 1): she reminds him of it once. */
      readonly unopened?: StepRecord;
    };

const later = (a: Date | null, b: Date | null): Date | null => {
  if (a === null) return b;
  if (b === null) return a;
  return a.getTime() >= b.getTime() ? a : b;
};

/** A script is played once with a fan until the replay of ADR 0128: every key is of its first pass. */
const FIRST_PASS = 1;

function toSend(
  conversationRef: string,
  script: PlatformScriptView,
  stepIndex: number,
  chosen: ChosenStep,
): ScriptStepToSend {
  const step = chosen.view;
  return {
    scriptRef: script.scriptRef,
    stepIndex,
    stepRef: step.stepRef,
    kind: step.kind,
    priceMinor: step.priceMinor,
    // The script's first pass with him (ADR 0128 brings the replay): a pass and a rank name one send, whatever branch.
    idempotencyKey: `script-step:${conversationRef}:${script.scriptRef}:${String(FIRST_PASS)}:${String(stepIndex)}`,
    ...(chosen.chosenBy !== undefined && { chosenBy: chosen.chosenBy }),
  };
}

/** What a structured branch condition reads of him in this run (ADR 0112 § 5). */
function branchContextOf(
  input: Pick<NextScriptStepInput, 'spentMinor'>,
  run: ScriptRun | null,
): BranchContext {
  return {
    ...(input.spentMinor !== undefined && { spentMinor: input.spentMinor }),
    takenRefs: new Set(
      (run?.steps ?? []).flatMap((step) => (step.stepRef === undefined ? [] : [step.stepRef])),
    ),
  };
}

/**
 * What she does with scripts on his message (§ 4): one closed decision, from the run, the policy and the moment. A run
 * that ended at this very message says so once (`end`, or `after_refusal` after a refusal); after that, a new script
 * may open, through the policy like any first one. Without Reveal's history, nothing is sold.
 */
export function nextScriptStep(input: NextScriptStepInput): ScriptStepDecision {
  const { history, latest } = input;
  if (history === null) return { kind: 'none', reason: 'no_history' };
  if (latest === null) return startDecision(input, history);
  const { run, script } = latest;
  const status = run.status;
  if (status === 'open') return nextInOpenRun(input, run, script);
  if (run.endedAt?.getTime() === input.now.getTime()) {
    const last = current(run);
    // A paid step he never opened before the session cooled: she reminds him of it, once, at this message. Only when
    // he comes back another evening (ADR 0158, « revient le lendemain »): his heat falling the same evening (he came,
    // he says thanks) is no reason to tease him about it (eval passe-13).
    if (
      status === 'stalled' &&
      last?.kind === 'paid' &&
      last.outcome === 'sent' &&
      !sameEvening(input.now, last.sentAt, input.offer.limits.cooldownHours, input.offer.timeZone)
    )
      return { kind: 'end', status, unopened: last };
    if (status !== 'refused') return { kind: 'end', status };
    if (last !== undefined) return { kind: 'after_refusal', step: last };
  }
  return startDecision(input, history);
}

function nextInOpenRun(
  input: NextScriptStepInput,
  run: ScriptRun,
  script: PlatformScriptView,
): ScriptStepDecision {
  const last = current(run);
  if (last !== undefined && paidWaiting(run) !== undefined) return { kind: 'wait', step: last };
  const next = nextStepIndex(run, script);
  if (next === 'done') return { kind: 'end', status: 'bought_out' };
  if (next === undefined) return { kind: 'none', reason: 'no_script' };
  // He said someone is there, or he must leave: the run pauses, nothing goes and nothing is held against him.
  if (input.availability === 'no') return { kind: 'wait', reason: 'availability_unconfirmed' };
  const due = script.steps[next];
  if (due === undefined) return { kind: 'none', reason: 'no_script' };
  if (!input.hotSession && !onlyThanksLeft(run, script)) return { kind: 'none', reason: 'cold_session' };
  if (scriptStepsHeld(input.offer.flags, input.careMode)) return { kind: 'none', reason: 'held' };
  // The branch is chosen only at the turn its step is due (ADR 0112 § 5), on the media he received by now.
  const received =
    input.history === null
      ? new Set<string>()
      : receivedMediaRefs([script, ...input.catalogue], input.history);
  const chosen = stepChoiceOf(due, branchContextOf(input, run), received);
  if (chosen === undefined) return { kind: 'none', reason: 'no_script' };
  // No branch for him and no default: the script stops there, never improvised (ADR 0112 § 6).
  if (chosen === 'no_branch') return { kind: 'end', status: 'no_branch' };
  const step = toSend(input.conversationRef, script, next, chosen);
  // The agency's rhythm for this step when she plays her texts (ADR 0112 § 9), never below the code's own pace.
  const pace = Math.max(due.rhythm ?? 0, MIN_MESSAGES_BETWEEN_PAID_STEPS);
  if (
    step.kind === 'paid' &&
    last?.outcome === 'bought' &&
    input.hisMessagesSinceBought !== undefined &&
    input.hisMessagesSinceBought < pace
  )
    return { kind: 'none', reason: 'in_tension' };
  if (step.kind === 'paid') {
    // The cooldown is between two scripts, not between two steps of the same one: the staircase climbs in one session.
    // So is the pause after a purchase (ADR 0128 § 1): it stops a new script, never the next step of his.
    const decision = offerDecision({ ...input.offer, lastOfferAt: null, lastPurchaseAt: null });
    if (!decision.allowed) return { kind: 'none', reason: decision.reason };
    // The staircase (avenant du 27/11/2026): strictly above the last paid step he bought, else no paid step tonight.
    const lastBoughtMinor =
      run.steps.findLast((one) => one.kind === 'paid' && one.outcome === 'bought')?.priceMinor ?? null;
    const choice = stepPriceChoice({
      branchesMinor: step.priceMinor === null ? [] : [step.priceMinor],
      lastBoughtMinor,
      biggestPurchaseMinor: input.pricing?.biggestPurchaseMinor ?? null,
      setting: input.pricing?.setting,
    });
    const stepPrice = traceOf(step.stepIndex, choice, lastBoughtMinor);
    if (choice.kind === 'stop') return { kind: 'none', reason: choice.reason, stepPrice };
    return { kind: 'send_step', step, stepPrice };
  }
  return { kind: 'send_step', step };
}

/**
 * He bought a step of her script and fell silent (avenant du 24/12/2026 à l'ADR 0156): the bridge that follows the step,
 * offered, to send him once. Only when his run is open, its last step a paid one he bought, and the step due next is a
 * bridge with a branch for him; never a paid step, never a free step, never anything else. The run is already
 * reconciled with Reveal's history; what holds every step (care, frozen sales, a fragile fan) is read by the caller.
 */
export function silentBridgeStep(input: {
  readonly conversationRef: string;
  readonly run: ScriptRun;
  readonly script: PlatformScriptView;
  readonly catalogue: readonly PlatformScriptView[];
  readonly history: ScriptHistoryView;
  readonly spentMinor?: number;
}): ScriptStepToSend | null {
  const { run, script } = input;
  const last = current(run);
  if (run.status !== 'open' || last?.kind !== 'paid' || last.outcome !== 'bought') return null;
  const next = nextStepIndex(run, script);
  if (typeof next !== 'number') return null;
  const due = script.steps[next];
  if (due === undefined) return null;
  const received = receivedMediaRefs([script, ...input.catalogue], input.history);
  const chosen = stepChoiceOf(due, branchContextOf(input, run), received);
  if (chosen === undefined || chosen === 'no_branch') return null;
  const step = toSend(input.conversationRef, script, next, chosen);
  return step.kind === 'bridge' ? step : null;
}

/** The staircase's decision as the copilot keeps it with the draft. */
function traceOf(stepIndex: number, choice: StepPriceChoice, lastBoughtMinor: number | null): StepPriceTrace {
  return {
    stepIndex,
    priceMinor: choice.kind === 'offer' ? choice.priceMinor : null,
    reason: choice.reason,
    previousPaidMinor: lastBoughtMinor,
    capMinor: choice.capMinor,
  };
}

function startDecision(input: NextScriptStepInput, history: ScriptHistoryView): ScriptStepDecision {
  if (input.careMode) return { kind: 'none', reason: 'held' };
  // The teasing opens the script: it waits for the cooldown like a paid step (Charles, 12/11).
  const decision = offerDecision({
    ...input.offer,
    lastOfferAt: later(input.offer.lastOfferAt, input.latest?.run.startedAt ?? null),
  });
  if (!decision.allowed && decision.reason !== 'low_desire') return { kind: 'none', reason: decision.reason };
  // Hot, sexualizing and free, or no teaser: a teaser sent spends the script, which never plays again (Charles, 13/11).
  const gate = input.startGate;
  // Active selling: the score of the moment replaced his desire in the policy; without it read, nothing opens.
  if (gate === undefined && activeSelling(input.offer.limits)) return { kind: 'none', reason: 'low_desire' };
  // Closed without a reason never happens; it stays closed if it did (fail closed).
  if (gate !== undefined && !gate.open) {
    return { kind: 'wait', reason: gate.missing[0] ?? 'availability_unconfirmed' };
  }
  if (!decision.allowed) return { kind: 'none', reason: decision.reason };
  const options = {
    moment: input.moment,
    history,
    ...(input.language !== undefined && { language: input.language }),
  };
  const pricing = input.pricing;
  const branch = branchContextOf(input, null);
  const permitted = permittedScripts(input.catalogue, {
    ...options,
    ...(pricing !== undefined && { pricing }),
    ...(branch.spentMinor !== undefined && { branch: { spentMinor: branch.spentMinor } }),
  });
  if (permitted.length === 0) {
    // Her scripts are there but all start above his means (avenant du 27/11/2026): none opens, said as such.
    if (pricing !== undefined && permittedScripts(input.catalogue, options).length > 0)
      return { kind: 'none', reason: 'capped_at_start' };
    // Only where a script would open now (gate open, desire at the threshold, no pause): ADR 0150 § 9.
    return { kind: 'none', reason: input.catalogue.length === 0 ? 'no_script' : 'scripts_exhausted' };
  }
  // The brain picks the one that fits him; the code checks it is one of them, or nothing opens (fail closed).
  const script = permitted.find((candidate) => candidate.scriptRef === input.brainPick);
  if (script === undefined) return { kind: 'none', reason: 'no_pick' };
  const chosen = stepChoiceOf(script.steps[0], branch, receivedMediaRefs(input.catalogue, history));
  // `permittedScripts` already kept out a first step with no branch for him.
  if (chosen === undefined || chosen === 'no_branch') return { kind: 'none', reason: 'no_script' };
  const step = toSend(input.conversationRef, script, 0, chosen);
  if (step.kind !== 'paid' || step.priceMinor === null) return { kind: 'start', script, step };
  // A script that opens on a paid step: the start's cap is already checked (`permittedScripts`), said for the copilot.
  const choice = stepPriceChoice({
    branchesMinor: [step.priceMinor],
    lastBoughtMinor: null,
    biggestPurchaseMinor: pricing?.biggestPurchaseMinor ?? null,
    setting: pricing?.setting,
  });
  return { kind: 'start', script, step, stepPrice: traceOf(0, choice, null) };
}
