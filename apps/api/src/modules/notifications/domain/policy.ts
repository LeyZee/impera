import type { NotificationReason, SaleRing } from '@impera/contracts';

/**
 * When a push notification may ring (ADR 0042 § 7, CR-01), pure. The rules live here, never in a setting nor in a
 * prompt:
 * - heures calmes, chosen by each account (22 h – 8 h by default): nothing rings; what was held waits for a single
 *   recap at their end. The start of one's own shift, the first reminder of its report (ADR 0077) and a creator's
 *   safety relay (ADR 0150 § 6) are the only exceptions (glossary, « Heures calmes »), and none counts in the cap;
 * - a sale rings as she chose (`SaleRing`): each one, the first of the day, or none; one that does not ring joins the
 *   day's banner without a sound, and so does a burst (more than 3 within 2 minutes). From the amount she entered, a
 *   sale rings on its own, unless she wants none;
 * - a pause she took silences everything but her appointments and what protects her;
 * - an alert of a creator's tab (ADR 0150) is never capped, and waits for the recap in the quiet hours;
 * - everything else (reminders, routine, streak, team) shares a daily cap, in the account's own day; past it, the
 *   notification stays in the app and does not ring.
 */

/** A span of the local day, in minutes after midnight; it crosses midnight when it ends before it starts. */
export interface QuietHours {
  readonly startMinute: number;
  readonly endMinute: number;
}

export const DEFAULT_QUIET_HOURS: QuietHours = { startMinute: 22 * 60, endMinute: 8 * 60 };

/** Notifications other than sales and one's own shift start and end, per account and per local day. */
export const DEFAULT_DAILY_CAP = 6;

/** More sales than this within 2 minutes (the caller's count) join the banner instead of ringing. */
const SALE_BURST_SIZE = 3;

const MINUTE_MS = 60_000;
const DAY_MINUTES = 24 * 60;

/** Quiet hours whose start equals their end hold nothing (the person turned them off). */
function quietHoursOff(quiet: QuietHours): boolean {
  return quiet.startMinute === quiet.endMinute;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const known = formatters.get(timeZone);
  if (known !== undefined) return known;
  const made = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  formatters.set(timeZone, made);
  return made;
}

