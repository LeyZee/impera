import type { Calendar, CreatorSummary } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import { MessagesTodo } from '../MessagesTodo';
import { useTodoLines } from '../TodoCard';
import { FansUnread, useFansWaiting } from '../agency/Urgent';

import { Fill } from './TonightCard';
import { laterHoles, tonightOf, type Hole } from './tonight';
import { fansWait, holeWait, reportsWait, waitsOf, type Wait } from './waits';

import { creatorsSearch } from '@/creators/search';
import { useReports } from '@/reports/api';
import { useLeaves, useSwaps } from '@/scheduling/api';
import { addDays, dayOf, readerZone, zonedInstant } from '@/scheduling/time';
import { useWaiting } from '@/screens/fans/api';
import { useMembers } from '@/screens/team/api';
import { FirstThing, type Thing } from '@/shell/FirstThing';
import { Failure } from '@/shell/states';

/** How far ahead a leave asked for is read, in days. */
const LEAVES_AHEAD = 365;

/** What waits on the manager himself: the first in large with its gesture, the rest folded; each leads to its place. */
export function ForYou({
  calendar,
  reading: planning,
  range,
  creators,
  userId,
  reviewsReports,
  opensTracking,
  now,
}: {
  calendar: Calendar | undefined;
  /** The planning is being read. */
  reading: boolean;
  range: { readonly from: string; readonly to: string };
  creators: readonly CreatorSummary[];
  userId: string;
  reviewsReports: boolean;
  opensTracking: boolean;
  now: Date;
}): JSX.Element {
  const [reading, setReading] = useState(false);
  const [filling, setFilling] = useState<Hole | null>(null);
  const zone = calendar?.settings.timeZone ?? readerZone();
  const today = dayOf(now, zone);
  const { items, written } = useTodoLines(false, reviewsReports);
  const urgent = useFansWaiting(opensTracking);
  const fans = useWaiting(opensTracking);
  const reports = useReports(null, reviewsReports);
  const swaps = useSwaps();
  const leaves = useLeaves({
    from: zonedInstant(today, 0, zone).toISOString(),
    to: zonedInstant(addDays(today, LEAVES_AHEAD), 0, zone).toISOString(),
  });
  const members = useMembers();
  const tonight = calendar === undefined ? null : tonightOf(calendar, now);
  const waits = waitsOf({
    hole: holeWait(tonight?.holes ?? [], now, zone),
    fans: opensTracking ? fansWait(fans.data, creators, now) : null,
    reports: reviewsReports ? reportsWait(reports.data, now) : null,
    todos: items,
    grave: urgent.fans.filter((one) => one.tone === 'bad'),
    swaps: swaps.data,
    leaves: leaves.data,
    later: calendar === undefined || tonight === null ? [] : laterHoles(calendar, tonight.to, zone, now),
    written: written.length,
    ownMemberId: members.data?.find((member) => member.userId === userId)?.id ?? null,
    zone,
  });
  const pending =
    planning ||
    swaps.isPending ||
    leaves.isPending ||
    (opensTracking && fans.isPending) ||
    (reviewsReports && reports.isPending);
  const things = waits.map((wait): Thing => ({
    ...wait,
    wrap: wrapOf(wait, {
      onFill: setFilling,
      onRead: () => {
        setReading((was) => !was);
      },
      reading,
    }),
  }));
  return (
    <>
      {/* All read first: the first thing never changes under the hand. */}
      <FirstThing things={pending ? [] : things} empty={pending ? '…' : 'Rien ne t’attend'}>
        {urgent.unread ? <FansUnread onRetry={urgent.retry} /> : null}
        {!urgent.unread && fans.isError && fans.data === undefined ? (
          <Failure inline onRetry={() => void fans.refetch()}>
            Les fans qui attendent ne se chargent pas.
          </Failure>
        ) : null}
        {reviewsReports && reports.isError && reports.data === undefined ? (
          <Failure inline onRetry={() => void reports.refetch()}>
            Les rapports ne se chargent pas.
          </Failure>
        ) : null}
        {reading ? <MessagesTodo messages={written} canAnswer={false} titled={false} /> : null}
      </FirstThing>
      {filling === null ? null : (
        <Fill
          hole={filling}
          range={range}
          zone={zone}
          now={now}
          onClose={() => {
            setFilling(null);
          }}
        />
      )}
    </>
  );
}

type Wrap = (className: string, children: ReactNode) => JSX.Element;

/** The link or the button of a line: where it is settled, or what it opens in place. */
function wrapOf(
  { place }: Wait,
  open: { onFill: (hole: Hole) => void; onRead: () => void; reading: boolean },
): Wrap | null {
  switch (place.kind) {
    case 'hole':
      return (className, children) => (
        <button
          type="button"
          className={className}
          onClick={() => {
            open.onFill(place.hole);
          }}
        >
          {children}
        </button>
      );
    case 'planning':
      return (className, children) => (
        <Link to="/equipe/planning" className={className}>
          {children}
        </Link>
      );
    case 'fans':
      return (className, children) => (
        <Link to="/suivi" className={className}>
          {children}
        </Link>
      );
    case 'reports':
      return (className, children) => (
        <Link to="/equipe/rapports" className={className}>
          {children}
        </Link>
      );
    case 'fan':
      return (className, children) => (
        <Link
          to="/suivi"
          search={{ conversation: place.conversationId, creatrice: place.creatorId }}
          className={className}
        >
          {children}
        </Link>
      );
    case 'messages':
      return (className, children) => (
        <button type="button" className={className} aria-expanded={open.reading} onClick={open.onRead}>
          {children}
        </button>
      );
    case 'todo': {
      const { item } = place;
      const { to } = item;
      return to === null
        ? null
        : (className, children) => (
            <Link
              to={to}
              {...(to === '/creatrices' && item.creatorId !== undefined
                ? { search: creatorsSearch(item.sheet ?? 'rate', item.creatorId) }
                : {})}
              className={className}
            >
              {children}
            </Link>
          );
    }
  }
}
