import type { CreatorTask } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { JSX, ReactNode } from 'react';

import { TODO_SHOWN, type TodoGo, type TodoLine } from './todo';
import './her-day.css';

import { tickTask } from '@/screens/agenda/api';

/** The streak said beside the title: her days in a row, which open her trophies. */
export interface Streak {
  readonly days: number;
  readonly atRisk: boolean;
}

/**
 * « À faire »: all that waits on her today in one list. A task of her agenda is ticked here; the rest opens where it is
 * done. Nothing: one sentence and the way into her week.
 */
export function TodoList({
  lines,
  streak,
  today,
}: {
  lines: readonly TodoLine[];
  streak: Streak | null;
  today: string;
}): JSX.Element {
  const client = useQueryClient();
  const rest = lines.length - TODO_SHOWN;
  return (
    <section className="nv-plate nv-plate--pad hrd-todo" aria-labelledby="hrd-todo-title">
      <div className="hrd-todo__head">
        <h2 className="nv-h3" id="hrd-todo-title">
          À faire
        </h2>
        {streak === null || streak.days === 0 ? null : (
          <Link to="/moi/trophees" className="hrd-todo__streak nv-num">
            {streak.days} {streak.days > 1 ? 'jours' : 'jour'} de suite
            {streak.atRisk ? ', à tenir aujourd’hui' : ''}
          </Link>
        )}
      </div>
      {lines.length === 0 ? (
        <div className="hrd-todo__none">
          <p>Rien ne t’attend aujourd’hui.</p>
          <Link to="/semaine" className="nv-btn nv-btn--soft nv-btn--sm">
            Ouvrir ma semaine
          </Link>
        </div>
      ) : (
        <ul className="hrd-todo__list">
          {lines.slice(0, TODO_SHOWN).map((line) => (
            <li key={line.key} className="hrd-line">
              {line.task === null ? (
                <span className="hrd-line__mark" aria-hidden="true" />
              ) : (
                <Tick
                  task={line.task}
                  onTick={(task) => {
                    void tickTask(client, task, today, true);
                  }}
                />
              )}
              <Way go={line.go}>
                <span className="hrd-line__words">
                  <b>{line.title}</b>
                  {line.detail === null ? null : (
                    <span className="hrd-line__detail" data-late={line.late || undefined}>
                      {line.detail}
                    </span>
                  )}
                </span>
                <svg className="hrd-line__chevron" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="m6 3 5 5-5 5" />
                </svg>
              </Way>
            </li>
          ))}
        </ul>
      )}
      {rest > 0 ? (
        <Link to="/semaine" className="hrd-todo__more">
          {rest > 1 ? `Et ${String(rest)} autres` : 'Et une autre'}
        </Link>
      ) : null}
    </section>
  );
}

function Tick({ task, onTick }: { task: CreatorTask; onTick: (task: CreatorTask) => void }): JSX.Element {
  return (
    <button
      type="button"
      className="hrd-line__tick"
      aria-label={`Cocher ${task.title}`}
      onClick={() => {
        onTick(task);
      }}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="m3.5 8.5 3 3 6-7" />
      </svg>
    </button>
  );
}

function Way({ go, children }: { go: TodoGo; children: ReactNode }): JSX.Element {
  const className = 'hrd-line__way';
  switch (go.to) {
    case 'script':
      return (
        <Link to="/contenu/script/$dropId" params={{ dropId: go.drop }} className={className}>
          {children}
        </Link>
      );
    case 'content':
      return (
        <Link
          to="/contenu"
          {...(go.request === null ? {} : { search: { demande: go.request } })}
          className={className}
        >
          {children}
        </Link>
      );
    case 'arrival':
      return (
        <Link to="/aujourdhui/premiers-messages" className={className}>
          {children}
        </Link>
      );
    case 'week':
      return (
        <Link to="/semaine" {...(go.proposals ? { search: { vue: 'semaine' } } : {})} className={className}>
          {children}
        </Link>
      );
  }
}
