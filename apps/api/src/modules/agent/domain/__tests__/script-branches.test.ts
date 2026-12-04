import { describe, expect, it } from 'vitest';

import { chooseBranch, type ScriptBranchView } from '../branch-choice';
import type { OfferContext } from '../policy';
import {
  applyScriptRunEvent,
  nextScriptStep,
  openScriptRun,
  permittedScripts,
  reconcileScriptRun,
  type NextScriptStepInput,
  type PlatformScriptView,
  type ScriptHistoryView,
  type ScriptRun,
  type ScriptRunEvent,
} from '../script-run';
import { scriptTurn } from '../script-turn';

/* Everything here is invented (ADR 0010): refs, media, prices and spends are arbitrary, never the agency's. */
const NOW = new Date('2026-12-04T21:00:00Z');
const at = (minutes: number): Date => new Date(NOW.getTime() + minutes * 60_000);

const branch = (
  stepRef: string,
  priceMinor: number,
  condition: ScriptBranchView['condition'],
  mediaRefs: readonly string[] = [`media-${stepRef}`],
): ScriptBranchView => ({ stepRef, kind: 'paid', priceMinor, mediaRefs, condition });

const DEFAULT_B = branch('b-plain', 1_300, { kind: 'none' });
const PREMIUM_B = branch('b-premium', 2_100, {
  kind: 'structured',
  rule: { kind: 'spent_at_least', amountMinor: 4_700, currency: 'EUR' },
});
const AFTER_A = branch('c-follow', 2_900, {
  kind: 'structured',
  rule: { kind: 'previous_branch', stepRef: 'b-premium' },
});
const ONLY_IF_PREMIUM: ScriptBranchView[] = [AFTER_A];

/** A made-up script: an offered teaser (0), then a paid step of two branches (1), then a paid step (2). */
const BRANCHED: PlatformScriptView = {
  scriptRef: 'script-branched',
  moment: null,
  description: 'Une soirée inventée, à deux chemins',
  steps: [
    { stepRef: 'a-tease', kind: 'free', priceMinor: null, mediaRefs: ['media-a'] },
    {
      stepRef: DEFAULT_B.stepRef,
      kind: 'paid',
      priceMinor: DEFAULT_B.priceMinor,
      mediaRefs: [...DEFAULT_B.mediaRefs, ...PREMIUM_B.mediaRefs],
      branches: [PREMIUM_B, DEFAULT_B],
    },
    { stepRef: 'c-end', kind: 'paid', priceMinor: 3_100, mediaRefs: ['media-c'] },
  ],
  mediaValidated: true,
  descriptionValidated: true,
  touchesLimits: false,
};

const offer: OfferContext = {
  now: NOW,
  lastOfferAt: null,
  desire: 80,
  fanAsksForPaid: false,
  hasNoBudget: false,
  risks: [],
  flags: { ageConfirmedAt: '2026-10-01T10:00:00Z' },
  limits: { cooldownHours: 10, minDesire: 70 },
};

const NO_HISTORY: ScriptHistoryView = { scripts: [] };
/** Reveal says the teaser went: his run is past it (ADR 0018 § 5). */
const TEASED: ScriptHistoryView = {
  scripts: [
    { scriptRef: 'script-branched', sentStepIndexes: [0], boughtStepIndexes: [], sentStepRefs: ['a-tease'] },
  ],
};

const base: NextScriptStepInput = {
  now: NOW,
  conversationRef: 'conv-demo',
  latest: null,
  catalogue: [BRANCHED],
  history: NO_HISTORY,
  moment: 'night',
  hotSession: true,
  brainPick: BRANCHED.scriptRef,
  offer,
  careMode: false,
};

function play(events: readonly ScriptRunEvent[], script: PlatformScriptView = BRANCHED): ScriptRun {
  let run = openScriptRun(script.scriptRef, NOW);
  for (const event of events) {
    const result = applyScriptRunEvent(run, script, event);
    if (!result.ok) throw new Error(`${event.type}: ${result.fault}`);
    run = result.run;
  }
  return run;
}

