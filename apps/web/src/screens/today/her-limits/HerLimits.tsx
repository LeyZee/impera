import { LIMIT_TEXT_MAX, NewAbsenceBodySchema, NewStopBodySchema } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX } from 'react';

import { Fold } from '../day/Fold';

import { cancelAbsence, readLimitsAgain, tellAbsence, tellStop, useMyLimits, withdrawStop } from './api';
import { absenceWords, refusalWords } from './model';
import './her-limits.css';

import { DayField } from '@/scheduling/DayField';
import { addDays } from '@/scheduling/time';
import { NOT_SENT, type Outcome } from '@/screens/agenda/api';

type Open = 'none' | 'absence' | 'stop';

const failureOf = (outcome: Exclude<Outcome<null>, { kind: 'ok' }>): string =>
  outcome.kind === 'refused' ? refusalWords(outcome.code) : NOT_SENT[outcome.kind];

/**
 * « Signaler une absence ou une limite » (Charles, 21/11, two small screens; renamed by Design, 22/12): « Je serai absente » and « Je ne fais plus quelque
 * chose ». What she tells is seen at once by her team on shift; she can take it back, never by mistake: the row asks
 * once before it changes anything for the whole team (recette L04-14).
 */
export function HerLimits({
  today,
  only,
}: {
  today: string;
  /** In a window of her phone, which names it: one of the two alone. She came to tell an absence: its form is open. */
  only?: Exclude<Open, 'none'>;
}): JSX.Element | null {
  const client = useQueryClient();
  const read = useMyLimits();
  const [open, setOpen] = useState<Open>(only === 'absence' ? 'absence' : 'none');
  const [told, setTold] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // The row whose taking back waits on her « Oui »: one at a time.
  const [asking, setAsking] = useState<string | null>(null);
  const limits = read.data;
  if (limits === undefined) return null;
  const absences = only === 'stop' ? [] : limits.absences;
  const stops = only === 'absence' ? [] : limits.stops;

  const done = async (outcome: Outcome<null>, words: string): Promise<boolean> => {
    if (outcome.kind !== 'ok') {
      setFailed(failureOf(outcome));
      return false;
    }
    setFailed(null);
    setAsking(null);
    setTold(words);
    setOpen('none');
    await readLimitsAgain(client);
    return true;
  };

  return (
    <Fold title="Signaler une absence ou une limite" sum={null} bare={only !== undefined}>
      <p className="hl-lead">Ton équipe le voit dans la minute.</p>
      {absences.length + stops.length === 0 ? null : (
        <ul className="hl-list">
          {absences.map((absence) => (
            <li key={absence.id} className="hl-item">
              <span className="hl-item__text">
                <b>{absenceWords(absence, limits.today)}</b>
                {absence.note === null ? null : <span> · {absence.note}</span>}
              </span>
              {asking === absence.id ? (
                <Ask
                  question="Ton équipe ne te comptera plus absente."
                  yes="Oui, annuler l’absence"
                  no="Garder"
                  onYes={() => {
                    void cancelAbsence(absence.id).then((outcome) => done(outcome, 'Absence annulée.'));
                  }}
                  onNo={() => {
                    setAsking(null);
                  }}
                />
              ) : (
                <button
                  type="button"
                  className="nv-btn nv-btn--plain nv-btn--sm"
                  onClick={() => {
                    setTold(null);
                    setAsking(absence.id);
                  }}
                >
                  Annuler
                </button>
              )}
            </li>
          ))}
          {stops.map((stop) => (
            <li key={stop.id} className="hl-item">
              <span className="hl-item__text">
                Tu ne fais plus : <b>{stop.what}</b>
              </span>
              {asking === stop.id ? (
                <Ask
                  question="Ton équipe pourra de nouveau te le demander."
                  yes="Oui, je le refais"
                  no="Non"
                  onYes={() => {
                    void withdrawStop(stop.id).then((outcome) => done(outcome, 'C’est repris.'));
                  }}
                  onNo={() => {
                    setAsking(null);
                  }}
                />
              ) : (
                <button
                  type="button"
                  className="nv-btn nv-btn--plain nv-btn--sm"
                  onClick={() => {
                    setTold(null);
                    setAsking(stop.id);
                  }}
                >
                  Je le refais
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {told === null ? null : (
        <p className="hl-told" role="status">
          {told}
        </p>
      )}
      {failed === null ? null : (
        <p className="hl-failed" role="alert">
          {failed}
        </p>
      )}
      {open === 'absence' ? (
        <AbsenceForm
          today={today}
          onCancel={() => {
            setOpen('none');
          }}
          onSend={(body) =>
            tellAbsence(body).then((outcome) => done(outcome, 'C’est noté : ton équipe le sait.'))
          }
        />
      ) : open === 'stop' ? (
        <StopForm
          onCancel={() => {
            setOpen('none');
          }}
          onSend={(body) =>
            tellStop(body).then((outcome) => done(outcome, 'C’est noté : ton équipe le sait.'))
          }
        />
      ) : (
        <div className="hl-actions">
          {only === 'stop' ? null : (
            <button
              type="button"
              className="nv-btn nv-btn--soft"
              onClick={() => {
                setTold(null);
                setOpen('absence');
              }}
            >
              Je serai absente
            </button>
          )}
          {only === 'absence' ? null : (
            <button
              type="button"
              className="nv-btn nv-btn--soft"
              onClick={() => {
                setTold(null);
                setOpen('stop');
              }}
            >
              Je ne fais plus quelque chose
            </button>
          )}
        </div>
      )}
    </Fold>
  );
}

/** The row's one question before a taking back that changes her team's day: its answer, or nothing. */
function Ask({
  question,
  yes,
  no,
  onYes,
  onNo,
}: {
  question: string;
  yes: string;
  no: string;
  onYes: () => void;
  onNo: () => void;
}): JSX.Element {
  return (
    <span className="hl-ask" role="group" aria-label={question}>
      <span className="hl-ask__q">{question}</span>
      <span className="hl-ask__do">
        <button type="button" className="nv-btn nv-btn--soft nv-btn--sm" onClick={onYes}>
          {yes}
        </button>
        <button type="button" className="nv-btn nv-btn--plain nv-btn--sm" onClick={onNo}>
          {no}
        </button>
      </span>
    </span>
  );
}

function AbsenceForm({
  today,
  onCancel,
  onSend,
}: {
  today: string;
  onCancel: () => void;
  onSend: (body: ReturnType<typeof NewAbsenceBodySchema.parse>) => Promise<boolean>;
}): JSX.Element {
  const id = useId();
  // One id for the form: a second tap after a lost answer writes nothing twice.
  const [key] = useState(() => crypto.randomUUID());
  const [from, setFrom] = useState(addDays(today, 1));
  const [to, setTo] = useState(addDays(today, 1));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const body = NewAbsenceBodySchema.safeParse({ id: key, startsOn: from, endsOn: to, note });
  // The contract's words end without a point, the form's own with one: every sentence here ends with one (L04-26).
  const issue = body.success ? undefined : body.error.issues[0]?.message;
  const wrong = !body.success
    ? issue === undefined
      ? null
      : /[.!?…]$/u.test(issue)
        ? issue
        : `${issue}.`
    : from < today
      ? 'Pas un jour passé.'
      : null;
  return (
    <form
      className="hl-form"
      aria-label="Je serai absente"
      onSubmit={(event) => {
        event.preventDefault();
        if (!body.success || wrong !== null) return;
        setBusy(true);
        void onSend(body.data).finally(() => {
          setBusy(false);
        });
      }}
    >
      <div className="hl-days">
        <div className="nv-field">
          <label className="nv-field__label" htmlFor={`${id}-from`}>
            Du
          </label>
          <DayField id={`${id}-from`} value={from} today={today} autofocus onChange={setFrom} />
        </div>
        <div className="nv-field">
          <label className="nv-field__label" htmlFor={`${id}-to`}>
            Au (inclus)
          </label>
          <DayField id={`${id}-to`} value={to} today={today} onChange={setTo} />
        </div>
      </div>
      <div className="nv-field">
        <label className="nv-field__label" htmlFor={`${id}-note`}>
          Un mot pour ton équipe (facultatif)
        </label>
        <input
          id={`${id}-note`}
          className="nv-field__control nv-glass"
          value={note}
          maxLength={LIMIT_TEXT_MAX}
          placeholder="Ex. : en voyage, je réponds le soir"
          onChange={(event) => {
            setNote(event.target.value);
          }}
        />
      </div>
      {wrong === null ? null : <p className="hl-failed">{wrong}</p>}
      <div className="hl-actions">
        <button type="submit" className="nv-btn nv-btn--neon" disabled={busy || wrong !== null}>
          Prévenir
        </button>
        <button type="button" className="nv-btn nv-btn--plain" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </form>
  );
}

function StopForm({
  onCancel,
  onSend,
}: {
  onCancel: () => void;
  onSend: (body: ReturnType<typeof NewStopBodySchema.parse>) => Promise<boolean>;
}): JSX.Element {
  const id = useId();
  const [key] = useState(() => crypto.randomUUID());
  const [what, setWhat] = useState('');
  const [busy, setBusy] = useState(false);
  const body = NewStopBodySchema.safeParse({ id: key, what });
  return (
    <form
      className="hl-form"
      aria-label="Je ne fais plus quelque chose"
      onSubmit={(event) => {
        event.preventDefault();
        if (!body.success) return;
        setBusy(true);
        void onSend(body.data).finally(() => {
          setBusy(false);
        });
      }}
    >
      <div className="nv-field">
        <label className="nv-field__label" htmlFor={`${id}-what`}>
          Ce que tu ne fais plus
        </label>
        <textarea
          id={`${id}-what`}
          className="nv-field__control nv-glass hl-what"
          value={what}
          rows={2}
          maxLength={LIMIT_TEXT_MAX}
          placeholder="Ex. : les vidéos en extérieur"
          data-autofocus
          onChange={(event) => {
            setWhat(event.target.value);
          }}
        />
      </div>
      <p className="hl-lead">L’agence met ta fiche à jour. Ton équipe le voit dès maintenant.</p>
      <div className="hl-actions">
        <button type="submit" className="nv-btn nv-btn--neon" disabled={busy || !body.success}>
          Prévenir
        </button>
        <button type="button" className="nv-btn nv-btn--plain" onClick={onCancel}>
          Annuler
        </button>
      </div>
    </form>
  );
}
