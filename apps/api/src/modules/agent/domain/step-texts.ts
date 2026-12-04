import type { ScriptAfterMediaTrigger } from '@impera/contracts';

import type { ScriptRun } from './script-run';

/**
 * The texts the agency wrote around a step's media in the editor (ADR 0112 § 4, § 9 bis), each empty when not
 * written. Base texts only: the voice adapts them to what he just said, keeps their sense and never promises more than
 * the media holds. The offer text that goes with the bundle is the platform's, never one of these. Pure.
 */
export interface StepTexts {
  /** Before the media: what brings the step. */
  readonly teaser: string;
  /** Just after the step left: it is no nudge. */
  readonly justAfter: string;
  /** A paid step he has not read. */
  readonly unread: string;
  /** A paid step he read and did not buy. */
  readonly readNotBought: string;
}

/** Whether he read the step's message (Reveal says it of a message, never of a media); `unknown` when not told. */
export type FanReadState = 'read' | 'unread' | 'unknown';

const written = (text: string): string | null => (text.trim() === '' ? null : text.trim());

/** The teaser to adapt before the step, `null` when the agency wrote none. */
export function teaserOf(texts: StepTexts | undefined): string | null {
  return texts === undefined ? null : written(texts.teaser);
}

/**
 * The base text of a message after the media (ADR 0112 § 9 bis), `null` when there is none to send:
 * - « juste après », whatever the step;
 * - the nudge, a paid step only: « pas lu » to a fan who has not read it, « lu, pas acheté » to one who did. Not told
 *   whether he read it, she says « lu, pas acheté », which reads right either way (« je l'ai encore sur moi »), else
 *   « pas lu »: one nudge at most, the first that fits.
 */
export function afterMediaText(
  texts: StepTexts | undefined,
  trigger: ScriptAfterMediaTrigger,
  read: FanReadState,
  paid: boolean,
): string | null {
  if (texts === undefined) return null;
  if (trigger === 'just_after') return written(texts.justAfter);
  if (!paid) return null;
  if (read === 'unread') return written(texts.unread);
  if (read === 'read') return written(texts.readNotBought);
  return written(texts.readNotBought) ?? written(texts.unread);
}

export type AfterMediaSkip = 'run_closed' | 'run_moved' | 'not_paid' | 'bought' | 'refused';

/**
 * Whether a message after the media still applies to his run (ADR 0112 § 9 bis): the run is open, on that script, its
 * last step is the one the message follows; a nudge only while that paid step waits, neither bought nor refused. What
 * else stops it (a message of his since, a human, care, her hours) is read by the job and the composer.
 */
export function afterMediaApplies(
  run: ScriptRun | null,
  target: {
    readonly scriptRef: string;
    readonly stepIndex: number;
    readonly trigger: ScriptAfterMediaTrigger;
  },
): { readonly ok: true; readonly paid: boolean } | { readonly ok: false; readonly reason: AfterMediaSkip } {
  if (run?.status !== 'open') return { ok: false, reason: 'run_closed' };
  const last = run.steps.at(-1);
  if (run.scriptRef !== target.scriptRef || last?.stepIndex !== target.stepIndex)
    return { ok: false, reason: 'run_moved' };
  const paid = last.kind === 'paid';
  if (target.trigger === 'just_after') return { ok: true, paid };
  if (!paid) return { ok: false, reason: 'not_paid' };
  if (last.outcome === 'bought') return { ok: false, reason: 'bought' };
  if (last.outcome === 'refused') return { ok: false, reason: 'refused' };
  return { ok: true, paid };
}
