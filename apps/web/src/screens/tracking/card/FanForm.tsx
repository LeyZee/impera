import {
  FAN_CARD_CHOICES,
  fanFormOf,
  isClosedFanField,
  planFanForm,
  type FanSheetEntry,
  type FanCardField,
  type FanFormField,
  type FanFormTexts,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState, type JSX } from 'react';
import { createPortal } from 'react-dom';

import { keepFanCard, setFanCardField } from './api';

/**
 * « Corriger », and « Noter ce qu'il t'a dit »: his whole sheet in one form, only what changed is written, a field at a
 * time. What was refused stays in its field with why; what was written is not written twice. Taking away something he
 * does not want is asked once more, since Lyah goes by it. Its buttons stand at the sheet's foot (`bar`), always in view.
 */
export function FanForm({
  creatorId,
  fanId,
  entries,
  masked,
  bar,
  onDone,
}: {
  creatorId: string;
  fanId: string;
  entries: readonly FanSheetEntry[];
  /** Nothing intimate but what he does not want, while his age is in doubt. */
  masked: boolean;
  /** Where « Enregistrer » and « Annuler » go: the sheet's foot. */
  bar: HTMLElement | null;
  onDone: (changed: boolean) => void;
}): JSX.Element {
  const id = useId();
  const client = useQueryClient();
  // Read once: a card read again meanwhile never moves the fields under his fingers.
  const [kept] = useState(entries);
  const [form] = useState(() => fanFormOf(entries, { age: true, masked }));
  const [texts, setTexts] = useState<FanFormTexts>({});
  const [written, setWritten] = useState<readonly FanCardField[]>([]);
  const [whole, setWhole] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problems, setProblems] = useState<FanFormTexts>({});
  const noRef = useRef<HTMLTextAreaElement>(null);
  const restRef = useRef<HTMLDivElement>(null);

  const type = (field: FanCardField, text: string): void => {
    setTexts((before) => ({ ...before, [field]: text }));
    setWritten((before) => before.filter((one) => one !== field));
    setProblems((before) => ({ ...before, [field]: undefined }));
    setAsking(false);
  };

  const save = async (sure: boolean): Promise<void> => {
    if (busy) return;
    const plan = planFanForm(kept, texts, written);
    if (Object.keys(plan.problems).length > 0) {
      setProblems(plan.problems);
      return;
    }
    if (!sure && plan.erases) {
      setAsking(true);
      return;
    }
    setAsking(false);
    setBusy(true);
    const done: FanCardField[] = [];
    const found: Partial<Record<FanCardField, string>> = {};
    for (const { field, body } of plan.edits) {
      const change = await setFanCardField(creatorId, fanId, field, body);
      if (change.ok) {
        keepFanCard(client, { creatorId, fanId }, change.view, field);
        done.push(field);
      } else found[field] = change.message;
    }
    setBusy(false);
    setWritten((before) => [...before, ...done]);
    setProblems(found);
    if (Object.keys(found).length === 0) onDone(done.length + written.length > 0);
  };

  const line = ({ field, label, text, list }: FanFormField, index: number): JSX.Element => {
    const value = texts[field] ?? text;
    const problem = problems[field];
    const described = problem === undefined ? undefined : `${id}-${field}-problem`;
    const shared = {
      className: 'nv-field__control',
      value,
      disabled: busy,
      // « Corriger » is gone once clicked: the keyboard lands in the first field.
      autoFocus: index === 0,
      'aria-invalid': problem !== undefined,
      'aria-describedby': described,
    };
    return (
      <div key={field} className="nv-fan__field">
        {isClosedFanField(field) ? (
          <>
            <span className="nv-fan__label" id={`${id}-${field}`}>
              {label}
            </span>
            <div className="nv-fan__do" role="group" aria-labelledby={`${id}-${field}`}>
              {FAN_CARD_CHOICES[field].map((choice) => (
                <button
                  key={choice.value}
                  type="button"
                  className="nv-chip"
                  aria-pressed={value === choice.value}
                  disabled={busy}
                  onClick={() => {
                    type(field, value === choice.value ? '' : choice.value);
                  }}
                >
                  {choice.label}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <label className="nv-fan__label" htmlFor={`${id}-${field}`}>
              {label}
            </label>
            {list ? (
              <textarea
                {...shared}
                id={`${id}-${field}`}
                ref={field === 'limits' ? noRef : undefined}
                className="nv-field__control fs-grow"
                rows={1}
                onChange={(event) => {
                  type(field, event.target.value);
                }}
                onKeyDown={(event) => {
                  // It grows with its words but stays one line: Enter saves, as in the other fields.
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  void save(false);
                }}
              />
            ) : (
              <input
                {...shared}
                id={`${id}-${field}`}
                autoComplete="off"
                onChange={(event) => {
                  type(field, event.target.value);
                }}
              />
            )}
          </>
        )}
        {problem === undefined ? null : (
          <p className="nv-fan__problem" id={described} role="alert">
            {problem}
          </p>
        )}
        {field === 'limits' && asking ? (
          <div className="nv-fan__check" role="alertdialog" aria-label="Effacer ce qu’il ne veut pas">
            <p className="nv-fan__problem">
              Lyah ne saura plus qu’il le refuse. Ton nom reste dans l’historique.
            </p>
            <div className="nv-fan__do">
              <button
                autoFocus
                type="button"
                className="nv-btn nv-btn--soft nv-btn--sm"
                onClick={() => {
                  type(field, text);
                  requestAnimationFrame(() => noRef.current?.focus());
                }}
              >
                Le remettre
              </button>
              <button
                type="button"
                className="nv-btn nv-btn--soft nv-btn--destructive nv-btn--sm"
                onClick={() => void save(true)}
              >
                Oui, effacer
              </button>
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  const rest = whole ? form.rest : [];
  return (
    <form
      id={id}
      className="nv-fan__form fs-form"
      aria-label="Corriger sa fiche"
      onSubmit={(event) => {
        event.preventDefault();
        void save(false);
      }}
      onKeyDown={(event) => {
        // What he began is never lost to a stray key.
        if (event.key === 'Escape' && Object.keys(texts).length === 0) {
          event.stopPropagation();
          onDone(false);
        }
      }}
    >
      {form.first.map(line)}
      {whole ? (
        <div className="nv-fan__rest" ref={restRef}>
          {rest.map((one) => line(one, -1))}
        </div>
      ) : (
        <button
          type="button"
          className="nv-fan__link"
          onClick={() => {
            setWhole(true);
            requestAnimationFrame(() =>
              restRef.current?.querySelector<HTMLElement>('input, textarea')?.focus(),
            );
          }}
        >
          Tout remplir
        </button>
      )}
      {bar === null
        ? null
        : createPortal(
            <div className="nv-fan__do fs-saving">
              <button type="submit" form={id} className="nv-btn nv-btn--soft" disabled={busy}>
                Enregistrer
              </button>
              <button
                type="button"
                className="nv-btn nv-btn--plain"
                disabled={busy}
                onClick={() => {
                  onDone(written.length > 0);
                }}
              >
                Annuler
              </button>
            </div>,
            bar,
          )}
    </form>
  );
}
