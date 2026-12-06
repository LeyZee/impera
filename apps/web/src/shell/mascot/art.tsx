// The drawing Charles validated on 04/12/2026 (Galet, dancer's bun, rosé marble), as shapes: each mood changes only
// its eyes, lips and effects. Colours are the drawing's own, as LevelInsignia's: an illustration, not the interface.
import type { JSX } from 'react';

import type { LyahMood } from './mood';

/** The gradients and the laurel's glow, prefixed by the instance's id so that two mascots never share one. */
export const defsOf = (id: string): JSX.Element => (
  <>
    <defs>
      <radialGradient id={`${id}m`} cx="40%" cy="35%" r="75%">
        <stop offset="0" stopColor="#fffdfc" />
        <stop offset=".65" stopColor="#f4ecec" />
        <stop offset="1" stopColor="#dccfd3" />
      </radialGradient>
      <linearGradient id={`${id}h`} x1="0" y1="0" x2=".3" y2="1">
        <stop offset="0" stopColor="#fbecee" />
        <stop offset="1" stopColor="#e4b9c3" />
      </linearGradient>
      <linearGradient id={`${id}l`} x1="0" y1="1" x2="1" y2="0">
        <stop offset="0" stopColor="#e3123f" />
        <stop offset=".55" stopColor="#ff2a4d" />
        <stop offset="1" stopColor="#ff8fa0" />
      </linearGradient>
      <linearGradient id={`${id}e`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#1b1016" />
        <stop offset=".7" stopColor="#3a2231" />
        <stop offset="1" stopColor="#6b3d55" />
      </linearGradient>
      <filter id={`${id}g`} x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="1.4" result="b" />
        <feMerge>
          <feMergeNode in="b" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
  </>
);

/** Her bun, her hair, her face: the same in every mood. */
export const backOf = (id: string): JSX.Element => (
  <>
    <path d="M41 24Q50 18 59 24L58 28L42 28Z" fill={`url(#${id}h)`} />
    <ellipse
      cx="50"
      cy="14.5"
      rx="12.5"
      ry="10.5"
      fill={`url(#${id}h)`}
      stroke="rgba(27,16,22,.14)"
      strokeWidth=".9"
    />
    <path
      d="M38.5 16Q39.5 5.5 51 5Q61.5 5.5 62.5 14.5Q62 23.5 51.5 24Q43.5 23.5 43.5 16Q44.5 10 51 10Q57 10.5 57 15.5Q56 19.5 51.5 19.5"
      fill="none"
      stroke="#c78f9d"
      strokeWidth=".9"
      strokeLinecap="round"
      opacity=".8"
    />
    <path
      d="M41.5 10.5Q46 5.8 53 6"
      fill="none"
      stroke="#fff"
      strokeWidth="1.3"
      strokeLinecap="round"
      opacity=".7"
    />
    <path
      d="M61 19C66 21 63.5 27 68.5 29"
      fill="none"
      stroke={`url(#${id}h)`}
      strokeWidth="1.4"
      strokeLinecap="round"
    />
    <path
      d="M50 21C73 21 88 36 88 56C88 64 86 70 81 73Q50 62 19 73C14 70 12 64 12 56C12 36 27 21 50 21Z"
      fill={`url(#${id}h)`}
      stroke="rgba(27,16,22,.14)"
      strokeWidth=".9"
    />
    <path
      d="M50 30C70 30 82 42 82 58C82 74 66 89 50 90C34 89 18 74 18 58C18 42 30 30 50 30Z"
      fill={`url(#${id}m)`}
      stroke="rgba(27,16,22,.14)"
      strokeWidth=".9"
    />
    <path
      d="M50 27C40 27 25 31 19 46C18 50 18 54 19 57C21 50 25 44 32 41C39 38 46 37 50 32C54 37 61 38 68 41C75 44 79 50 81 57C82 54 82 50 81 46C75 31 60 27 50 27Z"
      fill={`url(#${id}h)`}
    />
    <path
      d="M48 30C40 31 30 35 24 44M47 33C40 35 32 38 27 45M52 30C60 31 70 35 76 44M53 33C60 35 68 38 73 45"
      fill="none"
      stroke="#c78f9d"
      strokeWidth=".9"
      strokeLinecap="round"
      opacity=".75"
    />
    <path
      d="M27 39Q34 33.5 43 33"
      fill="none"
      stroke="#fff"
      strokeWidth="1.4"
      strokeLinecap="round"
      opacity=".55"
    />
    <path
      d="M73 39Q66 33.5 57 33"
      fill="none"
      stroke="#fff"
      strokeWidth="1.4"
      strokeLinecap="round"
      opacity=".55"
    />
    <path
      d="M19.5 52C15 58 21 63 17 69C14.5 73 16.5 77 19.5 78"
      fill="none"
      stroke={`url(#${id}h)`}
      strokeWidth="2.6"
      strokeLinecap="round"
    />
    <path
      d="M80.5 52C85 58 79 63 83 69C85.5 73 83.5 77 80.5 78"
      fill="none"
      stroke={`url(#${id}h)`}
      strokeWidth="2.6"
      strokeLinecap="round"
    />
  </>
);

export const BROWS = (
  <>
    <path
      d="M32 50Q37 47 43 49"
      fill="none"
      stroke="#1b1016"
      strokeWidth="1.1"
      strokeLinecap="round"
      opacity=".55"
    />
    <path
      d="M32 50Q37 47 43 49"
      transform="matrix(-1 0 0 1 100 0)"
      fill="none"
      stroke="#1b1016"
      strokeWidth="1.1"
      strokeLinecap="round"
      opacity=".55"
    />
  </>
);
export const BROWS_RAISED = (
  <>
    <path
      d="M32 48Q37 44.5 43 47"
      fill="none"
      stroke="#1b1016"
      strokeWidth="1.1"
      strokeLinecap="round"
      opacity=".55"
    />
    <path
      d="M32 48Q37 44.5 43 47"
      transform="matrix(-1 0 0 1 100 0)"
      fill="none"
      stroke="#1b1016"
      strokeWidth="1.1"
      strokeLinecap="round"
      opacity=".55"
    />
  </>
);
export const BLUSH = (
  <>
    <g className="lyah-mascot__blush" opacity=".4">
      <ellipse cx="30" cy="70" rx="5.5" ry="3" fill="#f29aab" />
      <ellipse cx="70" cy="70" rx="5.5" ry="3" fill="#f29aab" />
    </g>
  </>
);
export const NOSE = (
  <>
    <path
      d="M50.6 66.5Q51.6 68.6 50 69.2"
      fill="none"
      stroke="#c8b4bb"
      strokeWidth=".9"
      strokeLinecap="round"
    />
  </>
);
export const SMILE = (
  <>
    <path d="M45.6 74Q50 78.4 54.4 74Q50 76 45.6 74Z" fill="#c45c74" />
  </>
);

export const eyesOf = (id: string): Readonly<Record<LyahMood, JSX.Element>> => ({
  idle: (
    <>
      <ellipse cx="38.5" cy="61" rx="5.4" ry="6.6" fill={`url(#${id}e)`} />
      <circle cx="36.9" cy="58.5" r="2.1" fill="#fff" />
      <circle cx="40.4" cy="63.6" r="0.9" fill="#fff" opacity=".8" />
      <path
        d="M43.5 57.4Q39.5 52.9 31.9 58.2"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M31.9 58.2q-1.6 -0.4 -2.6 -2.2"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M33.7 56.6q-1.2 -0.6 -1.8 -2.4"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      <ellipse cx="61.5" cy="61" rx="5.4" ry="6.6" fill={`url(#${id}e)`} />
      <circle cx="59.9" cy="58.5" r="2.1" fill="#fff" />
      <circle cx="63.4" cy="63.6" r="0.9" fill="#fff" opacity=".8" />
      <path
        d="M56.5 57.4Q60.5 52.9 68.1 58.2"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M68.1 58.2q1.6 -0.4 2.6 -2.2"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M66.3 56.6q1.2 -0.6 1.8 -2.4"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </>
  ),
  writing: (
    <>
      <ellipse cx="39.9" cy="62.8" rx="5.4" ry="6.6" fill={`url(#${id}e)`} />
      <circle cx="38.3" cy="60.3" r="2.1" fill="#fff" />
      <circle cx="41.8" cy="65.4" r="0.9" fill="#fff" opacity=".8" />
      <path
        d="M43.5 57.4Q39.5 52.9 31.9 58.2"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M31.9 58.2q-1.6 -0.4 -2.6 -2.2"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M33.7 56.6q-1.2 -0.6 -1.8 -2.4"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      <ellipse cx="62.9" cy="62.8" rx="5.4" ry="6.6" fill={`url(#${id}e)`} />
      <circle cx="61.3" cy="60.3" r="2.1" fill="#fff" />
      <circle cx="64.8" cy="65.4" r="0.9" fill="#fff" opacity=".8" />
      <path
        d="M56.5 57.4Q60.5 52.9 68.1 58.2"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M68.1 58.2q1.6 -0.4 2.6 -2.2"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M66.3 56.6q1.2 -0.6 1.8 -2.4"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </>
  ),
  thinking: (
    <>
      <ellipse cx="39.5" cy="58.4" rx="5.4" ry="6.6" fill={`url(#${id}e)`} />
      <circle cx="37.9" cy="55.9" r="2.1" fill="#fff" />
      <circle cx="41.4" cy="61.0" r="0.9" fill="#fff" opacity=".8" />
      <path
        d="M43.5 57.4Q39.5 52.9 31.9 58.2"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M31.9 58.2q-1.6 -0.4 -2.6 -2.2"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M33.7 56.6q-1.2 -0.6 -1.8 -2.4"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      <ellipse cx="62.5" cy="58.4" rx="5.4" ry="6.6" fill={`url(#${id}e)`} />
      <circle cx="60.9" cy="55.9" r="2.1" fill="#fff" />
      <circle cx="64.4" cy="61.0" r="0.9" fill="#fff" opacity=".8" />
      <path
        d="M56.5 57.4Q60.5 52.9 68.1 58.2"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M68.1 58.2q1.6 -0.4 2.6 -2.2"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M66.3 56.6q1.2 -0.6 1.8 -2.4"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </>
  ),
  asleep: (
    <>
      <path d="M32.6 61Q38.5 66 44.4 61" fill="none" stroke="#1b1016" strokeWidth="2" strokeLinecap="round" />
      <path d="M32.5 61.6l-2.4 1.8" stroke="#1b1016" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M35.1 63.6l-1.4 2.2" stroke="#1b1016" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M55.6 61Q61.5 66 67.4 61" fill="none" stroke="#1b1016" strokeWidth="2" strokeLinecap="round" />
      <path d="M67.5 61.6l2.4 1.8" stroke="#1b1016" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M64.9 63.6l1.4 2.2" stroke="#1b1016" strokeWidth="1.5" strokeLinecap="round" />
    </>
  ),
  needs_you: (
    <>
      <ellipse cx="38.5" cy="61" rx="6.0" ry="7.4" fill={`url(#${id}e)`} />
      <circle cx="36.7" cy="58.2" r="2.3" fill="#fff" />
      <circle cx="40.6" cy="64.0" r="1.0" fill="#fff" opacity=".8" />
      <path
        d="M44.1 56.9Q39.5 52.0 31.3 57.9"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M31.3 57.9q-1.6 -0.4 -2.6 -2.2"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M33.1 56.3q-1.2 -0.6 -1.8 -2.4"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      <ellipse cx="61.5" cy="61" rx="6.0" ry="7.4" fill={`url(#${id}e)`} />
      <circle cx="59.7" cy="58.2" r="2.3" fill="#fff" />
      <circle cx="63.6" cy="64.0" r="1.0" fill="#fff" opacity=".8" />
      <path
        d="M55.9 56.9Q60.5 52.0 68.7 57.9"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M68.7 57.9q1.6 -0.4 2.6 -2.2"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M66.9 56.3q1.2 -0.6 1.8 -2.4"
        fill="none"
        stroke="#1b1016"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </>
  ),
  happy: (
    <>
      <path
        d="M32.6 63Q38.5 56 44.4 63"
        fill="none"
        stroke="#1b1016"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path d="M32.5 62.4l-2.6 -1.6" stroke="#1b1016" strokeWidth="1.5" strokeLinecap="round" />
      <path
        d="M55.6 63Q61.5 56 67.4 63"
        fill="none"
        stroke="#1b1016"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path d="M67.5 62.4l2.6 -1.6" stroke="#1b1016" strokeWidth="1.5" strokeLinecap="round" />
    </>
  ),
});

export const HAPPY_EYES: JSX.Element = (
  <>
    <path d="M32.6 63Q38.5 56 44.4 63" fill="none" stroke="#1b1016" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M32.5 62.4l-2.6 -1.6" stroke="#1b1016" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M55.6 63Q61.5 56 67.4 63" fill="none" stroke="#1b1016" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M67.5 62.4l2.6 -1.6" stroke="#1b1016" strokeWidth="1.5" strokeLinecap="round" />
  </>
);

export const LIPS: Readonly<Record<LyahMood, JSX.Element>> = {
  idle: (
    <>
      <path d="M46.4 74.6Q48.4 73.2 50 74.2Q51.6 73.2 53.6 74.6Q50 75.6 46.4 74.6Z" fill="#c45c74" />
      <path d="M46.6 74.8Q50 75.8 53.4 74.8Q52.4 77.6 50 77.6Q47.6 77.6 46.6 74.8Z" fill="#e08a9c" />
    </>
  ),
  writing: (
    <>
      <path d="M46.4 74.6Q48.4 73.2 50 74.2Q51.6 73.2 53.6 74.6Q50 75.6 46.4 74.6Z" fill="#c45c74" />
      <path d="M46.6 74.8Q50 75.8 53.4 74.8Q52.4 77.6 50 77.6Q47.6 77.6 46.6 74.8Z" fill="#e08a9c" />
    </>
  ),
  thinking: (
    <>
      <path d="M47 75.6Q50.5 74.6 53.5 74.4Q51 77 47 75.6Z" fill="#d06d84" />
    </>
  ),
  asleep: (
    <>
      <path d="M46.4 74.6Q48.4 73.2 50 74.2Q51.6 73.2 53.6 74.6Q50 75.6 46.4 74.6Z" fill="#c45c74" />
      <path d="M46.6 74.8Q50 75.8 53.4 74.8Q52.4 77.6 50 77.6Q47.6 77.6 46.6 74.8Z" fill="#e08a9c" />
    </>
  ),
  needs_you: (
    <>
      <ellipse cx="50" cy="75.5" rx="2.3" ry="2.7" fill="#b84a63" />
      <ellipse cx="50" cy="76.4" rx="1.2" ry="1.2" fill="#7a2a3e" />
    </>
  ),
  happy: (
    <>
      <path d="M45 73.5Q50 74.6 55 73.5Q53.6 79 50 79Q46.4 79 45 73.5Z" fill="#b84a63" />
      <path d="M47 77.4Q50 76.4 53 77.4Q51.6 79 50 79Q48.4 79 47 77.4Z" fill="#f0a3b2" />
    </>
  ),
};

export const laurelOf = (id: string, dim: boolean): JSX.Element =>
  dim ? (
    <>
      <g className="lyah-mascot__laurel" fill={`url(#${id}l)`} opacity=".38">
        <path d="M18 57Q14 30 41 27" fill="none" stroke="#b80a30" strokeWidth="1.6" strokeLinecap="round" />
        <g transform="translate(17.6 53.8) rotate(-124.8) scale(0.93)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(17.5 48.6) rotate(-57.0) scale(0.91)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(18.1 44.0) rotate(-107.5) scale(0.88)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(19.5 39.9) rotate(-36.2) scale(0.85)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(21.5 36.3) rotate(-83.7) scale(0.83)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(24.3 33.3) rotate(-11.1) scale(0.80)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(27.8 30.9) rotate(-59.4) scale(0.77)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(32.0 29.0) rotate(10.5) scale(0.75)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(36.9 27.6) rotate(-41.3) scale(0.72)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(41.0 27.0) rotate(-14.3) scale(.8)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <path d="M82 57Q86 30 59 27" fill="none" stroke="#b80a30" strokeWidth="1.6" strokeLinecap="round" />
        <g transform="translate(82.4 53.8) rotate(-55.2) scale(0.93)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(82.5 48.6) rotate(-123.0) scale(0.91)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(81.9 44.0) rotate(-72.5) scale(0.88)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(80.5 39.9) rotate(-143.8) scale(0.85)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(78.5 36.3) rotate(-96.3) scale(0.83)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(75.7 33.3) rotate(-168.9) scale(0.80)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(72.2 30.9) rotate(-120.6) scale(0.77)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(68.0 29.0) rotate(-190.5) scale(0.75)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(63.1 27.6) rotate(-138.7) scale(0.72)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(59.0 27.0) rotate(-165.7) scale(.8)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
      </g>
    </>
  ) : (
    <>
      <g className="lyah-mascot__laurel" fill={`url(#${id}l)`} filter={`url(#${id}g)`}>
        <path d="M18 57Q14 30 41 27" fill="none" stroke="#b80a30" strokeWidth="1.6" strokeLinecap="round" />
        <g transform="translate(17.6 53.8) rotate(-124.8) scale(0.93)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(17.5 48.6) rotate(-57.0) scale(0.91)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(18.1 44.0) rotate(-107.5) scale(0.88)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(19.5 39.9) rotate(-36.2) scale(0.85)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(21.5 36.3) rotate(-83.7) scale(0.83)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(24.3 33.3) rotate(-11.1) scale(0.80)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(27.8 30.9) rotate(-59.4) scale(0.77)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(32.0 29.0) rotate(10.5) scale(0.75)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(36.9 27.6) rotate(-41.3) scale(0.72)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(41.0 27.0) rotate(-14.3) scale(.8)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <path d="M82 57Q86 30 59 27" fill="none" stroke="#b80a30" strokeWidth="1.6" strokeLinecap="round" />
        <g transform="translate(82.4 53.8) rotate(-55.2) scale(0.93)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(82.5 48.6) rotate(-123.0) scale(0.91)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(81.9 44.0) rotate(-72.5) scale(0.88)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(80.5 39.9) rotate(-143.8) scale(0.85)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(78.5 36.3) rotate(-96.3) scale(0.83)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(75.7 33.3) rotate(-168.9) scale(0.80)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(72.2 30.9) rotate(-120.6) scale(0.77)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(68.0 29.0) rotate(-190.5) scale(0.75)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(63.1 27.6) rotate(-138.7) scale(0.72)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
        <g transform="translate(59.0 27.0) rotate(-165.7) scale(.8)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
          <path d="M1.5 0L9.2 0" stroke="#ffe3e8" strokeWidth=".45" opacity=".75" />
        </g>
      </g>
    </>
  );

/** The laurel for the bar: fewer, larger leaves, no veins, readable at 28 px. */
export const compactLaurelOf = (id: string, dim: boolean): JSX.Element =>
  dim ? (
    <>
      <g className="lyah-mascot__laurel" fill={`url(#${id}l)`} opacity=".38">
        <path d="M18 57Q14 30 41 27" fill="none" stroke="#b80a30" strokeWidth="1.6" strokeLinecap="round" />
        <g transform="translate(17.6 53.8) rotate(-124.8) scale(1.08)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(18.1 44.0) rotate(-47.5) scale(1.01)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(21.5 36.3) rotate(-83.7) scale(0.95)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(27.8 30.9) rotate(0.6) scale(0.89)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(36.9 27.6) rotate(-41.3) scale(0.83)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(41.0 27.0) rotate(-14.3) scale(.8)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <path d="M82 57Q86 30 59 27" fill="none" stroke="#b80a30" strokeWidth="1.6" strokeLinecap="round" />
        <g transform="translate(82.4 53.8) rotate(-55.2) scale(1.08)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(81.9 44.0) rotate(-132.5) scale(1.01)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(78.5 36.3) rotate(-96.3) scale(0.95)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(72.2 30.9) rotate(-180.6) scale(0.89)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(63.1 27.6) rotate(-138.7) scale(0.83)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(59.0 27.0) rotate(-165.7) scale(.8)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
      </g>
    </>
  ) : (
    <>
      <g className="lyah-mascot__laurel" fill={`url(#${id}l)`} filter={`url(#${id}g)`}>
        <path d="M18 57Q14 30 41 27" fill="none" stroke="#b80a30" strokeWidth="1.6" strokeLinecap="round" />
        <g transform="translate(17.6 53.8) rotate(-124.8) scale(1.08)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(18.1 44.0) rotate(-47.5) scale(1.01)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(21.5 36.3) rotate(-83.7) scale(0.95)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(27.8 30.9) rotate(0.6) scale(0.89)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(36.9 27.6) rotate(-41.3) scale(0.83)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(41.0 27.0) rotate(-14.3) scale(.8)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <path d="M82 57Q86 30 59 27" fill="none" stroke="#b80a30" strokeWidth="1.6" strokeLinecap="round" />
        <g transform="translate(82.4 53.8) rotate(-55.2) scale(1.08)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(81.9 44.0) rotate(-132.5) scale(1.01)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(78.5 36.3) rotate(-96.3) scale(0.95)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(72.2 30.9) rotate(-180.6) scale(0.89)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(63.1 27.6) rotate(-138.7) scale(0.83)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
        <g transform="translate(59.0 27.0) rotate(-165.7) scale(.8)">
          <path d="M0 0C2.5 -4.2 7.5 -4.4 11 0C7.5 4.4 2.5 4.2 0 0Z" />
        </g>
      </g>
    </>
  );

export const FX: Readonly<Record<LyahMood, JSX.Element | null>> = {
  idle: <></>,
  writing: (
    <>
      <g>
        <rect x="75" y="8" width="22" height="12" rx="6" fill="#2a2230" />
        <circle
          className="lyah-mascot__dot"
          style={{ animationDelay: '0.00s' }}
          cx="81"
          cy="14"
          r="1.7"
          fill="#f8f3f4"
        />
        <circle
          className="lyah-mascot__dot"
          style={{ animationDelay: '0.18s' }}
          cx="86"
          cy="14"
          r="1.7"
          fill="#f8f3f4"
        />
        <circle
          className="lyah-mascot__dot"
          style={{ animationDelay: '0.36s' }}
          cx="91"
          cy="14"
          r="1.7"
          fill="#f8f3f4"
        />
      </g>
    </>
  ),
  thinking: (
    <>
      <circle
        className="lyah-mascot__thought"
        style={{ animationDelay: '0.0s' }}
        cx="80"
        cy="20"
        r="1.2"
        fill="#9b9197"
      />
      <circle
        className="lyah-mascot__thought"
        style={{ animationDelay: '0.3s' }}
        cx="85"
        cy="15"
        r="1.9"
        fill="#9b9197"
      />
      <circle
        className="lyah-mascot__thought"
        style={{ animationDelay: '0.6s' }}
        cx="90"
        cy="10"
        r="2.5999999999999996"
        fill="#9b9197"
      />
    </>
  ),
  asleep: (
    <>
      <text
        className="lyah-mascot__z"
        x="82"
        y="18"
        fontFamily="Geist, Inter, sans-serif"
        fontWeight="700"
        fontSize="11"
        fill="#9b9197"
      >
        z
      </text>
      <text
        className="lyah-mascot__z lyah-mascot__z--late"
        x="89"
        y="11"
        fontFamily="Geist, Inter, sans-serif"
        fontWeight="700"
        fontSize="7"
        fill="#9b9197"
      >
        z
      </text>
    </>
  ),
  needs_you: (
    <>
      <g className="lyah-mascot__badge">
        <circle cx="86" cy="14" r="7" fill="#ffa340" />
        <rect x="84.8" y="9.8" width="2.4" height="5" rx="1.2" fill="#1b1016" />
        <circle cx="86" cy="17" r="1.3" fill="#1b1016" />
      </g>
    </>
  ),
  happy: (
    <>
      <path
        d="M86 9Q86 14 91 14Q86 14 86 19Q86 14 81 14Q86 14 86 9Z"
        fill="#e8c37a"
        className="lyah-mascot__star"
      />
      <path
        d="M78 19Q78 22 81 22Q78 22 78 25Q78 22 75 22Q78 22 78 19Z"
        fill="#e8c37a"
        className="lyah-mascot__star"
      />
    </>
  ),
};
