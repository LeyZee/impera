import { Link, type LinkProps } from '@tanstack/react-router';
import type { JSX, ReactNode } from 'react';

import { cn } from '@/lib/utils';
import { Icon } from '@/shell/Icon';
import './content.css';

/** What a folded part or a door says at its right: its answer in a few words, amber when something is missing. */
export interface PartState {
  readonly text: string;
  readonly warn: boolean;
  /** A sentence: on a phone it goes under the title, whole, rather than cut beside it. */
  readonly long?: boolean;
  /** Open, the part opens on the same words: the line stops saying them. */
  readonly echoed?: boolean;
}

/** A part of a tab, folded on one line that says its answer: opened by a tap, or by the address that names it. */
export function Part({
  title,
  state,
  open = false,
  children,
}: {
  title: string;
  state: PartState | null;
  open?: boolean;
  children: ReactNode;
}): JSX.Element {
  return (
    <details
      className={cn('nv-disclosure nv-plate cr-part', state?.long === true && 'cr-part--long')}
      open={open || undefined}
    >
      <summary>
        <span className="nv-disclosure__title">{title}</span>
        {state === null ? null : (
          <span
            className="nv-disclosure__sum cr-part__sum"
            data-warn={state.warn ? 'true' : undefined}
            data-echoed={state.echoed === true ? 'true' : undefined}
          >
            {state.text}
          </span>
        )}
      </summary>
      <div className="nv-disclosure__body cr-part__body">{children}</div>
    </details>
  );
}

/** The same line, leading to a page of its own. */
export function Door({
  title,
  state,
  search,
}: {
  title: string;
  state: PartState | null;
  search: NonNullable<LinkProps['search']>;
}): JSX.Element {
  return (
    <Link
      to="/creatrices"
      search={search}
      className={cn('nv-plate cr-door', state?.long === true && 'cr-door--long')}
    >
      <span className="cr-door__title">{title}</span>
      {state === null ? null : (
        <span className="cr-part__sum" data-warn={state.warn ? 'true' : undefined}>
          {state.text}
        </span>
      )}
      <Icon name="next" />
    </Link>
  );
}

/** The way back from a page reached by a door, named after where it leads. */
export function BackTo({
  label,
  search,
}: {
  label: string;
  search: NonNullable<LinkProps['search']>;
}): JSX.Element {
  return (
    <Link to="/creatrices" search={search} className="nv-btn nv-btn--plain nv-btn--sm cr-back">
      <Icon name="back" />
      {label}
    </Link>
  );
}
