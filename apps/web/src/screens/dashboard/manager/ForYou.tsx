import type { Calendar } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { MessagesTodo } from '../MessagesTodo';
import { useTodoLines } from '../TodoCard';
import { FansUnread, useFansWaiting } from '../agency/Urgent';

import { laterHoles, tonightOf } from './tonight';
import { WAITS_SHOWN, waitsOf, type Wait } from './waits';

import { creatorsSearch } from '@/creators/search';
import { useLeaves, useSwaps } from '@/scheduling/api';
import { addDays, dayOf, readerZone, zonedInstant } from '@/scheduling/time';
import { useMembers } from '@/screens/team/api';
import { Icon } from '@/shell/Icon';
import { WaitText } from '@/shell/WaitLine';

/** How far ahead a leave asked for is read, in days. */
const LEAVES_AHEAD = 365;

/** What waits on the manager himself, four lines then the others on demand; each leads to where it is settled. */
export function ForYou({
  calendar,
  userId,
  reviewsReports,
  opensTracking,
  now,
}: {
  calendar: Calendar | undefined;
  userId: string;
  reviewsReports: boolean;
  opensTracking: boolean;
  now: Date;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const zone = calendar?.settings.timeZone ?? readerZone();
  const today = dayOf(now, zone);
  const { items, written } = useTodoLines(false, reviewsReports);
  const waiting = useFansWaiting(opensTracking);
  const swaps = useSwaps();
  const leaves = useLeaves({
    from: zonedInstant(today, 0, zone).toISOString(),
    to: zonedInstant(addDays(today, LEAVES_AHEAD), 0, zone).toISOString(),
  });
  const members = useMembers();
  const waits = waitsOf({
    todos: items,
    grave: waiting.fans.filter((one) => one.tone === 'bad'),
    swaps: swaps.data,
    leaves: leaves.data,
    later: calendar === undefined ? [] : laterHoles(calendar, tonightOf(calendar, now).to, zone, now),
    written: written.length,
    ownMemberId: members.data?.find((member) => member.userId === userId)?.id ?? null,
    zone,
  });
  const shown = open ? waits : waits.slice(0, WAITS_SHOWN);
  const hidden = waits.length - shown.length;
  const reading = calendar === undefined || swaps.isPending || leaves.isPending;
  return (
    <section className="nv-plate mg-card mg-todo" aria-labelledby="mg-todo">
      <h2 id="mg-todo" className="nv-h3">
        À toi
      </h2>
      {waiting.unread ? <FansUnread onRetry={waiting.retry} /> : null}
      {waits.length === 0 ? (
        <p className="mg-note">{reading ? '…' : 'Rien ne t’attend.'}</p>
      ) : (
        <ul className="wl-list">
          {shown.map((wait) => (
            <li key={wait.key}>
              <Line wait={wait} messages={written} />
            </li>
          ))}
        </ul>
      )}
      {hidden === 0 ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--plain nv-btn--sm mg-more"
          onClick={() => {
            setOpen(true);
          }}
        >
          {hidden === 1 ? 'Et 1 autre' : `Et ${String(hidden)} autres`}
        </button>
      )}
    </section>
  );
}

function Line({
  wait,
  messages,
}: {
  wait: Wait;
  messages: Parameters<typeof MessagesTodo>[0]['messages'];
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const { place } = wait;
  const text = <WaitText title={wait.title} detail={wait.detail} urgent={wait.urgent} />;
  const go = <Icon name="next" className="wl-go" />;
  switch (place.kind) {
    case 'planning':
      return (
        <Link to="/equipe/planning" className="wl-row">
          {text}
          {go}
        </Link>
      );
    case 'fan':
      return (
        <Link
          to="/suivi"
          search={{ conversation: place.conversationId, creatrice: place.creatorId }}
          className="wl-row"
        >
          {text}
          {go}
        </Link>
      );
    case 'messages':
      return (
        <>
          <button
            type="button"
            className="wl-row"
            aria-expanded={open}
            onClick={() => {
              setOpen((was) => !was);
            }}
          >
            {text}
            {go}
          </button>
          {open ? <MessagesTodo messages={messages} canAnswer={false} titled={false} /> : null}
        </>
      );
    case 'todo': {
      const { item } = place;
      if (item.to === null) return <div className="wl-row">{text}</div>;
      return (
        <Link
          to={item.to}
          {...(item.to === '/creatrices' && item.creatorId !== undefined
            ? { search: creatorsSearch(item.sheet ?? 'rate', item.creatorId) }
            : {})}
          className="wl-row"
        >
          {text}
          {go}
        </Link>
      );
    }
  }
}