/** A step of the made-up script, which has it. */
function stepOf(index: number): PlatformScriptView['steps'][number] {
  const step = BRANCHED.steps[index];
  if (step === undefined) throw new Error(`no step ${String(index)}`);
  return step;
}

/** His run once the teaser left: step 1, of two branches, is due. */
const teased = play([{ type: 'step_sent', stepIndex: 0, at: at(-5) }]);

describe('chooseBranch (ADR 0112 § 6)', () => {
  it('takes the first structured condition that holds, else the default, in the agency’s order', () => {
    const branches = [PREMIUM_B, DEFAULT_B];
    expect(chooseBranch(branches, { spentMinor: 4_700, takenRefs: new Set() })).toEqual({
      kind: 'branch',
      branch: PREMIUM_B,
      chosenBy: 'structured',
    });
    expect(chooseBranch(branches, { spentMinor: 4_699, takenRefs: new Set() })).toEqual({
      kind: 'branch',
      branch: DEFAULT_B,
      chosenBy: 'default',
    });
    // His spend unknown: a rule on it never holds.
    expect(chooseBranch(branches, { takenRefs: new Set() })).toMatchObject({ chosenBy: 'default' });
  });

  it('reads the branch he went by before, and stops when nothing applies and none is the default', () => {
    expect(chooseBranch(ONLY_IF_PREMIUM, { takenRefs: new Set(['b-premium']) })).toMatchObject({
      kind: 'branch',
      chosenBy: 'structured',
    });
    expect(chooseBranch(ONLY_IF_PREMIUM, { takenRefs: new Set(['b-plain']) })).toEqual({ kind: 'no_branch' });
  });

  it('never chooses a branch whose media he already received, nor one whose condition is in text', () => {
    const received = new Set(PREMIUM_B.mediaRefs);
    expect(
      chooseBranch([PREMIUM_B, DEFAULT_B], { spentMinor: 9_000, takenRefs: new Set() }, received),
    ).toMatchObject({ branch: DEFAULT_B });
    const text = branch('b-text', 1_700, { kind: 'text', text: 'S’il a dit aimer la dentelle inventée' });
    expect(chooseBranch([text], { takenRefs: new Set() })).toEqual({ kind: 'no_branch' });
  });
});

