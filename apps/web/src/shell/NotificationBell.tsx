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

/**
 * The bell of the menu on a computer (L07-15): the notifications have a place of their own in the shell, lit on
 * their page, with what came since the last visit. The phone keeps them in « Plus » or Moi.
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
  const label = `${String(count)} ${count > 1 ? 'nouvelles notifications' : 'nouvelle notification'}`;
  return (
    <Link
      to="/notifications"
      data-section="/notifications"
      className="nv-rail__item nv-rail__bell"
      aria-current={open ? 'page' : undefined}
      activeOptions={{ exact: true }}
      title="Notifications"
    >
      <NavIcon name="bell" />
      <span className="nv-rail__label">Notifications</span>
      {count === 0 ? null : (
        <>
          <span className="nv-count nv-rail__count" aria-hidden="true" title={label}>
            {count > 99 ? '99+' : count}
          </span>
          <span className="sr-only">{`, ${label}`}</span>
        </>
      )}
    </Link>
  );
}
