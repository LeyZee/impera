import {
  DomainError,
  type NotificationErrorCode,
  type NotificationPreferences,
  type PushMessage,
  type PushSubscriptionInput,
  type PushTestResult,
} from '@impera/contracts';

import { DEFAULT_TIMING, type DeliveryTiming } from '../domain/delivery-timing';
import { DEFAULT_DAILY_CAP, DEFAULT_QUIET_HOURS } from '../domain/policy';
import type {
  PreferencesStore,
  PushSender,
  ServerKeyStore,
  StoredSubscription,
  SubscriptionStore,
} from '../domain/ports';

export interface DevicesDeps {
  readonly keys: ServerKeyStore;
  readonly subscriptions: SubscriptionStore;
  readonly preferences: PreferencesStore;
  readonly sender: PushSender;
  readonly sleep: (ms: number) => Promise<void>;
}

class PushSubscriptionNotFound extends DomainError {
  constructor() {
    super(
      'push_subscription_not_found' satisfies NotificationErrorCode,
      'Aucun appareil n’a encore accepté les notifications sur ce compte',
    );
  }
}

const DEFAULT_PREFERENCES: NotificationPreferences = {
  quietHours: DEFAULT_QUIET_HOURS,
  dailyCap: DEFAULT_DAILY_CAP,
};

export async function publicKey(deps: DevicesDeps): Promise<string> {
  return (await deps.keys.current()).publicKey.toString('base64url');
}

export async function subscribe(
  deps: DevicesDeps,
  userId: string,
  input: PushSubscriptionInput,
): Promise<void> {
  const key = await deps.keys.current();
  await deps.subscriptions.save(userId, input, key.id);
}

export async function preferencesOf(deps: DevicesDeps, userId: string): Promise<NotificationPreferences> {
  return (await deps.preferences.get(userId)) ?? DEFAULT_PREFERENCES;
}

/** Waits before sending again to the devices whose push service was busy (429, 5xx, no connection). */
const RETRY_WAITS_MS = [1_000, 5_000] as const;

/**
 * Sends `message` to every device of the account made with the current key; a dead one is forgotten, and one whose push
 * service was busy is tried again shortly after. The rules of what may ring (quiet hours, cap) are the caller's: this
 * only delivers.
 */
export async function deliver(
  deps: DevicesDeps,
  userId: string,
  message: PushMessage,
  timing: DeliveryTiming = DEFAULT_TIMING,
): Promise<PushTestResult> {
  const key = await deps.keys.current();
  const devices = await deps.subscriptions.listFor(userId, key.id);
  let sent = 0;
  let waiting = devices;
  for (const wait of [0, ...RETRY_WAITS_MS]) {
    if (waiting.length === 0) break;
    if (wait > 0) await deps.sleep(wait);
    const busy: StoredSubscription[] = [];
    for (const device of waiting) {
      const outcome = await deps.sender.send(device, key, message, timing);
      if (outcome === 'sent') {
        sent += 1;
        await deps.subscriptions.touch(userId, device.id);
      } else if (outcome === 'gone') {
        await deps.subscriptions.drop(userId, device.id);
      } else if (outcome === 'retry') {
        busy.push(device);
      }
    }
    waiting = busy;
  }
  return { devices: devices.length, sent };
}

/** « Envoyer une notification de test » in Moi › Notifications: rings now, whatever the hour. */
export async function sendTest(deps: DevicesDeps, userId: string): Promise<PushTestResult> {
  const result = await deliver(deps, userId, {
    title: 'Notifications activées',
    body: 'C’est ici qu’Impera te préviendra.',
    url: '/moi',
    tag: 'test',
  });
  if (result.devices === 0) throw new PushSubscriptionNotFound();
  return result;
}
