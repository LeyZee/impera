import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { heroState, litParts } from '../logic';
import { TONE_COLOR } from '../parts';
import type { DashboardView } from '../useDashboard';

/**
 * The read of Reveal cut, at the top of the owner's Dashboard (Design, 03/12, after the voyant of 27/11): nobody knows
 * what waits while it is, so it is said in red in « À toi », above the money, in the words of the creator's Dashboard
 * (same headline, same gesture). Nothing while Reveal is read, and nothing on Arrêt, whose own line says the rest.
 */
export function RevealCutCard({
  view,
  opensSettings,
}: {
  view: DashboardView;
  /** The gesture leads to a guide the owner alone follows: anyone else reads the sentence without it. */
  opensSettings: boolean;
}): JSX.Element | null {
  if (view.status !== 'live' || view.mode === 'stop' || view.data.agent.beat?.tone !== 'bad') return null;
  const state = heroState(view.data.agent, [], view.mode, { globalStop: view.globalStop });
  const hero =
    state.actionTo === undefined || opensSettings
      ? state
      : { ...state, action: undefined, actionTo: undefined, lead: state.leadWithoutAction ?? state.lead };
  return (
    <section
      className="db-hero nv-enter"
      data-tone="bad"
      style={{ '--_c': TONE_COLOR.bad, '--nv-i': 0 }}
      role="alert"
    >
      <span className="db-hero__glow" aria-hidden="true" />
      <div className="db-hero__top">
        <span className="nv-orb nv-tone--bad" aria-hidden="true" />
        <div>
          <p className="nv-eyebrow">{view.data.creator.name}</p>
          <h2 className="nv-h2">
            {litParts(hero.headline).map((part) =>
              part.lit ? <em key={part.text}>{part.text}</em> : part.text,
            )}
          </h2>
          {hero.lead === '' ? null : <p className="db-hero__lead">{hero.lead}</p>}
        </div>
        {hero.action !== undefined && hero.actionTo !== undefined ? (
          <Link
            to={hero.actionTo}
            className={`nv-btn ${hero.actionStrong === true ? 'nv-btn--neon' : 'nv-btn--soft'}`}
          >
            {hero.action}
          </Link>
        ) : null}
      </div>
    </section>
  );
}
