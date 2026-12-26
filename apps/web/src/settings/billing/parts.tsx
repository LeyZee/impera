import type { JSX, ReactNode } from 'react';

import { Fold } from '@/shell/Fold';
import { StateWord } from '@/shell/StateWord';

/** A line of Réglages › Facturation: what it is, what it says in a few words, then all of it and its « Changer ». */
export function Card({
  title,
  sum,
  warn = false,
  sub,
  action = 'Changer',
  onChange,
  children,
}: {
  title: string;
  /** What it holds, without opening it. */
  sum: string;
  /** Something is missing in it. */
  warn?: boolean;
  /** Where the invoice prints it. */
  sub: string;
  /** The button's word: « Changer » a setting, « Nouvelle version » of a text that never changes. */
  action?: string;
  onChange: () => void;
  children: ReactNode;
}): JSX.Element {
  return (
    <Fold title={title} sum={<StateWord tone={warn ? 'warn' : 'quiet'}>{sum}</StateWord>}>
      <div className="bf-card">
        <div className="bf-card__head">
          <p className="tm-hint">{sub}</p>
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            aria-label={`${action} : ${title}`}
            onClick={onChange}
          >
            {action}
          </button>
        </div>
        {children}
      </div>
    </Fold>
  );
}

export function Fact({ label, children }: { label: string; children: ReactNode }): JSX.Element {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
