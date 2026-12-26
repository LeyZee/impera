import type { PlatformTrackingLink, PlatformTrackingLinkDay } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { trackingLinkDayRows, trackingLinkRows } from '../tracking-links';

// Invented values (ADR 0010, CLAUDE.md § 8 bis): no real link, name, count nor amount.
const ACCOUNTS = new Map([['model_a', { platformAccountId: 'account_a', creatorId: 'creator_a' }]]);

const link = (id: string, model: string): PlatformTrackingLink => ({
  platformLinkId: id,
  platformModelId: model,
  name: `lien ${id}`,
  url: `https://reveal.example/${id}`,
  createdAt: '2026-10-01T08:00:00.000Z',
  clicks: 7,
  newSubscribers: 3,
  paidSubscribers: 1,
  revenueInclVat: 123,
  revenueNet: 74,
});

const day = (id: string, model: string, date: string): PlatformTrackingLinkDay => ({
  date,
  platformLinkId: id,
  platformModelId: model,
  clicks: 2,
  newSubscribers: 1,
  revenueInclVat: 45,
  revenueNet: null,
});

describe('tracking links (ADR 0177 § 6)', () => {
  it('keeps the links of a linked model with their totals, and leaves out a model with no creator account', () => {
    const rows = trackingLinkRows('reveal', [link('l1', 'model_a'), link('l2', 'model_unlinked')], ACCOUNTS);
    expect(rows).toEqual([
      {
        platform: 'reveal',
        platformAccountId: 'account_a',
        creatorId: 'creator_a',
        platformLinkId: 'l1',
        name: 'lien l1',
        url: 'https://reveal.example/l1',
        createdAt: new Date('2026-10-01T08:00:00.000Z'),
        clicks: 7,
        newSubscribers: 3,
        paidSubscribers: 1,
        revenueInclVat: 123,
        revenueNet: 74,
      },
    ]);
  });

  it('keeps a day only under a link of the same reading, in the creator of that link', () => {
    const links = trackingLinkRows('reveal', [link('l1', 'model_a')], ACCOUNTS);
    const rows = trackingLinkDayRows(
      'reveal',
      [
        day('l1', 'model_a', '2026-10-20'),
        day('l_gone', 'model_a', '2026-10-20'),
        day('l2', 'model_unlinked', '2026-10-20'),
      ],
      links,
    );
    expect(rows).toEqual([
      {
        platform: 'reveal',
        platformAccountId: 'account_a',
        creatorId: 'creator_a',
        platformLinkId: 'l1',
        day: '2026-10-20',
        clicks: 2,
        newSubscribers: 1,
        revenueInclVat: 45,
        revenueNet: null,
      },
    ]);
  });
});