describe('the branches of a step in his run (ADR 0112 §§ 6, 12)', () => {
  it('sends the premium branch to a fan who spent enough, the default one to the others, with how it was chosen', () => {
    const latest = { run: teased, script: BRANCHED };
    expect(nextScriptStep({ ...base, latest, spentMinor: 5_000 })).toMatchObject({
      kind: 'send_step',
      step: { stepIndex: 1, stepRef: 'b-premium', priceMinor: 2_100, chosenBy: 'structured' },
    });
    const plain = nextScriptStep({ ...base, latest, spentMinor: 100 });
    expect(plain).toMatchObject({
      kind: 'send_step',
      step: { stepIndex: 1, stepRef: 'b-plain', priceMinor: 1_300, chosenBy: 'default' },
    });
    // One key per step, never per branch: a replay never sends a second branch of the same step.
    expect(plain.kind === 'send_step' ? plain.step.idempotencyKey : '').toBe(
      'script-step:conv-demo:script-branched:1:1',
    );
  });

  it('keeps the branch sent in the run, at its own price, and the next step reads it', () => {
    const run = play([
      { type: 'step_sent', stepIndex: 0, at: at(-5) },
      { type: 'step_sent', stepIndex: 1, stepRef: 'b-premium', at: at(-4) },
    ]);
    expect(run.steps[1]).toMatchObject({
      stepIndex: 1,
      stepRef: 'b-premium',
      kind: 'paid',
      priceMinor: 2_100,
    });
    // A linear step keeps no ref: as before branches.
    expect(run.steps[0]).not.toHaveProperty('stepRef');
    const follow: PlatformScriptView = {
      ...BRANCHED,
      steps: [
        ...BRANCHED.steps.slice(0, 2),
        {
          stepRef: 'c-follow',
          kind: 'paid',
          priceMinor: 2_900,
          mediaRefs: ['media-c-follow'],
          branches: [AFTER_A],
        },
      ],
    };
    const bought = applyScriptRunEvent(run, follow, { type: 'step_bought', stepIndex: 1, at: at(-3) });
    if (!bought.ok) throw new Error(bought.fault);
    expect(nextScriptStep({ ...base, latest: { run: bought.run, script: follow } })).toMatchObject({
      kind: 'send_step',
      step: { stepIndex: 2, stepRef: 'c-follow', chosenBy: 'structured' },
    });
  });

  it('stops the run, never improvising, when no branch of the next step applies and none is the default', () => {
    const premiumOnly: PlatformScriptView = {
      ...BRANCHED,
      steps: [stepOf(0), { ...stepOf(1), branches: [PREMIUM_B, AFTER_A] }],
    };
    const latest = {
      run: play([{ type: 'step_sent', stepIndex: 0, at: at(-5) }], premiumOnly),
      script: premiumOnly,
    };
    expect(nextScriptStep({ ...base, latest, spentMinor: 10 })).toEqual({ kind: 'end', status: 'no_branch' });
    const stopped = applyScriptRunEvent(latest.run, premiumOnly, { type: 'no_branch', at: NOW });
    expect(stopped).toMatchObject({ ok: true, run: { status: 'no_branch', endedAt: NOW } });
  });

  it('chooses only at the turn the step is due: a cold session or a held fan decide nothing', () => {
    const latest = { run: teased, script: BRANCHED };
    expect(nextScriptStep({ ...base, latest, hotSession: false })).toEqual({
      kind: 'none',
      reason: 'cold_session',
    });
  });

  it('opens no script whose first step has no branch for him', () => {
    const firstPremium: PlatformScriptView = {
      ...BRANCHED,
      steps: [{ ...stepOf(1), branches: [PREMIUM_B, AFTER_A] }, stepOf(2)],
    };
    const options = { moment: 'night' as const, history: NO_HISTORY };
    expect(permittedScripts([firstPremium], options)).toEqual([]);
    expect(permittedScripts([firstPremium], { ...options, branch: { spentMinor: 4_700 } })).toEqual([
      firstPremium,
    ]);
  });

  it('lets Reveal win on the branch: the one it says went is the run’s, at its price', () => {
    const run = play([
      { type: 'step_sent', stepIndex: 0, at: at(-5) },
      { type: 'step_sent', stepIndex: 1, stepRef: 'b-plain', at: at(-4) },
    ]);
    const seen: ScriptHistoryView = {
      scripts: [
        {
          scriptRef: BRANCHED.scriptRef,
          sentStepIndexes: [0, 1],
          boughtStepIndexes: [],
          sentStepRefs: ['a-tease', 'b-premium'],
        },
      ],
    };
    expect(reconcileScriptRun(run, BRANCHED, seen, NOW).steps[1]).toMatchObject({
      stepRef: 'b-premium',
      priceMinor: 2_100,
    });
  });

  it('journals the branch the code chose after its step, and the run’s end when none applies', () => {
    const turn = scriptTurn({
      ...base,
      history: TEASED,
      latest: teased,
      reply: null,
      countsHisMessage: false,
      mayAct: true,
      spentMinor: 5_000,
    });
    expect(turn.moved?.events).toEqual([
      { type: 'script_step_sent', stepIndex: 1 },
      { type: 'script_branch_taken', stepIndex: 1, stepRef: 'b-premium', chosenBy: 'structured' },
    ]);
    const premiumOnly: PlatformScriptView = {
      ...BRANCHED,
      steps: [stepOf(0), { ...stepOf(1), branches: [PREMIUM_B, AFTER_A] }],
    };
    const ended = scriptTurn({
      ...base,
      history: TEASED,
      catalogue: [premiumOnly],
      latest: play([{ type: 'step_sent', stepIndex: 0, at: at(-5) }], premiumOnly),
      reply: null,
      countsHisMessage: false,
      mayAct: true,
    });
    expect(ended.decision).toEqual({ kind: 'end', status: 'no_branch' });
    expect(ended.moved?.run.status).toBe('no_branch');
    expect(ended.moved?.events).toEqual([{ type: 'script_ended' }]);
  });
});
