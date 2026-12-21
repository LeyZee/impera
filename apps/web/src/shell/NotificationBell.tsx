import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, type JSX } from 'react';

import { NavIcon } from './NavIcon';
import { markNotificationsSeen, unseenLabel, useUnseenNotifications } from './unseen-notifications';

import { inboxQuery } from '@/pwa/inbox';

/**
 * The bell of the menu on a computer (L07-15), beside the brand (maquette du 10/12): the notifications have a place of
 * their own in the shell, lit on their page, with what came since the last visit on its corner. The phone, which has
 * no bell, counts them on Moi.
 */
export function NotificationBell({ open }: { open: boolean }): JSX.Element {
  const inbox = useQuery(inboxQuery);
  const news = useUnseenNotifications();
  // On the page, everything there is seen.
  useEffect(() => {
    if (open) markNotificationsSeen();
  }, [open, inbox.data]);
  const count = open ? 0 : news;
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
      {count === 0 ? null : (
        <span className="nv-count nv-rail__count" aria-hidden="true" title={label}>
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  );
}
