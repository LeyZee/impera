import { useId, useState, type JSX, type ReactNode } from 'react';

import { Icon } from '@/shell/Icon';

/** A card of the page: a plate, its title, what it leads to at its right, then its body. */
export function Card({
  title,
  sub,
  link,
  children,
}: {
  title: ReactNode;
  /** What the body shows, quiet, at the title's right. */
  sub?: string;
  link?: ReactNode;
  children: ReactNode;
}): JSX.Element {
  return (
    <section className="nv-plate ovw-card">
      <header className="ovw-card__head">
        <h2 className="nv-h3 ovw-card__h">{title}</h2>
        {sub === undefined ? null : <span className="ovw-card__sub">{sub}</span>}
        {link}
      </header>
      {children}
    </section>
  );
}

/**
 * The period's controls: on a computer, the bar itself; on a phone, one row that says what is read and opens the bar
 * (Design, maquette du 04/12: one folded row of controls, the answer stays at the top).
 */
export function PeriodControls({
  summary,
  children,
}: {
  summary: string | null;
  children: ReactNode;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="ovw-period" data-period-folds data-open={open || summary === null ? 'true' : 'false'}>
      {summary === null ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--soft ovw-period__toggle"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            setOpen(!open);
          }}
        >
          <span className="ovw-period__summary">{summary}</span>
          <Icon name="expand" label={open ? 'Fermer' : 'Changer la période'} />
        </button>
      )}
      <div className="ovw-period__bar" id={id}>
        {children}
      </div>
    </div>
  );
}
