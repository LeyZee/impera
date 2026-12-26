import { describe, expect, it } from 'vitest';

import { checkVoiceOutput, DEFAULT_GUARD_SETTINGS } from '../guards';
import type { PlatformScriptView } from '../script-run';
import { MAX_SHOOT_SECONDS, shootOf } from '../script-shoot';
import type { ScriptTurn } from '../script-turn';
import { checkStockMedia } from '../stock-media';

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

const NOW = new Date('2026-11-12T21:00:00Z');

describe('shootOf', () => {
  it('starts a shoot as long as the video of the paid step she brings', () => {
    expect(shootOf(turn(script(47)), NOW)).toEqual({ phase: 'starts', seconds: 47 });
  });

  it('gives nothing for a step whose video length is unknown, a photo, or past the technical bound', () => {
    expect(shootOf(turn(script()), NOW)).toBeUndefined();
    expect(shootOf(turn(script(0)), NOW)).toBeUndefined();
    expect(shootOf(turn(script(MAX_SHOOT_SECONDS + 1)), NOW)).toBeUndefined();
  });

  it('gives nothing for an offered step', () => {
    expect(shootOf(turn(script(47, 'free'), 'step-1', 'free'), NOW)).toBeUndefined();
  });

  it('gives nothing when another branch than the one measured goes', () => {
    expect(shootOf(turn(script(47), 'step-1-b'), NOW)).toBeUndefined();
  });

  it('gives nothing without a step decided', () => {
    expect(shootOf(undefined, NOW)).toBeUndefined();
    expect(
      shootOf({ ...turn(script(47)), decision: { kind: 'none', reason: 'no_script' } }, NOW),
    ).toBeUndefined();
  });
});

describe('a shoot his message cut short', () => {
  it('goes on, never announced again, until the first one ends', () => {
    const since = new Date(NOW.getTime() - 12_000);
    expect(shootOf({ ...turn(script(47)), resentSince: since }, NOW)).toEqual({
      phase: 'ongoing',
      seconds: 35,
    });
  });

  it('is over once the video’s length has passed: the step goes at once', () => {
    const since = new Date(NOW.getTime() - 47_000);
    expect(shootOf({ ...turn(script(47)), resentSince: since }, NOW)).toBeUndefined();
  });
});

describe('her words on the step whose shoot she announces', () => {
  it('let « je la tourne pour toi » through, and still read his request or his name', () => {
    expect(checkStockMedia(['je la tourne rien que pour toi'], true)).toEqual([]);
    expect(checkStockMedia(['je la tourne rien que pour toi'])).toHaveLength(1);
    expect(checkStockMedia(['je fais exactement ce que tu m’as demandé'], true)).toHaveLength(1);
    expect(checkStockMedia(['je gémis ton prénom'], true)).toHaveLength(1);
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

  it('passes while code holds the step for her shoot', () => {
    expect(waiting({ shooting: true })).toEqual([]);
  });
});
