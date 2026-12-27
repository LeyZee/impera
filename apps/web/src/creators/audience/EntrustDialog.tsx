import type { AgentAudiencePreview } from '@impera/contracts';
import { useId, useState, type JSX } from 'react';

import { fansWords, MANY } from './model';

import { Dialog } from '@/shell/Dialog';

/**
 * What saving moves, said before it does: who comes in and who goes out, each by its count, never their difference.
 * With many newcomers, « Choisir un nombre » entrusts the latest to write, as many as typed.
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
  const many = moves.in >= MANY;
  const [scope, setScope] = useState<'choose' | 'some' | 'all'>(many ? 'choose' : 'all');
  const [text, setText] = useState('');
  const limit = Math.min(moves.in, 100_000);
  const some = /^[0-9]+$/u.test(text.trim()) ? Number(text) : 0;
  const valid = some >= 1 && some <= limit;
  const isSmall = scope === 'some';
  const invalid = isSmall && text !== '' && !valid;
  const canSave = scope === 'all' || (isSmall && valid);
  const added = isSmall ? some : moves.in;
  const retained = moves.held - moves.in;
  const title =
    scope === 'choose'
      ? 'Combien de fans confier à Lyah ?'
      : isSmall
        ? 'Combien de fans ?'
        : isRest
          ? `Confier les ${moves.in.toLocaleString('fr-FR')} autres ?`
          : moves.in > 0
            ? 'Confier ces fans à Lyah ?'
            : 'Rendre ces fans aux chatteurs ?';
  return (
    <Dialog title={title} busy={busy} onClose={onClose}>
      <form
        className="tm-dialog__body au-confirm"
        data-small={isSmall}
        onSubmit={(event) => {
          event.preventDefault();
          if (prompt !== null || busy || !canSave) return;
          onSave(isSmall ? some : null);
        }}
      >
        {scope === 'choose' ? (
          <>
            <p className="au-say">
              {retained > 0 ? (
                <>
                  Lyah {moves.out > 0 ? 'garde' : 'accompagne déjà'} {fansWords(retained)}.{' '}
                </>
              ) : null}
              Tu peux lui en confier jusqu’à{' '}
              <strong>
                {retained > 0 ? moves.in.toLocaleString('fr-FR') + ' de plus' : fansWords(moves.in)}
              </strong>
              .
            </p>
            <div className="au-options">
              <button
                type="button"
                className="nv-btn nv-btn--soft"
                data-autofocus
                disabled={busy}
                onClick={() => {
                  setScope('some');
                }}
              >
                Choisir un nombre
              </button>
              <button
                type="button"
                className="nv-btn nv-btn--soft"
                disabled={busy}
                onClick={() => {
                  setScope('all');
                }}
              >
                Les {fansWords(moves.in)}
              </button>
            </div>
          </>
        ) : isSmall ? (
          <div className="au-quantity">
            <label className="au-quantity__label" htmlFor={`${id}-some`}>
              Nouveaux fans sur {moves.in.toLocaleString('fr-FR')}
            </label>
            <input
              id={`${id}-some`}
              className="nv-field__control au-some nv-num"
              inputMode="numeric"
              autoComplete="off"
              value={text}
              disabled={busy || prompt !== null}
              aria-invalid={invalid}
              aria-describedby={invalid ? `${id}-error ${id}-hint` : `${id}-hint`}
              autoFocus
              onChange={(event) => {
                setText(event.target.value);
              }}
            />
            {invalid ? (
              <p id={`${id}-error`} className="au-notice" data-bad role="alert">
                Entre un nombre entier de 1 à {limit.toLocaleString('fr-FR')}.
              </p>
            ) : null}
            <p id={`${id}-hint`} className="au-quiet">
              Ceux qui ont écrit en dernier passent en premier.
            </p>
          </div>
        ) : moves.in > 0 ? (
          <p className="au-say">
            <strong>{fansWords(moves.in)}</strong> de plus pour Lyah. Elle répond d’abord à ceux qui viennent
            d’écrire, les autres à leur prochain message.
          </p>
        ) : null}
        {isSmall ? (
          <div role="status" aria-atomic="true">
            {valid ? (
              <dl className="au-totals nv-num">
                <div>
                  <dt>Déjà confiés à Lyah</dt>
                  <dd>{retained.toLocaleString('fr-FR')}</dd>
                </div>
                <div>
                  <dt>Nouveaux</dt>
                  <dd>+{added.toLocaleString('fr-FR')}</dd>
                </div>
                <div className="au-totals__sum">
                  <dt>Total pour Lyah</dt>
                  <dd>{(retained + added).toLocaleString('fr-FR')}</dd>
                </div>
                <div>
                  <dt>Aux chatteurs dans ce groupe</dt>
                  <dd>{(moves.in - added).toLocaleString('fr-FR')}</dd>
                </div>
              </dl>
            ) : null}
          </div>
        ) : canSave && added > 0 ? (
          <p className="au-say" role="status">
            <strong className="nv-num">{fansWords(retained + added)} au total</strong> pour Lyah
            {retained > 0
              ? `, dont ${retained.toLocaleString('fr-FR')} déjà ${retained === 1 ? 'confié' : 'confiés'}`
              : ''}
            .
          </p>
        ) : null}
        {moves.out > 0 ? (
          <p className="au-say">
            <strong className="nv-num">{fansWords(moves.out)}</strong>{' '}
            {moves.out === 1 ? 'revient' : 'reviennent'} aux chatteurs. Lyah finit les conversations en cours.
          </p>
        ) : null}
        {moves.in > 0 ? <p className="au-quiet">En Copilote, un chatteur valide chaque message.</p> : null}
        {prompt === null ? (
          <div className="tm-dialog__foot">
            <button
              type="button"
              className="nv-btn nv-btn--soft"
              disabled={busy}
              onClick={
                many && scope !== 'choose'
                  ? () => {
                      setScope('choose');
                      setText('');
                    }
                  : onClose
              }
            >
              {many && scope !== 'choose' ? 'Retour' : 'Annuler'}
            </button>
            {scope !== 'choose' ? (
              <button
                type="submit"
                className="nv-btn nv-btn--neon"
                data-autofocus
                disabled={busy || !canSave}
                aria-busy={busy}
              >
                {busy
                  ? 'Enregistrement…'
                  : !canSave
                    ? 'Confier'
                    : isRest && !isSmall
                      ? 'Confier le reste'
                      : added > 0
                        ? `Confier ${fansWords(added)}`
                        : 'Rendre aux chatteurs'}
              </button>
            ) : null}
          </div>
        ) : null}
      </form>
      {/* Outside the form: its « Confirmer » must not submit the choice a second time. */}
      {prompt}
    </Dialog>
  );
}
