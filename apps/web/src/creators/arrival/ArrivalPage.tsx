import type { ArrivalSlot, ArrivalTrial, CreatorId, FanArrival } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { TextDialog } from './TextDialog';
import { useArrival } from './api';
import {
  daysWords,
  firstThing,
  nextWelcome,
  percent,
  stepsOf,
  trialRuns,
  trialWords,
  wroteShare,
  type Step,
} from './model';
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
 * write, the trial that is running, then what each one receives, in order. Impera sends none of it: a text is copied,
 * pasted in Reveal by hand, and said pasted here.
 */
export function ArrivalPage({ creatorId }: { creatorId: CreatorId }): JSX.Element {
  const read = useArrival(creatorId);
  // Counted where Messages lists them: one number, never two.
  const waiting = useWaiting();
  const touched = touchedOf(waiting.data, creatorId);
  const [slot, setSlot] = useState<ArrivalSlot | null>(null);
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
  const thing = firstThing(arrival);
  const view = slot === null ? undefined : arrival.slots.find((one) => one.slot === slot);
  return (
    <section className="ps-page arr" aria-label="L’arrivée d’un fan">
      <Rate arrival={arrival} />
      {touched === null ? (
        waiting.isError ? (
          <Failure inline onRetry={() => void waiting.refetch()}>
            Les fans qui attendent n’ont pas pu être lus : réessaie dans un instant.
          </Failure>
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
      {thing === null ? null : (
        <section className="nv-plate arr-first">
          <div>
            <h2 className="nv-h3">{thing.title}</h2>
            <p>{thing.detail}</p>
          </div>
          <button
            type="button"
            // One neon a screen: the fans who wait come first.
            className={`nv-btn ${touched !== null && touched > 0 ? 'nv-btn--soft' : 'nv-btn--neon'}`}
            onClick={() => {
              setSlot(thing.slot);
            }}
          >
            {thing.gesture}
          </button>
        </section>
      )}
      {arrival.trial === null ? null : <Trial trial={arrival.trial} hours={arrival.hours} onOpen={setSlot} />}
      <Way arrival={arrival} adds={thing === null} onOpen={setSlot} />
      {view === undefined ? null : (
        <TextDialog
          key={view.slot}
          creatorId={creatorId}
          view={view}
          inTrial={trialRuns(arrival)}
          onClose={() => {
            setSlot(null);
          }}
        />
      )}
    </section>
  );
}

function Rate({ arrival }: { arrival: FanArrival }): JSX.Element {
  const { rate, hours } = arrival;
  const points = rate === null ? null : wroteShare(rate);
  if (rate === null || points === null)
    return (
      <Empty plate icon={<Icon name="fans" size={20} />} title="Pas encore de chiffre">
        {rate === null
          ? `Il arrive ${String(hours)}\u00a0h après le premier jour entier lu par Impera.`
          : `Aucun nouvel abonné ${daysWords(rate)}.`}
      </Empty>
    );
  const note = (part: number): string =>
    `${percent(Math.round((part / rate.arrived) * 100))}, ${daysWords(rate)}`;
  return (
    <Answer
      label={`Nouveaux abonnés qui écrivent en moins de ${String(hours)}\u00a0h`}
      value={percent(points)}
      beside={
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
  arrival,
  adds,
  onOpen,
}: {
  arrival: FanArrival;
  /** Off while the page's one thing to do is that very message. */
  adds: boolean;
  onOpen: (slot: ArrivalSlot) => void;
}): JSX.Element {
  const next = adds ? nextWelcome(arrival) : null;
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
        {stepsOf(arrival).map((step) => (
          <li key={step.slot}>
            <button
              type="button"
              className="wl-row arr-step"
              onClick={() => {
                onOpen(step.slot);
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
    </Card>
  );
}

function End({ end }: { end: Step['end'] }): JSX.Element {
  return (
    <span className="arr-step__end nv-num">
      {end === null ? null : end.kind === 'wrote' ? (
        <>
          <b>{end.count}</b> {end.count > 1 ? 'écrivent' : 'écrit'}
        </>
      ) : (
        <span className="arr-step__todo">{end.kind === 'paste' ? 'À coller' : 'À vérifier'}</span>
      )}
    </span>
  );
}
