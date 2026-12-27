import { Link } from '@tanstack/react-router';
import { Fragment, type JSX } from 'react';

import { ago } from './live';
import { foldOf, heroState, gaugeClass, litParts } from './logic';
import type { AgentState, Todo } from './model';
import { Chevron, TONE_COLOR } from './parts';

import { MODE_LABEL, type AgentMode } from '@/agent/mode';
import { OrderUnfold } from '@/creators/custom-orders/OrderUnfold';
import { type FloatingTip } from '@/shell/figures/tip';

/** The Dashboard is not where the lines are worked one by one, Suivi is: the gravest few, then a way there (DASH-12). */
const SHOWN = 5;

/**
 * Level 1: what state the agent is in and what waits for a human, before any money. The most serious todo
 * first; the agent's health folded under one summary line.
 */
export function AgentHero({
  agent,
  mode,
  todos: waiting,
  onOpen,
  onResume,
  tip,
  globalStop = false,
  opensSettings = false,
  unanswered = 0,
}: {
  agent: AgentState;
  mode: AgentMode;
  todos: readonly Todo[];
  onOpen: (todo: Todo) => void;
  /** The action of a stopped agent: back to Copilote; absent while the screen cannot switch the mode. */
  onResume: (() => void) | undefined;
  /** The screen's one floating tip: a card's detail lives there, its value and one sentence on the card (DASH-17). */
  tip: FloatingTip;
  /** An operator's global switch holds every creator: the hero says it (DASH-08). */
  globalStop?: boolean;
  /** The account holds Réglages, the owner alone: an action that leads there is offered to no one else. */
  opensSettings?: boolean;
  /** Her fans « sans réponse », as the menu counts them: a calm line never contradicts it. */
  unanswered?: number;
}): JSX.Element {
  const stopped = mode === 'stop';
  // A stopped agent keeps the grave lines only (minor, consent, distress: choix de Charles, 28/10); the server sends
  // no other, and the filter holds while the mode has just changed and the list is not read again yet.
  const todos = stopped ? waiting.filter((todo) => todo.tone === 'bad') : waiting;
  const state = heroState(agent, todos, mode, { globalStop, unanswered });
  const hero =
    state.actionTo === undefined || opensSettings
      ? state
      : { ...state, action: undefined, actionTo: undefined, lead: state.leadWithoutAction ?? state.lead };
  const first = todos[0];
  const shown = todos.slice(0, SHOWN);
  const more = todos.length - shown.length;
  const fold = foldOf(agent, stopped);
  const beatRead = agent.beat?.lastReadAt ?? null;
  return (
    <section
      className="db-hero nv-enter"
      data-tone={hero.tone}
      style={{ '--_c': TONE_COLOR[hero.tone], '--nv-i': 1 }}
      aria-live="polite"
    >
      <span className="db-hero__glow" aria-hidden="true" />
      <div className="db-hero__top">
        {/* The heart of the read of Reveal (Charles, 27/11/2026): calm, the orb beats once at each read, nothing on
            the page grows; its tip says when. Cut, the title says it in red. */}
        <span
          className={`nv-orb nv-tone--${hero.tone}`}
          {...(beatRead === null
            ? { 'aria-hidden': true }
            : {
                tabIndex: 0,
                ...tip.bind({
                  title: 'Lecture de Reveal',
                  rows: [['Dernière lecture', ago(beatRead, new Date())]],
                }),
              })}
        >
          {beatRead !== null && agent.beat?.tone === 'ok' ? (
            <span key={beatRead} className="db-orb-beat" aria-hidden="true" />
          ) : null}
        </span>
        <div className="nv-swap" key={hero.headline}>
          <p className="nv-eyebrow">
            {MODE_LABEL[mode]} · {agent.eyebrow}
          </p>
          {/* Under the screen's title « Dashboard »: the agent's state is a heading of the page, not its title
              (recette visuelle 16/11, COH-07), in the section titles' class. */}
          <h2 className="nv-h2">
            {litParts(hero.headline).map((part) =>
              part.lit ? <em key={part.text}>{part.text}</em> : part.text,
            )}
          </h2>
          {hero.promise === undefined ? null : (
            <p className="db-hero__lead db-hero__lead--promise">{hero.promise}</p>
          )}
          {hero.lead === '' ? null : <p className="db-hero__lead">{hero.lead}</p>}
        </div>
        {hero.action !== undefined && hero.actionTo !== undefined && !stopped ? (
          <Link
            to={hero.actionTo}
            className={`nv-btn ${hero.actionStrong === true ? 'nv-btn--neon' : 'nv-btn--soft'} nv-swap`}
          >
            {hero.action}
          </Link>
        ) : hero.action === undefined || (stopped ? onResume === undefined : first === undefined) ? null : (
          <button
            type="button"
            className={`nv-btn ${stopped ? 'nv-btn--soft' : 'nv-btn--neon'} nv-swap`}
            onClick={() => {
              if (stopped) onResume?.();
              else if (first !== undefined) onOpen(first);
            }}
          >
            {hero.action}
          </button>
        )}
      </div>

      {/* An empty list says nothing more than a calm headline (« Rien ne t’attend. ») does: no plate under it (DASH-10).
        It is said only while the agent writes nothing, whose headline is its trouble. */}
      {/* Reveal cut: nobody knows what waits, a calm line would say the contrary (Design, 27/11). */}
      {stopped ||
      (todos.length === 0 && hero.tone === 'ok') ||
      agent.beat?.tone === 'bad' ? null : todos.length === 0 && unanswered > 0 ? (
        <Link to="/suivi" className="db-more nv-tap">
          {unanswered === 1 ? 'Voir le fan sans réponse' : `Voir les ${String(unanswered)} fans sans réponse`}
          <Chevron className="db-chev" />
        </Link>
      ) : todos.length === 0 ? (
        <div className="nv-calm nv-swap">
          <span className="nv-dot nv-tone--ok" aria-hidden="true" />
          Rien à traiter pour l’instant.
        </div>
      ) : null}
      {todos.length === 0 ? null : (
        <div className="nv-todos">
          {shown.map((todo, i) => (
            <Fragment key={todo.id}>
              <div
                className={`nv-todo nv-swap nv-tone--${todo.tone}`}
                style={{ '--nv-i': i }}
                role="button"
                tabIndex={0}
                aria-label={`${todo.kind} : ${todo.title}`}
                onClick={() => {
                  onOpen(todo);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onOpen(todo);
                  }
                }}
              >
                <span className="nv-todo__bar" />
                <div className="nv-todo__body">
                  <div className="nv-todo__head">
                    <span className="nv-todo__kind">{todo.kind}</span>
                    <span className="nv-todo__title">{todo.title}</span>
                  </div>
                  <span className="nv-todo__why">{todo.why}</span>
                </div>
                <div className="nv-todo__side">
                  {/* How long he has waited, amber past 10 min; the exact hour in the title (DASH-11). */}
                  <span className="nv-todo__time" data-late={todo.late ? '' : undefined} title={todo.at}>
                    {todo.waiting}
                  </span>
                  <Chevron className="nv-todo__go" />
                </div>
              </div>
              {todo.customOrder === undefined ? null : (
                <OrderUnfold
                  creatorId={todo.customOrder.creatorId}
                  fanId={todo.customOrder.fanId}
                  canAnswer={opensSettings}
                />
              )}
            </Fragment>
          ))}
          {more === 0 ? null : (
            <Link to="/suivi" className="db-more nv-tap">
              {more === 1
                ? 'Une autre à traiter dans Messages'
                : `${String(more)} autres à traiter dans Messages`}
              <Chevron className="db-chev" />
            </Link>
          )}
        </div>
      )}

      <div className="db-fold">
        <details className="nv-disclosure">
          <summary>
            <span
              className={`nv-dot nv-tone--${fold.tone}${fold.live ? ' nv-dot--live' : ''}`}
              aria-hidden="true"
            />
            <span className="nv-disclosure__title">{fold.title}</span>
            <span className="nv-disclosure__sum">{agent.foldSummary}</span>
          </summary>
          <div className="nv-disclosure__body nv-tiles">
            {agent.cards.map((card) => (
              <div
                key={card.id}
                className={`nv-tile nv-tone--${card.tone}`}
                tabIndex={card.rows.length === 0 ? undefined : 0}
                {...(card.rows.length === 0 ? {} : tip.bind({ title: card.title, rows: card.rows }))}
              >
                <span className="nv-tile__label">
                  <span className={`nv-dot nv-tone--${card.tone}`} aria-hidden="true" />
                  {card.title}
                </span>
                <span className="nv-tile__value">{card.value}</span>
                {card.gauge === undefined ? null : (
                  <span
                    className={`nv-gauge ${gaugeClass(card.gauge.kind, card.gauge.value, card.tone)}`}
                    style={{
                      '--nv-gauge-value': `${String(card.gauge.value)}%`,
                      '--nv-gauge-mark': `${String(card.gauge.mark)}%`,
                    }}
                    role="img"
                    aria-label={`${String(card.gauge.value)} %, repère à ${String(card.gauge.mark)} %`}
                  >
                    <span className="nv-gauge__fill" />
                    <span className="nv-gauge__mark" />
                  </span>
                )}
                {/* One sentence under the value; the rest in the card's tip (DASH-17), and said to a screen reader in
                  the tile itself, the tip being for the pointer and the eye. */}
                <span className="nv-tile__sub">{card.sub}</span>
                {card.rows.length === 0 ? null : (
                  <span className="sr-only">
                    {card.rows.map(([label, value]) => `${label} : ${value}.`).join(' ')}
                  </span>
                )}
              </div>
            ))}
          </div>
        </details>
      </div>
    </section>
  );
}
