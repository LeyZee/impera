import type { ArrivalSlot, ArrivalTrial, CreatorId, FanArrival, WelcomeAtPlatform } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import { MessageDialog } from './MessageDialog';
import { TextDialog } from './TextDialog';
import { DifferenceDialog, PutDialog, StopDialog } from './WelcomeDialogs';
import { useArrival, useWelcome } from './api';
import {
  daysWords,
  firstThing,
  isWelcome,
  nextWelcome,
  percent,
  stepsOf,
  trialRuns,
  trialWords,
  wroteShare,
  type Step,
} from './model';
import {
  footWords,
  isByKey,
  nextByKey,
  pendingOf,
  trialToStart,
  welcomeFirst,
  welcomeSteps,
  type First,
  type FirstGesture,
} from './welcome';
import './arrival.css';

import { Card } from '@/screens/dashboard/agency/Overview';
import { touchedOf, useWaiting } from '@/screens/fans/api';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';
import { Answer, Shares } from '@/shell/answer/Answer';
import { useFloatingTip } from '@/shell/figures/tip';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';
import '@/screens/dashboard/agency/owner.css';
import '@/shell/wait-line.css';

const fansWords = (count: number): string => `${String(count)}\u00a0fan${count > 1 ? 's' : ''}`;

/**
 * « L'arrivée d'un fan » (« ok maquette », Charles, 24/12), opened from her Aperçu: the share of new subscribers who
 * write, the trial that is running, then what each one receives, in order. Her welcome messages are put in Reveal by
 * the agency's key where it may (ADR 0214); every other text is copied, pasted there by hand, and said pasted here.
 */
