import type { JSX } from 'react';

import type { FigureTile } from './figure-tiles';
import './figure-strip.css';

/** The money in one strip, each figure said here and nowhere else on its page (maquettes du 21/12). */
export function FigureStrip({ tiles }: { tiles: readonly FigureTile[] }): JSX.Element {
  return (
    <dl className="nv-plate fst">
      {tiles.map((tile) => (
        <div key={tile.label}>
          <dt>{tile.label}</dt>
          <dd className="fst__figure nv-num">{tile.value}</dd>
          <dd className="fst__note nv-num">{tile.note}</dd>
        </div>
      ))}
    </dl>
  );
}
