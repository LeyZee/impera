import type { JSX } from 'react';

import './wait-line.css';

/** What is urgent: a flat fill and the word, never a halo (« Le canal », Charles, 21/12). */
export function UrgentTag(): JSX.Element {
  return <span className="wl-urgent">Urgent</span>;
}

/**
 * A line of what waits on the reader: what it is, why it matters, « Urgent » when it does. The row around it carries
 * `wl-row` and is the link or the button itself, so that the whole line leads to where it is settled.
 */
export function WaitText({
  title,
  detail,
  urgent = false,
  late = false,
}: {
  title: string;
  detail: string | null;
  urgent?: boolean;
  /** Its hour is past: its detail in amber. */
  late?: boolean | undefined;
}): JSX.Element {
  return (
    <>
      <span className="wl-text">
        <span className="wl-title nv-num">{title}</span>
        {detail === null ? null : (
          <span className="wl-detail nv-num" data-late={late || undefined}>
            {detail}
          </span>
        )}
      </span>
      {urgent ? <UrgentTag /> : null}
    </>
  );
}
