import type { JSX, ReactNode } from 'react';

import './next-card.css';

/**
 * What stands beside « À toi » on a first screen: one answer in large (when, or who), its sentence, then the lines that
 * follow it. The manager's « Ensuite », the chatter's shift, who answers a creator's fans: one drawing for the three.
 */
export function NextCard({
  title,
  aside,
  lead,
  note,
  children,
}: {
  title: string;
  /** A state in words, at the title's right. */
  aside?: ReactNode;
  lead: ReactNode;
  note?: ReactNode;
  children?: ReactNode;
}): JSX.Element {
  return (
    <section className="nv-plate next-card" aria-labelledby="next-card-title">
      <header className="next-card__head">
        <h2 id="next-card-title" className="nv-h3">
          {title}
        </h2>
        {aside}
      </header>
      <div>
        <p className="next-card__lead nv-num">{lead}</p>
        {note === undefined || note === null ? null : <p className="next-card__note nv-num">{note}</p>}
      </div>
      {children}
    </section>
  );
}
