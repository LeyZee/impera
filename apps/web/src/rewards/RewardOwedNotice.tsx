import { owedReveals, type Me } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { playsTheGame, useMyTrophyCase } from './api';

/** Where a reveal plays by itself (`RewardRevealGate`): the notice has nothing to say there. */
const REVEAL_SCREENS = ['/aujourdhui', '/commissions'] as const;

/** Where the owed gain already shows, marked « Nouveau » and opened at a touch: Moi › Trophées (ADR 0108). */
const SHOWN_SCREENS = ['/moi/trophees'] as const;

/**
 * Where the pill would cover the page's own actions on a phone: Commissions, whose invoices are accepted or contested
 * from a button the pill sat on (recette MED-09), and whose first page plays the reveal anyway.
 */
const BUSY_SECTIONS = ['/commissions/'] as const;

/** Where he works his shift: no game over the conversations, ever (recette 04/12, L03-16). */
const WORK_SECTIONS = ['/suivi'] as const;

const isQuietScreen = (pathname: string): boolean =>
  [...REVEAL_SCREENS, ...SHOWN_SCREENS].some((screen) => pathname === screen || pathname === `${screen}/`) ||
  BUSY_SECTIONS.some((section) => pathname.startsWith(section)) ||
  WORK_SECTIONS.some((section) => pathname === section || pathname.startsWith(`${section}/`));

/**
 * A gain noted while the chatter is elsewhere, on a conversation above all: a small notice says so and « Voir » takes
 * them to Aujourd'hui, where the reveal plays. Nothing moves, nothing sounds, nothing covers the screen (ADR 0104
 * § 12 ; Charles, 13/11 : « à l'arrivée, jamais sur un fan »). The region is always there, empty when silent.
 */
export function RewardOwedNotice({ user, pathname }: { user: Me; pathname: string }): JSX.Element {
  const plays = playsTheGame(user);
  const trophyCase = useMyTrophyCase(plays).data;
  const owed = trophyCase === undefined ? 0 : owedReveals(trophyCase).length;
  return (
    <div className="rw-owed-region" role="status">
      {plays && owed > 0 && !isQuietScreen(pathname) ? (
        <p className="rw-owed nv-glass nv-glass--thick">
          <span className="rw-owed__dot" aria-hidden="true" />
          <span>
            {/* What waits, said by its name (recette H-21). */}
            {owed === 1 ? 'Un trophée à découvrir.' : `${String(owed)} trophées à découvrir.`}
          </span>
          <Link to="/aujourdhui" className="nv-btn nv-btn--soft nv-btn--sm">
            Voir
          </Link>
        </p>
      ) : null}
    </div>
  );
}
