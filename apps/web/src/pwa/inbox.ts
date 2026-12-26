import {
  NotificationInboxSchema,
  type NotificationInbox,
  type NotificationInboxItem,
  type NotificationReason,
} from '@impera/contracts';

import type { NavIconName } from '@/shell/NavIcon';

/**
 * « Tes notifications » (trou 9 du 21/11): what the server kept for the account, read back on /notifications, where the
 * morning recap now leads. Pure helpers here, the screen in NotificationInbox.tsx.
 */

export const INBOX_URL = '/v1/notifications/inbox';

export const inboxQuery = {
  queryKey: ['notifications', 'inbox'],
  queryFn: async (): Promise<NotificationInbox> => {
    const response = await fetch(INBOX_URL, { credentials: 'include' });
    if (!response.ok) throw new Error(`inbox_${String(response.status)}`);
    return NotificationInboxSchema.parse(await response.json());
  },
} as const;

/** Her list is open: the server counts what is new from now on, and the number on the app's icon goes. */
export async function markInboxSeen(): Promise<void> {
  if ('clearAppBadge' in navigator) await navigator.clearAppBadge().catch(() => undefined);
  // A refused one keeps the number until the next opening: nothing to say about it.
  await fetch(`${INBOX_URL}/seen`, { method: 'PUT', credentials: 'include' }).catch(() => undefined);
}

/**
 * Six families, one icon each: what a notification is about, for the eye. « Alertes »
 * are the ones Messages › Alertes lists, the alerts of her creators that rang; what the agency raises (Lyah waits for
 * a human, the IA cap, a backup late…) is « Agence », never counted as an alert that screen would not show (audit UI
 * du 21/12, A1).
 */
export type InboxFamily = 'money' | 'day' | 'team' | 'alert' | 'agency' | 'safety';

export const FAMILY_OF: Readonly<Record<NotificationReason, InboxFamily>> = {
  sale: 'money',
  agency_share: 'money',
  reminder: 'day',
  routine: 'day',
  streak: 'day',
  own_shift_start: 'team',
  own_shift_end: 'team',
  team: 'team',
  creator_alert: 'alert',
  safety_alert: 'safety',
  agent_stopped: 'alert',
  owner_change: 'safety',
  decision: 'day',
  agency_alert: 'agency',
  agency_urgent: 'agency',
  payout_change: 'safety',
  own_cam_start: 'day',
  creator_morning: 'money',
  creator_moment: 'day',
  creator_now: 'day',
  creator_tonight: 'day',
  own_cam_change: 'day',
};

export const FAMILY_WORDS: Readonly<Record<InboxFamily, string>> = {
  money: 'Argent',
  day: 'Ta journée',
  team: 'Équipe',
  alert: 'Alertes',
  agency: 'Agence',
  safety: 'Sécurité',
};

export interface InboxDay {
  readonly key: string;
  readonly label: string;
  readonly items: readonly NotificationInboxItem[];
}

function dayKey(date: Date, timeZone: string | undefined): string {
  return new Intl.DateTimeFormat('fr-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** The items by day of the reader, newest first: « Aujourd’hui », « Hier », then « mardi 18 novembre ». */
export function byDay(
  items: readonly NotificationInboxItem[],
  now: Date,
  timeZone?: string,
): readonly InboxDay[] {
  const today = dayKey(now, timeZone);
  const yesterday = dayKey(new Date(now.getTime() - 24 * 60 * 60 * 1000), timeZone);
  const long = new Intl.DateTimeFormat('fr-FR', { timeZone, weekday: 'long', day: 'numeric', month: 'long' });
  const days: { key: string; label: string; items: NotificationInboxItem[] }[] = [];
  for (const item of items) {
    const at = new Date(item.at);
    const key = dayKey(at, timeZone);
    const last = days.at(-1);
    if (last?.key === key) {
      last.items.push(item);
      continue;
    }
    const label = key === today ? 'Aujourd’hui' : key === yesterday ? 'Hier' : long.format(at);
    days.push({ key, label: label.charAt(0).toUpperCase() + label.slice(1), items: [item] });
  }
  return days;
}

/**
 * An urgent one, counted in its family but red on its line (Design, #1317): « Urgent » must not be the only word that
 * tells it from the ordinary.
 */
export const isUrgent = (reason: NotificationReason): boolean => reason === 'agency_urgent';

/** A safety or urgent one is never grouped: each opens its own conversation, where someone must step in (Sécurité). */
export const standsAlone = (reason: NotificationReason): boolean =>
  FAMILY_OF[reason] === 'safety' || isUrgent(reason);

/** One line of a day: a notification, or several with the same title said once with their number. */
export interface InboxLine {
  /** The newest of them: its id, its time, its title. */
  readonly item: NotificationInboxItem;
  /** What the line says: the title once, or a creator's sales of the day counted. */
  readonly title: string;
  /** For a creator, what the newest says under it. */
  readonly body: string | null;
  readonly count: number;
  /** Where the line goes: the newest's page when they all open the same, else that page without its query. */
  readonly url: string;
  /** Any of them kept without ringing. */
  readonly quiet: boolean;
}

/**
 * A day's notifications, the same title said once with how many (audit UI du 21/12, A2: eleven « Lyah attend un
 * humain » in a row read as a bug), never a safety nor an urgent one. A creator's sales of a day are one line, « 3 ventes », the newest's total under it. Lines
 * keep the place of their newest, so the day still reads newest first.
 */
export function linesOf(items: readonly NotificationInboxItem[], hers = false): readonly InboxLine[] {
  const byTitle = new Map<string, NotificationInboxItem[]>();
  const order: string[] = [];
  for (const item of items) {
    const key = standsAlone(item.reason)
      ? item.id
      : hers && item.reason === 'sale'
        ? 'her sales'
        : item.title;
    const same = byTitle.get(key);
    if (same === undefined) {
      byTitle.set(key, [item]);
      order.push(key);
    } else same.push(item);
  }
  return order.flatMap((key) => {
    const same = byTitle.get(key) ?? [];
    const [first] = same;
    if (first === undefined) return [];
    const url = same.every((one) => one.url === first.url)
      ? first.url
      : (first.url.split('?')[0] ?? first.url);
    const sales = hers && first.reason === 'sale' && same.length > 1;
    return [
      {
        item: first,
        title: sales ? `${String(same.length)}\u00a0ventes` : first.title,
        // Only a grouped one gives the day's total; one that rang speaks of itself.
        body: hers && (!sales || first.grouped) ? first.body : null,
        count: sales ? 1 : same.length,
        url,
        quiet: same.some((one) => one.quiet),
      },
    ];
  });
}

/** The icon that says each family without its word (règle de Charles du 21/11). */
export const FAMILY_ICON = {
  money: 'pay',
  day: 'today',
  team: 'team',
  alert: 'bell',
  agency: 'agency',
  safety: 'shield',
} as const satisfies Readonly<Record<InboxFamily, NavIconName>>;

export function clockOfInstant(at: string, timeZone?: string): string {
  return new Intl.DateTimeFormat('fr-FR', { timeZone, hour: '2-digit', minute: '2-digit' }).format(
    new Date(at),
  );
}
