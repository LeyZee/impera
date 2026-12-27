import {
  QUESTION_ANSWER_MAX,
  type HerQuestion,
  type QuestionAudience,
  type QuestionLasts,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState, type JSX } from 'react';

import { answerQuestion, herGesture, readHersAgain, useHerQuestions } from '../api';
import { AUDIENCE_WORDS, failureWords, LASTS_WORDS, quoted } from '../words';

import { WhoAndHowLong } from './WhoAndHowLong';
import '../ask-her.css';

import { useGrowingArea } from '@/lib/growing-area';
import type { Outcome } from '@/screens/agenda/api';
import { Icon } from '@/shell/Icon';
import { Switch } from '@/shell/Switch';
import { Page } from '@/shell/layout';
import { Failure, Skeleton, SkeletonCard } from '@/shell/states';

/** What she did with one question, said again at the end. */
interface Done {
  readonly question: string;
  readonly words: string;
  readonly detail: string | null;
}

/**
 * Her team's questions, one at a time and nothing else on screen (maquette validée par Charles le 24/12): she answers,
 * says she would rather not, or puts it off, and is thanked at the end. The questions are those there when she opened.
 */
export function HerQuestionsPage(): JSX.Element {
  const read = useHerQuestions();
  const [round, setRound] = useState<readonly HerQuestion[] | null>(null);
  if (round === null && read.data !== undefined) setRound(read.data.toAnswer);
  return (
    <Page width="narrow">
      <div className="ah-flow">
        {round === null ? (
          read.isError ? (
            <Failure headline onRetry={() => void read.refetch()} />
          ) : (
            <Skeleton label="Chargement de tes questions…">
              <SkeletonCard lines={3} />
            </Skeleton>
          )
        ) : (
          <Round round={round} served={read.data?.served ?? 0} moments={read.data?.moments ?? []} />
        )}
      </div>
    </Page>
  );
}

function Round({
  round,
  served,
  moments,
}: {
  round: readonly HerQuestion[];
  served: number;
  moments: readonly number[];
}): JSX.Element {
  const client = useQueryClient();
  const [at, setAt] = useState(0);
  const [done, setDone] = useState<readonly Done[]>([]);
  const question = round[at];
  const next = (one: Done | null): void => {
    if (one !== null) setDone((before) => [...before, one]);
    setAt((before) => before + 1);
    void readHersAgain(client);
  };
  if (question === undefined) return <End done={done} asked={round.length} served={served} />;
  return (
    <>
      <div className="ah-flow__top">
        <Link to="/aujourdhui" className="nv-iconbtn ah-quiet" aria-label="Fermer, elles t’attendront">
          <Icon name="close" />
        </Link>
        <span className="ah-flow__steps" aria-hidden="true">
          {round.map((one, index) => (
            <i key={one.id} data-on={index <= at ? '' : undefined} />
          ))}
        </span>
        <span className="nv-num ah-muted">
          {at + 1} sur {round.length}
        </span>
      </div>
      <One key={question.id} question={question} chosen={moments.length > 0} onDone={next} />
    </>
  );
}

const fansWords = (fans: number): string | null =>
  fans === 0 ? null : fans === 1 ? 'Un fan te l’a demandé' : `${String(fans)} fans te l’ont demandé`;

