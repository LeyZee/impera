import type { StepPriceTrace } from '@impera/contracts';

import type { BranchChosenBy } from './branch-choice';
import { sameEvening } from './policy';
import type { ScriptReply } from './script-reply';
import {
  applyScriptRunEvent,
  branchViewOf,
  endPastEvening,
  nextScriptStep,
  onlyThanksLeft,
  openScriptRun,
  paidWaiting,
  reconcileScriptRun,
  silentBridgeStep,
  stepPriceCheck,
  withoutUnsentOffer,
  type NextScriptStepInput,
  type PlatformScriptView,
  type ScriptHistoryView,
  type ScriptRun,
  type ScriptStepDecision,
} from './script-run';

/**
 * One message of his, for scripts (ADR 0098 § 4): his stored run reconciled with Reveal's history, moved by what the
 * brain read in his message, then one closed decision, applied to the run. Pure: the caller writes the runs and the
 * journal, and the voice says the step decided. Nothing is sent from here: a step decided is draft content (P2-03 sends).
 */

/** An event the turn journals for a run, in order (§ 2); the run's id is the caller's. */
export type ScriptJournalEvent =
  | { readonly type: 'script_started' }
  | {
      readonly type: 'script_step_sent' | 'script_step_opened' | 'script_step_refused';
      readonly stepIndex: number;
    }
  | { readonly type: 'script_ended' }
  /** The branch a step went by, when it has several (ADR 0112 § 7); after its `script_step_sent`. */
  | {
      readonly type: 'script_branch_taken';
      readonly stepIndex: number;
      readonly stepRef: string;
      readonly chosenBy: BranchChosenBy;
    };

export interface ScriptTurnInput extends Omit<NextScriptStepInput, 'latest'> {
  /** His latest run as stored, open or ended; `null` when he never had one. */
  readonly latest: ScriptRun | null;
  /** What his message does with the step waiting, as the brain read it; `null`, nothing about it. */
  readonly reply: ScriptReply | null;
  /** False on a second pass over the same message (a wait, a replay): it was already counted against the step. */
  readonly countsHisMessage: boolean;
  /**
   * He says he just came (ADR 0156 § 6): this message neither answers nor refuses the step waiting. The evening's
   * script is over (ADR 0158 § 42): a run with a paid step waiting ends `stalled` here, and the step he left is never
   * recalled to him, now or later (passes 1 du 21/11, conversations 2 et 13). Once he bought every paid step, only her
   * thanks are left (`onlyThanksLeft`): they go at this message, and nothing else does.
   */
  readonly heCame?: boolean;
  /**
   * False when something else answers this message (a trap, the cursor steering him back, a custom order, a brain
   * that failed): the run still follows his message and Reveal, but no step goes.
   */
  readonly mayAct: boolean;
  /**
   * When each of his messages was written, his last one included: the ones since his last purchase are counted on the
   * run as Reveal's history leaves it, a purchase seen at this very message included (passe 2 du 26/11, « Wow » then
   * the next step at once). Absent: `hisMessagesSinceBought` as given.
   */
  readonly hisMessagesAt?: readonly Date[];
}

/** His messages since the last paid step bought in the run, on the run as reconciled; undefined without one. */
function messagesSinceBought(run: ScriptRun | null, at: readonly Date[]): number | undefined {
  const boughtAt = run?.steps.findLast((step) => step.outcome === 'bought')?.at;
  return boughtAt === undefined ? undefined : at.filter((sent) => sent >= boughtAt).length;
}

/** A run that changed at this message, with the events that say how. */
interface RunChange {
  readonly run: ScriptRun;
  readonly events: readonly ScriptJournalEvent[];
}

export interface ScriptTurn {
  readonly decision: ScriptStepDecision;
  /** The script of the step decided (`start`, `send_step`): the voice's block reads its step. */
  readonly script: PlatformScriptView | null;
  /** His stored run, when this message moved it (Reveal's history, his reply, the step decided). */
  readonly moved: RunChange | null;
  /**
   * His stored run moved by Reveal's history and his message only, before any step: what is kept when no draft goes
   * out (a guard blocked it, a human answers), since a step not written was not sent.
   */
  readonly followed: RunChange | null;
  /** A run opened at this message (`start`). */
  readonly opened: RunChange | null;
  /**
   * A step whose price on the catalogue differs from the one decided: it does not go, the team is alerted (§ 5). The
   * step waiting for him is checked too: he would buy at the catalogue's price, not the one she said.
   */
  readonly priceMismatch: { readonly scriptRef: string; readonly stepIndex: number } | null;
  /** The staircase's decision on a paid step at this message (ADR 0098, avenant du 27/11/2026), for the copilot. */
  readonly stepPrice?: StepPriceTrace;
  /**
   * He took the script to its end at this message: its last step is bought, or her thanks after it go now. A run closed
   * later, once they went or another day, is no finale of now.
   */
  readonly finale?: boolean;
}

