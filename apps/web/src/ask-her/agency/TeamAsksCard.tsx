import {
  OF_HERSELF_FR,
  QUESTION_ANSWER_MAX,
  WAITING_PHRASE_MAX,
  WAITING_PHRASES_MAX,
  type AgencyQuestion,
  type AgencyQuestions,
  type CreatorId,
  type QuestionAudience,
  type QuestionLasts,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type JSX } from 'react';

import { Choice } from '../Choice';
import {
  answerForHer,
  readAgencyAgain,
  saveQuestionSettings,
  settleQuestion,
  useAgencyQuestions,
} from '../api';
import { agoWords, AUDIENCE_WORDS, failureWords, LASTS_WORDS, quoted } from '../words';
import '../ask-her.css';

import { useGrowingArea } from '@/lib/growing-area';
import { readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import type { Outcome } from '@/screens/agenda/api';
import { Dialog } from '@/shell/Dialog';
import { Fold } from '@/shell/Fold';
import { Icon } from '@/shell/Icon';

type Window =
  | { readonly kind: 'settings' }
  | { readonly kind: 'late'; readonly question: AgencyQuestion }
  | { readonly kind: 'settle'; readonly question: AgencyQuestion };

/**
 * « Ce que l'équipe lui demande », on her sheet: only what waits on the agency, the rest folded (maquette validée par
 * Charles le 24/12). The owner sets it and settles; a manager reads.
 */
export function TeamAsksCard({
  creatorId,
  isOwner,
}: {
  creatorId: CreatorId;
  isOwner: boolean;
}): JSX.Element | null {
  const read = useAgencyQuestions(true);
  const now = useNow();
  const [open, setOpen] = useState<Window | null>(null);
  const hers = read.data?.creators.find((one) => one.creatorId === creatorId);
  // Beside her sheet, which says a silent server itself: the card only shows once it knows something.
  if (hers === undefined) return null;
  const unset = hers.settings.dailyMax === null;
  const todo = hers.toSettle.length + hers.late.length;
  const row = (
    question: AgencyQuestion,
    kind: 'late' | 'settle',
    detail: string,
    state: string,
  ): JSX.Element => {
    const words = (
      <>
        <span>
          {question.question}
          <small>{detail}</small>
        </span>
        <small className="ah-row__end" data-tone="keep">
          {state}
        </small>
      </>
    );
    return (
      <li key={question.id}>
        {isOwner ? (
          <button
            type="button"
            className="ah-row"
            onClick={() => {
              setOpen({ kind, question });
            }}
          >
            {words}
            <Icon name="next" />
          </button>
        ) : (
          <div className="ah-row">{words}</div>
        )}
      </li>
    );
  };
  return (
    <section className="nv-plate nv-plate--pad ah-card" aria-label="Ce que l’équipe lui demande">
      <header>
        <h2 className="nv-h3">Ce que l’équipe lui demande</h2>
        {isOwner ? (
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            onClick={() => {
              setOpen({ kind: 'settings' });
            }}
          >
            Régler
          </button>
        ) : null}
      </header>
      {unset ? (
        <p className="ah-muted">
          {hers.creatorName} ne reçoit rien tant que {isOwner ? 'tu n’as' : 'le propriétaire n’a'} pas réglé
          combien de questions elle peut avoir par jour.
        </p>
      ) : todo === 0 ? (
        <p className="ah-muted">
          Rien ne t’attend.{' '}
          {hers.waiting === 0
            ? 'Aucune question en cours.'
            : hers.waiting === 1
              ? 'Une question attend sa réponse.'
              : `${String(hers.waiting)} questions attendent sa réponse.`}
        </p>
      ) : null}
      {todo === 0 ? null : (
        <ul className="ah-list">
          {hers.toSettle.map((one) =>
            row(one, 'settle', 'Sa réponse ne dit pas la même chose que sa fiche', 'à trancher'),
          )}
          {hers.late.map((one) =>
            row(
              one,
              'late',
              `Sans réponse, demandé ${agoWords(one.askedAt, now, readerZone()).toLowerCase()}`,
              'en retard',
            ),
          )}
        </ul>
      )}
      {hers.latest.length === 0 ? null : (
        <Fold title="Ses dernières réponses" sum={String(hers.latest.length)}>
          <dl className="ah-facts">
            {hers.latest.map((one) => (
              <div key={one.id}>
                <dt>{one.answer === one.question ? OF_HERSELF_FR : one.question}</dt>
                <dd>{one.refused ? 'Préfère ne pas répondre' : one.answer}</dd>
              </div>
            ))}
          </dl>
        </Fold>
      )}
      {open === null ? null : (
        <Opened
          window={open}
          hers={hers}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </section>
  );
}

function Opened({
  window: open,
  hers,
  onClose,
}: {
  window: Window;
  hers: AgencyQuestions;
  onClose: () => void;
}): JSX.Element {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const save = async (gesture: Promise<Outcome<null>>): Promise<void> => {
    setBusy(true);
    setFailed(null);
    const outcome = await gesture;
    await readAgencyAgain(client);
    setBusy(false);
    if (outcome.kind === 'ok') onClose();
    else setFailed(failureWords(outcome));
  };
  const shared = {
    hers,
    busy,
    onSave: (gesture: Promise<Outcome<null>>) => void save(gesture),
    error:
      failed === null ? null : (
        <p className="ah-failed" role="alert">
          {failed}
        </p>
      ),
  };
  return (
    <Dialog
      title={open.kind === 'settings' ? `Les demandes à ${hers.creatorName}` : open.question.question}
      busy={busy}
      onClose={onClose}
    >
      {open.kind === 'settings' ? (
        <SettingsForm {...shared} />
      ) : open.kind === 'settle' ? (
        <SettleForm {...shared} question={open.question} />
      ) : (
        <AnswerForm {...shared} question={open.question} onClose={onClose} />
      )}
    </Dialog>
  );
}

interface FormProps {
  readonly hers: AgencyQuestions;
  readonly busy: boolean;
  readonly onSave: (gesture: Promise<Outcome<null>>) => void;
  readonly error: JSX.Element | null;
}

const numberOf = (text: string): number | null => (text === '' ? null : Number(text));
const DAILY_MAX = 20;
const HOURS_MAX = 168;
const within = (value: number | null, max: number): boolean => value === null || (value >= 1 && value <= max);

function SettingsForm({ hers, busy, onSave, error }: FormProps): JSX.Element {
  const [daily, setDaily] = useState(hers.settings.dailyMax === null ? '' : String(hers.settings.dailyMax));
  const [late, setLate] = useState(
    hers.settings.lateAfterHours === null ? '' : String(hers.settings.lateAfterHours),
  );
  const [phrases, setPhrases] = useState(hers.settings.waitingPhrases.join('\n'));
  const area = useGrowingArea(phrases);
  const lines = phrases
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  const dailyMax = numberOf(daily);
  const lateAfterHours = numberOf(late);
  const wrong = !within(dailyMax, DAILY_MAX)
    ? `De 1 à ${String(DAILY_MAX)} questions par jour.`
    : !within(lateAfterHours, HOURS_MAX)
      ? `De 1 à ${String(HOURS_MAX)} heures.`
      : lines.length > WAITING_PHRASES_MAX
        ? `${String(WAITING_PHRASES_MAX)} phrases au plus.`
        : lines.some((line) => line.length > WAITING_PHRASE_MAX)
          ? `Une phrase fait ${String(WAITING_PHRASE_MAX)} caractères au plus.`
          : null;
  const field = (
    label: string,
    hint: string,
    unit: string,
    value: string,
    onChange: (value: string) => void,
  ): JSX.Element => (
    <label className="ah-set">
      <span>
        {label}
        <small>{hint}</small>
      </span>
      <span className="ah-set__field">
        <input
          className="nv-field__control nv-num"
          inputMode="numeric"
          maxLength={3}
          placeholder="À régler"
          value={value}
          onChange={(event) => {
            onChange(event.target.value.replace(/\D/gu, ''));
          }}
        />
        <span className="ah-set__unit">{unit}</span>
      </span>
    </label>
  );
  return (
    <div className="tm-dialog__body">
      {field('Questions par jour', 'Au plus. Le reste attend le lendemain', '', daily, setDaily)}
      {field('Prévenir l’agence', 'Quand elle n’a pas répondu depuis', 'h', late, setLate)}
      <label className="nv-field">
        <span className="ah-label">
          En attendant, le chatteur peut dire
          <small>Une phrase par ligne</small>
        </span>
        <textarea
          ref={area}
          className="nv-field__control grow-area ah-area"
          rows={3}
          value={phrases}
          onChange={(event) => {
            setPhrases(event.target.value);
          }}
        />
      </label>
      <p className="ah-muted">Les heures où elle reçoit les questions, c’est elle qui les choisit.</p>
      {wrong === null ? error : <p className="ah-failed">{wrong}</p>}
      <div className="tm-dialog__foot">
        <button
          type="button"
          className="nv-btn nv-btn--neon"
          disabled={busy || wrong !== null}
          onClick={() => {
            onSave(saveQuestionSettings(hers.creatorId, { dailyMax, lateAfterHours, waitingPhrases: lines }));
          }}
        >
          Enregistrer
        </button>
      </div>
    </div>
  );
}

function SettleForm({
  hers,
  busy,
  onSave,
  error,
  question,
}: FormProps & { question: AgencyQuestion }): JSX.Element {
  const keep = (what: 'answer' | 'sheet') => () => {
    onSave(settleQuestion(hers.creatorId, question.id, what));
  };
  return (
    <div className="tm-dialog__body">
      <dl className="ah-story">
        <div>
          <dt>Sa fiche</dt>
          <dd>{question.sheetSays}</dd>
        </div>
        <div>
          <dt>{hers.creatorName}</dt>
          <dd>{quoted(question.answer ?? '')}</dd>
        </div>
      </dl>
      <p className="ah-muted">
        En attendant, les chatteurs ne voient pas sa réponse. Si c’est elle qui a raison, corrige aussi sa
        fiche.
      </p>
      {error}
      <div className="tm-dialog__foot">
        <button type="button" className="nv-btn nv-btn--soft" disabled={busy} onClick={keep('sheet')}>
          Garder la fiche
        </button>
        <button type="button" className="nv-btn nv-btn--neon" disabled={busy} onClick={keep('answer')}>
          Garder sa réponse
        </button>
      </div>
    </div>
  );
}

function AnswerForm({
  hers,
  busy,
  onSave,
  error,
  question,
  onClose,
}: FormProps & { question: AgencyQuestion; onClose: () => void }): JSX.Element {
  const now = useNow();
  const [text, setText] = useState('');
  const [audience, setAudience] = useState<QuestionAudience>('fans');
  const [lasts, setLasts] = useState<QuestionLasts>('always');
  const area = useGrowingArea(text);
  return (
    <div className="tm-dialog__body">
      <p className="ah-muted">
        Demandé par {question.askedBy ?? 'l’équipe'},{' '}
        {agoWords(question.askedAt, now, readerZone()).toLowerCase()}.{' '}
        {question.fans > 1 ? `${String(question.fans)} fans attendent.` : 'Un fan attend.'}
      </p>
      <label className="nv-field">
        <span className="ah-label">Si tu connais la réponse</span>
        <textarea
          ref={area}
          data-autofocus
          className="nv-field__control grow-area ah-area"
          rows={3}
          maxLength={QUESTION_ANSWER_MAX}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
      </label>
      <Choice
        label="Qui peut le savoir"
        options={[
          ['fans', AUDIENCE_WORDS.fans],
          ['team', AUDIENCE_WORDS.team],
        ]}
        value={audience}
        onChange={setAudience}
      />
      <Choice
        label="C’est vrai"
        options={[
          ['always', LASTS_WORDS.always],
          ['week', LASTS_WORDS.week],
        ]}
        value={lasts}
        onChange={setLasts}
      />
      {error}
      <div className="tm-dialog__foot">
        <button type="button" className="nv-btn nv-btn--soft" disabled={busy} onClick={onClose}>
          La laisser à {hers.creatorName}
        </button>
        <button
          type="button"
          className="nv-btn nv-btn--neon"
          disabled={busy || text.trim() === ''}
          onClick={() => {
            onSave(answerForHer(hers.creatorId, question.id, { answer: text.trim(), audience, lasts }));
          }}
        >
          Répondre pour elle
        </button>
      </div>
    </div>
  );
}
