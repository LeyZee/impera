import type { JSX } from 'react';

/** The few strokes of the structures screen, drawn as the navigation's (24 px grid, 1.75 stroke, `currentColor`). */
export type ScIconName = 'up' | 'down' | 'close' | 'plus';

const PATHS: Readonly<Record<ScIconName, JSX.Element>> = {
  up: <path d="m6 14 6-6 6 6" />,
  down: <path d="m6 10 6 6 6-6" />,
  close: <path d="M7 7l10 10M17 7 7 17" />,
  plus: <path d="M12 5v14M5 12h14" />,
};

export function ScIcon({ name, size = 16 }: { name: ScIconName; size?: number }): JSX.Element {
  return (
    <svg
      className="st-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
