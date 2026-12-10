import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { Chevron } from '../parts';

import { teamLine } from './team-line';

import { useOnDuty } from '@/scheduling/api';

/** « Équipe » reduced to one line (Charles, 06/12): who is on post now, and the way to the planning. */
export function TeamLine(): JSX.Element | null {
  const onDuty = useOnDuty(true);
  if (onDuty.data === undefined) return null;
  return (
    <section className="nv-plate ovw-team" data-area="team" style={{ gridArea: 'team' }} aria-label="Équipe">
      <span className="ovw-team__title">Équipe</span>
      <span className="ovw-team__line">{teamLine(onDuty.data)}</span>
      <Link to="/equipe/planning" className="ovw-more nv-tap">
        Planning
        <Chevron className="db-chev" />
      </Link>
    </section>
  );
}
