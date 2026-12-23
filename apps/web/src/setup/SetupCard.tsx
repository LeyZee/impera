import { Link } from '@tanstack/react-router';
import { Fragment, useId, useState, type JSX, type ReactNode } from 'react';

import { byGroup, nextOf, progressOf, type SetupLine, type SetupTarget } from './model';
import './setup.css';

import { accountCardId, creatorsSearch } from '@/creators/search';
import { cn } from '@/lib/utils';
import { openFoldOf } from '@/shell/Fold';
import { Icon } from '@/shell/Icon';

/**
 * « Mise en route » (pilotage plan W1): one card, the count and the next step at a glance; « Tout voir » unfolds every
 * step left, then those done. The server ticks each step; the caller shows nothing once all are done.
 */
export function SetupCard({
  lines: given,
  label,
  slim,
}: {
  lines: readonly SetupLine[];
  label: string;
  /**
   * One line at the foot of a page that says what comes next elsewhere (her Aperçu, 21/12): the count and its meter,
   * nothing under them until it is unfolded, by its own chevron or by the page.
   */
  slim?: { readonly open: boolean; readonly onToggle: (open: boolean) => void };
}): JSX.Element {
  // Grouped steps read in their groups' order, the next one included (Design, #1213).
  const lines = byGroup(given);
  const [unfolded, setUnfolded] = useState(false);
  const open = slim?.open ?? unfolded;
  const toggle = (): void => {
    if (slim === undefined) setUnfolded(!open);
    else slim.onToggle(!open);
  };
  const [showDone, setShowDone] = useState(false);
  const listId = useId();
  const { done, total } = progressOf(lines);
  const left = lines.filter((line) => line.state !== 'done');
  const finished = lines.filter((line) => line.state === 'done');
  const next = nextOf(lines);
  const meter = (
    <div
      className="su-meter"
      role="progressbar"
      aria-label="Étapes faites"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
    >
      <span
        className="su-meter__fill"
        style={{ inlineSize: `${String(total === 0 ? 0 : (done / total) * 100)}%` }}
      />
    </div>
  );
  return (
    <section
      className={cn('nv-plate su-card nv-enter', slim !== undefined && 'su-card--slim')}
      aria-label={label}
      id={slim === undefined ? undefined : 'mise-en-route'}
    >
      {slim === undefined ? (
        <>
          <header className="su-head">
            <p className="su-title">Mise en route</p>
            <p className="su-count nv-num">
              {done} sur {total}
            </p>
            <button
              type="button"
              className="nv-btn nv-btn--plain nv-btn--sm su-toggle"
              aria-expanded={open}
              aria-controls={listId}
              onClick={toggle}
            >
              {open ? 'Replier' : 'Tout voir'}
            </button>
          </header>
          {meter}
        </>
      ) : (
        <button
          type="button"
          className="su-slim"
          aria-expanded={open}
          aria-controls={listId}
          onClick={toggle}
        >
          <span className="su-title">Mise en route</span>
          {meter}
          <span className="su-count nv-num">
            {done} sur {total}
          </span>
          <Icon name="next" className="su-slim__go" />
        </button>
      )}
      <ul className="su-list" id={listId}>
        {open ? (
          <>
            <Grouped lines={left} />
            {showDone ? <Grouped lines={finished} /> : null}
          </>
        ) : next === undefined || slim !== undefined ? null : (
          <Step line={next} lead />
        )}
      </ul>
      {open && finished.length > 0 ? (
        <button
          type="button"
          className="nv-btn nv-btn--plain nv-btn--sm su-more"
          aria-expanded={showDone}
          onClick={() => {
            setShowDone((shown) => !shown);
          }}
        >
          {showDone
            ? 'Masquer les étapes faites'
            : `Voir ${finished.length === 1 ? 'l’étape faite' : `les ${String(finished.length)} étapes faites`}`}
        </button>
      ) : null}
    </section>
  );
}

