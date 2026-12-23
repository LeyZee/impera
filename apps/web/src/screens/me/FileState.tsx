import type { JSX } from 'react';

import type { FileNeed } from '@/contractors/model';
import '@/contractors/contractors.css';
import { Icon } from '@/shell/Icon';
import { Answer } from '@/shell/answer/Answer';

const ME = 'par toi';

/** Whose turn it is, in the reader's words: the contractor on his own file, the owner on a member's. */
function turnOf(need: FileNeed, self: boolean): string {
  if (need.waitsOn === 'contractor') return self ? ME : 'par lui, dans Moi › Dossier';
  return self ? 'par le propriétaire' : ME;
}

function lineOf(need: FileNeed, self: boolean): JSX.Element {
  return (
    <>
      <span className="cf-need__title">{need.title}</span>{' '}
      <span className="cf-need__turn">{turnOf(need, self)}</span>
    </>
  );
}

/** What a file is still missing, said once above it: each line leads to the part where it is done. */
export function FileState({ needs, self }: { needs: readonly FileNeed[]; self: boolean }): JSX.Element {
  const missing = needs.filter((need) => need.waitsOn !== null);
  return (
    <Answer
      label={self ? 'Pour que tes factures partent' : 'Pour que ses factures partent'}
      value={
        missing.length === 0
          ? 'Tout est prêt'
          : `Il manque ${String(missing.length)} ${missing.length === 1 ? 'chose' : 'choses'}`
      }
      beside={
        missing.length === 0 ? undefined : (
          <ul className="cf-needs" aria-label="Ce qui manque">
            {missing.map((need) => (
              <li key={need.key}>
                {/* His identity is his to fill: the owner has no card to be led to until it is. */}
                {need.part === 'identity' && need.waitsOn === 'contractor' && !self ? (
                  <p className="cf-need">{lineOf(need, self)}</p>
                ) : (
                  <button
                    type="button"
                    className="cf-need"
                    onClick={() => {
                      document
                        .getElementById(`dossier-${need.part}`)
                        ?.scrollIntoView({ block: 'start', behavior: 'smooth' });
                    }}
                  >
                    {lineOf(need, self)}
                    <Icon name="next" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )
      }
    />
  );
}
