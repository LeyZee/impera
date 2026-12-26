import type { Me } from '@impera/contracts';
import { Navigate } from '@tanstack/react-router';
import type { JSX } from 'react';

import { meReaderOf, meScreens } from './MeNav';

import { useFileToDos } from '@/contractors/useFileToDos';
import { HerMe } from '@/her-phone/me/HerMe';
import { usePhone } from '@/her-phone/phone';
import { useMyPeriodReviews } from '@/review/period/api';
import { useMembers } from '@/screens/team/api';
import type { ScreenPath } from '@/shell/nav';
import { Skeleton, SkeletonCard } from '@/shell/states';

/** The first tab of an account's Moi (names of 06/12), where a page of Moi that is not his sends him. */
export const meHomeOf = (user: Me): ScreenPath => meScreens(meReaderOf(user))[0] ?? '/moi/compte';

/**
 * Where Moi opens (audit des dashboards, 21/12): on Dossier while his file holds back his invoices, or while a
 * manager has no review to read; on his first tab otherwise, the tabs keeping the order validated on 06/12. A read
 * that fails opens the first tab: it never keeps him out.
 */
export function MyHome({ user }: { user: Me }): JSX.Element {
  const home = meHomeOf(user);
  const phone = usePhone();
  if (phone && user.role === 'creator') return <HerMe user={user} />;
  const files = meScreens(meReaderOf(user)).includes('/moi/dossier');
  return files ? <TeamHome user={user} home={home} /> : <Navigate to={home} replace />;
}

function TeamHome({ user, home }: { user: Me; home: ScreenPath }): JSX.Element {
  const members = useMembers();
  const memberId = members.data?.find((member) => member.userId === user.id)?.id ?? null;
  const file = useFileToDos(memberId);
  const reviews = useMyPeriodReviews();
  const opensOnReview = home === '/moi/bilan';
  if (members.isPending || file.isPending || (opensOnReview && reviews.isPending))
    return (
      <Skeleton>
        <SkeletonCard lines={4} />
      </Skeleton>
    );
  const holdsBack = file.toDos.some((one) => !one.key.startsWith('reminder-'));
  const noReview = opensOnReview && reviews.data?.reviews.length === 0;
  return <Navigate to={holdsBack || noReview ? '/moi/dossier' : home} replace />;
}
