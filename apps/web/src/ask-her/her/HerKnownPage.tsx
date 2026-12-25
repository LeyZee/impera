import {
  QUESTION_ANSWER_MAX,
  QUESTION_MAX,
  QUESTION_MOMENTS_MAX,
  type HerAnswer,
  type HerQuestions,
  type QuestionAudience,
  type QuestionLasts,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import {
  answerQuestion,
  herGesture,
  readHersAgain,
  saveMoments,
  sayOfHerself,
  useHerQuestions,
} from '../api';
import { AUDIENCE_WORDS, failureWords, quoted } from '../words';

import { WhoAndHowLong } from './WhoAndHowLong';
import '../ask-her.css';

import { useGrowingArea } from '@/lib/growing-area';
import { TimeField, useUnreadableTimes } from '@/scheduling/TimeField';
import { clockOf } from '@/scheduling/time';
import type { Outcome } from '@/screens/agenda/api';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';
import { Page, PageHeader } from '@/shell/layout';
import { Failure, Skeleton, SkeletonCard } from '@/shell/states';

type Window =
  | { readonly kind: 'say' }
  | { readonly kind: 'change'; readonly answer: HerAnswer }
  | { readonly kind: 'moments' }
  | { readonly kind: 'close' }
  | { readonly kind: 'reopen'; readonly id: string; readonly subject: string };

/** « 12 h et 19 h ». */
export const momentsWords = (moments: readonly number[]): string =>
  moments
    .map(clockOf)
    .join(', ')
    .replace(/, ([^,]*)$/u, ' et $1');

/** « Ce que ton équipe sait de toi »: hers to read, change and close whenever she wants (maquette validée le 24/12). */
export function HerKnownPage(): JSX.Element {
  const read = useHerQuestions();
  const [open, setOpen] = useState<Window | null>(null);
  return (
    <Page>
      <PageHeader
        eyebrow={
          <Link to="/aujourdhui" className="ah-back">
            Aujourd’hui
          </Link>
        }
        title="Ce que ton équipe sait de toi"
      />
      {read.data === undefined ? (
        read.isError ? (
          <Failure onRetry={() => void read.refetch()} />
        ) : (
          <Skeleton label="Chargement de ce que ton équipe sait…">
            <SkeletonCard lines={4} />
          </Skeleton>
        )
      ) : (
        <Known hers={read.data} onOpen={setOpen} />
      )}
      {open === null || read.data === undefined ? null : (
        <Opened
          window={open}
          moments={read.data.moments}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </Page>
  );
}

function Known({ hers, onOpen }: { hers: HerQuestions; onOpen: (window: Window) => void }): JSX.Element {
  return (
    <div className="ah-known">
      <Card
        title="Ce que tu as dit"
        action={
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            onClick={() => {
              onOpen({ kind: 'say' });
            }}
          >
            Ajouter
          </button>
        }
      >
        {hers.known.length === 0 ? (
          <p className="ah-muted">
            Rien pour l’instant. Dis une chose à ton équipe, elle ne te la demandera pas.
          </p>
        ) : (
          <ul className="ah-list">
            {hers.known.map((one) => (
              <li key={one.id}>
                <button
                  type="button"
                  className="ah-row"
                  onClick={() => {
                    onOpen({ kind: 'change', answer: one });
                  }}
                >
                  <span>
                    {one.herself ? one.answer : one.question}
                    {one.herself ? null : <small>{one.answer}</small>}
                  </span>
                  <small className="ah-row__end">
                    {AUDIENCE_WORDS[one.audience].toLowerCase()}
                    {one.lasts === 'week' ? ', cette semaine' : ''}
                  </small>
                  <Icon name="next" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <div className="ah-known__side">
        <Card title="Quand on peut te demander">
          <button
            type="button"
            className="ah-row"
            onClick={() => {
              onOpen({ kind: 'moments' });
            }}
          >
            <span>
              Tes moments
              <small>
                {hers.moments.length === 0
                  ? 'Ton téléphone ne sonne pas, elles t’attendent ici'
                  : 'Ton téléphone sonne là, une seule fois, s’il y a du nouveau'}
              </small>
            </span>
            <b className="nv-num ah-row__end">
              {hers.moments.length === 0 ? 'À choisir' : momentsWords(hers.moments)}
            </b>
            <Icon name="next" />
          </button>
        </Card>
        <Card
          title="Ce dont tu ne parles pas"
          action={
            <button
              type="button"
              className="nv-btn nv-btn--soft nv-btn--sm"
              onClick={() => {
                onOpen({ kind: 'close' });
              }}
            >
              Ajouter
            </button>
          }
        >
          {hers.closed.length === 0 ? (
            <p className="ah-muted">Un sujet que tu ajoutes ici ne te sera jamais demandé.</p>
          ) : (
            <ul className="ah-list">
              {hers.closed.map((one) => (
                <li key={one.id}>
                  <button
                    type="button"
                    className="ah-row"
                    onClick={() => {
                      onOpen({ kind: 'reopen', id: one.id, subject: one.question });
                    }}
                  >
                    <Icon name="locked" />
                    <span>{one.question}</span>
                    <Icon name="next" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function Card({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}): JSX.Element {
  return (
    <section className="nv-plate nv-plate--pad ah-card" aria-label={title}>
      <header>
        <h2 className="nv-h3">{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

const TITLES: Readonly<Record<Window['kind'], string>> = {
  say: 'Dire quelque chose à ton équipe',
  change: 'Changer ta réponse',
  moments: 'Tes moments',
  close: 'Un sujet dont tu ne parles pas',
  reopen: 'En reparler ?',
};

function Opened({
  window: open,
  moments,
  onClose,
}: {
  window: Window;
  moments: readonly number[];
  onClose: () => void;
}): JSX.Element {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const save = async (gesture: Promise<Outcome<null>>): Promise<void> => {
    setBusy(true);
    setFailed(null);
    const outcome = await gesture;
    await readHersAgain(client);
    setBusy(false);
    if (outcome.kind === 'ok') onClose();
    else setFailed(failureWords(outcome));
  };
  const shared = { busy, failed, onSave: (gesture: Promise<Outcome<null>>) => void save(gesture) };
  return (
    <Dialog
      title={open.kind === 'change' && !open.answer.herself ? open.answer.question : TITLES[open.kind]}
      busy={busy}
      onClose={onClose}
    >
      {open.kind === 'moments' ? (
        <MomentsForm {...shared} moments={moments} />
      ) : open.kind === 'close' ? (
        <CloseForm {...shared} />
      ) : open.kind === 'reopen' ? (
        <div className="tm-dialog__body">
          <p>{quoted(open.subject)} Ton équipe pourra de nouveau te poser des questions là-dessus.</p>
          <Foot
            {...shared}
            words="Rouvrir le sujet"
            onOk={() => {
              shared.onSave(herGesture(open.id, 'reopen'));
            }}
          />
        </div>
      ) : (
        <SayForm {...shared} answer={open.kind === 'change' ? open.answer : null} />
      )}
    </Dialog>
  );
}

interface FormProps {
  readonly busy: boolean;
  readonly failed: string | null;
  readonly onSave: (gesture: Promise<Outcome<null>>) => void;
}

function Foot({
  busy,
  failed,
  words,
  ready = true,
  onOk,
}: {
  busy: boolean;
  failed: string | null;
  words: string;
  ready?: boolean;
  onOk: () => void;
}): JSX.Element {
  return (
    <>
      {failed === null ? null : (
        <p className="ah-failed" role="alert">
          {failed}
        </p>
      )}
      <div className="tm-dialog__foot">
        <button type="button" className="nv-btn nv-btn--neon" disabled={busy || !ready} onClick={onOk}>
          {words}
        </button>
      </div>
    </>
  );
}

function SayForm({ busy, failed, onSave, answer }: FormProps & { answer: HerAnswer | null }): JSX.Element {
  const [id] = useState(() => crypto.randomUUID());
  const [text, setText] = useState(answer?.answer ?? '');
  // What she tells unasked is for her team until she says otherwise.
  const [audience, setAudience] = useState<QuestionAudience>(answer?.audience ?? 'team');
  const [lasts, setLasts] = useState<QuestionLasts>(answer?.lasts ?? 'week');
  const area = useGrowingArea(text);
  const said = text.trim();
  return (
    <div className="tm-dialog__body">
      <textarea
        ref={area}
        data-autofocus
        className="nv-field__control grow-area ah-area"
        rows={3}
        maxLength={answer === null ? QUESTION_MAX : QUESTION_ANSWER_MAX}
        aria-label={answer === null ? 'Ce que tu dis' : 'Ta réponse'}
        placeholder="Je pars trois jours vendredi"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
      <WhoAndHowLong audience={audience} lasts={lasts} onAudience={setAudience} onLasts={setLasts} />
      {answer === null ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--plain ah-start"
          disabled={busy}
          onClick={() => {
            onSave(herGesture(answer.id, 'refuse'));
          }}
        >
          Ne plus en parler
        </button>
      )}
      <Foot
        busy={busy}
        failed={failed}
        words="Enregistrer"
        ready={said !== ''}
        onOk={() => {
          onSave(
            answer === null
              ? sayOfHerself({ kind: 'say', id, text: said, audience, lasts })
              : answerQuestion(answer.id, { answer: said, audience, lasts, correctsSheet: false }),
          );
        }}
      />
    </div>
  );
}

function CloseForm({ busy, failed, onSave }: FormProps): JSX.Element {
  const [id] = useState(() => crypto.randomUUID());
  const [text, setText] = useState('');
  return (
    <div className="tm-dialog__body">
      <input
        data-autofocus
        className="nv-field__control"
        maxLength={QUESTION_MAX}
        aria-label="Le sujet"
        placeholder="Mes études"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
      <p className="ah-muted">Ton équipe ne t’en parlera plus, et n’en parlera pas aux fans.</p>
      <Foot
        busy={busy}
        failed={failed}
        words="Ajouter"
        ready={text.trim() !== ''}
        onOk={() => {
          onSave(sayOfHerself({ kind: 'close', id, text: text.trim() }));
        }}
      />
    </div>
  );
}

function MomentsForm({
  busy,
  failed,
  onSave,
  moments,
}: FormProps & { moments: readonly number[] }): JSX.Element {
  const [slots, setSlots] = useState<readonly { readonly key: number; readonly at: number | null }[]>(
    moments.length === 0 ? [{ key: 0, at: null }] : moments.map((at, key) => ({ key, at })),
  );
  const { unreadable, onUnreadable } = useUnreadableTimes();
  const chosen = slots.flatMap(({ at }) => (at === null ? [] : [at]));
  const twice = new Set(chosen).size < chosen.length;
  return (
    <div className="tm-dialog__body">
      <p className="ah-muted">
        Ton téléphone sonne à ces heures-là, une seule fois, et seulement s’il y a du nouveau pour toi.
        Absente, tu ne reçois rien.
      </p>
      {slots.map((slot, index) => (
        <div key={slot.key} className="ah-moment">
          <TimeField
            spoken
            value={slot.at}
            label={`Moment ${String(index + 1)}`}
            onChange={(at) => {
              setSlots(slots.map((one) => (one.key === slot.key ? { ...one, at } : one)));
            }}
            onUnreadable={onUnreadable}
          />
          <button
            type="button"
            className="nv-iconbtn ah-quiet"
            aria-label={`Enlever le moment ${String(index + 1)}`}
            onClick={() => {
              setSlots(slots.filter((one) => one.key !== slot.key));
            }}
          >
            <Icon name="close" />
          </button>
        </div>
      ))}
      {slots.length >= QUESTION_MOMENTS_MAX ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm ah-start"
          onClick={() => {
            setSlots([...slots, { key: Math.max(-1, ...slots.map((one) => one.key)) + 1, at: null }]);
          }}
        >
          Ajouter un moment
        </button>
      )}
      {twice ? <p className="ah-failed">Deux moments sont à la même heure.</p> : null}
      <Foot
        busy={busy}
        failed={failed}
        words="Enregistrer"
        ready={!unreadable && !twice}
        onOk={() => {
          onSave(saveMoments(chosen));
        }}
      />
    </div>
  );
}
