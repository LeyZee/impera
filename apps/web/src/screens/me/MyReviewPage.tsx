import type { Me } from '@impera/contracts';
import type { JSX } from 'react';

import { MeNav } from './MeNav';

import { ChatterWorkCard } from '@/chatter-work/ChatterWorkCard';
import { useCreators } from '@/creators/api';
import { PeriodReviewPage } from '@/review/period/PeriodReviewPage';
import { playsTheGame } from '@/rewards/api';
import { dayOf, readerZone } from '@/scheduling/time';

/** Moi › Mon bilan (ADR 0170 § 45): a team member's review of a period, in Moi beside his profile. */
export function MyReviewPage({ user }: { user: Me }): JSX.Element {
  const creators = useCreators();
  return (
    <PeriodReviewPage
      tabs={<MeNav manager={user.teamScope === 'agency'} trophies={playsTheGame(user)} />}
      work={<ChatterWorkCard subject={{ kind: 'self' }} creators={creators.data ?? []} />}
      today={dayOf(new Date(), readerZone())}
    />
  );
}