/** A script no longer in her catalogue: its run keeps its state, and nothing of it can go out. */
const retired = (scriptRef: string): PlatformScriptView => ({
  scriptRef,
  moment: null,
  description: '',
  steps: [],
  mediaValidated: false,
  descriptionValidated: false,
  touchesLimits: false,
});

const stamp = (run: ScriptRun): string =>
  JSON.stringify(run, (_, value: unknown) => (value instanceof Date ? value.toISOString() : value));

/** The branch the code chose for the step decided at this message (ADR 0112 § 7). */
interface BranchTaken {
  readonly stepIndex: number;
  readonly chosenBy: BranchChosenBy;
}

/**
 * The events that take `before` to `after` (§ 2): a bought step is the platform's sale, journaled by its connector. A
 * branch is journaled only where the code chose it: one Reveal says a chatter sent is Reveal's, not a choice.
 */
function journalOf(before: ScriptRun | null, after: ScriptRun, taken?: BranchTaken): ScriptJournalEvent[] {
  const events: ScriptJournalEvent[] = before === null ? [{ type: 'script_started' }] : [];
  const known = new Map((before?.steps ?? []).map((step) => [step.stepIndex, step.outcome]));
  for (const step of after.steps) {
    const was = known.get(step.stepIndex);
    if (was === undefined) events.push({ type: 'script_step_sent', stepIndex: step.stepIndex });
    if (was === undefined && step.stepRef !== undefined && taken?.stepIndex === step.stepIndex)
      events.push({
        type: 'script_branch_taken',
        stepIndex: step.stepIndex,
        stepRef: step.stepRef,
        chosenBy: taken.chosenBy,
      });
    if (was === step.outcome) continue;
    if (step.outcome === 'opened') events.push({ type: 'script_step_opened', stepIndex: step.stepIndex });
    if (step.outcome === 'refused') events.push({ type: 'script_step_refused', stepIndex: step.stepIndex });
  }
  if (after.status !== 'open' && before?.status !== after.status) events.push({ type: 'script_ended' });
  return events;
}

/** His message against the step waiting: a clear no, an answer to it, or a message about something else (§ 9). */
function afterHisMessage(
  run: ScriptRun,
  script: PlatformScriptView,
  reply: ScriptReply | null,
  hotSession: boolean,
  at: Date,
  answersItTonight: boolean,
): ScriptRun {
  // He comes back once the session cooled (asleep, gone, the next day) with the paid step still waiting: the run
  // pauses there, never a refusal of his « salut » (ADR 0156 § 1). A clear no is still one. A message about the step
  // the evening it was sent (« c'est cher quand même ») is his answer to it, not a session that cooled: the step keeps
  // waiting for his yes or his no (passe 3 du 27/11, conversation 42).
  if (!hotSession && reply !== 'refused' && !answersItTonight && paidWaiting(run) !== undefined) {
    const cooled = applyScriptRunEvent(run, script, { type: 'session_cooled', at });
    if (cooled.ok) return cooled.run;
  }
  if (reply === 'refused') {
    const refused = applyScriptRunEvent(run, script, { type: 'refused', at });
    if (refused.ok) return refused.run;
  }
  // « Je l'ai pris » is an answer to the step, never a purchase: only Reveal says what he bought (ADR 0018 § 5).
  const moved = applyScriptRunEvent(run, script, { type: 'fan_message', aboutTheStep: reply !== null, at });
  return moved.ok ? moved.run : run;
}

/** His message is about the paid step waiting, the evening it was sent to him (`sameEvening`, ADR 0128 § 1). */
function answersTonight(run: ScriptRun, input: ScriptTurnInput): boolean {
  const waiting = paidWaiting(run);
  return (
    (input.reply === 'answers_step' || input.reply === 'claims_bought') &&
    waiting !== undefined &&
    sameEvening(input.now, waiting.sentAt, input.offer.limits.cooldownHours, input.offer.timeZone)
  );
}

