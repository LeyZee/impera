import { z } from 'zod';

import { CUSTOM_DELAY_MINUTES_MAX } from './custom-prices';
import type { Currency } from './money';

/**
 * Push notifications (CR-01, ADR 0042 § 7): a device's subscription, an account's preferences, and the message the
 * service worker shows. A message never carries a fan's name nor anything he wrote (ADR 0020): a locked screen is
 * read by anyone near the phone.
 */

/**
 * The push services a subscription may point at. The server sends a request to the endpoint a browser gave: any other
 * host would let a crafted subscription make the server call an address of its choosing.
 */
export const PUSH_SERVICE_HOSTS = [
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
  '.push.apple.com',
  '.notify.windows.com',
] as const;

export function isPushServiceUrl(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '')
    return false;
  return PUSH_SERVICE_HOSTS.some((host) =>
    host.startsWith('.') ? url.hostname.endsWith(host) : url.hostname === host,
  );
}

/** Bytes a base64url text decodes to (no Buffer: the web reads this contract too). */
function decodedLength(value: string): number {
  return Math.floor((value.replace(/=+$/u, '').length * 3) / 4);
}

const base64url = (bytes: number) =>
  z
    .string()
    .regex(/^[A-Za-z0-9_-]+={0,2}$/u)
    .refine((value) => decodedLength(value) === bytes, `${String(bytes)} octets attendus`);

/** `PushSubscription.toJSON()` of the browser, as the page sends it. */
export const PushSubscriptionInputSchema = z.object({
  endpoint: z.string().max(2048).refine(isPushServiceUrl, 'Service de notification inconnu'),
  expirationTime: z.number().int().nonnegative().nullable().optional(),
  keys: z.object({
    /** The device's P-256 public key, uncompressed. */
    p256dh: base64url(65),
    /** The secret shared with the device. */
    auth: base64url(16),
  }),
});
export type PushSubscriptionInput = z.infer<typeof PushSubscriptionInputSchema>;

/** What the page needs before it asks the browser (iOS asks the person once): the server's public key. */
export const PushPublicKeySchema = z.object({ publicKey: base64url(65) });
export type PushPublicKey = z.infer<typeof PushPublicKeySchema>;

const DAY_MINUTES = 24 * 60;
const minuteOfDay = z
  .number()
  .int()
  .min(0)
  .max(DAY_MINUTES - 1);

/** An account's notification settings, in Moi › Notifications; start equal to end turns the quiet hours off. */
export const NotificationPreferencesSchema = z.object({
  quietHours: z.object({ startMinute: minuteOfDay, endMinute: minuteOfDay }),
  /** Rings a day for everything but sales and one's own shift start. */
  dailyCap: z.number().int().min(1).max(30),
});
export type NotificationPreferences = z.infer<typeof NotificationPreferencesSchema>;

export const PUSH_TITLE_MAX = 80;
export const PUSH_BODY_MAX = 180;

/** A path of the app, never another site: what the service worker opens on a touch. */
const AppPathSchema = z
  .string()
  .max(200)
  .refine(
    (path) => path.startsWith('/') && !path.startsWith('//') && !path.includes('\\'),
    'Chemin de l’application',
  );

/** The message the server encrypts and the service worker shows (public/sw.js reads the same fields). */
export const PushMessageSchema = z.object({
  title: z.string().min(1).max(PUSH_TITLE_MAX),
  body: z.string().max(PUSH_BODY_MAX).optional(),
  url: AppPathSchema,
  /** A newer message with the same tag replaces the older one on the screen (a grouped burst of sales). */
  tag: z.string().max(64).optional(),
  /** Shown without sound nor vibration: an alert « en sourdine » (ADR 0150 § 1). */
  silent: z.boolean().optional(),
  /** The number on the app's icon: what a creator has not read yet, her sales apart. Absent, the icon stays as it is. */
  badge: z.number().int().nonnegative().optional(),
});
export type PushMessage = z.infer<typeof PushMessageSchema>;

