import type { CreatorId } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX } from 'react';

import type { RedoOutcome } from './api';

import { contentKey } from '@/creators/scripts/api';
import { useGrowingArea } from '@/lib/growing-area';
import { Dialog } from '@/shell/Dialog';

/** A start for the sentence, one tap: the team then says it in its words (trou 7 du 21/11). */
export const OFF_BRIEF = 'Ce n’est pas ce qui était demandé';
export const PICTURE_STARTS: readonly string[] = [
  'Trop sombre, refais-la avec plus de lumière',
  'C’est flou, refais-la plus nette',
  OFF_BRIEF,
];

/**
 * « Tout refaire » of a whole drop, or « À refaire » of one medium (trou 7 du 21/11): the sentence she reads on her card, what happens
 * to what she sent, and the refusal said here, the dialog kept open.
 */
export function RedoDialog({
  title,
  starts,
  lead,
  text,
  warning,
  creatorId,
  onSend,
  onClose,
}: {
  title: string;
  starts: readonly string[];
  lead: string;
  text: string;
  /** What it costs, in amber; `null` when it costs nothing. */
  warning: string | null;
  creatorId: CreatorId;
  onSend: (sentence: string) => Promise<RedoOutcome>;
  onClose: () => void;
}): JSX.Element {
  const id = useId();
  const client = useQueryClient();
  const [sentence, setSentence] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const area = useGrowingArea(sentence);
  const said = sentence.trim();

  const send = async (): Promise<void> => {
    if (said === '') return;
    setBusy(true);
    setError(null);
    const outcome = await onSend(said);
    if (outcome.kind === 'ok') {
      await client.invalidateQueries({ queryKey: contentKey(creatorId) });
      setBusy(false);
      onClose();
      return;
    }
    setBusy(false);
    setError(outcome.message);
  };

  return (
    <Dialog title={title} lead={lead} busy={busy} onClose={onClose}>
      <form
        className="tm-dialog__body"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <p className="sx-dialog__text">{text}</p>
        <div className="nv-field">
          <label className="nv-field__label" htmlFor={`${id}-sentence`}>
            Ce qu’elle doit refaire
          </label>
          <textarea
            id={`${id}-sentence`}
            ref={area}
            className="nv-field__control sx-correct__area"
            value={sentence}
            maxLength={200}
            rows={2}
            disabled={busy}
            data-autofocus
            onChange={(event) => {
              setSentence(event.target.value);
            }}
          />
        </div>
        <div className="sx-redo__starts">
          {starts.map((start) => (
            <button
              key={start}
              type="button"
              className="nv-chip"
              aria-pressed={said === start}
              disabled={busy}
              onClick={() => {
                setSentence(start);
              }}
            >
              {start}
            </button>
          ))}
        </div>
        {warning === null ? null : (
          <p className="sx-note" data-tone="warn">
            {warning}
          </p>
        )}
        {error === null ? null : (
          <p className="sx-error nv-swap" role="alert">
            {error}
          </p>
        )}
        <div className="tm-dialog__foot">
          <button type="button" className="nv-btn nv-btn--plain" disabled={busy} onClick={onClose}>
            Annuler
          </button>
          <button type="submit" className="nv-btn nv-btn--neon" disabled={busy || said === ''}>
            {busy ? 'Envoi…' : 'Lui demander de refaire'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
