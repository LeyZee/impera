import { describe, expect, it } from 'vitest';

import type { SalesFeedFetch } from '../client';
import { createKeyPace } from '../pace';

const URL = 'https://crm.invalid/v1/sales';

function world() {
  const clock = { at: Date.parse('2026-12-26T18:00:00.000Z') };
  const platform: { status: number; retryAfter: string | null; calls: number } = {
    status: 200,
    retryAfter: null,
    calls: 0,
  };
  const fetch: SalesFeedFetch = () => {
    platform.calls += 1;
    return Promise.resolve({
      status: platform.status,
      headers: { get: () => platform.retryAfter },
      text: () => Promise.resolve('{}'),
    });
  };
  const pace = createKeyPace(fetch, () => new Date(clock.at));
  const call = async (use: 'reply' | 'background', { key = 'k1', url = URL } = {}) => {
    const { status, headers } = await pace(use)(url, {
      headers: { 'x-api-key': key },
      redirect: 'error',
      signal: AbortSignal.timeout(1_000),
    });
    return { status, retryAfter: headers.get('Retry-After') };
  };
  const fill = async (): Promise<void> => {
    for (let index = 0; index < 200; index += 1) await call('background');
  };
  return { clock, platform, call, fill };
}

describe('the calls of a key, shared (ADR 0213 § 21)', () => {
  it('holds the background, not the answers to fans, once its part is taken', async () => {
    const { platform, call, fill } = world();
    await fill();
    expect(await call('background')).toEqual({ status: 429, retryAfter: '60' });
    expect(platform.calls).toBe(200);
    expect((await call('reply')).status).toBe(200);
    expect(platform.calls).toBe(201);
  });

  it('never lets « en train d’écrire » take the place of a message', async () => {
    const { call, fill } = world();
    await fill();
    expect((await call('reply', { url: 'https://crm.invalid/v1/conversations/c/typing' })).status).toBe(429);
  });

  it('gives the background its calls back a minute later, and counts each key apart', async () => {
    const { clock, call, fill } = world();
    await fill();
    expect((await call('background', { key: 'k2' })).status).toBe(200);
    clock.at += 60_000;
    expect((await call('background')).status).toBe(200);
  });

  it('keeps the background quiet as long as the platform asks', async () => {
    const { clock, platform, call } = world();
    Object.assign(platform, { status: 429, retryAfter: '30' });
    expect((await call('reply')).status).toBe(429);
    Object.assign(platform, { status: 200, retryAfter: null });
    expect(await call('background')).toEqual({ status: 429, retryAfter: '30' });
    expect((await call('reply')).status).toBe(200);
    clock.at += 30_000;
    expect((await call('background')).status).toBe(200);
  });
});