const amountFormat = (currency: Currency, digits: number): Intl.NumberFormat =>
  new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

/** « 33 € », « 4,20 € »: an amount as a notification says it, exact as on her screens, the cents only when there are some. */
export const shortAmount = (minor: number, currency: Currency): string =>
  amountFormat(currency, minor % 100 === 0 ? 0 : 2).format(minor / 100);

/** `DELETE /v1/notifications/subscriptions`: the device to forget, by its endpoint. */
export const PushUnsubscribeBodySchema = z.object({ endpoint: z.string().max(2048) });
export type PushUnsubscribeBody = z.infer<typeof PushUnsubscribeBodySchema>;

/** `POST /v1/notifications/test`: how many of the account's devices the push services accepted. */
export const PushTestResultSchema = z.object({
  devices: z.number().int().nonnegative(),
  sent: z.number().int().nonnegative(),
});
export type PushTestResult = z.infer<typeof PushTestResultSchema>;

/**
 * What a notification is about (CR-01): the reason that makes it unique for an account with its object, and sets the
 * rules. A sale and the start or the end of one's own shift are never capped; the start of one's own shift and the
 * first reminder of its report (`own_shift_end`, ADR 0077) ring even in the quiet hours, as does a creator's safety relay
 * (`safety_alert`, ADR 0150 § 6). EQ-12, CR-04 and CR-13 bring
 * their own. `agency_share` tells the owner of an alert on the agency's share (ADR 0054 §§ 2 and 5, PAY-04), under the
 * rules of every other: quiet hours and the daily cap.
 */
export const NOTIFICATION_REASONS = [
  'sale',
  'own_shift_start',
  'own_shift_end',
  'reminder',
  'routine',
  'streak',
  'team',
  'agency_share',
  /** An alert of a creator's tab, to a role it reaches (ADR 0150): outside the daily cap, held in the quiet hours. */
  'creator_alert',
  /**
   * A human relay for safety of her tab (ADR 0150 § 6, locked on « reçoit »): it rings even in the quiet hours and
   * outside the daily cap, which it does not consume.
   */
  'safety_alert',
  /**
   * Lyah stopped on a conversation (guard, no model, the day's cap) and nobody took it (ADR 0195 § 1): it rings even in
   * the quiet hours, outside the daily cap, because a fan waits.
   */
  'agent_stopped',
  /**
   * A change among the owners (ADR 0096 §§ 2 and 5): an owner added, a removal asked, cancelled or applied. It rings
   * even in the quiet hours and outside the daily cap: the notice only protects an owner who hears of it.
   */
  'owner_change',
  /**
   * A question put to a creator on her « À décider » card (ADR 0164 § 9), or something the agency asked of her (a
   * request for content, a script, a proposition for her agenda, her week validated; trou 9 du 21/11): once per thing
   * asked, held in the quiet hours, within the daily cap like a reminder.
   */
  'decision',
  /**
   * An alert of the agency to its owners (decision « Telegram pour les canaux seulement », 27/11/2026): a service down,
   * a backup or an invoice late, a security act… Held in the quiet hours, outside the daily cap.
   */
  'agency_alert',
  /** The same, urgent (a provider refusing calls, an invoice overdue, a security act): it rings even at night. */
  'agency_urgent',
  /**
   * A member's « Où te verser » changed (ADR 0165 § 5), to his own devices: it rings even in the quiet hours and outside
   * the daily cap, so that a change he did not make is heard before a transfer.
   */
  'payout_change',
  /**
   * Her own paid cam about to start, as far ahead as her « Rappel avant la cam » says (Charles, 18/12/2026): it rings
   * even in the quiet hours and outside the daily cap, like the start of one's own shift; a cam is often at night.
   */
  'own_cam_start',
  /**
   * « Ton matin » (ADR 0202, avenant): yesterday, told to a creator at the hour she chose; so it rings at that hour even
   * within her quiet hours, outside the daily cap, once a morning.
   */
  'creator_morning',
  /**
   * « Ton moment »: all that waits on a creator and can wait, in one notification at the hour she chose. It rings at
   * that hour even within her quiet hours, outside the daily cap, and only when something came since the last one.
   */
  'creator_moment',
  /**
   * « Tout de suite »: what cannot wait for that moment (an order he paid, an answer or a content wanted before it).
   * Outside the daily cap, held in the quiet hours.
   */
  'creator_now',
  /** The same for this evening: it rings even in the quiet hours; after them it would be of no use. */
  'creator_tonight',
  /** Her appointment of this evening cancelled or moved: like its start, it passes the quiet hours and a pause. */
  'own_cam_change',
] as const;
export const NotificationReasonSchema = z.enum(NOTIFICATION_REASONS);
export type NotificationReason = z.infer<typeof NotificationReasonSchema>;

