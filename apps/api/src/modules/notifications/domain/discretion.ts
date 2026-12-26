import type { NotificationReason, NotificationRequest, PushMessage } from '@impera/contracts';

interface Words {
  readonly title: string;
  readonly body: string;
}

/** What a locked screen says of anything, once she asked for « Notifications discrètes ». */
const DISCREET: Words = { title: 'Du nouveau pour toi', body: 'À voir dans Impera' };

/** What protects her says what it is about, discretion or not: a neutral line would be read the next day. */
const ALWAYS_SAID: ReadonlySet<NotificationReason> = new Set([
  'safety_alert',
  'owner_change',
  'payout_change',
]);

/** `message` as a discreet phone shows it: same page, same banner, no amount and no word of the trade. */
export function discreetly(
  request: Pick<NotificationRequest, 'reason' | 'discreet'>,
  message: PushMessage,
): PushMessage {
  if (ALWAYS_SAID.has(request.reason)) return message;
  const words = request.discreet ?? DISCREET;
  return { ...message, ...words };
}
