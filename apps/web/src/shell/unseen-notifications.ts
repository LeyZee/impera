import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

import { inboxQuery } from '@/pwa/inbox';

/** Where this browser keeps when the account last opened its notifications: what came after is new. */
const SEEN_KEY = 'impera.notifications.seen';

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Read in another tab of the browser.
  addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    removeEventListener('storage', listener);
  };
}

function seenAt(): number {
  const kept = Number(localStorage.getItem(SEEN_KEY));
  return Number.isFinite(kept) ? kept : 0;
}

/** Everything there is counts as seen, on the bell, on Moi and on its tab at once. */
export function markNotificationsSeen(at = Date.now()): void {
  localStorage.setItem(SEEN_KEY, String(at));
  for (const listener of listeners) listener();
}

/** How many of the kept notifications came after the last visit to the page. */
export function unseen(items: readonly { readonly at: string }[], seen: number): number {
  return items.filter((item) => Date.parse(item.at) > seen).length;
}

/** What came since the last visit to the notifications: one number, wherever it is drawn; 0 while it is not read. */
export function useUnseenNotifications(): number {
  const inbox = useQuery(inboxQuery);
  const seen = useSyncExternalStore(subscribe, seenAt);
  return unseen(inbox.data?.items ?? [], seen);
}

/** « 3 nouvelles notifications ». */
export const unseenLabel = (count: number): string =>
  `${String(count)} ${count > 1 ? 'nouvelles notifications' : 'nouvelle notification'}`;
