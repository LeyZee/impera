import {
  FAN_NOTE_MAX,
  FAN_NOTE_UNREAD,
  fanNoteLine,
  fanPlatformNoteOf,
  isFanNote,
  type FanCardOther,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState, type JSX } from 'react';

import { keepFanCard, retractFanCardOther, useFanCard, type CardChange } from '../card/api';

import { More } from './More';
import { addFanNote } from './api';

/** The notes read without opening anything. */
const SHOWN = 2;

/** How long « Annuler » stays: the note only goes then, so that undone it keeps its author and its date. */
const UNDO_MS = 8_000;

/**
 * What the team wrote on him, the newest first, and the way to add to it. The agent reads it too. Taking a note off
 * is one gesture, undone right where it was for a few seconds; nothing is deleted, the server keeps who took it off.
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
  /** The note taken off the screen and not yet off his card. */
  const leaving = useRef<{ readonly note: FanCardOther; readonly timer: number } | null>(null);

  const takeOff = async (note: FanCardOther): Promise<void> => {
    leaving.current = null;
    const result = await retractFanCardOther(creatorId, fanId, { factId: note.factId });
    if (result.ok) keepFanCard(client, { creatorId, fanId }, result.view);
    else setRefusal(result.message);
    setRemoved((shown) => (shown === note ? null : shown));
  };
  const takeOffNow = (): void => {
    if (leaving.current === null) return;
    window.clearTimeout(leaving.current.timer);
    void takeOff(leaving.current.note);
  };
  // Another fan, another screen: what was taken off goes at once.
  const onLeave = useRef(takeOffNow);
  useEffect(() => {
    onLeave.current = takeOffNow;
  });
  useEffect(
    () => () => {
      onLeave.current();
    },
    [],
  );

  // The card says itself, below, that it could not be read.
  if (card.data === undefined) return null;
  const fromPlatform = fanPlatformNoteOf(card.data.note);
  const unread = card.data.noteUnread === true;
  const notes = card.data.others.filter((one) => isFanNote(one) && one.factId !== removed?.factId);
  const now = new Date();

  const run = async (change: Promise<CardChange>): Promise<boolean> => {
    setBusy(true);
    setRefusal(null);
    const result = await change;
    setBusy(false);
    if (result.ok) keepFanCard(client, { creatorId, fanId }, result.view);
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
    takeOffNow();
    close();
  };
  const remove = (note: FanCardOther): void => {
    takeOffNow();
    setRefusal(null);
    setRemoved(note);
    leaving.current = { note, timer: window.setTimeout(() => void takeOff(note), UNDO_MS) };
    addRef.current?.focus();
  };
  const undo = (): void => {
    if (leaving.current !== null) window.clearTimeout(leaving.current.timer);
    leaving.current = null;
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
              takeOffNow();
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
            <span>Note retirée</span>
            <button type="button" className="fs-link" onClick={undo}>
              Annuler
            </button>
          </p>
        )}
      </div>
      {unread ? <p className="fs-quiet">{FAN_NOTE_UNREAD}</p> : null}
      {fromPlatform === null ? null : <PlatformNote text={fromPlatform} />}
      {notes.length === 0 ? (
        text === null && removed === null && fromPlatform === null && !unread ? (
          <p className="fs-quiet">Aucune note de l’équipe</p>
        ) : null
      ) : (
        <ul className="fs-list fs-notes">
          {notes.slice(0, open ? undefined : SHOWN).map((note) => (
            <li key={note.factId}>
              <span>
                {note.value}
                <small className="nv-num">{fanNoteLine(note, now)}</small>
              </span>
              <button
                type="button"
                className="fs-link"
                disabled={busy}
                aria-label={`Retirer la note : ${note.value}`}
                onClick={() => {
                  remove(note);
                }}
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

/** Folded only from three lines hidden: fewer are read at once rather than behind a button (Design, 25/12). */
const HIDDEN_LINES = 3;

/** What the team wrote on him on the platform, first of the notes: read here, changed there. */
function PlatformNote({ text }: { text: string }): JSX.Element {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(true);
  const ref = useRef<HTMLParagraphElement>(null);
  // Measured cut short, before it is seen: how many lines it makes depends on the sheet's width.
  useLayoutEffect(() => {
    const node = ref.current;
    if (node === null) return;
    node.dataset['short'] = 'true';
    const line = parseFloat(getComputedStyle(node).lineHeight);
    const folds = node.scrollHeight - node.clientHeight >= (HIDDEN_LINES - 0.5) * line;
    if (!folds || open) delete node.dataset['short'];
    setLong(folds);
  }, [text, open]);
  return (
    <>
      <p ref={ref} className="fs-platform" data-short={long && !open ? 'true' : undefined}>
        {text}
      </p>
      <p className="fs-quiet fs-platform__from">Écrit dans Reveal</p>
      {long ? (
        <More
          label={open ? 'Voir moins' : 'Voir toute la note de Reveal'}
          open={open}
          onToggle={() => {
            setOpen(!open);
          }}
        />
      ) : null}
    </>
  );
}
