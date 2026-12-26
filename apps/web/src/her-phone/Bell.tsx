import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { Icon } from '@/shell/Icon';
import { unseenLabel, useUnseenNotifications } from '@/shell/unseen-notifications';

/** Her notifications, from the top of Aujourd'hui: a dot when something came since her last visit, never a number. */
export function Bell(): JSX.Element {
  const news = useUnseenNotifications();
  return (
    <Link
      to="/notifications"
      className="hp-round"
      data-new={news > 0 || undefined}
      aria-label={news === 0 ? 'Notifications' : `Notifications, ${unseenLabel(news)}`}
    >
      <Icon name="notifications" size={20} />
    </Link>
  );
}
