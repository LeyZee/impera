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

/**
 * Six families, one colour each (labelled, never colour alone): what a notification is about, for the eye. « Alertes »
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
};

export const FAMILY_WORDS: Readonly<Record<InboxFamily, string>> = {
  money: 'Argent',
  day: 'Ta journée',
  team: 'Équipe',
  alert: 'Alertes',
  agency: 'Agence',
  safety: 'Sécurité',
};

/** The order of the legend: the money first, the safety last but red. */
export const FAMILY_ORDER: readonly InboxFamily[] = ['money', 'day', 'team', 'alert', 'agency', 'safety'];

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
  readonly count: number;
  /** Where the line goes: the newest's page when they all open the same, else that page without its query. */
  readonly url: string;
  /** Any of them kept without ringing. */
  readonly quiet: boolean;
}

/**
 * A day's notifications, the same title said once with how many (audit UI du 21/12, A2: eleven « Lyah attend un
 * humain » in a row read as a bug), never a safety nor an urgent one. Lines keep the place of their newest, so the day still reads
 * newest first.
 */
export function linesOf(items: readonly NotificationInboxItem[]): readonly InboxLine[] {
  const byTitle = new Map<string, NotificationInboxItem[]>();
  const order: string[] = [];
  for (const item of items) {
    const key = standsAlone(item.reason) ? item.id : `${item.reason}\u0000${item.title}`;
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
    return [{ item: first, count: same.length, url, quiet: same.some((one) => one.quiet) }];
  });
}

/** How many of each family, in the legend's order, the empty ones left out. */
export function familyCounts(
  items: readonly NotificationInboxItem[],
): readonly { family: InboxFamily; count: number }[] {
  const counts = new Map<InboxFamily, number>();
  for (const item of items) {
    const family = FAMILY_OF[item.reason];
    counts.set(family, (counts.get(family) ?? 0) + 1);
  }
  return FAMILY_ORDER.flatMap((family) => {
    const count = counts.get(family) ?? 0;
    return count === 0 ? [] : [{ family, count }];
  });
}

/**
 * The answer first (the screen's one big thing): what waits for the reader, the ones that never rang, when there are;
 * otherwise how many this week. The other figure comes second, smaller.
 */
export function headline(items: readonly NotificationInboxItem[]): {
  readonly big: string;
  readonly small: string | null;
} {
  if (items.length === 0) return { big: 'Rien cette semaine', small: null };
  const total = `${String(items.length)} cette semaine`;
  const quiet = items.filter((item) => item.quiet).length;
  if (quiet > 0) {
    return {
      big: quiet === 1 ? '1 arrivée sans sonner' : `${String(quiet)} arrivées sans sonner`,
      small: `sur ${total}`,
    };
  }
  // Sent, not heard: the server knows it pushed them, not that a device rang. One refused here, or none subscribed,
  // and « ont sonné » would be false beside the card that says so (recette L05-236).
  return {
    big: total,
    small: items.length === 1 ? 'envoyée à tes appareils' : 'toutes envoyées à tes appareils',
  };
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
