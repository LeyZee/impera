import { randomBytes } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { createPushSender } from '../push-sender';
import { generateVapidKeys } from '../web-push';

const device = {
  id: 'phone',
  endpoint: 'https://web.push.apple.com/device',
  p256dh: generateVapidKeys().publicKey.toString('base64url'),
  auth: randomBytes(16).toString('base64url'),
  serverKeyId: 'k',
};
const key = { id: 'k', ...generateVapidKeys() };
const message = { title: 'Ton rendez-vous commence bientôt', url: '/agenda/commandes' };
const timing = { ttlSeconds: 1800, urgency: 'high' } as const;

const senderOver = (fetchFn: typeof fetch) => createPushSender('https://impera.example', fetchFn);

describe('sending to a push service', () => {
  it('says how long the message is worth, and how urgent it is', async () => {
    let headers = new Headers();
    const sender = senderOver((_input, init) => {
      headers = new Headers(init?.headers);
      return Promise.resolve(new Response(null, { status: 201 }));
    });
    expect(await sender.send(device, key, message, timing)).toBe('sent');
    expect(headers.get('TTL')).toBe('1800');
    expect(headers.get('Urgency')).toBe('high');
  });

  it('tells no connection, worth another try, from no answer, which may have been taken', async () => {
    const down = senderOver(() => Promise.reject(new TypeError('fetch failed')));
    expect(await down.send(device, key, message, timing)).toBe('retry');
    const slow = senderOver(() => Promise.reject(new DOMException('too late', 'TimeoutError')));
    expect(await slow.send(device, key, message, timing)).toBe('unknown');
  });
});
