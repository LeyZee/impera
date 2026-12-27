import type { NotificationReason } from '@impera/contracts';

/** How a push service treats a message whose device is asleep or offline (RFC 8030 §§ 5.2 and 5.3), pure. */
export interface DeliveryTiming {
  /** Seconds it is kept for an offline device; past that it is dropped, and stays in « Tes notifications ». */
  readonly ttlSeconds: number;
  /** `high` wakes a phone that saves its battery; `normal` may wait for it to wake. */
  readonly urgency: 'normal' | 'high';
}

const MINUTE_S = 60;
const HOUR_S = 60 * MINUTE_S;

/** What a person reads whenever the phone comes back: a request, a recap, an answer. */
export const DEFAULT_TIMING: DeliveryTiming = { ttlSeconds: 24 * HOUR_S, urgency: 'normal' };

/** Of no use once the moment has passed: a phone turned on hours later must not ring « ta cam commence bientôt ». */
const ABOUT_TO_START: DeliveryTiming = { ttlSeconds: 30 * MINUTE_S, urgency: 'high' };
/** Heard as soon as possible, and still worth hearing the next day. */
const URGENT: DeliveryTiming = { ttlSeconds: 24 * HOUR_S, urgency: 'high' };

const BY_REASON: Partial<Record<NotificationReason, DeliveryTiming>> = {
  own_shift_start: ABOUT_TO_START,
  own_cam_start: ABOUT_TO_START,
  // A fan waits now: the conversation has moved on well before the next day.
  agent_stopped: { ttlSeconds: 2 * HOUR_S, urgency: 'high' },
  safety_alert: URGENT,
  owner_change: URGENT,
  agency_urgent: URGENT,
  payout_change: URGENT,
  // A sale rings for the evening it is made; the next day its amount is in her figures.
  sale: { ttlSeconds: 6 * HOUR_S, urgency: 'normal' },
  // Her morning, read in the morning: a phone turned on in the evening must not say « hier » so late.
  // This evening's, of no use the next day; a phone found after an hour still needs them.
  creator_tonight: { ttlSeconds: 4 * HOUR_S, urgency: 'high' },
  own_cam_change: { ttlSeconds: 4 * HOUR_S, urgency: 'high' },
  creator_now: URGENT,
  creator_morning: { ttlSeconds: 6 * HOUR_S, urgency: 'normal' },
};

export function timingOf(reason: NotificationReason): DeliveryTiming {
  return BY_REASON[reason] ?? DEFAULT_TIMING;
}
