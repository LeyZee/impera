import { describe, expect, it } from 'vitest';

import type { SalesFeedFetch } from '../client';
import { lookAtRevealExportSales, type SaleToFind } from '../export-sales';

const AT = new Date('2026-12-20T10:00:00.000Z');
const sale = (saleId: string, fanId: string, type: SaleToFind['type']): SaleToFind => ({
  saleId,
  fanId,
  type,
  occurredAt: AT,
});
const SALES = [
  sale('sale_invented_1', 'fan_invented_1', 'ppv'),
  sale('sale_invented_2', 'fan_invented_2', 'mass_dm'),
  sale('sale_invented_3', 'fan_invented_gone', 'ppv'),
];

const MESSAGES: Record<string, object[]> = {
  conv_invented_1: [
    { id: 'm1', content: 'un mot du fan', massDMId: null, bundle: null },
    {
      id: 'm2',
      massDMId: null,
      bundle: { isPaid: true, saleId: 'sale_invented_1', purchasedAt: AT.toISOString() },
    },
  ],
  conv_invented_2: [
    { id: 'm3', massDMId: 'mass_invented', bundle: { isPaid: true, saleId: null, purchasedAt: null } },
  ],
};

function reveal(status = 200) {
  const urls: URL[] = [];
  const fetch: SalesFeedFetch = (raw, init) => {
    const url = new URL(raw);
    urls.push(url);
    expect(init.method).toBe('GET');
    const id = /conversations\/([^/]+)\/messages/u.exec(url.pathname)?.[1];
    // Two pages of conversations, the wanted ones on each.
    const second = url.searchParams.get('cursor') === 'page_2';
    const body =
      id === undefined
        ? {
            data: [
              second
                ? { id: 'conv_invented_2', memberId: 'fan_invented_2' }
                : { id: 'conv_invented_1', memberId: 'fan_invented_1' },
              { id: 'conv_other', memberId: 'fan_other' },
            ],
            pageInfo: { hasNextPage: !second, endCursor: second ? null : 'page_2' },
          }
        : { data: MESSAGES[id], pageInfo: { hasNextPage: false, endCursor: null } };
    return Promise.resolve({
      status,
      headers: { get: () => null },
      text: () => Promise.resolve(JSON.stringify(body)),
    });
  };
  return { fetch, urls };
}

describe('the sales of the register found in Reveal’s export, in counts only', () => {
  it('opens the buyers’ conversations only and says which sales a message is tied to', async () => {
    const { fetch, urls } = reveal();
    const look = await lookAtRevealExportSales({
      key: 'cle-inventee',
      modelId: 'model',
      sales: SALES,
      fetch,
    });
    expect(look).toEqual({
      calls: 4,
      failed: 0,
      ppv: { sales: 2, conversations: 1, tied: 1, tiedToMassDm: 0 },
      massDm: { sales: 1, conversations: 1, tied: 0, tiedToMassDm: 0 },
      messages: { read: 3, paidContent: 2, paid: 2, withSaleId: 1, withPurchaseDate: 1, withMassDm: 1 },
    });
    expect(urls.some((url) => url.pathname.includes('conv_other'))).toBe(false);
    expect(urls.at(-1)?.searchParams.get('since')).toBe('2026-12-06T10:00:00.000Z');
    expect(JSON.stringify(look)).not.toMatch(/invent/u);
  });

  it('counts a refusal and stops there', async () => {
    const { fetch, urls } = reveal(403);
    const look = await lookAtRevealExportSales({
      key: 'cle-inventee',
      modelId: 'model',
      sales: SALES,
      fetch,
    });
    expect(look).toMatchObject({ calls: 1, failed: 1, messages: { read: 0 } });
    expect(urls).toHaveLength(1);
  });
});
