import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import type { StreakView } from './streak';

import { CreatorMedal } from '@/rewards/creator-art';
import { StreakBraid } from '@/shell/figures/neon/Neon';

/** Her streak (« Enlacés », Charles, 25/12): a braid of light, a link a day, up to her next medal. */
export function StreakCard({ streak }: { streak: StreakView }): JSX.Element {
  const { days, unit, links, medal, line } = streak;
  return (
    <Link to="/moi/trophees" className="hp-card hp-streak">
      <p className="hp-streak__days">
        <b className="nv-num">{days}</b> {unit}
      </p>
      <div className="hp-streak__way">
        <StreakBraid
          links={links}
          label={`${String(days)} jours, sur le chemin de la médaille des ${String(medal.days)} jours`}
        />
        <span className="hp-streak__medal">
          <CreatorMedal kind={medal.kind} earned={medal.earned} size={60} />
          <span className="nv-num" aria-hidden="true">
            {medal.days} jours
          </span>
        </span>
      </div>
      <p className="hp-quiet">{line}</p>
    </Link>
  );
}
