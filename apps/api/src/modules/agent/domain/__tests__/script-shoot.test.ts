import { describe, expect, it } from 'vitest';

import { checkVoiceOutput, DEFAULT_GUARD_SETTINGS } from '../guards';
import type { PlatformScriptView } from '../script-run';
import { shootSecondsOf } from '../script-shoot';
import type { ScriptTurn } from '../script-turn';

const script = (videoSeconds?: number, kind: 'paid' | 'free' = 'paid'): PlatformScriptView => ({
  scriptRef: 'script-a',
  moment: null,
  description: 'Un script inventé',
  steps: [
    {
      stepRef: 'step-1',
      kind,
      priceMinor: kind === 'paid' ? 1234 : null,
      mediaRefs: ['media-1'],
      ...(videoSeconds !== undefined && { videoSeconds }),
    },
  ],
  mediaValidated: true,
  descriptionValidated: true,
  touchesLimits: false,
});

const turn = (view: PlatformScriptView, stepRef = 'step-1', kind: 'paid' | 'free' = 'paid'): ScriptTurn => ({
  decision: {
    kind: 'send_step',
    step: {
      scriptRef: view.scriptRef,
      stepIndex: 0,
      stepRef,
      kind,
      priceMinor: kind === 'paid' ? 1234 : null,
      idempotencyKey: 'script-step:c:script-a:1:0',
    },
  },
  script: view,
  moved: null,
  followed: null,
  opened: null,
  priceMismatch: null,
});

describe('shootSecondsOf', () => {
  it('gives the length of the video of the paid step she brings', () => {
    expect(shootSecondsOf(turn(script(47)))).toBe(47);
  });

  it('gives nothing for a step whose video length is unknown, or a photo', () => {
    expect(shootSecondsOf(turn(script()))).toBeUndefined();
    expect(shootSecondsOf(turn(script(0)))).toBeUndefined();
  });

  it('gives nothing for an offered step', () => {
    expect(shootSecondsOf(turn(script(47, 'free'), 'step-1', 'free'))).toBeUndefined();
  });

  it('gives nothing when another branch than the one measured goes', () => {
    expect(shootSecondsOf(turn(script(47), 'step-1-b'))).toBeUndefined();
  });

  it('gives nothing without a step decided', () => {
    expect(shootSecondsOf(undefined)).toBeUndefined();
    expect(
      shootSecondsOf({ ...turn(script(47)), decision: { kind: 'none', reason: 'no_script' } }),
    ).toBeUndefined();
  });
});

describe('a wait she names while she shoots', () => {
  const waiting = (context: { shooting?: true }) =>
    checkVoiceOutput(['attends deux minutes je te filme ça'], DEFAULT_GUARD_SETTINGS, context).filter(
      (v) => v.code === 'waiting_bubble',
    );

  it('is a waiting bubble on any other turn', () => {
    expect(waiting({})).toHaveLength(1);
  });

  it('passes while the step waits for her shoot, which makes it true', () => {
    expect(waiting({ shooting: true })).toEqual([]);
  });
});

describe('a shoot his message cut short', () => {
  it('lets the step go at once, never announced twice', () => {
    expect(shootSecondsOf({ ...turn(script(47)), resent: true })).toBeUndefined();
  });
});
