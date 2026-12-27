import type { NotificationOutcome, NotificationRequest, PushMessage } from '@impera/contracts';

import { timingOf } from '../domain/delivery-timing';
import { discreetly } from '../domain/discretion';
import { decideNotification, localClock } from '../domain/policy';
import type { ChoicesStore, DeliveryRegistry } from '../domain/ports';

import { deliver, preferencesOf, type DevicesDeps } from './devices';

export interface NotifyDeps extends DevicesDeps {
  readonly registry: DeliveryRegistry;
  readonly choices: ChoicesStore;
  /** A creator's account, on a day she told she is away: nothing is asked of her, as during a pause. */
  readonly away: (userId: string, at: Date) => Promise<boolean>;
}

const OUTCOMES = {
  ring: 'rang',
  hold: 'held',
  group: 'grouped',
  silent: 'silent',
} as const;

/**
 * A notification another module asks for an account (CR-01): recorded once with its decision and the words it is sent
 * with (a replayed job is a no-op), then sent when it rings or joins the day's banner. Sent after the decision is kept,
 * never before: at most once, even if the send fails.
 */
export async function notify(
  deps: NotifyDeps,
  request: NotificationRequest,
  at: Date,
): Promise<NotificationOutcome> {
  const preferences = await preferencesOf(deps, request.userId);
  const choices = await deps.choices.get(request.userId);
  const turnedOff =
    request.kind !== undefined && !(await deps.preferences.kinds(request.userId))[request.kind];
  const paused =
    (choices.pausedUntil !== null && choices.pausedUntil > at) || (await deps.away(request.userId, at));
  const clock = localClock(at, request.timeZone);
  const resolved = await deps.registry.record(request, at, clock.day, (facts) => {
    const decision = decideNotification({
      kind: request.reason,
      at,
      timeZone: request.timeZone,
      quiet: preferences.quietHours,
      dailyCap: preferences.dailyCap,
      turnedOff,
      saleRing: choices.sales,
      bigSale: request.bigSale === true,
      paused,
      ...facts,
    });
    const message =
      decision.action === 'group'
        ? { ...request.message, ...request.grouped, silent: true }
        : request.message;
    return { decision, message: choices.discreet ? discreetly(request, message) : message };
  });
  if (resolved === 'duplicate') return 'duplicate';
  const { decision, message } = resolved;
  if (decision.action === 'ring' || decision.action === 'group')
    await deliver(
      deps,
      request.userId,
      await badged(deps, request.userId, message),
      timingOf(request.reason),
    );
  return OUTCOMES[decision.action];
}

/** `message` with the number her icon takes; an account without one keeps its icon as it is. */
async function badged(deps: NotifyDeps, userId: string, message: PushMessage): Promise<PushMessage> {
  const unread = await deps.choices.unread(userId);
  return unread === null ? message : { ...message, badge: unread };
}

/** `notifications.recap`, at the end of an account's quiet hours: one notification for all it held, or nothing. */
export async function recap(deps: NotifyDeps, userId: string, at: Date): Promise<number> {
  const held = await deps.registry.takeHeld(userId, at);
  if (held === 0) return 0;
  const message: PushMessage = {
    title: 'Pendant tes heures calmes',
    body:
      held === 1
        ? 'Une notification t’attend dans Impera.'
        : `${String(held)} notifications t’attendent dans Impera.`,
    // Where they wait (trou 9 du 21/11): « Tes notifications », not a home page that lists none.
    url: '/notifications',
    tag: 'quiet-recap',
  };
  await deliver(deps, userId, await badged(deps, userId, message));
  return held;
}
