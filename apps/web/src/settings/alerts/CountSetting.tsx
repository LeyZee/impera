import { useLocation } from '@tanstack/react-router';
import { useEffect, useId, useRef, useState, type JSX, type ReactNode } from 'react';

import { ALERTS_ERRORS, alertsErrorKind } from './api';

import { SettingLine } from '@/shell/setting/SettingLine';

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
  /** What it is worth, once set and until then. */
  readonly set: (count: number) => string;
  readonly unset: string;
  /** What follows from it. */
  readonly after: string;
  readonly label: string;
  readonly unit: string;
  readonly invalid: string;
  readonly hint: ReactNode;
  readonly stop: string;
}

/** A count the owner alone sets for the whole agency, in Réglages › Alertes: `null` until then, never one in the code. */
export function CountSetting({
  anchor,
  count,
  max,
  failed,
  words,
  onSave,
  onRetry,
}: {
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
  const aimed = useLocation({ select: (location) => location.hash }) === anchor;
  useEffect(() => {
    if (aimed) document.getElementById(anchor)?.scrollIntoView({ block: 'center' });
  }, [aimed, anchor]);
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsed = parseCount(input, max);
  const field = useRef<HTMLInputElement>(null);
  const change = useRef<HTMLButtonElement>(null);
  // The button and the form replace each other: the keyboard follows, or it would start again at the top of the page.
  const wasEditing = useRef(false);
  useEffect(() => {
    if (editing) field.current?.focus();
    else if (wasEditing.current) change.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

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
    <SettingLine
      name={words.name}
      anchor={anchor}
      value={count === undefined ? undefined : count === null ? words.unset : words.set(count)}
      tone={count === null ? 'warn' : 'quiet'}
      hint={words.after}
      failed={failed}
      onRetry={onRetry}
      below={
        editing || error !== null ? (
          <>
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
                <p className="al-line__does">{words.does}</p>
                <div className="nv-field" data-invalid={touched && parsed === null ? 'true' : undefined}>
                  <label className="nv-field__label" htmlFor={`${id}-count`}>
                    {words.label}
                  </label>
                  <div className="al-delay__row">
                    <input
                      ref={field}
                      id={`${id}-count`}
                      className="nv-field__control nv-glass nv-num al-delay__input"
                      inputMode="numeric"
                      autoComplete="off"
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
                  <button
                    type="submit"
                    className="nv-btn nv-btn--soft nv-btn--sm"
                    disabled={busy}
                    aria-busy={busy}
                  >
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
          </>
        ) : null
      }
    >
      {count === undefined || editing ? null : (
        <button
          ref={change}
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm"
          aria-label={`${words.name} : ${count === null ? 'régler' : 'changer'}`}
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
    </SettingLine>
  );
}
