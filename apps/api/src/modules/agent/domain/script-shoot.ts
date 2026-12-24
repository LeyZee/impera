import type { ScriptTurn } from './script-turn';

/**
 * « Je te la tourne » (avenant du 24/12/2026 à l'ADR 0098, Charles 23/12): before a paid step that sends a video, she may
 * tell him she shoots it now and say what she films; the step then goes once the video's length has passed, never
 * sooner, so the wait she names is true. Only a paid step whose videos all have a known length, sent by its first
 * branch (the one whose length the catalogue read); a photo, a video of unknown length or another branch: no shoot, the
 * step goes as before. A step whose shoot his message cut short (`resent`) goes at once, never announced twice. Pure.
 */
export function shootSecondsOf(turn: ScriptTurn | undefined): number | undefined {
  const decision = turn?.decision;
  if (decision?.kind !== 'start' && decision?.kind !== 'send_step') return undefined;
  if (decision.step.kind !== 'paid' || turn?.resent === true) return undefined;
  const step = turn?.script?.steps[decision.step.stepIndex];
  if (step?.stepRef !== decision.step.stepRef) return undefined;
  const seconds = step.videoSeconds;
  return seconds !== undefined && seconds > 0 ? seconds : undefined;
}
