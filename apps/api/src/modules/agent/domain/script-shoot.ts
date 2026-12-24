import type { ScriptTurn } from './script-turn';

/**
 * A technical bound on a video's length, against a length the vault sync misread: past it, no shoot is announced and
 * the step goes as before (Sécurité, relecture de #1406). Not a rule of the method: no real video of a step lasts that
 * long.
 */
export const MAX_SHOOT_SECONDS = 1_800;

/** Her shoot of the step: it starts now, announced, or it is still under way after his message cut its send short. */
export interface ScriptShoot {
  readonly phase: 'starts' | 'ongoing';
  /** How long code holds the step after her words. */
  readonly seconds: number;
}

/**
 * The shoot she announces (avenant du 24/12/2026 à l'ADR 0098, Charles 23/12): before a paid step that sends a video,
 * she says she shoots it now and what she films, and code holds the step as long as the video lasts. Only a paid step
 * whose videos all have a known length, within the technical bound, sent by its first branch (the one whose length the
 * catalogue read); a photo, a video of unknown length or another branch: no shoot, the step goes as before.
 *
 * A step whose send his message cut short (`resentSince`) is never announced again: while the first shoot runs, she
 * answers him and the step goes when it ends; once it ended, the step goes at once. Pure.
 */
export function shootOf(turn: ScriptTurn | undefined, now: Date): ScriptShoot | undefined {
  const decision = turn?.decision;
  if (decision?.kind !== 'start' && decision?.kind !== 'send_step') return undefined;
  if (decision.step.kind !== 'paid') return undefined;
  const step = turn?.script?.steps[decision.step.stepIndex];
  if (step?.stepRef !== decision.step.stepRef) return undefined;
  const video = step.videoSeconds;
  if (video === undefined || video <= 0 || video > MAX_SHOOT_SECONDS) return undefined;
  const since = turn?.resentSince;
  if (since === undefined) return { phase: 'starts', seconds: video };
  const left = Math.ceil((since.getTime() + video * 1000 - now.getTime()) / 1000);
  return left > 0 ? { phase: 'ongoing', seconds: left } : undefined;
}
