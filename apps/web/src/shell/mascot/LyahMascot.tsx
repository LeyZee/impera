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
  compactLaurelOf,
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

/** Larger eyes, lips and effects for the bar, scaled around their own centre (Design, 04/12: readable at 26 px). */
const ZOOM = {
  eyes: 'translate(50 61) scale(1.32) translate(-50 -61)',
  lips: 'translate(50 75.5) scale(1.7) translate(-50 -75.5)',
  fx: 'translate(84 16) scale(1.6) translate(-84 -16)',
} as const;

/**
 * Lyah's face (Charles, 04/12/2026): a little marble head with a dancer's bun and the logo's neon laurel, alive in each
 * mood (she looks around, tilts her head, blinks, smiles). SVG and CSS only, still under « réduire les animations ».
 * `compact` is the bar's drawing: larger eyes and lips, no brows nor nose, fewer laurel leaves, no badge (the pill keeps
 * its tone dot beside her). `calm` keeps her breathing and blinking at rest, the large moves for an event. Decorative
 * unless given a label: the control beside her already says her state in words. Never shown to a fan.
 */
export function LyahMascot({
  mood,
  className,
  label,
  compact = false,
  calm = false,
}: {
  mood: LyahMood;
  className?: string;
  /** Said to screen readers; without it she is decoration. */
  label?: string;
  compact?: boolean;
  calm?: boolean;
}): JSX.Element {
  // useId gives « :r1: »: colons break `url(#…)`, so the id keeps letters and digits only.
  const id = `lyah${useId().replace(/[^a-zA-Z0-9]/gu, '')}`;
  const classes = ['lyah-mascot', calm ? 'lyah-mascot--calm' : null, className ?? null]
    .filter(Boolean)
    .join(' ');
  const fx = compact && mood === 'needs_you' ? null : FX[mood];
  return (
    <svg
      className={classes}
      data-mood={mood}
      viewBox="0 0 100 100"
      xmlns="http://www.w3.org/2000/svg"
      {...(label === undefined ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label })}
    >
      {defsOf(id)}
      <g className="lyah-mascot__head">
        <g className="lyah-mascot__tilt">
          <g transform={POSE[mood]}>
            {backOf(id)}
            {compact ? null : mood === 'needs_you' ? BROWS_RAISED : BROWS}
            {BLUSH}
            <g transform={compact ? ZOOM.eyes : undefined}>
              <g className="lyah-mascot__look">
                <g className="lyah-mascot__eyes">{eyesOf(id)[mood]}</g>
                {mood === 'idle' ? (
                  <g className="lyah-mascot__eyes-happy" opacity="0">
                    {HAPPY_EYES}
                  </g>
                ) : null}
              </g>
            </g>
            {compact ? null : NOSE}
            <g transform={compact ? ZOOM.lips : undefined}>
              <g className="lyah-mascot__lips">{LIPS[mood]}</g>
              {mood === 'idle' ? (
                <g className="lyah-mascot__smile" opacity="0">
                  {SMILE}
                </g>
              ) : null}
            </g>
            {compact ? compactLaurelOf(id, mood === 'asleep') : laurelOf(id, mood === 'asleep')}
          </g>
        </g>
      </g>
      <g transform={compact ? ZOOM.fx : undefined}>
        <g className="lyah-mascot__fx">{fx}</g>
      </g>
    </svg>
  );
}
