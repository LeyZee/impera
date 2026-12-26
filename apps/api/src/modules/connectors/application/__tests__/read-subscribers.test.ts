import { CreatorIdSchema, newId, PlatformAccountIdSchema } from '@impera/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  createFakeCrm,
  FAKE_CRM_BASE_URL,
  FAKE_CRM_KEY,
  type FakeCrm,
} from '../../../../__tests__/fake-reveal/crm';
import type { PlatformSubscriber } from '../../domain/subscribers';
import { createRevealSubscribers } from '../../infra/reveal-crm/subscribers';
import { createReadSubscribersJob } from '../read-subscribers';

const MODEL = 'model_test_01';
const NOW = new Date('2026-11-20T12:00:00Z');

/** The hourly reading of who is subscribed, by the real adapter on FakeReveal (ADR 0214). Invented fans only. */
describe('reading her subscribers with the key', () => {
  let crm: FakeCrm;
  let kept: (readonly PlatformSubscriber[])[];
  let missed: number;
  const lines: string[] = [];

  const account = { id: newId(PlatformAccountIdSchema), creatorId: newId(CreatorIdSchema) };
  const logger = {
    info: (...args: unknown[]) => void lines.push(JSON.stringify(args)),
    warn: (...args: unknown[]) => void lines.push(JSON.stringify(args)),
  };
  const run = (accounts = [account]) =>
    createReadSubscribersJob({
      accounts: () => Promise.resolve(accounts),
      subscribersAt: () =>
        Promise.resolve(
          createRevealSubscribers({ key: FAKE_CRM_KEY, fetch: crm.fetch, baseUrl: FAKE_CRM_BASE_URL })(MODEL),
        ),
      store: {
        keep: (_account, subscribers) => Promise.resolve(void kept.push(subscribers)),
        missed: () => Promise.resolve(void (missed += 1)),
      },
      clock: { now: () => NOW },
    })(logger);
  const many = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      memberId: `fan_${String(index)}`,
      subscribedAt: '2026-11-19T10:00:00.000Z',
    }));

  beforeEach(() => {
    crm = createFakeCrm();
    kept = [];
    missed = 0;
    lines.length = 0;
  });
  afterEach(() => crm.app.close());

  it('keeps the whole list, page after page, and nobody whose subscription ended', async () => {
    crm.subscribers.set(MODEL, [
      ...many(230),
      { memberId: 'fan_parti', subscribedAt: '2026-10-01T10:00:00.000Z', expired: true },
    ]);
    await run();
    expect(kept).toHaveLength(1);
    expect(kept[0]).toHaveLength(230);
    expect(kept[0]?.[0]).toEqual({
      platformFanId: 'fan_0',
      subscribedAt: new Date('2026-11-19T10:00:00.000Z'),
    });
    expect(lines.join()).not.toContain('fan_0');
  });

  it.each(['silent', 'odd'] as const)('never keeps a list cut short (%s)', async (as) => {
    crm.subscribers.set(MODEL, many(230));
    crm.subscribers.breakAt(1, as);
    await run();
    expect(kept).toEqual([]);
    expect(missed).toBe(1);
  });

  it('leaves the platform alone for the other accounts once it asks to slow down', async () => {
    crm.rateLimit(5, 1);
    await run([account, account]);
    expect(missed).toBe(1);
    expect(kept).toEqual([]);
  });
});
