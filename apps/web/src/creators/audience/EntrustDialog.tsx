import type { AgentAudiencePreview } from '@impera/contracts';
import { useId, useState, type JSX } from 'react';

import { fansWords, MANY } from './model';

import { Dialog } from '@/shell/Dialog';

/**
 * What saving moves, said before it does: who comes in and who goes out, each by its count, never their difference.
 * With many newcomers, « Commencer par quelques-uns » entrusts the latest to write, as many as typed.
 */
export function EntrustDialog({
  moves,
  isRest,
  busy,
  prompt,
  onSave,
  onClose,
}: {
  moves: AgentAudiencePreview;
  /** « Confier le reste » of a small start. */
  isRest: boolean;
  busy: boolean;
  /** The password and the code, asked in place of the buttons. */
  prompt: JSX.Element | null;
  onSave: (startWith: number | null) => void;
  onClose: () => void;
}): JSX.Element {
  const id = useId();
  const [isSmall, setIsSmall] = useState(false);
  const [text, setText] = useState('');
  const some = Math.min(moves.in, Number.parseInt(text.replace(/\D/gu, ''), 10) || 0);

  const title = isSmall
    ? 'Commencer par combien de fans ?'
    : isRest
      ? `Confier les ${moves.in.toLocaleString('fr-FR')} autres ?`
      : moves.in > 0
        ? 'Confier ces fans à Lyah ?'
        : 'Rendre ces fans aux chatteurs ?';
  return (
    <Dialog title={title} busy={busy} onClose={onClose}>
      <form
        className="tm-dialog__body"
        onSubmit={(event) => {
          event.preventDefault();
          if (prompt !== null || busy || (isSmall && some === 0)) return;
          onSave(isSmall ? some : null);
        }}
      >
        {isSmall ? (
          <div className="nv-field">
            <label className="nv-field__label" htmlFor={`${id}-some`}>
              Fans confiés maintenant
            </label>
            <input
              id={`${id}-some`}
              className="nv-field__control au-some nv-num"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={text}
              disabled={busy || prompt !== null}
              aria-describedby={`${id}-hint`}
              autoFocus
              onChange={(event) => {
                setText(event.target.value.replace(/\D/gu, ''));
              }}
            />
            <p id={`${id}-hint`} className="au-quiet">
              Ceux qui ont écrit le plus récemment, sur {fansWords(moves.in)}. Les autres restent aux
              chatteurs.
            </p>
          </div>
        ) : (
          <>
            {moves.in === 0 ? null : (
              <p className="au-say">
                <strong className="nv-num">{fansWords(moves.in)}</strong> de plus pour Lyah. Elle répond
                d’abord à ceux qui viennent d’écrire, les autres à leur prochain message.
              </p>
            )}
            {moves.out === 0 ? null : (
              <p className="au-say">
                <strong className="nv-num">{fansWords(moves.out)}</strong>{' '}
                {moves.out === 1 ? 'revient' : 'reviennent'} aux chatteurs. Lyah finit les conversations en
                cours.
              </p>
            )}
            {moves.in === 0 ? null : (
              <p className="au-quiet">En Copilote, un chatteur valide encore chaque message.</p>
            )}
            {moves.in < MANY || prompt !== null ? null : (
              <button
                type="button"
                className="nv-btn nv-btn--soft au-some-act"
                disabled={busy}
                onClick={() => {
                  setIsSmall(true);
                }}
              >
                Commencer par quelques-uns
              </button>
            )}
          </>
        )}
        {prompt === null ? (
          <div className="tm-dialog__foot">
            <button
              type="button"
              className="nv-btn nv-btn--soft"
              disabled={busy}
              onClick={
                isSmall
                  ? () => {
                      setIsSmall(false);
                    }
                  : onClose
              }
            >
              {isSmall ? 'Retour' : 'Annuler'}
            </button>
            <button
              type="submit"
              className="nv-btn nv-btn--neon"
              data-autofocus
              disabled={busy || (isSmall && some === 0)}
              aria-busy={busy}
            >
              {busy
                ? 'Enregistrement…'
                : isSmall
                  ? some === 0
                    ? 'Confier'
                    : `Confier ${fansWords(some)}`
                  : isRest
                    ? 'Confier le reste'
                    : moves.in > 0
                      ? `Confier ${fansWords(moves.in)}`
                      : 'Rendre aux chatteurs'}
            </button>
          </div>
        ) : null}
      </form>
      {/* Outside the form: its « Confirmer » must not submit the choice a second time. */}
      {prompt}
    </Dialog>
  );
}
