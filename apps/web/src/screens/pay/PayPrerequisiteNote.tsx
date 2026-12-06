import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { payPrerequisites, prerequisiteText } from './pay-prerequisite';

import { usePayRules, useSchedulingSettings } from '@/reports/api';
import { platformName } from '@/scheduling/model';
import { salesFeedsQuery } from '@/settings/sales-feed/api';

/**
 * Paie says its prerequisite (audit of 06/12, point 9): from the first import of a platform's sales, while an account
 * is still paid on its reports, one sentence for the owner with the day the reliability check becomes possible, and
 * the way to it. Nothing while a read is missing: a wrong date is worse than none.
 */
export function PayPrerequisiteNote({
  owner,
  today,
}: {
  owner: boolean;
  today: string | null;
}): JSX.Element | null {
  const feeds = useQuery({ ...salesFeedsQuery, enabled: owner });
  const rules = usePayRules(owner);
  const settings = useSchedulingSettings();
  if (!owner || today === null || feeds.data === undefined || rules.data === undefined) return null;
  if (settings.data === undefined) return null;
  const shown = payPrerequisites(feeds.data, rules.data, settings.data.timeZone);
  if (shown.length === 0) return null;
  return (
    <div className="nv-note py-payout-note nv-enter" role="status">
      <p className="nv-note__title">Avant la paie sur les ventes relevées</p>
      {shown.map((one) => (
        <p key={one.platform} className="py-payout-note__text">
          {prerequisiteText(one, today, shown.length > 1 ? platformName(one.platform) : null)}
        </p>
      ))}
      <Link to="/reglages/ventes" className="nv-btn nv-btn--soft nv-btn--sm py-payout-note__go">
        Ouvrir la vérification
      </Link>
    </div>
  );
}
