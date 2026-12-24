import { describe, expect, it } from 'vitest';

import {
  applyScriptRunEvent,
  openScriptRun,
  type PlatformScriptView,
  type ScriptHistoryView,
  type ScriptRun,
  type ScriptRunEvent,
} from '../script-run';
import { silentBridgeTurn } from '../script-turn';

const NOW = new Date('2026-11-12T21:00:00Z');
const BEFORE = new Date('2026-11-12T20:40:00Z');

/** A made-up script: teasing (0), a paid step (1), a bridge (2), a paid step (3). */
const NIGHT: PlatformScriptView = {
  scriptRef: 'script-night',
  moment: 'night',
  description: 'Soirée de démonstration',
  steps: [
    { stepRef: 'tease', kind: 'free', priceMinor: null, mediaRefs: [] },
    { stepRef: 'first', kind: 'paid', priceMinor: 1_000, mediaRefs: [] },
    { stepRef: 'bridge', kind: 'bridge', priceMinor: null, mediaRefs: ['media-bridge'] },
    { stepRef: 'second', kind: 'paid', priceMinor: 2_000, mediaRefs: [] },
  ],
  mediaValidated: true,
  descriptionValidated: true,
  touchesLimits: false,
};

const history = (sent: number[], bought: number[] = []): ScriptHistoryView => ({
  scripts: [{ scriptRef: NIGHT.scriptRef, sentStepIndexes: sent, boughtStepIndexes: bought }],
});

function played(events: readonly ScriptRunEvent[], script: PlatformScriptView = NIGHT): ScriptRun {
  let run = openScriptRun(script.scriptRef, BEFORE);
  for (const event of events) {
    const result = applyScriptRunEvent(run, script, event);
    if (!result.ok) throw new Error(result.fault);
    run = result.run;
  }
  return run;
}

const offered = played([
  { type: 'step_sent', stepIndex: 0, at: BEFORE },
  { type: 'step_sent', stepIndex: 1, at: BEFORE },
]);

const base = {
  now: NOW,
  conversationRef: 'conv-demo',
  latest: offered,
  catalogue: [NIGHT],
  history: history([0, 1], [1]),
  cooldownHours: 10,
  timeZone: 'Europe/Paris',
};

describe('the bridge after his silent purchase (avenant du 24/12/2026 à l’ADR 0156)', () => {
  it('sends the bridge that follows the step he bought, on his run as Reveal says it', () => {
    const turn = silentBridgeTurn(base);
    expect(turn?.decision).toMatchObject({
      kind: 'send_step',
      step: { stepIndex: 2, stepRef: 'bridge', kind: 'bridge', priceMinor: null },
    });
    expect(turn?.script).toBe(NIGHT);
    expect(turn?.moved?.run.steps.at(-1)).toMatchObject({ stepIndex: 2, kind: 'bridge', outcome: 'sent' });
    expect(turn?.moved?.events).toContainEqual({ type: 'script_step_sent', stepIndex: 2 });
  });

  it('offers nothing when he did not buy, when Reveal cannot be read, or when his run ended', () => {
    expect(silentBridgeTurn({ ...base, history: history([0, 1]) })).toBeNull();
    expect(silentBridgeTurn({ ...base, history: null })).toBeNull();
    expect(silentBridgeTurn({ ...base, latest: null })).toBeNull();
    const refused = played([
      { type: 'step_sent', stepIndex: 0, at: BEFORE },
      { type: 'step_sent', stepIndex: 1, at: BEFORE },
      { type: 'refused', at: BEFORE },
    ]);
    expect(silentBridgeTurn({ ...base, latest: refused })).toBeNull();
  });

  it('never sends a paid step nor a free one in its place', () => {
    const straight: PlatformScriptView = {
      ...NIGHT,
      steps: NIGHT.steps.filter((step) => step.kind !== 'bridge'),
    };
    const straightOffered = played(
      [
        { type: 'step_sent', stepIndex: 0, at: BEFORE },
        { type: 'step_sent', stepIndex: 1, at: BEFORE },
      ],
      straight,
    );
    expect(silentBridgeTurn({ ...base, catalogue: [straight], latest: straightOffered })).toBeNull();
    const free: PlatformScriptView = {
      ...NIGHT,
      steps: NIGHT.steps.map((step) => (step.kind === 'bridge' ? { ...step, kind: 'free' as const } : step)),
    };
    expect(silentBridgeTurn({ ...base, catalogue: [free] })).toBeNull();
  });

  it('offers it once: with the bridge already sent, nothing more', () => {
    const turn = silentBridgeTurn(base);
    const again = silentBridgeTurn({
      ...base,
      latest: turn?.moved?.run ?? null,
      history: history([0, 1, 2], [1]),
    });
    expect(again).toBeNull();
  });

  it('offers nothing for a script no longer in her catalogue', () => {
    expect(silentBridgeTurn({ ...base, catalogue: [] })).toBeNull();
  });
});
