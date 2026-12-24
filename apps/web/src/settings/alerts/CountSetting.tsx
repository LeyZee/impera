import { useLocation } from '@tanstack/react-router';
import { useEffect, useId, useRef, useState, type JSX, type ReactNode } from 'react';

import { ALERTS_ERRORS, alertsErrorKind } from './api';

import { Failure } from '@/shell/states';

/** A whole number within the contract's bounds, or `null`. */
function parseCount(input: string, max: number): number | null {
  const trimmed = input.trim();
  if (!/^\d{1,5}$/.test(trimmed)) return null;
  const count = Number(trimmed);
  return count < 1 || count > max ? null : count;
}

/** The words of one count of the owner's, and what it says of itself once set. */
interface CountWords {
  readonly name: string;
  readonly does: ReactNode;
  readonly set: (count: number) => string;
  readonly todo: string;
  readonly label: string;
  readonly unit: string;
  readonly invalid: string;
  readonly hint: ReactNode;
  readonly stop: string;
}

/** A count the owner alone sets for the whole agency, in Réglages › Alertes: `null` until then, never one in the code. */
export function CountSetting({
  index,
  anchor,
  count,
  max,
  failed,
  words,
  onSave,
  onRetry,
}: {
  index: number;
  /** Where a link elsewhere leads: whoever follows it finds the line on screen, though the page loads late. */
  anchor?: string;
  /** `undefined` while read. */
  count: number | null | undefined;
  max: number;
  failed: boolean;
  words: CountWords;
  onSave: (count: number | null) => Promise<void>;
  onRetry: () => void;
}): JSX.Element {
  const id = useId();
  const line = useRef<HTMLLIElement>(null);
  const aimed = useLocation({ select: (location) => location.hash }) === anchor;
  useEffect(() => {
    if (aimed) line.current?.scrollIntoView({ block: 'center' });
  }, [aimed]);
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsed = parseCount(input, max);

  const save = async (next: number | null): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await onSave(next);
      setEditing(false);
    } catch (reason) {
      setError(ALERTS_ERRORS[alertsErrorKind(reason)]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <li
      ref={line}
      id={anchor}
      className="nv-plate al-line al-system nv-enter"
      style={{ '--nv-i': index + 1 }}
      aria-labelledby={`${id}-title`}
    >
      <div className="al-line__top">
        <div className="al-line__text">
          <p id={`${id}-title`} className="al-line__name">
            {words.name}
          </p>
          {count == null ? null : <p className="al-line__meta">{words.set(count)}</p>}
        </div>
        {count === undefined || editing ? null : (
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            onClick={() => {
              setInput(count === null ? '' : String(count));
              setTouched(false);
              setError(null);
              setEditing(true);
            }}
          >
            {count === null ? 'Régler' : 'Changer'}
          </button>
        )}
      </div>
      <p className="al-line__does">{words.does}</p>
      {count === undefined ? (
        failed ? (
          <Failure inline onRetry={onRetry} />
        ) : null
      ) : count === null && !editing ? (
        <p className="al-todo">
          <span className="al-todo__dot" aria-hidden="true" />
          <span>{words.todo}</span>
        </p>
      ) : null}
      {editing ? (
        <form
          className="al-delay"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setTouched(true);
            if (parsed !== null) void save(parsed);
          }}
        >
          <div className="nv-field" data-invalid={touched && parsed === null ? 'true' : undefined}>
            <label className="nv-field__label" htmlFor={`${id}-count`}>
              {words.label}
            </label>
            <div className="al-delay__row">
              <input
                id={`${id}-count`}
                className="nv-field__control nv-glass nv-num al-delay__input"
                inputMode="numeric"
                autoComplete="off"
                data-autofocus
                value={input}
                aria-invalid={touched && parsed === null}
                aria-describedby={`${id}-hint`}
                onChange={(event) => {
                  setInput(event.target.value);
                }}
              />
              {words.unit}
            </div>
            <p id={`${id}-hint`} className={touched && parsed === null ? 'ps-error' : 'ps-muted'}>
              {touched && parsed === null ? words.invalid : words.hint}
            </p>
          </div>
          <div className="al-line__actions">
            <button type="submit" className="nv-btn nv-btn--neon nv-btn--sm" disabled={busy} aria-busy={busy}>
              {busy ? 'Enregistrement…' : 'Enregistrer'}
            </button>
            {count === null ? null : (
              <button
                type="button"
                className="nv-btn nv-btn--plain nv-btn--sm"
                disabled={busy}
                onClick={() => void save(null)}
              >
                {words.stop}
              </button>
            )}
            <button
              type="button"
              className="nv-btn nv-btn--plain nv-btn--sm"
              disabled={busy}
              onClick={() => {
                setEditing(false);
              }}
            >
              Annuler
            </button>
          </div>
        </form>
      ) : null}
      {error === null ? null : (
        <p className="ps-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
