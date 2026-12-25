import { PushMessageSchema } from '@impera/contracts';

import type { DeliveryOutcome, PushSender } from '../domain/ports';

import { outcomeOf, pushRequest } from './web-push';

/** A push service that does not answer within this may still have taken the message. */
const TIMEOUT_MS = 10_000;

/**
 * Sends over HTTP with `fetch`. `subject` is how a push service reaches whoever sends (RFC 8292): the dashboard's own
 * https address, no mailbox to configure.
 */
export function createPushSender(
  subject: string,
  fetchFn: typeof fetch = (input, init) => fetch(input, init),
): PushSender {
  return {
    async send(subscription, key, message, timing): Promise<DeliveryOutcome> {
      const request = pushRequest({
        target: {
          endpoint: subscription.endpoint,
          p256dh: Buffer.from(subscription.p256dh, 'base64url'),
          auth: Buffer.from(subscription.auth, 'base64url'),
        },
        payload: Buffer.from(JSON.stringify(PushMessageSchema.parse(message))),
        keys: { publicKey: key.publicKey, privateKey: key.privateKey },
        subject,
        now: new Date(),
        ttlSeconds: timing.ttlSeconds,
        urgency: timing.urgency,
      });
      try {
        const response = await fetchFn(request.url, {
          method: 'POST',
          headers: request.headers,
          body: request.body,
          redirect: 'error',
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        return outcomeOf(response.status).kind;
      } catch (error) {
        return error instanceof DOMException && error.name === 'TimeoutError' ? 'unknown' : 'retry';
      }
    },
  };
}
