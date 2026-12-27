import { describe, expect, it } from 'vitest';

import type { DeliveryTiming } from '../../domain/delivery-timing';
import type { DeliveryOutcome } from '../../domain/ports';
import { deliver, type DevicesDeps } from '../devices';

const device = (id: string) => ({
  id,
  endpoint: `https://web.push.apple.com/${id}`,
  p256dh: '',
  auth: '',
  serverKeyId: 'k',
});
const message = { title: 'Première vente du jour', url: '/chiffres' };

/** Each device answers its outcomes in turn. */
function setup(answers: Record<string, DeliveryOutcome[]>) {
  const waits: number[] = [];
  const sends: string[] = [];
  const timings: DeliveryTiming[] = [];
  const dropped: string[] = [];
  const deps: DevicesDeps = {
    keys: {
      current: () => Promise.resolve({ id: 'k', publicKey: Buffer.alloc(65), privateKey: Buffer.alloc(32) }),
    },
    subscriptions: {
      save: () => Promise.resolve(),
      remove: () => Promise.resolve(),
      listFor: () => Promise.resolve(Object.keys(answers).map(device)),
      drop: (_userId, id) => {
        dropped.push(id);
        return Promise.resolve();
      },
      touch: () => Promise.resolve(),
    },
    preferences: {
      get: () => Promise.resolve(null),
      put: () => Promise.resolve(),
      kinds: () => Promise.reject(new Error('unused')),
      putKinds: () => Promise.resolve(),
    },
    sender: {
      send: (subscription, _key, _message, timing) => {
        sends.push(subscription.id);
        timings.push(timing);
        return Promise.resolve(answers[subscription.id]?.shift() ?? 'refused');
      },
    },
    sleep: (ms) => {
      waits.push(ms);
      return Promise.resolve();
    },
  };
  return { deps, waits, sends, timings, dropped };
}

describe('delivering to the devices of an account', () => {
  it('sends again only to the device whose push service was busy', async () => {
    const { deps, sends, waits } = setup({ phone: ['retry', 'sent'], laptop: ['sent'] });
    expect(await deliver(deps, 'u', message)).toEqual({ devices: 2, sent: 2 });
    expect(sends).toEqual(['phone', 'laptop', 'phone']);
    expect(waits).toHaveLength(1);
  });

  it('gives up after a few tries, and says that nothing left', async () => {
    const { deps, sends } = setup({ phone: ['retry', 'retry', 'retry', 'sent'] });
    expect(await deliver(deps, 'u', message)).toEqual({ devices: 1, sent: 0 });
    expect(sends).toHaveLength(3);
  });

  it('never sends twice what may have been taken, refused or lost for good', async () => {
    const { deps, sends, waits, dropped } = setup({ slow: ['unknown'], wrong: ['refused'], old: ['gone'] });
    expect(await deliver(deps, 'u', message)).toEqual({ devices: 3, sent: 0 });
    expect(sends).toEqual(['slow', 'wrong', 'old']);
    expect(waits).toEqual([]);
    expect(dropped).toEqual(['old']);
  });

  it('passes the timing of the notification to the push service', async () => {
    const { deps, timings } = setup({ phone: ['sent'] });
    const timing: DeliveryTiming = { ttlSeconds: 60, urgency: 'high' };
    await deliver(deps, 'u', message, timing);
    expect(timings).toEqual([timing]);
  });
});
