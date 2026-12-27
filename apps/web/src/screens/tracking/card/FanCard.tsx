import {
  FAN_SHEET_MASKED,
  fanEntriesOf,
  fanSheetOf,
  fanSourceLine,
  fanValueText,
  type FanCardField,
  type FanCardOther,
  type FanFlags,
  type FanSheetCheck,
  type FanSheetRow,
  type SetFanCardFieldBody,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';

import { useFanFlags } from '../FanLimits';

import { FanForm } from './FanForm';
import { FanCardRefused, keepFanCard, retractFanCardOther, setFanCardField, useFanCard } from './api';

import { Icon } from '@/shell/Icon';
import { Failure } from '@/shell/states';

/** How long « Annuler » stays: the choice is only written then, so that undone it leaves no trace. */
const UNDO_MS = 8_000;

/** What a person chose where two readings differ, not written yet. */
interface Choice {
  readonly field: FanCardField;
  readonly body: SetFanCardFieldBody;
  /** « Gardé », « Remplacé ». */
  readonly said: string;
}

const NO_FLAGS: FanFlags | null = null;

/**
 * His sheet (« ok maquette », Charles, 25/12): who he is, then the same lines in the same order as in the copilot
 * panel, both drawn from `fanSheetOf`. What is not known is not drawn but asked for, what the AI read otherwise is said
 * under its line, and « Corriger » opens the whole of it at once. Never shown to a creator (ADR 0063): the sheet does
 * not render it for her.
 */
export function FanCard({
  creatorId,
  fanId,
  fanName,
  side,
  seen,
  blocked = false,
  bar,
}: {
  creatorId: string;
  fanId: string;
  /** His name on the platform: what he is called until his first name is known. */
  fanName: string;
  /** What he is worth, facing his name. */
  side?: ReactNode;
  /** « Passé sur Reveal il y a 3 j »; `null` when the platform does not say. */
  seen?: string | null;
  /** Blocked on the platform: nothing is left to ask him. */
  blocked?: boolean;
  /** The sheet's foot, where the form's buttons go while he corrects. */
  bar: HTMLElement | null;
}): JSX.Element {
  const card = useFanCard(creatorId, fanId, true);
  const flags = useFanFlags(creatorId, fanId);
  const client = useQueryClient();
  const [whole, setWhole] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [choice, setChoice] = useState<Choice | null>(null);
  /** The one gap whose two ways out are open. */
  const [gap, setGap] = useState<FanCardField | null>(null);
  const [refusal, setRefusal] = useState<{ field: FanCardField; message: string } | null>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const waiting = useRef<{ readonly choice: Choice; readonly timer: number } | null>(null);

  const write = async (made: Choice): Promise<void> => {
    waiting.current = null;
    const change = await setFanCardField(creatorId, fanId, made.field, made.body);
    if (change.ok) keepFanCard(client, { creatorId, fanId }, change.view, made.field);
    else setRefusal({ field: made.field, message: change.message });
    setChoice((shown) => (shown === made ? null : shown));
  };
  const writeNow = (): void => {
    if (waiting.current === null) return;
    window.clearTimeout(waiting.current.timer);
    void write(waiting.current.choice);
  };
  // Another fan, another screen: what was chosen is written at once.
  const onLeave = useRef(writeNow);
  useEffect(() => {
    onLeave.current = writeNow;
  });
  useEffect(
    () => () => {
      onLeave.current();
    },
    [],
  );

  const backToEdit = (): void => {
    requestAnimationFrame(() => editRef.current?.focus());
  };
  const choose = (field: FanCardField, check: FanSheetCheck, take: boolean): void => {
    writeNow();
    const made = {
      field,
      body: take ? check.take : check.keep,
      said: take ? check.takenWord : check.keptWord,
    };
    setRefusal(null);
    setGap(null);
    setChoice(made);
    waiting.current = { choice: made, timer: window.setTimeout(() => void write(made), UNDO_MS) };
  };
  const undo = (): void => {
    if (waiting.current !== null) window.clearTimeout(waiting.current.timer);
    waiting.current = null;
    setChoice(null);
    backToEdit();
  };

  if (card.data === undefined)
    return (
      <section className="fs-part nv-fan" aria-label="Ce qu’on sait de lui">
        <Who name={fanName} sub={null} side={side} seen={seen} />
        {card.isPending ? null : card.error instanceof FanCardRefused ? (
          <p className="fs-quiet">Fiche non lisible pour toi.</p>
        ) : (
          <Failure inline onRetry={() => void card.refetch()} />
        )}
      </section>
    );

  const view = card.data;
  const now = new Date();
  // Closed until his limits are read, as in the copilot panel: a doubt never shows what is intimate.
  const doubted = flags.isError || flags.data?.flags.ageDisputed !== undefined;
  const masked = doubted || flags.data === undefined;
  const sheet = fanSheetOf(view, { flags: flags.data?.flags ?? NO_FLAGS, masked, now });
  const { name, age, city } = sheet;
  const sub = [age, city].filter((part) => part !== null).join(', ');
  const row = (one: FanSheetRow): JSX.Element => (
    <Row
      key={one.field}
      row={one}
      whole={whole}
      choice={choice?.field === one.field ? choice : null}
      refusal={refusal?.field === one.field ? refusal.message : null}
      choose={choose}
      undo={undo}
      opened={gap === one.field}
      toggle={() => {
        setGap(gap === one.field ? null : one.field);
      }}
    />
  );

  return (
    <section className="fs-part nv-fan" aria-label="Ce qu’on sait de lui">
      <Who
        name={name ?? fanName}
        sub={sub === '' ? (name === null ? 'Prénom pas encore connu' : null) : sub}
        side={side}
        seen={seen}
      />
      {editing ? (
        <FanForm
          creatorId={creatorId}
          fanId={fanId}
          entries={fanEntriesOf(view)}
          masked={masked}
          bar={bar}
          onDone={(changed) => {
            setEditing(false);
            setSaved(changed);
            backToEdit();
          }}
        />
      ) : (
        <>
          <dl className="nv-fan__rows">
            {sheet.rows.map(row)}
            {sheet.ask === null || blocked ? null : (
              <div className="nv-fan__row" data-field="ask">
                <dt className="nv-fan__label">À lui demander</dt>
                <dd className="nv-fan__value" data-quiet="true">
                  {sheet.ask}
                </dd>
              </div>
            )}
          </dl>
          <div className="nv-fan__foot">
            {name === null && sheet.rows.length + sheet.groups.length + sheet.others.length === 0 ? null : (
              <button
                type="button"
                className="nv-fan__open"
                aria-expanded={whole}
                onClick={() => {
                  setWhole(!whole);
                }}
              >
                {whole ? 'Voir moins' : 'Toute sa fiche'}
                <Icon name="expand" />
              </button>
            )}
            <button
              ref={editRef}
              type="button"
              className="nv-fan__link"
              onClick={() => {
                writeNow();
                setRefusal(null);
                setSaved(false);
                setEditing(true);
              }}
            >
              {name === null ? 'Noter ce qu’il t’a dit' : 'Corriger'}
            </button>
          </div>
          <p className="sr-only" role="status">
            {saved ? 'Sa fiche est à jour, Lyah la lit aussi.' : ''}
          </p>
          {whole ? (
            <div>
              {sheet.groups.map((group) => (
                <Group key={group.title} title={group.title}>
                  {group.rows.map(row)}
                </Group>
              ))}
              {doubted ? (
                <Group title="Intime">
                  <div className="nv-fan__row" data-field="masked">
                    <dt className="nv-fan__label">Fantasmes</dt>
                    <dd className="nv-fan__value" data-quiet="true">
                      {FAN_SHEET_MASKED}
                    </dd>
                  </div>
                </Group>
              ) : null}
              {sheet.others.length === 0 ? null : (
                <>
                  <h3 className="nv-h3 nv-fan__group">Autres</h3>
                  <ul>
                    {sheet.others.map((other) => (
                      <OtherRow
                        key={other.factId}
                        other={other}
                        now={now}
                        retract={async () => {
                          const change = await retractFanCardOther(creatorId, fanId, {
                            factId: other.factId,
                          });
                          if (!change.ok) return change.message;
                          keepFanCard(client, { creatorId, fanId }, change.view);
                          return null;
                        }}
                      />
                    ))}
                  </ul>
                </>
              )}
              {name === null ? null : (
                <Group title="Sur Reveal">
                  <div className="nv-fan__row">
                    <dt className="nv-fan__label">Pseudo</dt>
                    <dd className="nv-fan__value">{fanName}</dd>
                  </div>
                </Group>
              )}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

function Who({
  name,
  sub,
  side,
  seen,
}: {
  name: string;
  sub: string | null;
  side: ReactNode;
  seen: string | null | undefined;
}): JSX.Element {
  return (
    <>
      <div className="nv-fan__who">
        <div>
          <h2 className="nv-h2 nv-fan__name">{name}</h2>
          {sub === null ? null : <p className="nv-fan__sub nv-num">{sub}</p>}
        </div>
        {side}
      </div>
      {seen == null ? null : <p className="fs-quiet">{seen}</p>}
    </>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <>
      <h3 className="nv-h3 nv-fan__group">{title}</h3>
      <dl className="nv-fan__rows">{children}</dl>
    </>
  );
}

function Row({
  row,
  whole,
  choice,
  refusal,
  choose,
  undo,
  opened,
  toggle,
}: {
  row: FanSheetRow;
  whole: boolean;
  choice: Choice | null;
  refusal: string | null;
  choose: (field: FanCardField, check: FanSheetCheck, take: boolean) => void;
  undo: () => void;
  /** The gap the platform's note makes, said in one line until it is opened. */
  opened: boolean;
  toggle: () => void;
}): JSX.Element {
  const { field, label, check } = row;
  const text =
    choice === null ? row.text : 'items' in choice.body ? fanValueText(field, choice.body.items) : null;
  const kept = text ?? 'Rien de noté';
  return (
    <div className="nv-fan__row" data-field={field}>
      <dt className="nv-fan__label">{label}</dt>
      <dd className="nv-fan__value" data-quiet={text === null ? 'true' : undefined}>
        {kept}
        {choice !== null || row.source === null ? null : whole ? (
          <span className="nv-fan__source nv-num">{row.source}</span>
        ) : row.guessed ? (
          <span className="nv-fan__source">Deviné</span>
        ) : null}
        {whole && choice === null ? <Quote text={row.quote} /> : null}
        {choice !== null ? (
          <div className="nv-fan__done" role="status">
            <span className="nv-fan__source">{choice.said}</span>
            <button
              // The two choices are gone once made: the keyboard lands on the way back.
              autoFocus
              type="button"
              className="nv-fan__link"
              aria-label={`Annuler : ${label}`}
              onClick={undo}
            >
              Annuler
            </button>
          </div>
        ) : check === null ? null : (
          <div className="nv-fan__check" role="group" aria-label={`${label} : à vérifier`}>
            {check.folded ? (
              <button
                type="button"
                className="nv-fan__open nv-fan__gap"
                aria-expanded={opened}
                onClick={toggle}
              >
                {check.says}
                <Icon name="expand" />
              </button>
            ) : (
              <span className="nv-fan__source">
                {check.says}
                <Quote text={check.quote} />
              </span>
            )}
            {check.folded && !opened ? null : (
              <span className="nv-fan__do">
                <button
                  type="button"
                  className="nv-btn nv-btn--soft nv-btn--sm"
                  aria-label={
                    row.text === null
                      ? `Laisser vide : ${label}`
                      : check.keepWord === 'Garder'
                        ? `Garder ${row.text}`
                        : `${check.keepWord} : ${check.says}`
                  }
                  onClick={() => {
                    choose(field, check, false);
                  }}
                >
                  {check.keepWord}
                </button>
                <button
                  type="button"
                  className="nv-btn nv-btn--soft nv-btn--sm"
                  aria-label={`${check.takeWord} : ${check.says}`}
                  onClick={() => {
                    choose(field, check, true);
                  }}
                >
                  {check.takeWord}
                </button>
              </span>
            )}
          </div>
        )}
        {refusal === null ? null : (
          <span className="nv-fan__source nv-fan__problem" role="alert">
            {refusal}
          </span>
        )}
      </dd>
    </div>
  );
}

/** His words a value rests on (ADR 0085 § 5): shown as his, never read as an instruction; nothing when there are none. */
function Quote({ text }: { text: string | null }): JSX.Element | null {
  if (text === null) return null;
  return (
    <span className="nv-fan__source">
      Il a écrit <q>{text}</q>
    </span>
  );
}

/**
 * A line of « Autres » (trou béant 17): what it says, where it comes from, and « Retirer » in two steps, since the
 * agent stops reading it at once. Nothing is deleted: the history keeps it, in the name of who retracted it.
 */
function OtherRow({
  other,
  now,
  retract,
}: {
  other: FanCardOther;
  now: Date;
  retract: () => Promise<string | null>;
}): JSX.Element {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const confirm = (): void => {
    setBusy(true);
    setRefusal(null);
    void retract().then((message) => {
      setBusy(false);
      // On success the line leaves the card with the new view; on a refusal it stays, with why.
      if (message !== null) {
        setRefusal(message);
        setAsking(false);
      }
    });
  };

  return (
    <li className="nv-fan__value fs-other">
      <div className="nv-fan__done">
        <span>{other.value}</span>
        {asking ? null : (
          <button
            type="button"
            className="nv-fan__link"
            onClick={() => {
              setAsking(true);
            }}
          >
            Retirer
          </button>
        )}
      </div>
      <span className="nv-fan__source nv-num">{fanSourceLine(other, now)}</span>
      {asking ? (
        <div className="nv-fan__check">
          <span className="nv-fan__source">
            Lyah ne la lira plus. Elle reste dans l’historique, à ton nom.
          </span>
          <span className="nv-fan__do">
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
        <span className="nv-fan__source nv-fan__problem" role="alert">
          {refusal}
        </span>
      )}
    </li>
  );
}
