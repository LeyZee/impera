import { useEffect, type JSX } from 'react';

import { hush, usePassing } from './store';

/** How long a word stays; with a way back, long enough to reach it. */
const WORD_MS = 3_200;
const UNDO_MS = 6_000;

/** « C'est fait », « Annuler »: the word that passes at the foot of her phone, over the bar. */
export function HerWord(): JSX.Element {
  const word = usePassing();
  useEffect(() => {
    if (word === null) return undefined;
    const timer = setTimeout(hush, word.undo === null ? WORD_MS : UNDO_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [word]);
  return (
    <div className="hp-word-region" role="status">
      {word === null ? null : (
        <p className="hp-word" key={word.at}>
          <span>{word.text}</span>
          {word.undo === null ? null : (
            <button
              type="button"
              className="hp-word__undo"
              onClick={() => {
                word.undo?.();
                hush();
              }}
            >
              Annuler
            </button>
          )}
        </p>
      )}
    </div>
  );
}