export function ArrivalPage({ creatorId }: { creatorId: CreatorId }): JSX.Element {
  const read = useArrival(creatorId);
  // Counted where Messages lists them: one number, never two.
  const waiting = useWaiting();
  const touched = touchedOf(waiting.data, creatorId);
  const welcome = useWelcome(creatorId);
  const [opened, setOpened] = useState<Opened | null>(null);
  // Said once her welcome was put in place, or once a lost answer is found, until something else waits.
  const [settled, setSettled] = useState(false);
  const [wasChecking, setWasChecking] = useState(false);
  const checking = welcome.data?.checking === true;
  if (checking !== wasChecking) {
    setWasChecking(checking);
    setSettled(welcome.data !== undefined && !checking && pendingOf(welcome.data).length === 0);
  }
  const settle = (): void => {
    setSettled(true);
  };
  const arrival = read.data;
  if (arrival === undefined)
    return read.isError ? (
      <Failure onRetry={() => void read.refetch()} />
    ) : (
      <Skeleton label="Chargement de l’arrivée d’un fan…">
        <SkeletonCard lines={2} height={136} />
        <SkeletonCard lines={4} />
      </Skeleton>
    );
  const inTrial = trialRuns(arrival);
  const byKey = isByKey(welcome.data) ? welcome.data : null;
  const thing = byKey === null ? handThing(arrival) : keyThing(byKey, arrival, settled);
  const view = opened?.kind !== 'text' ? undefined : arrival.slots.find((one) => one.slot === opened.slot);
  const close = (): void => {
    setOpened(null);
  };
  const open = (slot: ArrivalSlot): void => {
    setOpened(byKey !== null && isWelcome(slot) ? { kind: 'message', slot } : { kind: 'text', slot });
  };
  return (
    <section className="ps-page arr" aria-label="L’arrivée d’un fan">
      <Rate arrival={arrival} />
      {touched === null ? (
        waiting.isError ? (
          <Failure
            inline
            title="Les fans qui attendent n’ont pas pu être lus"
            onRetry={() => void waiting.refetch()}
          />
        ) : null
      ) : touched === 0 ? null : (
        <section className="nv-plate arr-first">
          <div role="status">
            <h2 className="nv-h3">
              {touched === 1 ? 'Un fan attend une réponse' : `${String(touched)} fans attendent une réponse`}
            </h2>
            <p>
              {touched === 1
                ? 'Il a touché une phrase toute faite, la bienvenue s’arrête là'
                : 'Ils ont touché une phrase toute faite, la bienvenue s’arrête là'}
            </p>
          </div>
          <Link to="/suivi" search={{ chez: creatorId, filtre: 'phrase' }} className="nv-btn nv-btn--neon">
            {touched === 1 ? 'Lui répondre' : 'Leur répondre'}
          </Link>
        </section>
      )}
      {welcome.data === undefined || thing === null ? null : (
        <section className="nv-plate arr-first">
          <div role="status">
            <h2 className="nv-h3">
              {thing.turning ? <i className="arr-turn" aria-hidden="true" /> : null}
              {thing.title}
            </h2>
            <p>{thing.detail}</p>
          </div>
          {thing.gesture === null ? null : (
            <button
              type="button"
              // One neon a screen: the fans who wait come first.
              className={`nv-btn ${touched !== null && touched > 0 ? 'nv-btn--soft' : 'nv-btn--neon'}`}
              disabled={thing.gesture.opens.kind === 'retry' && welcome.isFetching}
              onClick={() => {
                const opens = thing.gesture?.opens;
                if (opens === undefined) return;
                if (opens.kind === 'retry') void welcome.refetch();
                else setOpened(opens);
              }}
            >
              {thing.gesture.opens.kind === 'retry' && welcome.isFetching ? 'On relit…' : thing.gesture.label}
            </button>
          )}
        </section>
      )}
      {arrival.trial === null ? null : <Trial trial={arrival.trial} hours={arrival.hours} onOpen={open} />}
      {welcome.data === undefined ? (
        welcome.isError ? (
          <Failure
            inline
            title="Ses messages de bienvenue n’ont pas pu être lus"
            onRetry={() => void welcome.refetch()}
          />
        ) : (
          <SkeletonCard lines={4} />
        )
      ) : byKey === null ? (
        <Way steps={stepsOf(arrival)} next={thing === null ? nextWelcome(arrival) : null} onOpen={open} />
      ) : (
        <Way
          steps={[
            ...stepsOf(arrival).filter((step) => !isWelcome(step.slot)),
            ...welcomeSteps(byKey, arrival),
          ]}
          next={thing?.gesture?.opens.kind === 'message' ? null : nextByKey(byKey, arrival)}
          onOpen={open}
          onDifference={() => {
            setOpened({ kind: 'difference' });
          }}
          foot={
            <WelcomeFoot
              welcome={byKey}
              onStop={() => {
                setOpened({ kind: 'stop' });
              }}
            />
          }
        />
      )}
      {view === undefined ? null : (
        <TextDialog
          key={view.slot}
          creatorId={creatorId}
          view={view}
          inTrial={inTrial}
          keyLacks={welcome.data?.access === 'no_access'}
          onClose={close}
        />
      )}
      {byKey === null || opened === null ? null : opened.kind === 'message' ? (
        <MessageDialog
          key={opened.slot}
          creatorId={creatorId}
          slot={opened.slot}
          welcome={byKey}
          inTrial={inTrial}
          onClose={close}
        />
      ) : opened.kind === 'put' ? (
        <PutDialog welcome={byKey} inTrial={inTrial} onClose={close} onDone={settle} />
      ) : opened.kind === 'difference' ? (
        <DifferenceDialog welcome={byKey} onClose={close} onDone={settle} />
      ) : opened.kind === 'stop' ? (
        <StopDialog welcome={byKey} inTrial={inTrial} onClose={close} onDone={settle} />
      ) : null}
    </section>
  );
}

type Opened =
  | Exclude<FirstGesture, { kind: 'retry' }>
  | { readonly kind: 'text'; readonly slot: ArrivalSlot }
  | { readonly kind: 'stop' };

interface Thing extends Omit<First, 'gesture'> {
  readonly gesture: { readonly label: string; readonly opens: FirstGesture | Opened } | null;
}

/** Her texts pasted by hand: the one to check, then the message that starts a trial. */
function handThing(arrival: FanArrival): Thing | null {
  const thing = firstThing(arrival);
  return thing === null
    ? null
    : {
        title: thing.title,
        detail: thing.detail,
        gesture: { label: thing.gesture, opens: { kind: 'text', slot: thing.slot } },
        turning: false,
      };
}

/** Her welcome by the key, then her phrases, still pasted by hand, then the message that starts a trial. */
function keyThing(welcome: WelcomeAtPlatform, arrival: FanArrival, settled: boolean): Thing | null {
  const first = welcomeFirst(welcome, false);
  if (first !== null) return first;
  const openers = handThing({ ...arrival, slots: arrival.slots.filter((one) => one.slot === 'openers') });
  return openers ?? welcomeFirst(welcome, settled) ?? trialToStart(welcome, arrival);
}

