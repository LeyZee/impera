import type { JSX, ReactNode } from 'react';

import './canal.css';

/*
 * « Pour creuser » on the owner's Dashboard (maquette du 27/11, D4 and D5 of the audit): each analysis folded on one
 * line that already gives its answer, opened on demand. Its body mounts when it opens, so its figures draw in then.
 * A card with nothing to say is not listed.
 */

export interface DigItem {
  readonly key: string;
  readonly title: string;
  /** The answer without opening, one line; null when the card has nothing to say yet. */
  readonly answer: string | null;
  readonly body: () => ReactNode;
}

export function Dig({
  items,
  opened,
  onToggle,
}: {
  items: readonly DigItem[];
  opened: ReadonlySet<string>;
  onToggle: (key: string, open: boolean) => void;
}): JSX.Element | null {
  const speaking = items.filter((item) => item.answer !== null);
  if (speaking.length === 0) return null;
  return (
    <div className="cnl-dig">
      {speaking.map((item) => {
        const open = opened.has(item.key);
        return (
          <details
            key={item.key}
            id={`creuser-${item.key}`}
            className="nv-disclosure cnl-dig__item"
            open={open}
            onToggle={(event) => {
              const now = event.currentTarget.open;
              if (now !== open) onToggle(item.key, now);
            }}
          >
            <summary>
              <span className="nv-disclosure__title">{item.title}</span>
              <span className="nv-disclosure__sum">{item.answer}</span>
            </summary>
            {open ? <div className="cnl-dig__body">{item.body()}</div> : null}
          </details>
        );
      })}
    </div>
  );
}
