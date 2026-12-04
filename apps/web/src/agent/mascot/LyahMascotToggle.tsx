import type { JSX } from 'react';

import { LyahMascot } from './LyahMascot';
import { setLyahMascot, useLyahMascot } from './preference';

/** « Visage de Lyah » in Moi › Préférences: her face in the bar, or the plain dot. Off by default. */
export function LyahMascotToggle(): JSX.Element {
  const on = useLyahMascot();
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
