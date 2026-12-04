import type { JSX } from 'react';

import { LyahMascot } from './LyahMascot';
import { setLyahMascot, useLyahMascot } from './preference';

/**
 * « Visage de Lyah »: her face beside the bar's dot, or the dot alone. Off by default, one choice of this browser.
 * `panel` is Moi › Préférences; `menu` is the account's menu, where the accounts without Moi find their appearance: the
 * owner sees the pill and has no Moi.
 */
export function LyahMascotToggle({
  variant = 'panel',
  className,
}: {
  variant?: 'panel' | 'menu';
  className?: string;
}): JSX.Element {
  const on = useLyahMascot();
  if (variant === 'menu') {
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
  return (
    <div className="lyah-mascot-choice">
      <LyahMascot mood="idle" className="lyah-mascot--preview" />
      <label className="lyah-mascot-choice__switch">
        <span>{on ? 'Affiché' : 'Masqué'}</span>
        <input
          type="checkbox"
          role="switch"
          className="nv-switch"
          checked={on}
          aria-label={`Visage de Lyah : ${on ? 'affiché' : 'masqué'}`}
          onChange={(event) => {
            setLyahMascot(event.target.checked);
          }}
        />
      </label>
    </div>
  );
}