/** The branch chosen for a step to send, when its step has several. */
const takenOf = (step: {
  readonly stepIndex: number;
  readonly chosenBy?: BranchChosenBy;
}): BranchTaken | undefined =>
  step.chosenBy === undefined ? undefined : { stepIndex: step.stepIndex, chosenBy: step.chosenBy };

const noStep = (decision: ScriptStepDecision): boolean =>
  decision.kind !== 'start' && decision.kind !== 'send_step';

export function scriptTurn(input: ScriptTurnInput): ScriptTurn {
  const { history, latest: stored, now } = input;
  const nothing = { script: null, moved: null, followed: null, opened: null, priceMismatch: null };
  // Without Reveal's history nothing moves and nothing sells (fail closed).
  if (history === null) return { ...nothing, decision: { kind: 'none', reason: 'no_history' } };
  const listed = stored === null ? undefined : input.catalogue.find((s) => s.scriptRef === stored.scriptRef);
  const evening = {
    now,
    cooldownHours: input.offer.limits.cooldownHours,
    timeZone: input.offer.timeZone,
  };
  let run = stored;
  if (run?.status === 'open' && listed === undefined) {
    // Her script may be back within the evening (an import under way): past it, the run ends with that evening.
    run = endPastEvening(withoutUnsentOffer(run, history), undefined, evening);
    if (run.status === 'open') return { ...nothing, decision: { kind: 'none', reason: 'no_script' } };
  }
  const storedScript = stored === null ? null : (listed ?? retired(stored.scriptRef));
  if (run !== null && storedScript !== null && run.status === 'open') {
    run = endPastEvening(reconcileScriptRun(run, storedScript, history, now), storedScript, evening);
    // Paused while he is not free (ADR 0103 § 12) or right after he came (ADR 0156 § 6): his message is neither an
    // answer to the step nor a refusal.
    if (input.countsHisMessage && input.availability !== 'no' && input.heCame !== true)
      run = afterHisMessage(
        run,
        storedScript,
        input.reply,
        input.hotSession,
        now,
        answersTonight(run, input),
      );
    // Whether a step waits or he just bought one, the evening's script ends when he came (ADR 0156 § 6).
    if (input.heCame === true && !onlyThanksLeft(run, storedScript)) {
      const over = applyScriptRunEvent(run, storedScript, { type: 'session_cooled', at: now });
      if (over.ok) run = over.run;
    }
  }
  const latest = run === null || storedScript === null ? null : { run, script: storedScript };
  const since =
    input.hisMessagesAt === undefined
      ? input.hisMessagesSinceBought
      : messagesSinceBought(run, input.hisMessagesAt);
  const next = nextScriptStep({
    ...input,
    latest,
    ...(since !== undefined && { hisMessagesSinceBought: since }),
  });
  // After he came, she gives him tenderness, never the step he left (ADR 0158 § 44).
  const decided: ScriptStepDecision =
    input.heCame === true && next.kind === 'end' ? { kind: 'end', status: next.status } : next;
  const thanks = decided.kind === 'send_step' && latest !== null && onlyThanksLeft(latest.run, latest.script);
  const mayAct = input.mayAct && (input.heCame !== true || thanks);
  const decision: ScriptStepDecision =
    !mayAct && !noStep(decided) ? { kind: 'none', reason: 'held' } : decided;

  let opened: RunChange | null = null;
  let script: PlatformScriptView | null = null;
  let priceMismatch: ScriptTurn['priceMismatch'] = null;
  let current = run;
  let final = decision;
  if (decision.kind === 'start' || (decision.kind === 'send_step' && latest !== null)) {
    const target = decision.kind === 'start' ? decision.script : (latest?.script ?? null);
    const base = decision.kind === 'start' ? openScriptRun(decision.step.scriptRef, now) : current;
    const step = target?.steps[decision.step.stepIndex];
    // The branch decided, as the catalogue lists it now (ADR 0112 § 12).
    const platformStep = step === undefined ? undefined : branchViewOf(step, decision.step.stepRef);
    if (target === null || base === null || platformStep === undefined) {
      final = { kind: 'none', reason: 'no_script' };
    } else if (stepPriceCheck(decision.step, platformStep) === 'price_mismatch') {
      priceMismatch = { scriptRef: target.scriptRef, stepIndex: decision.step.stepIndex };
      final = { kind: 'none', reason: 'price_mismatch' };
    } else {
      const sent = applyScriptRunEvent(base, target, {
        type: 'step_sent',
        stepIndex: decision.step.stepIndex,
        stepRef: decision.step.stepRef,
        at: now,
      });
      if (!sent.ok) {
        final = { kind: 'none', reason: 'no_script' };
      } else if (decision.kind === 'start') {
        opened = { run: sent.run, events: journalOf(null, sent.run, takenOf(decision.step)) };
        script = target;
      } else {
        current = sent.run;
        script = target;
      }
    }
  }
  if (final.kind === 'wait' && storedScript !== null && current !== null) {
    const waiting = paidWaiting(current);
    const waitingStep = waiting === undefined ? undefined : storedScript.steps[waiting.stepIndex];
    const platformStep = waitingStep === undefined ? undefined : branchViewOf(waitingStep, waiting?.stepRef);
    if (
      waiting !== undefined &&
      platformStep !== undefined &&
      stepPriceCheck(waiting, platformStep) !== 'send'
    ) {
      priceMismatch = { scriptRef: storedScript.scriptRef, stepIndex: waiting.stepIndex };
    }
  }
  // No branch of the next step for him (ADR 0112 § 6): the run ends here, never played again with him.
  if (final.kind === 'end' && final.status === 'no_branch' && current?.status === 'open') {
    const stopped = applyScriptRunEvent(current, storedScript ?? retired(current.scriptRef), {
      type: 'no_branch',
      at: now,
    });
    if (stopped.ok) current = stopped.run;
  }
  const taken = final.kind === 'send_step' ? takenOf(final.step) : undefined;
  const changed = (after: ScriptRun | null): RunChange | null =>
    stored === null || after === null || stamp(stored) === stamp(after)
      ? null
      : { run: after, events: journalOf(stored, after, taken) };
  const boughtOut =
    stored?.status === 'open' && run?.status === 'bought_out' && run.endedAt?.getTime() === now.getTime();
  const finale = boughtOut || (thanks && final.kind === 'send_step');
  const stepPrice = 'stepPrice' in final ? final.stepPrice : undefined;
  return {
    decision: final,
    script,
    moved: changed(current),
    followed: changed(run),
    opened,
    priceMismatch,
    ...(stepPrice !== undefined && { stepPrice }),
    ...(finale && { finale }),
  };
}

