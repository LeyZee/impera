import { useId, type JSX } from 'react';

import {
  BLUSH,
  BROWS,
  BROWS_RAISED,
  FX,
  HAPPY_EYES,
  LIPS,
  NOSE,
  SMILE,
  backOf,
  defsOf,
  eyesOf,
  laurelOf,
} from './art';
import type { LyahMood } from './mood';
import './lyah-mascot.css';

/** The head leans while she thinks or dozes; the animations rock it around that pose. */
const POSE: Partial<Record<LyahMood, string>> = {
  thinking: 'rotate(-6 50 58)',
  asleep: 'rotate(5 50 58)',
};

/**
 * Lyah's face (Charles, 04/12/2026): a little marble head with a dancer's bun and the logo's neon laurel, alive in each
 * mood (she looks around, tilts her head, blinks, smiles). SVG and CSS only, still under « réduire les animations ».
 * Decorative unless given a label: the control beside her already says her state in words. Never shown to a fan.
 */
export function LyahMascot({
  mood,
  className,
  label,
}: {
  mood: LyahMood;
  className?: string;
  /** Said to screen readers; without it she is decoration. */
  label?: string;
}): JSX.Element {
  // useId gives « :r1: »: colons break `url(#…)`, so the id keeps letters and digits only.
  const id = `lyah${useId().replace(/[^a-zA-Z0-9]/gu, '')}`;
  const pose = POSE[mood];
  return (
    <svg
      className={`lyah-mascot${className === undefined ? '' : ` ${className}`}`}
      data-mood={mood}
      viewBox="0 0 100 100"
      xmlns="http://www.w3.org/2000/svg"
      {...(label === undefined ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label })}
    >
      {defsOf(id)}
      <g className="lyah-mascot__head">
        <g className="lyah-mascot__tilt">
          <g transform={pose}>
            {backOf(id)}
            {mood === 'needs_you' ? BROWS_RAISED : BROWS}
            {BLUSH}
            <g className="lyah-mascot__look">
              <g className="lyah-mascot__eyes">{eyesOf(id)[mood]}</g>
              {mood === 'idle' ? (
                <g className="lyah-mascot__eyes-happy" opacity="0">
                  {HAPPY_EYES}
                </g>
              ) : null}
            </g>
            {NOSE}
            <g className="lyah-mascot__lips">{LIPS[mood]}</g>
            {mood === 'idle' ? (
              <g className="lyah-mascot__smile" opacity="0">
                {SMILE}
              </g>
            ) : null}
            {laurelOf(id, mood === 'asleep')}
          </g>
        </g>
      </g>
      <g className="lyah-mascot__fx">{FX[mood]}</g>
    </svg>
  );
}
