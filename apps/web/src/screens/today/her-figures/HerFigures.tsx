import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { herFiguresOf } from './model';

import { useCreatorFanInsights } from '@/screens/sales/api';

/** Up to three figures of her fans under her day, and the way into Ventes for the rest. Quiet while none is known. */
export function HerFigures(): JSX.Element | null {
  const insights = useCreatorFanInsights().data;
  const figures = insights === undefined ? [] : herFiguresOf(insights);
  if (figures.length === 0) return null;
  return (
    <section className="nv-plate sc-figures nv-enter" aria-labelledby="sc-figures-title">
      <div className="sc-figures__head">
        <h2 id="sc-figures-title" className="nv-h2 sc-fans__title">
          Tes chiffres
        </h2>
        <Link to="/chiffres" className="nv-btn nv-btn--soft nv-btn--sm">
          Tout voir
        </Link>
      </div>
      <div className="sc-figures__tiles">
        {figures.map((figure) => (
          <div key={figure.key} className="nv-tile">
            <span className="nv-tile__label">{figure.label}</span>
            <span className="nv-tile__value nv-num">{figure.value}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
