import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { isReady, payPrerequisites, prerequisiteText } from './pay-prerequisite';

import { usePayRules, useSchedulingSettings } from '@/reports/api';
import { platformName } from '@/scheduling/model';
import { salesFeedsQuery } from '@/settings/sales-feed/api';

/**
 * Paie says its prerequisite (audit of 06/12, point 9): from the first import of a platform's sales, while an account
 * is still paid on its reports, one sentence for the owner with the day the reliability check becomes possible. Two
 * faces (Design, 10/12): `ready`, the check can be run now, amber on top with the way to it; `waiting`, nothing to do
 * yet, plain under the fortnight's summary and without a button. Nothing while a read is missing: a wrong date is worse
 * than none.
 */
export function PayPrerequisiteNote({
  owner,
  today,
  when,
}: {
  owner: boolean;
  today: string | null;
  when: 'ready' | 'waiting';
}): JSX.Element | null {
  const feeds = useQuery({ ...salesFeedsQuery, enabled: owner });
  const rules = usePayRules(owner);
  const settings = useSchedulingSettings();
  if (!owner || today === null || feeds.data === undefined || rules.data === undefined) return null;
  if (settings.data === undefined) return null;
  const all = payPrerequisites(feeds.data, rules.data, settings.data.timeZone);
  const shown = all.filter((one) => isReady(one, today) === (when === 'ready'));
  if (shown.length === 0) return null;
  const named = all.length > 1;
  return (
    <div
      className={`nv-note${when === 'ready' ? ' nv-note--warn' : ''} py-payout-note nv-enter`}
      role="status"
    >
      <p className="nv-note__title">
        {when === 'ready'
          ? 'Ta vérification de fiabilité est possible'
          : 'Avant la paie sur les ventes relevées'}
      </p>
      {shown.map((one) => (
        <p key={one.platform} className="py-payout-note__text">
          {prerequisiteText(one, today, named ? platformName(one.platform) : null)}
        </p>
      ))}
      {when === 'ready' ? (
        <Link to="/reglages/ventes" className="nv-btn nv-btn--soft nv-btn--sm py-payout-note__go">
          Ouvrir la vérification
        </Link>
      ) : null}
    </div>
  );
}