/**
 * The sorts of notification a creator chooses herself in Moi › Notifications (ADR 0150 § 16 ter): an agency request
 * (a task of her agenda coming, a request for content, a script asked, a proposition for her agenda), the week to
 * validate (her week validated by the owner, for her to accept), her earnings (her part of a sale), her lives. Each one is on until she
 * turns it off; the agency neither reads nor changes these choices, and they touch no alert of the team.
 */
export const NOTIFICATION_KINDS = ['agency_request', 'week_to_validate', 'earnings', 'lives'] as const;
export const NotificationKindSchema = z.enum(NOTIFICATION_KINDS);
export type NotificationKind = z.infer<typeof NotificationKindSchema>;

/** `GET` and `PUT /v1/notifications/kinds`: every sort, on or off. */
export const NotificationKindsSchema = z.strictObject({
  agency_request: z.boolean(),
  week_to_validate: z.boolean(),
  earnings: z.boolean(),
  lives: z.boolean(),
});
export type NotificationKinds = z.infer<typeof NotificationKindsSchema>;

export const DEFAULT_NOTIFICATION_KINDS: NotificationKinds = {
  agency_request: true,
  week_to_validate: true,
  earnings: true,
  lives: true,
};

/**
 * A notification asked by another module: once only for an account, its reason and its object (`objectKey`: a sale's
 * id, a shift's id and day…), even replayed. `timeZone` is the account's own, for its quiet hours and its day.
 */
export const NotificationRequestSchema = z.object({
  userId: z.string().min(1),
  reason: NotificationReasonSchema,
  objectKey: z.string().min(1).max(200),
  timeZone: z.string().min(1),
  message: PushMessageSchema,
  /** The sort she may turn off (ADR 0150 § 16 ter); turned off, it is kept silent, never rung. */
  kind: NotificationKindSchema.optional(),
  /** A sale she wants to hear after the first of the day: her part reaches the amount she chose. */
  bigSale: z.boolean().optional(),
  /** What the day's silent banner says when this sale joins it instead of ringing. */
  grouped: z.object({ title: PushMessageSchema.shape.title, body: PushMessageSchema.shape.body }).optional(),
  /** What a locked screen says instead when she asked for « Notifications discrètes »; a neutral line without it. */
  discreet: z.object({ title: PushMessageSchema.shape.title, body: PushMessageSchema.shape.body }).optional(),
});
export type NotificationRequest = z.infer<typeof NotificationRequestSchema>;

/** What became of it: rung now, held for the recap, grouped with a burst of sales, silent past the cap, or already done. */
export type NotificationOutcome = 'rang' | 'held' | 'grouped' | 'silent' | 'duplicate';

/** How many days « Tes notifications » goes back: the recap of a night, a weekend away, never an archive. */
export const NOTIFICATION_INBOX_DAYS = 7;
/** At most this many lines, newest first. */
export const NOTIFICATION_INBOX_MAX = 60;

