import type { AgencyInsights, TeamMemberId } from '@impera/contracts';

import { useAgencyInsights } from '@/screens/dashboard/agency/api';
import { DEFAULT_SELECTION } from '@/screens/dashboard/agency/period';

/** What each member sold this month, in euro cents: the platforms' register, as on the Dashboard (never a report). */
export function soldByMember(insights: AgencyInsights): ReadonlyMap<TeamMemberId, number> {
  const sold = new Map<TeamMemberId, number>();
  for (const { seller, revenueMinor } of insights.sellers) {
    if (seller.kind === 'member') sold.set(seller.memberId, revenueMinor);
  }
  return sold;
}

/** The same, read from the Dashboard's figures; null while they load, and for whoever may not read them. */
export function useSoldThisMonth(): ReadonlyMap<TeamMemberId, number> | null {
  const insights = useAgencyInsights(DEFAULT_SELECTION, null);
  return insights.data === undefined ? null : soldByMember(insights.data);
}