/** The steps, with their group's name above the first of each group when they have one. */
function Grouped({ lines }: { lines: readonly SetupLine[] }): JSX.Element {
  return (
    <>
      {lines.map((line, index) => (
        <Fragment key={line.key}>
          {line.group !== undefined && line.group !== lines[index - 1]?.group ? (
            <li className="su-group nv-meta" role="presentation">
              {line.group}
            </li>
          ) : null}
          <Step line={line} />
        </Fragment>
      ))}
    </>
  );
}

const STATE_WORDS = { done: 'Fait', todo: 'À faire', waiting: 'En attente' } as const;
const WARNING_WORD = 'À refaire';

function Step({ line, lead = false }: { line: SetupLine; lead?: boolean }): JSX.Element {
  return (
    <li
      className={`su-step su-step--${line.state}${line.warning ? ' su-step--warning' : ''}${
        line.urgent === true ? ' su-step--urgent' : ''
      }`}
    >
      <Mark state={line.state} warning={line.warning} />
      <div className="su-step__text">
        {lead ? <span className="nv-meta">Prochaine étape</span> : null}
        <span className="su-step__label">
          {line.label}
          <span className="su-sr"> · {line.warning ? WARNING_WORD : STATE_WORDS[line.state]}</span>
        </span>
        {line.hint === null ? null : <span className="su-step__hint">{line.hint}</span>}
      </div>
      {line.target === null ? null : <Go target={line.target} line={line} />}
    </li>
  );
}

/** A tick, a ring to fill, a clock, or an exclamation: the word is read out beside it, never the colour alone. */
function Mark({ state, warning }: { state: SetupLine['state']; warning: boolean }): JSX.Element {
  return (
    <svg className="su-mark" viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="8.25" />
      {state === 'done' ? <path d="m6.5 10.2 2.4 2.4 4.6-5" /> : null}
      {state === 'waiting' ? <path d="M10 6.2V10l2.6 1.6" /> : null}
      {warning ? <path d="M10 6v4.6M10 13.6v.1" /> : null}
    </svg>
  );
}

function Go({ target, line }: { target: SetupTarget; line: SetupLine }): JSX.Element {
  // What waits on someone else asks nothing of the agency: it is only looked at.
  const text = line.state === 'todo' ? line.verb : 'Voir';
  return (
    <SetupLink
      target={target}
      className={`nv-btn ${line.state === 'todo' ? 'nv-btn--soft' : 'nv-btn--plain'} nv-btn--sm su-go`}
      label={`${text} : ${line.label}`}
    >
      {text}
    </SetupLink>
  );
}

/** The link to where a step is done: her sheet, or a page of the CRM. */
export function SetupLink({
  target,
  className,
  label,
  children,
}: {
  target: SetupTarget;
  className: string;
  label?: string;
  children: ReactNode;
}): JSX.Element {
  switch (target.kind) {
    case 'sheet': {
      // A subject of Compte is a card of its page: the link lands on it.
      const card = accountCardId(target.sheet);
      return (
        <Link
          to="/creatrices"
          search={creatorsSearch(target.sheet, target.creatorId)}
          {...(card === undefined ? {} : { hash: card })}
          className={className}
          aria-label={label}
        >
          {children}
        </Link>
      );
    }
    case 'dashboard':
      return (
        <Link
          to="/creatrices"
          search={creatorsSearch('overview', target.creatorId)}
          className={className}
          aria-label={label}
        >
          {children}
        </Link>
      );
    case 'file':
      return (
        <Link
          to="/equipe/membres/$memberId/dossier"
          params={{ memberId: target.memberId }}
          className={className}
          aria-label={label}
        >
          {children}
        </Link>
      );
    case 'anchor':
      return (
        <button
          type="button"
          className={className}
          aria-label={label}
          onClick={() => {
            const block = document.getElementById(target.id);
            openFoldOf(block);
            block?.scrollIntoView({ block: 'start', behavior: 'smooth' });
            block?.focus({ preventScroll: true });
          }}
        >
          {children}
        </button>
      );
    case 'page':
      return (
        <Link to={target.to} className={className} aria-label={label}>
          {children}
        </Link>
      );
  }
}