/** The local day (`YYYY-MM-DD`) and minute of the day at `at` in `timeZone`. */
export function localClock(at: Date, timeZone: string): { readonly day: string; readonly minute: number } {
  const parts = formatterFor(timeZone).formatToParts(at);
  const get = (type: string): string => parts.find((part) => part.type === type)?.value ?? '';
  return {
    day: `${get('year')}-${get('month')}-${get('day')}`,
    minute: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

/** Whether a local minute of the day falls in the quiet hours (start included, end excluded). */
export function inQuietHours(minute: number, quiet: QuietHours): boolean {
  if (quietHoursOff(quiet)) return false;
  return quiet.startMinute < quiet.endMinute
    ? minute >= quiet.startMinute && minute < quiet.endMinute
    : minute >= quiet.startMinute || minute < quiet.endMinute;
}

/**
 * The first instant after `at` when the quiet hours are over, or null when `at` is not in them. Walked minute by
 * minute in the zone, so a change of time inside the quiet hours (the last Sunday of March or October) ends them at
 * the right wall-clock minute.
 */
export function quietHoursEnd(at: Date, timeZone: string, quiet: QuietHours): Date | null {
  if (!inQuietHours(localClock(at, timeZone).minute, quiet)) return null;
  let cursor = Math.floor(at.getTime() / MINUTE_MS) * MINUTE_MS;
  // Quiet hours last less than a day, plus an hour for a change of time.
  for (let step = 0; step <= DAY_MINUTES + 60; step += 1) {
    cursor += MINUTE_MS;
    if (!inQuietHours(localClock(new Date(cursor), timeZone).minute, quiet)) return new Date(cursor);
  }
  return null;
}

export interface NotificationContext {
  readonly kind: NotificationReason;
  readonly at: Date;
  readonly timeZone: string;
  readonly quiet: QuietHours;
  readonly dailyCap: number;
  /** Notifications of capped kinds already rung today, in the account's day. */
  readonly cappedRungToday: number;
  /** Sales already rung for this account within the 2 minutes before `at`. */
  readonly salesInBurstWindow: number;
  /** A sale already rang today, in the account's day. */
  readonly saleRungToday: boolean;
  /** Which of her sales ring. */
  readonly saleRing: SaleRing;
  /** This sale's part reaches the amount from which she wants to hear each one after the first. */
  readonly bigSale: boolean;
  /** She paused her notifications and the pause still runs, or she is away that day. */
  readonly paused: boolean;
  /** Its sort is one she turned off (ADR 0150 § 16 ter): kept, never rung, not even at the recap. */
  readonly turnedOff?: boolean;
}

export type NotificationDecision =
  /** It rings now. */
  | { readonly action: 'ring' }
  /** It waits for the recap at the end of the quiet hours. */
  | { readonly action: 'hold'; readonly until: Date }
  /** A sale that does not ring: the day's banner is updated without a sound. */
  | { readonly action: 'group' }
  /** Over the daily cap: it stays in the app, silent. */
  | { readonly action: 'silent' };

/**
 * What rings even in the quiet hours, outside the daily cap: one's own shift that starts, and the first reminder of the
 * report of one's own shift that just ended (ADR 0077 § 3). One set, read by both rules, so that they never part.
 */
const PASSES_QUIET_HOURS: ReadonlySet<NotificationReason> = new Set([
  'own_shift_start',
  'own_shift_end',
  // A human relay for safety of a creator (ADR 0150 § 6): « partent toujours », night and cap alike.
  'safety_alert',
  // Lyah stopped and nobody took the conversation (ADR 0195 § 1): a fan waits, night included.
  'agent_stopped',
  // A change among the owners (ADR 0096 § 2): the 72 hours of notice only help an owner who hears of it.
  'owner_change',
  // An urgent alert of the agency (27/11/2026): what the Telegram « Urgent » group used to ring, night included.
  'agency_urgent',
  // A change of where a member is paid (ADR 0165 § 5): heard before the next transfer, or it protects nobody.
  'payout_change',
  // Her own paid cam about to start (« Rappel avant la cam », 18/12/2026): a cam is often at night, like a shift.
  'own_cam_start',
  // « Ton matin » (ADR 0202, avenant): she chose its hour, so it rings then, whatever her quiet hours say.
  'creator_morning',
  // « Ton moment »: her hour too.
  'creator_moment',
  // Useless once the evening is over.
  'creator_tonight',
  'own_cam_change',
]);

/**
 * « Faire une pause » (Charles, 24/12/2026), and the days she told she is away: only her appointments ring, and what
 * protects her account or herself.
 */
const PASSES_A_PAUSE: ReadonlySet<NotificationReason> = new Set([
  'own_cam_start',
  'own_cam_change',
  'safety_alert',
  'owner_change',
  'payout_change',
]);

/**
 * The alerts of a creator's tab ring all day outside the cap, and wait for the recap at night (Charles, 19/11); the
 * agency's alerts the same (27/11), and what cannot wait for a creator's moment.
 */
const OUTSIDE_THE_CAP: ReadonlySet<NotificationReason> = new Set([
  'sale',
  'creator_alert',
  'agency_alert',
  'creator_now',
]);

/** What a creator is told at once: the reason only says how it rings, by the hour of what it is about. */
const TOLD_AT_ONCE: ReadonlySet<NotificationReason> = new Set([
  'creator_now',
  'creator_tonight',
  'own_cam_change',
  // How the same things were told before the amendment of 25/12/2026 (ADR 0042 § 7).
  'decision',
]);

/**
 * The reasons under which one thing counts as told already. An order paid last week, its cam moved to this evening,
 * changes reason: it must not ring « C'est payé » again.
 */
export const sameNews = (reason: NotificationReason): readonly NotificationReason[] =>
  TOLD_AT_ONCE.has(reason) ? [...TOLD_AT_ONCE] : [reason];

export function isCapped(kind: NotificationReason): boolean {
  return !OUTSIDE_THE_CAP.has(kind) && !PASSES_QUIET_HOURS.has(kind);
}

/** The decision for one notification, from facts the caller has read (counts, settings, time). */
export function decideNotification(context: NotificationContext): NotificationDecision {
  if (context.turnedOff === true) return { action: 'silent' };
  if (context.paused && !PASSES_A_PAUSE.has(context.kind)) return { action: 'silent' };
  if (context.kind === 'sale' && context.saleRing === 'none') return { action: 'silent' };
  if (!PASSES_QUIET_HOURS.has(context.kind)) {
    const until = quietHoursEnd(context.at, context.timeZone, context.quiet);
    if (until !== null) return { action: 'hold', until };
  }
  if (context.kind === 'sale') {
    if (context.bigSale) return { action: 'ring' };
    const joins =
      context.saleRing === 'first' ? context.saleRungToday : context.salesInBurstWindow >= SALE_BURST_SIZE;
    return joins ? { action: 'group' } : { action: 'ring' };
  }
  if (isCapped(context.kind) && context.cappedRungToday >= context.dailyCap) return { action: 'silent' };
  return { action: 'ring' };
}