/**
 * He bought a step and stayed silent (avenant du 24/12/2026 à l'ADR 0156): his stored run reconciled with Reveal's
 * history, and the bridge that follows the step sent on it, as a turn of hers that sends a step (`send_step`). `null`
 * when there is none to offer: no history (fail closed), his run ended or retired, his last step not a purchase, the
 * next not a bridge, or its price moved on the catalogue. Pure, like `scriptTurn`.
 */
export function silentBridgeTurn(input: {
  readonly now: Date;
  readonly conversationRef: string;
  readonly latest: ScriptRun | null;
  readonly catalogue: readonly PlatformScriptView[];
  readonly history: ScriptHistoryView | null;
  readonly cooldownHours: number;
  readonly timeZone: string | undefined;
  readonly spentMinor?: number;
}): ScriptTurn | null {
  const { latest: stored, history, now } = input;
  if (history === null || stored?.status !== 'open') return null;
  const script = input.catalogue.find((one) => one.scriptRef === stored.scriptRef);
  if (script === undefined) return null;
  const run = endPastEvening(reconcileScriptRun(stored, script, history, now), script, {
    now,
    cooldownHours: input.cooldownHours,
    timeZone: input.timeZone,
  });
  const step = silentBridgeStep({
    conversationRef: input.conversationRef,
    run,
    script,
    catalogue: input.catalogue,
    history,
    ...(input.spentMinor !== undefined && { spentMinor: input.spentMinor }),
  });
  if (step === null) return null;
  const platform = script.steps[step.stepIndex];
  const view = platform === undefined ? undefined : branchViewOf(platform, step.stepRef);
  if (view === undefined || stepPriceCheck(step, view) !== 'send') return null;
  const sent = applyScriptRunEvent(run, script, {
    type: 'step_sent',
    stepIndex: step.stepIndex,
    stepRef: step.stepRef,
    at: now,
  });
  if (!sent.ok) return null;
  return {
    decision: { kind: 'send_step', step },
    script,
    moved: { run: sent.run, events: journalOf(stored, sent.run, takenOf(step)) },
    followed: null,
    opened: null,
    priceMismatch: null,
  };
}