function Rate({ arrival }: { arrival: FanArrival }): JSX.Element {
  const { rate, hours, creatorId } = arrival;
  const points = rate === null ? null : wroteShare(rate);
  const silent = (
    <Link
      to="/suivi/conversations"
      search={{ filtre: 'jamais', chez: creatorId }}
      className="nv-btn nv-btn--plain arr-silent"
    >
      Voir ceux qui n’ont jamais écrit
      <Icon name="next" size={16} />
    </Link>
  );
  if (rate === null || points === null)
    return (
      <>
        <Empty plate icon={<Icon name="fans" size={20} />} title="Pas encore de chiffre">
          {rate === null
            ? `Il arrive ${String(hours)}\u00a0h après le premier jour entier lu par Impera.`
            : `Aucun nouvel abonné ${daysWords(rate)}.`}
        </Empty>
        {silent}
      </>
    );
  const note = (part: number): string =>
    `${percent(Math.round((part / rate.arrived) * 100))}, ${daysWords(rate)}`;
  return (
    <Answer
      label={`Nouveaux abonnés qui écrivent en moins de ${String(hours)}\u00a0h`}
      value={percent(points)}
      beside={
        <>
          <Shares
            label="Ce que font les nouveaux abonnés"
            told={fansWords}
            parts={[
              {
                key: 'wrote',
                label: 'Écrivent',
                value: rate.wrote,
                colour: 'var(--nv-ink)',
                note: note(rate.wrote),
              },
              {
                key: 'touched',
                label: 'Touchent une phrase, puis rien',
                value: rate.touched,
                note: note(rate.touched),
                colour: 'var(--nv-ink-faint)',
              },
              {
                key: 'silent',
                label: 'Ne disent rien',
                value: rate.silent,
                note: note(rate.silent),
                colour: 'color-mix(in srgb, var(--nv-ink-faint) 50%, transparent)',
              },
            ]}
          />
          {silent}
        </>
      }
    >
      <span className="nv-num">
        {rate.wrote} sur {rate.arrived}, {daysWords(rate)}
      </span>
      {rate.official ? null : '. Compté sur les fans vus par Impera.'}
    </Answer>
  );
}

function Trial({
  trial,
  hours,
  onOpen,
}: {
  trial: ArrivalTrial;
  hours: number;
  onOpen: (slot: ArrivalSlot) => void;
}): JSX.Element {
  const [ideas, setIdeas] = useState(false);
  const tip = useFloatingTip();
  const words = trialWords(trial, hours);
  return (
    <Card title={words.title}>
      {words.sides.length === 0 ? null : (
        <ul className="arr-duel">
          {words.sides.map((side, index) => (
            // On a phone the tip sits over the whole line, never on the figure it explains.
            <li key={side.days} data-readout="">
              <span className="arr-duel__who">
                {side.label}
                <small className="nv-num">{side.days}</small>
              </span>
              <span
                className="nv-meter arr-duel__bar"
                role="img"
                tabIndex={0}
                aria-label={`${side.label}, ${side.days} : ${side.wrote} sur ${side.arrived}`}
                {...tip.bind(
                  { title: side.label, text: `${side.wrote} sur ${side.arrived} écrivent, ${side.days}` },
                  { above: true },
                )}
                style={{
                  '--_w': `${String(side.points ?? 0)}%`,
                  '--_c': index === words.sides.length - 1 ? 'var(--nv-ink)' : 'var(--nv-ink-faint)',
                }}
              >
                <span />
              </span>
              <b className="nv-num">{side.points === null ? 'Personne' : percent(side.points)}</b>
            </li>
          ))}
        </ul>
      )}
      <div className="arr-verdict">
        <div>
          <p className="arr-verdict__lead">{words.lead}</p>
          <p className="nv-num">{words.text}</p>
        </div>
        {words.over ? (
          <button
            type="button"
            className="nv-btn nv-btn--soft"
            onClick={() => {
              setIdeas(true);
            }}
          >
            Essayer autre chose
          </button>
        ) : null}
      </div>
      {tip.element}
      {ideas ? (
        <Ideas
          changed={trial.changed}
          onPick={(slot) => {
            setIdeas(false);
            onOpen(slot);
          }}
          onClose={() => {
            setIdeas(false);
          }}
        />
      ) : null}
    </Card>
  );
}