function One({
  question,
  chosen,
  onDone,
}: {
  question: HerQuestion;
  /** She has chosen the moments she is asked at. */
  chosen: boolean;
  onDone: (done: Done | null) => void;
}): JSX.Element {
  const [text, setText] = useState('');
  const [audience, setAudience] = useState<QuestionAudience>('fans');
  const [lasts, setLasts] = useState<QuestionLasts>('always');
  const [corrects, setCorrects] = useState(false);
  const [refusing, setRefusing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const area = useGrowingArea(text);
  const title = useRef<HTMLHeadingElement>(null);
  // Each question is a new page to a screen reader: its title is read, and the keyboard stays shut until she taps.
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [refusing]);
  const go = async (gesture: Promise<Outcome<null>>, done: Done | null): Promise<void> => {
    setBusy(true);
    setFailed(null);
    const outcome = await gesture;
    if (outcome.kind === 'ok') {
      onDone(done);
      return;
    }
    setFailed(failureWords(outcome));
    setBusy(false);
  };
  const error =
    failed === null ? null : (
      <p className="ah-failed" role="alert">
        {failed}
      </p>
    );

  if (refusing)
    return (
      <>
        <div className="ah-flow__ask">
          <h1 ref={title} tabIndex={-1}>
            On ne te le redemandera jamais
          </h1>
          <p className="ah-flow__why">
            {quoted(question.question)} Ton équipe n’en parlera pas aux fans. Tu peux changer d’avis quand tu
            veux.
          </p>
        </div>
        <div className="ah-flow__foot">
          {error}
          <button
            type="button"
            className="nv-btn nv-btn--neon ah-wide"
            disabled={busy}
            onClick={() =>
              void go(herGesture(question.id, 'refuse'), {
                question: question.question,
                words: 'Tu préfères ne pas répondre',
                detail: null,
              })
            }
          >
            D’accord
          </button>
          <button
            type="button"
            className="nv-btn nv-btn--plain ah-wide"
            disabled={busy}
            onClick={() => {
              setRefusing(false);
            }}
          >
            Finalement, je réponds
          </button>
        </div>
      </>
    );

  const why = fansWords(question.fans);
  const answer = text.trim();
  return (
    <form
      className="ah-flow__form"
      onSubmit={(event) => {
        event.preventDefault();
        if (answer === '' || busy) return;
        void go(answerQuestion(question.id, { answer, audience, lasts, correctsSheet: corrects }), {
          question: question.question,
          words: answer,
          detail: `${AUDIENCE_WORDS[audience]}, ${LASTS_WORDS[lasts].toLowerCase()}`,
        });
      }}
    >
      <div className="ah-flow__ask">
        <div>
          <h1 ref={title} tabIndex={-1}>
            {question.question}
          </h1>
          {why === null ? null : <p className="ah-flow__why">{why}</p>}
        </div>
        <textarea
          ref={area}
          className="nv-field__control grow-area ah-area"
          rows={3}
          maxLength={QUESTION_ANSWER_MAX}
          placeholder="Réponds comme tu parles"
          aria-label="Ta réponse"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
        {question.sheetSays === null ? null : (
          <label className="ah-sheet">
            <Switch checked={corrects} onChange={setCorrects} />
            <span>
              Ma fiche se trompe
              <small>{quoted(question.sheetSays)}</small>
            </span>
          </label>
        )}
        <WhoAndHowLong audience={audience} lasts={lasts} onAudience={setAudience} onLasts={setLasts} />
      </div>
      <div className="ah-flow__foot">
        {error}
        <button type="submit" className="nv-btn nv-btn--neon ah-wide" disabled={busy || answer === ''}>
          Envoyer
        </button>
        <div className="ah-flow__two">
          <button
            type="button"
            className="nv-btn nv-btn--plain"
            disabled={busy}
            onClick={() => {
              setFailed(null);
              setRefusing(true);
            }}
          >
            Je préfère ne pas répondre
          </button>
          <button
            type="button"
            className="nv-btn nv-btn--plain"
            disabled={busy}
            onClick={() =>
              void go(herGesture(question.id, 'later'), {
                question: question.question,
                words: 'Plus tard',
                detail: chosen ? 'Elle reviendra à ton prochain moment.' : 'Elle reviendra demain.',
              })
            }
          >
            Plus tard
          </button>
        </div>
      </div>
    </form>
  );
}

function End({ done, asked, served }: { done: readonly Done[]; asked: number; served: number }): JSX.Element {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, []);
  return (
    <>
      <div className="ah-flow__ask">
        <div>
          <h1 ref={title} tabIndex={-1}>
            {asked === 0 ? 'Ton équipe ne te demande rien' : 'C’est fait, merci'}
          </h1>
          {served === 0 ? null : (
            <p className="ah-flow__why">
              Ce mois-ci, tes réponses ont servi {served === 1 ? 'une fois' : `${String(served)} fois`} sans
              qu’on te redemande.
            </p>
          )}
        </div>
        {done.length === 0 ? null : (
          <ul className="ah-said">
            {done.map((one) => (
              <li key={one.question}>
                <small>{one.question}</small>
                <b>{one.words}</b>
                {one.detail === null ? null : <small>{one.detail}</small>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="ah-flow__foot">
        <Link to="/aujourdhui" className="nv-btn nv-btn--soft ah-wide">
          Terminé
        </Link>
        <Link to="/aujourdhui/ce-que-ton-equipe-sait" className="nv-btn nv-btn--plain ah-wide">
          Relire ce que ton équipe sait de toi
        </Link>
      </div>
    </>
  );
}
