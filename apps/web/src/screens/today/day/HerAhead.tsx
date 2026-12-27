import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { useContent } from '@/screens/content/api';
import { HerRing } from '@/stock/HerRing';
import { useStock } from '@/stock/api';
import { herRings } from '@/stock/model';

import './her-day.css';

/** Rings shown at most: Contenu has them all. */
const RINGS_SHOWN = 4;

/** « Ce que tu as d'avance »: the rings of her coffre, each opening its media. Nothing yet, or not read: nothing
 * here, « Déposer » is said once, in « Pour toi ». */
export function HerAhead(): JSX.Element | null {
  const stock = useStock({ kind: 'self' }).data;
  const requests = useContent().data?.requests ?? [];
  const scriptsAsked = requests.filter(
    (one) => one.category === 'script' && one.state === 'open' && one.dropId === null,
  ).length;
  const rings = stock === undefined ? [] : herRings(stock).slice(0, RINGS_SHOWN);
  if (rings.length === 0) return null;
  return (
    <section className="nv-plate nv-plate--pad hrd-card" aria-labelledby="hrd-ahead">
      <header className="hrd-card__head">
        <h2 id="hrd-ahead" className="nv-h3">
          Ce que tu as d’avance
        </h2>
        <Link to="/contenu" className="nv-btn nv-btn--soft nv-btn--sm">
          Déposer
        </Link>
      </header>
      <ul className="st-uses hrd-ahead">
        {rings.map((one) => (
          <li key={one.category}>
            <Link to="/contenu/coffre" search={{ categorie: one.category }} className="st-use">
              <HerRing category={one} scriptsAsked={scriptsAsked} glow="never" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
