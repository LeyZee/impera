import type { JSX, ReactNode } from 'react';

import './canal.css';

import { Icon } from '@/shell/Icon';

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
  /** The same answer on a tile: its figure, then the words that make it a sentence. */
  readonly tile?: { readonly value: string; readonly words: ReactNode };
  readonly body: () => ReactNode;
}

/** Whether one of them has something to say: a card of analyses that all stay silent is not drawn. */
export const anySpeaks = (items: readonly DigItem[]): boolean => items.some((item) => item.answer !== null);

interface DigProps {
  readonly items: readonly DigItem[];
  readonly opened: ReadonlySet<string>;
  readonly onToggle: (key: string, open: boolean) => void;
}

export function Dig({ items, opened, onToggle }: DigProps): JSX.Element | null {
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

/**
 * The same analyses as tiles, the Dashboard's (« ok maquette », 23/12): the figure first, its title above. One opens at
 * a time, the whole width under the tiles, so the tiles never move apart.
 */
export function DigTiles({
  items,
  opened,
  onOpen,
  columns = 4,
  door = null,
}: {
  items: readonly DigItem[];
  opened: string | null;
  onOpen: (key: string | null) => void;
  /** On a computer. */
  columns?: 3 | 4;
  /** A first tile that leads to a page of its own, drawn like the others. */
  door?: ReactNode;
}): JSX.Element | null {
  const speaking = items.filter((item) => item.answer !== null);
  if (speaking.length === 0 && door === null) return null;
  const open = speaking.find((item) => item.key === opened);
  return (
    <>
      <div className="cnl-tiles" data-columns={columns}>
        {door}
        {speaking.map((item) => (
          <button
            key={item.key}
            type="button"
            className="cnl-tile"
            aria-expanded={item.key === opened}
            aria-controls={item.key === opened ? `creuser-${item.key}` : undefined}
            onClick={() => {
              onOpen(item.key === opened ? null : item.key);
            }}
          >
            <span className="cnl-tile__title">
              {item.title}
              <Icon name="expand" />
            </span>
            <b className="cnl-tile__value nv-num">{item.tile?.value ?? item.answer}</b>
            {item.tile === undefined ? null : <span className="cnl-tile__words">{item.tile.words}</span>}
          </button>
        ))}
      </div>
      {open === undefined ? null : (
        <div className="cnl-dig__body cnl-tiles__body" id={`creuser-${open.key}`} key={open.key}>
          <h3 className="nv-h3">{open.title}</h3>
          {open.body()}
        </div>
      )}
    </>
  );
}
