import { FAN_NOTE_MAX, type FanCardOther } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type JSX } from 'react';

import { fanCardKey, retractFanCardOther, useFanCard, type CardChange } from '../card/api';
import { isNote, sourceLine } from '../card/model';

import { More } from './More';
import { addFanNote } from './api';

/** The notes read without opening anything. */
const SHOWN = 2;

/**
 * What the team wrote on him, the newest first, and the way to add to it. The agent reads it too. Taking a note off
 * is one gesture, undone right where it was: nothing is deleted, the server keeps who took it off.
 */
export function Notes({ creatorId, fanId }: { creatorId: string; fanId: string }): JSX.Element | null {
  const card = useFanCard(creatorId, fanId, true);
  const client = useQueryClient();
  const [text, setText] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [removed, setRemoved] = useState<FanCardOther | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);

  // The card says itself, below, that it could not be read.
  if (card.data === undefined) return null;
  const notes = card.data.others.filter(isNote);
  const now = new Date();

  const run = async (change: Promise<CardChange>): Promise<boolean> => {
    setBusy(true);
    setRefusal(null);
    const result = await change;
    setBusy(false);
    if (result.ok) client.setQueryData(fanCardKey(creatorId, fanId), result.view);
    else setRefusal(result.message);
    return result.ok;
  };
  const close = (): void => {
    setText(null);
    setRefusal(null);
    // « Ajouter » comes back with the next render: the keyboard returns to it.
    requestAnimationFrame(() => addRef.current?.focus());
  };
  const save = async (): Promise<void> => {
    const note = (text ?? '').trim();
    if (note === '' || busy) return;
    if (!(await run(addFanNote(creatorId, fanId, note)))) return;
    setRemoved(null);
    close();
  };
  const remove = async (note: FanCardOther): Promise<void> => {
    if (await run(retractFanCardOther(creatorId, fanId, { factId: note.factId }))) {
      setRemoved(note);
      addRef.current?.focus();
    }
  };
  const undo = async (note: FanCardOther): Promise<void> => {
    if (!(await run(addFanNote(creatorId, fanId, note.value)))) return;
    setRemoved(null);
    addRef.current?.focus();
  };

  const rest = notes.length - SHOWN;
  return (
    <section className="fs-part" aria-labelledby="fs-notes">
      <div className="fs-head">
        <h3 className="nv-h3 fs-title" id="fs-notes">
          Notes
        </h3>
        {text === null ? (
          <button
            ref={addRef}
            type="button"
            className="fs-link"
            aria-label="Ajouter une note"
            onClick={() => {
              setText('');
              setRemoved(null);
              setRefusal(null);
            }}
          >
            Ajouter
          </button>
        ) : null}
      </div>
      {text === null ? null : (
        <div className="fs-write">
          <textarea
            // « Ajouter » is gone once clicked: the keyboard lands in the field.
            autoFocus
            className="nv-field__control"
            aria-label="Ta note"
            aria-describedby="fs-note-hint"
            placeholder="Ce que l’équipe doit savoir de lui"
            rows={3}
            maxLength={FAN_NOTE_MAX}
            value={text}
            disabled={busy}
            onChange={(event) => {
              setText(event.target.value);
            }}
            onKeyDown={(event) => {
              // A note begun is never lost to a stray key.
              if (event.key === 'Escape' && text.trim() === '') close();
            }}
          />
          <p className="fs-quiet" id="fs-note-hint">
            Lyah la lit aussi.
          </p>
          <div className="fs-write__do">
            <button
              type="button"
              className="nv-btn nv-btn--soft nv-btn--sm"
              disabled={busy || text.trim() === ''}
              onClick={() => void save()}
            >
              Enregistrer
            </button>
            <button type="button" className="nv-btn nv-btn--plain nv-btn--sm" disabled={busy} onClick={close}>
              Annuler
            </button>
          </div>
        </div>
      )}
      {refusal === null ? null : (
        <p className="tr-warn tr-line" role="alert">
          {refusal}
        </p>
      )}
      <div role="status">
        {removed === null ? null : (
          <p className="fs-undo">
            <span>Note retirée, Lyah ne la lit plus.</span>
            <button type="button" className="fs-link" disabled={busy} onClick={() => void undo(removed)}>
              Annuler
            </button>
          </p>
        )}
      </div>
      {notes.length === 0 ? (
        text === null && removed === null ? (
          <p className="fs-quiet">Aucune note de l’équipe</p>
        ) : null
      ) : (
        <ul className="fs-list fs-notes">
          {notes.slice(0, open ? undefined : SHOWN).map((note) => (
            <li key={note.factId}>
              <span>
                {note.value}
                <small className="nv-num">{sourceLine(note, now).replace(/^Noté par /u, '')}</small>
              </span>
              <button
                type="button"
                className="fs-link"
                disabled={busy}
                aria-label={`Retirer la note : ${note.value}`}
                onClick={() => void remove(note)}
              >
                Retirer
              </button>
            </li>
          ))}
        </ul>
      )}
      {rest <= 0 ? null : (
        <More
          label={open ? 'Voir moins' : rest === 1 ? 'Voir l’autre' : `Voir les ${String(rest)} autres`}
          open={open}
          onToggle={() => {
            setOpen(!open);
          }}
        />
      )}
    </section>
  );
}
