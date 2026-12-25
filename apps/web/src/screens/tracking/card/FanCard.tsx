import type {
  FanCardEntry,
  FanCardField,
  FanCardFieldSpec,
  FanCardOther,
  FanCardValue,
  SetFanCardFieldBody,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type JSX } from 'react';

import { useFanFlags } from '../FanLimits';
import { More } from '../sheet/More';

import { FanCardRefused, fanCardKey, retractFanCardOther, setFanCardField, useFanCard } from './api';
import {
  CLOSED_CHOICES,
  editText,
  isClosed,
  isNote,
  itemsOf,
  itemsProblem,
  sortedCard,
  sourceLine,
  toLearnWords,
  valueText,
} from './model';

import { Failure } from '@/shell/states';

import './fan-card.css';

type Write = (field: FanCardField, body: SetFanCardFieldBody) => Promise<boolean>;

/** The lines read without opening anything; one that waits for a chatter is always among them. */
const SHOWN = 6;

/**
 * « Ce qu'on sait de lui » (ADR 0085, lot c; « ok maquette », 24/12): only what is known, each value with where it
 * comes from and how old it is; what is not known yet waits behind one line. A chatter corrects, adds or clears a
 * field in one gesture, and keeps one value or the other where the AI read something else (§ 6). Never shown to a
 * creator (ADR 0063): the sheet does not render it for her.
 */
export function FanCard({ creatorId, fanId }: { creatorId: string; fanId: string }): JSX.Element | null {
  const card = useFanCard(creatorId, fanId, true);
  // His age confirmed by a human with no number on the card: « Son âge » says he is an adult (IA-12).
  const flags = useFanFlags(creatorId, fanId);
  const ageConfirmed =
    flags.data?.flags.ageConfirmedAt !== undefined && flags.data.flags.ageDisputed === undefined;
  const client = useQueryClient();
  const [pending, setPending] = useState<FanCardField | null>(null);
  const [whole, setWhole] = useState(false);
  const [learning, setLearning] = useState(false);
  const [refusal, setRefusal] = useState<{ field: FanCardField; message: string } | null>(null);

  if (card.data === undefined) {
    if (card.isPending) return null;
    return (
      <section className="fs-part" aria-labelledby="fs-known">
        <h3 className="nv-h3 fs-title" id="fs-known">
          Ce qu’on sait de lui
        </h3>
        {card.error instanceof FanCardRefused ? (
          <p className="fs-quiet">Fiche non lisible pour toi.</p>
        ) : (
          <Failure inline onRetry={() => void card.refetch()} />
        )}
      </section>
    );
  }
  const view = card.data;
  const now = new Date();

  const retract = async (factId: string): Promise<string | null> => {
    const change = await retractFanCardOther(creatorId, fanId, { factId });
    if (!change.ok) return change.message;
    client.setQueryData(fanCardKey(creatorId, fanId), change.view);
    return null;
  };

  const write: Write = async (field, body) => {
    setPending(field);
    setRefusal(null);
    const change = await setFanCardField(creatorId, fanId, field, body);
    setPending(null);
    if (change.ok) {
      client.setQueryData(fanCardKey(creatorId, fanId), change.view);
      return true;
    }
    setRefusal({ field, message: change.message });
    return false;
  };

  const { known, unknown } = sortedCard(view.fields, ageConfirmed);
  const others = view.others.filter((other) => !isNote(other));
  const shown = known.filter(({ entry }, index) => whole || index < SHOWN || entry.toCheck.length > 0);
  const hidden = known.length + others.length - Math.min(SHOWN, known.length);
  const row = ({ spec, entry }: (typeof known)[number]): JSX.Element => (
    <FieldRow
      key={spec.field}
      spec={spec}
      entry={entry}
      now={now}
      pending={pending !== null}
      refusal={refusal?.field === spec.field ? refusal.message : null}
      write={write}
      ageConfirmed={ageConfirmed}
    />
  );

  return (
    <section className="fs-part" aria-labelledby="fs-known">
      <h3 className="nv-h3 fs-title" id="fs-known">
        Ce qu’on sait de lui
      </h3>
      {known.length === 0 && others.length === 0 ? <p className="fs-quiet">Rien encore</p> : null}
      <ul className="tr-card__fields" aria-labelledby="fs-known">
        {shown.map(row)}
        {whole
          ? others.map((other) => <OtherRow key={other.factId} other={other} now={now} retract={retract} />)
          : null}
      </ul>
      {hidden === 0 ? null : (
        <More
          label={
            whole
              ? 'Voir moins'
              : known.length === 0
                ? `Voir ${hidden === 1 ? 'une autre ligne' : `${String(hidden)} autres lignes`}`
                : hidden === 1
                  ? 'Voir l’autre'
                  : `Voir les ${String(hidden)} autres`
          }
          open={whole}
          onToggle={() => {
            setWhole(!whole);
          }}
        />
      )}
      {unknown.length === 0 ? null : (
        <More
          label={toLearnWords(unknown.length)}
          open={learning}
          onToggle={() => {
            setLearning(!learning);
          }}
        >
          <ul className="tr-card__fields tr-card__unknown" aria-label="À apprendre">
            {unknown.map(row)}
          </ul>
        </More>
      )}
    </section>
  );
}