/**
 * One line of « Tes notifications » (trou 9 du 21/11): every notification asked for the account, rung or not. `quiet`
 * is true for the ones that never rang on their own (held for the quiet hours then recapped, or kept past the daily
 * cap): the recap says « t’attendent dans Impera », this is where they wait. The words sent, as on the lock screen: never
 * a fan's name nor what he wrote (ADR 0020).
 */
export const NotificationInboxItemSchema = z.object({
  id: z.uuid(),
  reason: NotificationReasonSchema,
  title: z.string().min(1).max(PUSH_TITLE_MAX),
  /** Null for the ones kept before their text was. */
  body: z.string().max(PUSH_BODY_MAX).nullable(),
  url: AppPathSchema,
  quiet: z.boolean(),
  /** A sale that joined the day's banner without ringing: its words are the day's total. */
  grouped: z.boolean(),
  at: z.iso.datetime({ offset: true }),
});
export type NotificationInboxItem = z.infer<typeof NotificationInboxItemSchema>;

/** `GET /v1/notifications/inbox`: the account's own, the last {@link NOTIFICATION_INBOX_DAYS} days. */
export const NotificationInboxSchema = z.object({
  items: z.array(NotificationInboxItemSchema).max(NOTIFICATION_INBOX_MAX),
});
export type NotificationInbox = z.infer<typeof NotificationInboxSchema>;

/** Which of her sales ring: each one, the first of the day (the others update one silent banner), or none. */
export const SALE_RINGS = ['all', 'first', 'none'] as const;
export const SaleRingSchema = z.enum(SALE_RINGS);
export type SaleRing = z.infer<typeof SaleRingSchema>;

/** The highest « grosse vente » she may enter, in euro cents: a slip guard. */
export const BIG_SALE_MAX_MINOR = 1_000_000;

/** `PUT /v1/notifications/choices` (creator): what rings of her sales, and what a locked screen says. */
export const NotificationChoicesSchema = z.strictObject({
  sales: SaleRingSchema,
  /** Her part from which a sale rings after the first of the day, in euro cents; null, none does. Hers to enter. */
  bigSaleMinor: z.number().int().min(1).max(BIG_SALE_MAX_MINOR).nullable(),
  /** « Notifications discrètes »: neither an amount nor a word of the trade on a locked screen. */
  discreet: z.boolean(),
  /** How long before her paid cam her phone rings; null, as her « Commandes » settings say. */
  camReminderMinutes: z.number().int().min(1).max(CUSTOM_DELAY_MINUTES_MAX).nullable(),
});
export type NotificationChoices = z.infer<typeof NotificationChoicesSchema>;

export const DEFAULT_NOTIFICATION_CHOICES: NotificationChoices = {
  sales: 'first',
  bigSaleMinor: null,
  discreet: false,
  camReminderMinutes: null,
};

/** `GET /v1/notifications/choices`: with the end of her pause, null when none runs. */
export const NotificationChoicesReadSchema = z.strictObject({
  ...NotificationChoicesSchema.shape,
  pausedUntil: z.iso.datetime().nullable(),
});
export type NotificationChoicesRead = z.infer<typeof NotificationChoicesReadSchema>;

/** The longest pause: a longer silence is an absence, said to the agency. */
export const NOTIFICATION_PAUSE_MAX_HOURS = 48;

/** `PUT /v1/notifications/pause` (creator): until then only her appointments and her safety ring; null, « Reprendre ». */
export const NotificationPauseBodySchema = z.strictObject({ until: z.iso.datetime().nullable() });
export type NotificationPauseBody = z.infer<typeof NotificationPauseBodySchema>;

export const NOTIFICATION_ERROR_CODES = [
  /** « Tester » with no device subscribed on this account. */
  'push_subscription_not_found',
  /** A pause already over, or longer than {@link NOTIFICATION_PAUSE_MAX_HOURS}. */
  'notification_pause_unprocessable',
] as const;
export type NotificationErrorCode = (typeof NOTIFICATION_ERROR_CODES)[number];
