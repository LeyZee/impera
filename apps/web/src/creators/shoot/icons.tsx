import type { JSX } from 'react';

import type { SourceIcon } from './model';

/*
 * The icons of her to-do (onglet « Tournage »), drawn as the Publications screen draws
 * them: X, Telegram and Instagram from their public glyphs, Reveal's own drawing. Decoration: the text beside them
 * names the network.
 */

const STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

/** The type of a medium on its thumbnail. */
export function TypeIcon({ icon }: { icon: SourceIcon }): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" className="sh-type" aria-hidden="true" {...STROKE}>
      {icon === 'photo' ? (
        <>
          <rect x="3" y="6" width="18" height="13" rx="3" />
          <circle cx="12" cy="12.5" r="3.2" />
        </>
      ) : icon === 'script' ? (
        <path d="M6 5h12M6 10h12M6 15h7" />
      ) : icon === 'gift' ? (
        <>
          <rect x="4" y="10" width="16" height="10" rx="2" />
          <path d="M12 10v10M3 7h18v3H3z" />
        </>
      ) : icon === 'life' ? (
        <circle cx="12" cy="12" r="8" strokeDasharray="3.2 2.6" />
      ) : (
        <path d="M8 5.5v13l11-6.5z" />
      )}
    </svg>
  );
}

export function LockIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...STROKE} strokeWidth={2.2}>
      <rect x="5" y="11" width="14" height="9" rx="2.5" />
      <path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3" />
    </svg>
  );
}

export function ChevronIcon({ open }: { open: boolean }): JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      {...STROKE}
      strokeWidth={2.2}
      className={open ? 'is-open' : undefined}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function CalendarIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...STROKE}>
      <rect x="4" y="5" width="16" height="15" rx="3" />
      <path d="M4 10h16M9 3v4M15 3v4" />
    </svg>
  );
}

export function PlusIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" {...STROKE} strokeWidth={2.2}>
      <path d="M12 6v12M6 12h12" />
    </svg>
  );
}

/** « ↺ »: a tame extract of a paid medium. */
export const EXTRACT_MARK = '↺';