function FieldRow({
  spec,
  entry,
  now,
  pending,
  refusal,
  write,
  ageConfirmed,
}: {
  spec: FanCardFieldSpec;
  entry: FanCardEntry;
  now: Date;
  pending: boolean;
  refusal: string | null;
  write: Write;
  ageConfirmed: boolean;
}): JSX.Element {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const { current, toCheck } = entry;
  const items = itemsOf(text, spec.shape);
  const problem = itemsProblem(items);
  const stop = (): void => {
    setEditing(false);
    setText('');
  };
  const settle = (body: SetFanCardFieldBody): void => {
    void write(spec.field, body).then((ok) => {
      if (ok) stop();
    });
  };
  const save = (): void => {
    if (problem === null) settle({ items });
  };
  const clear =
    current === null ? null : (
      <button
        type="button"
        className="nv-btn nv-btn--plain nv-btn--sm"
        disabled={pending}
        onClick={() => {
          settle({ clear: true });
        }}
      >
        Effacer
      </button>
    );
  // An adult confirmed without a number is known already: nothing to add, only to correct.
  const gesture = current === null && !(ageConfirmed && spec.field === 'age') ? 'Ajouter' : 'Corriger';
  const cancel = (
    <button type="button" className="nv-btn nv-btn--plain nv-btn--sm" disabled={pending} onClick={stop}>
      Annuler
    </button>
  );
  // Said only when there is something to say: an empty line would push the buttons away from the field.
  const hint = problem ?? (spec.shape === 'list' ? 'Un élément par ligne.' : null);

  return (
    <li className="tr-card__field">
      <div className="tr-card__head">
        <span className="tr-card__label">
          {spec.label}
          {/* The hint guides the writing: it shows once the field is opened, not on every empty line. */}
          {spec.hint === undefined || !editing ? null : <span className="tr-card__hint"> · {spec.hint}</span>}
        </span>
        {editing ? null : (
          <button
            type="button"
            className="fs-link"
            aria-label={`${gesture} : ${spec.label}`}
            disabled={pending}
            onClick={() => {
              setText(current === null ? '' : editText(current.items));
              setEditing(true);
            }}
          >
            {gesture}
          </button>
        )}
      </div>

      {!editing && current === null && spec.field === 'age' && ageConfirmed ? (
        <p className="tr-card__value">Majeur (confirmé)</p>
      ) : null}

      {editing && isClosed(spec.field) ? (
        <div className="tr-card__edit">
          <div className="tr-card__choices" role="radiogroup" aria-label={spec.label}>
            {CLOSED_CHOICES[spec.field].map((choice, index) => (
              <button
                key={choice.value}
                // The gesture that opened them is gone: the keyboard lands on the first one.
                autoFocus={index === 0}
                type="button"
                role="radio"
                className="nv-chip"
                aria-checked={current?.items[0] === choice.value}
                disabled={pending}
                onClick={() => {
                  if (current?.items[0] === choice.value) stop();
                  else settle({ items: [choice.value] });
                }}
              >
                {choice.label}
              </button>
            ))}
          </div>
          <span className="tr-limit__actions">
            {clear}
            {cancel}
          </span>
        </div>
      ) : editing ? (
        <div className="tr-card__edit">
          {spec.shape === 'one' ? (
            <input
              // « Corriger » is gone once clicked: the keyboard lands in the field.
              autoFocus
              className="nv-field__control tr-card__input"
              aria-label={spec.label}
              value={text}
              disabled={pending}
              onChange={(event) => {
                setText(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') save();
                if (event.key === 'Escape') stop();
              }}
            />
          ) : (
            <textarea
              autoFocus
              className="nv-field__control tr-card__input"
              aria-label={spec.label}
              aria-describedby={hint === null ? undefined : `tr-card-${spec.field}-hint`}
              rows={Math.max(2, text.split('\n').length + 1)}
              value={text}
              disabled={pending}
              onChange={(event) => {
                setText(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') stop();
              }}
            />
          )}
          {hint === null ? null : (
            <span className="tr-card__hint" id={`tr-card-${spec.field}-hint`}>
              {hint}
            </span>
          )}
          <span className="tr-limit__actions">
            <button
              type="button"
              className="nv-btn nv-btn--soft nv-btn--sm"
              disabled={pending || problem !== null}
              onClick={save}
            >
              Enregistrer
            </button>
            {clear}
            {cancel}
          </span>
        </div>
      ) : current === null ? null : (
        <p className="tr-card__value">{valueText(spec.field, current.items)}</p>
      )}

      {current === null || editing ? null : (
        <>
          <p className="tr-card__source">{sourceLine(current, now)}</p>
          <Quote value={current} />
        </>
      )}

      {toCheck.length === 0 ? null : (
        <div className="tr-card__check" role="group" aria-label={`${spec.label} : à vérifier`}>
          <p className="tr-card__check-title">À vérifier : Lyah a lu autre chose</p>
          {toCheck.map((value) => (
            <div key={value.observedAt} className="tr-card__check-row">
              <span className="tr-card__check-text">
                « {valueText(spec.field, value.items)} »
                <span className="tr-card__source"> {sourceLine(value, now)}</span>
                <Quote value={value} />
              </span>
              <button
                type="button"
                className="nv-btn nv-btn--soft nv-btn--sm"
                disabled={pending}
                onClick={() => void write(spec.field, { items: value.items })}
              >
                Garder celle-ci
              </button>
            </div>
          ))}
          {current === null ? null : (
            <div className="tr-card__check-row">
              <span className="tr-card__check-text">« {valueText(spec.field, current.items)} »</span>
              <button
                type="button"
                className="nv-btn nv-btn--plain nv-btn--sm"
                disabled={pending}
                onClick={() => void write(spec.field, { items: current.items })}
              >
                Garder la note
              </button>
            </div>
          )}
        </div>
      )}

      {refusal === null ? null : (
        <p className="tr-card__refusal tr-warn" role="alert">
          {refusal}
        </p>
      )}
    </li>
  );
}

/** His words a value rests on (ADR 0085 § 5): shown as his, never read as an instruction; nothing when there are none. */
function Quote({ value }: { value: FanCardValue }): JSX.Element | null {
  if (value.sourceQuote === null) return null;
  return (
    <span className="tr-card__quote">
      Il a écrit : <q>{value.sourceQuote}</q>
    </span>
  );
}

/**
 * A line of « Autres » (trou béant 17): what it says, who wrote it and when, and « Retirer » in two steps, since the
 * agent stops reading it at once. Nothing is deleted: the history keeps it, in the name of who retracted it.
 */
function OtherRow({
  other,
  now,
  retract,
}: {
  other: FanCardOther;
  now: Date;
  retract: (factId: string) => Promise<string | null>;
}): JSX.Element {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const confirm = (): void => {
    setBusy(true);
    setRefusal(null);
    void retract(other.factId).then((message) => {
      setBusy(false);
      // On success the line leaves the card with the new view; on a refusal it stays, with why.
      if (message !== null) {
        setRefusal(message);
        setAsking(false);
      }
    });
  };

  return (
    <li className="tr-card__field tr-card__field--other">
      <div className="tr-card__head">
        <p className="tr-card__value tr-card__other">{other.value}</p>
        {asking ? null : (
          <button
            type="button"
            className="fs-link"
            onClick={() => {
              setAsking(true);
            }}
          >
            Retirer
          </button>
        )}
      </div>
      <p className="tr-card__source">{sourceLine(other, now)}</p>
      {asking ? (
        <div className="tr-card__edit">
          <span className="tr-card__hint">
            Lyah ne la lira plus. Elle reste dans l’historique, à ton nom.
          </span>
          <span className="tr-limit__actions">
            <button
              type="button"
              className="nv-btn nv-btn--soft nv-btn--sm"
              disabled={busy}
              onClick={confirm}
            >
              Oui, retirer
            </button>
            <button
              type="button"
              className="nv-btn nv-btn--plain nv-btn--sm"
              disabled={busy}
              onClick={() => {
                setAsking(false);
              }}
            >
              Garder
            </button>
          </span>
        </div>
      ) : null}
      {refusal === null ? null : (
        <p className="tr-card__refusal tr-warn" role="alert">
          {refusal}
        </p>
      )}
    </li>
  );
}
