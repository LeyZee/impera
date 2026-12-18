import type { Me } from '@impera/contracts';
import type { JSX } from 'react';

import { MeNav } from './MeNav';

import { PeriodReviewPage } from '@/review/period/PeriodReviewPage';
import { playsTheGame } from '@/rewards/api';
import { dayOf, readerZone } from '@/scheduling/time';

/** Moi › Mon bilan (ADR 0170 § 45): a team member's review of a period, in Moi beside his profile. */
export function MyReviewPage({ user }: { user: Me }): JSX.Element {
  return (
    <PeriodReviewPage
      tabs={<MeNav manager={user.teamScope === 'agency'} trophies={playsTheGame(user)} />}
      today={dayOf(new Date(), readerZone())}
    />
  );
}
