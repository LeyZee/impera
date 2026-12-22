import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useState, type JSX } from 'react';

import { NavIcon } from './NavIcon';

import { inboxQuery } from '@/pwa/inbox';

/** Where this browser keeps when the account last opened its notifications: what came after is new. */
const SEEN_KEY = 'impera.notifications.seen';

function seenAt(): number {
  const kept = Number(localStorage.getItem(SEEN_KEY));
  return Number.isFinite(kept) ? kept : 0;
}

/** How many of the kept notifications came after the last visit to the page. */
export function unseen(items: readonly { readonly at: string }[], seen: number): number {
  return items.filter((item) => Date.parse(item.at) > seen).length;
}

/** « 3 nouvelles notifications ». */
const unseenLabel = (count: number): string =>
  `${String(count)} ${count > 1 ? 'nouvelles notifications' : 'nouvelle notification'}`;

function Count({ count }: { count: number }): JSX.Element | null {
  return count === 0 ? null : (
    <span className="nv-count nv-rail__count" aria-hidden="true" title={unseenLabel(count)}>
      {count > 99 ? '99+' : count}
    </span>
  );
}

/**
 * The same count where the phone finds the notifications (audit des dashboards, 21/12): on « Plus » and on its line in
 * the sheet, since the bell is a computer's. Read afresh each time the menu draws.
 */
export function UnseenCount({ open }: { open: boolean }): JSX.Element | null {
  const inbox = useQuery(inboxQuery);
  const count = open ? 0 : unseen(inbox.data?.items ?? [], seenAt());
  return count === 0 ? null : (
    <>
      <Count count={count} />
      <span className="sr-only">{`, ${unseenLabel(count)}`}</span>
    </>
  );
}

/**
 * The bell of the menu on a computer (L07-15), beside the brand (maquette du 10/12): the notifications have a place of
 * their own in the shell, lit on their page, with what came since the last visit on its corner. The phone keeps them in « Plus » or Moi.
 */
export function NotificationBell({ open }: { open: boolean }): JSX.Element {
  const inbox = useQuery(inboxQuery);
  const [seen, setSeen] = useState(seenAt);
  // On the page, everything there is seen.
  useEffect(() => {
    if (!open) return;
    const now = Date.now();
    localStorage.setItem(SEEN_KEY, String(now));
    setSeen(now);
  }, [open, inbox.data]);
  const count = open ? 0 : unseen(inbox.data?.items ?? [], seen);
  const label = unseenLabel(count);
  return (
    <Link
      to="/notifications"
      className="nv-rail__tool nv-rail__bell"
      aria-current={open ? 'page' : undefined}
      activeOptions={{ exact: true }}
      title="Notifications"
      aria-label={count === 0 ? 'Notifications' : `Notifications, ${label}`}
    >
      <NavIcon name="bell" />
      <Count count={count} />
    </Link>
  );
}
