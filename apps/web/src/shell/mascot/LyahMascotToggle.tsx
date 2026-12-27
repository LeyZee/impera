import type { JSX } from 'react';

import { LyahMascot } from './LyahMascot';
import { setLyahMascot, useLyahMascot } from './preference';

/**
 * « Visage de Lyah » in the account's menu, where the accounts without Moi find their appearance: her face beside the
 * bar's dot, or the dot alone. Off by default, one choice of this browser. Moi › Compte has its own line.
 */
export function LyahMascotToggle({ className }: { className?: string }): JSX.Element {
  const on = useLyahMascot();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Visage de Lyah"
      className={`lyah-mascot-item${className === undefined ? '' : ` ${className}`}`}
      data-on={on}
      onClick={() => {
        setLyahMascot(!on);
      }}
    >
      <LyahMascot mood="idle" compact calm className="lyah-mascot--item" />
      <span className="nv-rail__blur-label" aria-hidden="true">
        Visage de Lyah
      </span>
      <span className="nv-rail__blur-state nv-swap" key={String(on)} aria-hidden="true">
        {on ? 'Affiché' : 'Masqué'}
      </span>
    </button>
  );
}
