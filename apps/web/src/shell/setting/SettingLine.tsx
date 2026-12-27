import { useId, type JSX, type ReactNode } from 'react';

import { StateWord, type StateTone } from '@/shell/StateWord';
import { Failure } from '@/shell/states';

import './setting.css';

/** A card of settings, one line each; `action` is the one gesture of the whole card. */
export function SettingCard({
  title,
  anchor,
  lead,
  action,
  children,
}: {
  title: string;
  /** Where a link elsewhere leads. */
  anchor?: string;
  /** One sentence, only for what no line can say. */
  lead?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}): JSX.Element {
  const id = useId();
  return (
    <section id={anchor} className="nv-plate nv-plate--pad set-card" aria-labelledby={id}>
      <header className="set-card__head">
        <h2 id={id} className="nv-h2">
          {title}
        </h2>
        {action}
      </header>
      {lead === undefined ? null : <p className="set-card__lead">{lead}</p>}
      <ul className="set-lines">{children}</ul>
    </section>
  );
}

/**
 * One setting: its name, what it is worth now in one line, and its control. What it changes in detail is said where it
 * is changed, in its window. `warn` for a value still to choose.
 */
export function SettingLine({
  name,
  anchor,
  value,
  tone = 'quiet',
  hint,
  failed,
  onRetry,
  below,
  children,
}: {
  name: string;
  /** Where a link elsewhere leads. */
  anchor?: string | undefined;
  /** What it is worth now; `undefined` while it loads. */
  value: ReactNode | undefined;
  tone?: StateTone;
  /** What follows from it, only when the value does not say it. */
  hint?: ReactNode;
  failed?: boolean;
  onRetry?: () => void;
  /** What opens under the line: a form, a refusal. */
  below?: ReactNode;
  children?: ReactNode;
}): JSX.Element {
  const id = useId();
  return (
    <li id={anchor} className="set-line" aria-labelledby={id}>
      <div className="set-line__words">
        <p id={id} className="set-line__name">
          {name}
        </p>
        {value === undefined ? (
          failed === true && onRetry !== undefined ? (
            <Failure inline onRetry={onRetry} />
          ) : (
            <span className="set-line__wait" aria-hidden="true" />
          )
        ) : (
          <p className="set-line__value">
            <StateWord tone={tone}>{value}</StateWord>
          </p>
        )}
        {hint === undefined || value === undefined ? null : <p className="set-line__hint">{hint}</p>}
      </div>
      {children === undefined || children === null ? null : <div className="set-line__act">{children}</div>}
      {below === undefined || below === null ? null : <div className="set-line__below">{below}</div>}
    </li>
  );
}