/** One change at a time: each idea opens the text it changes. */
function Ideas({
  changed,
  onPick,
  onClose,
}: {
  changed: ArrivalSlot;
  onPick: (slot: ArrivalSlot) => void;
  onClose: () => void;
}): JSX.Element {
  const timed = changed === 'profile' || changed === 'openers' ? 'welcome_1' : changed;
  const ideas = [
    { title: 'Une autre question', detail: 'Même média, autre texte', slot: timed },
    { title: 'Plus tôt ou plus tard', detail: 'Même message, autre délai', slot: timed },
    { title: 'Un autre premier message', detail: 'Vidéo, vocal ou photo', slot: 'welcome_1' },
  ] as const;
  return (
    <Dialog
      title="Essayer autre chose"
      lead="Une seule chose à la fois, sinon on ne sait pas ce qui a marché."
      onClose={onClose}
    >
      <ul className="wl-list">
        {ideas.map((idea) => (
          <li key={idea.title}>
            <button
              type="button"
              className="wl-row"
              onClick={() => {
                onPick(idea.slot);
              }}
            >
              <span className="wl-text">
                <span className="wl-title">{idea.title}</span>
                <span className="wl-detail">{idea.detail}</span>
              </span>
              <Icon name="next" className="wl-go" />
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

function Way({
  steps,
  next,
  foot,
  onOpen,
  onDifference,
}: {
  steps: readonly (Step & { readonly opens?: 'message' | 'difference' })[];
  /** The message to add; `null`, none, or the page's one thing to do is that very message. */
  next: ArrivalSlot | null;
  foot?: ReactNode;
  onOpen: (slot: ArrivalSlot) => void;
  onDifference?: () => void;
}): JSX.Element {
  return (
    <Card
      title="Ce qu’il reçoit"
      link={
        next === null ? undefined : (
          <button
            type="button"
            className="nv-btn nv-btn--plain nv-btn--sm arr-add"
            onClick={() => {
              onOpen(next);
            }}
          >
            Ajouter un message
          </button>
        )
      }
    >
      <ol className="wl-list arr-way">
        {steps.map((step) => (
          <li key={step.slot}>
            <button
              type="button"
              className="wl-row arr-step"
              onClick={() => {
                if (step.opens === 'difference') onDifference?.();
                else onOpen(step.slot);
              }}
            >
              <span className="arr-step__when nv-num">{step.when}</span>
              <span className="arr-step__what">
                <span className="wl-title">{step.title}</span>
                {step.media === null ? null : (
                  <span className="arr-step__media nv-num">
                    <Icon name={step.media.kind} size={16} />
                    {step.media.words}
                  </span>
                )}
                <span className="wl-detail arr-step__text">{step.text}</span>
              </span>
              <End end={step.end} />
              <Icon name="next" className="arr-go" />
            </button>
          </li>
        ))}
      </ol>
      <p className="arr-stop">
        <Icon name="message" size={20} />
        Dès qu’il écrit, la suite s’arrête et la conversation commence.
      </p>
      {foot}
    </Card>
  );
}

/** What Reveal sends today, and the way to stop it or go back. */
function WelcomeFoot({
  welcome,
  onStop,
}: {
  welcome: WelcomeAtPlatform;
  onStop: () => void;
}): JSX.Element | null {
  const words = footWords(welcome, new Date());
  const stops = welcome.mayPut && (welcome.current ?? []).length > 0;
  if (words === null && !stops) return null;
  return (
    <div className="arr-foot">
      <span className="nv-num">{words}</span>
      {stops ? (
        <button type="button" className="nv-btn nv-btn--plain" onClick={onStop}>
          Arrêter ou revenir en arrière
        </button>
      ) : null}
    </div>
  );
}

function End({ end }: { end: Step['end'] }): JSX.Element {
  return (
    <span className="arr-step__end nv-num">
      {end === null ? null : end.kind === 'wrote' ? (
        <>
          <b>{end.count}</b> {end.count > 1 ? 'écrivent' : 'écrit'}
        </>
      ) : end.kind === 'word' ? (
        <span className={end.warn ? 'arr-step__todo' : undefined}>{end.word}</span>
      ) : (
        <span className="arr-step__todo">{end.kind === 'paste' ? 'À coller' : 'À vérifier'}</span>
      )}
    </span>
  );
}
