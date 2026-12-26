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

/** Invented answers of the bot routes, in the only form their documentation gives: a list under `data`. */
const ROUTES: Record<string, object> = {
  '/v1/me': { scopes: ['chatting:read'], models: [{ modelId: 'model', displayName: 'Prénom inventé' }] },
  '/v1/conversations': { data: [{ id: 'conv_invented_1' }], pageInfo: { hasNextPage: false } },
  '/v1/conversations/conv_invented_1/messages': {
    data: [{ id: 'm1', medias: [{ url: 'https://invented.test/signed' }], storyReply: { isExpired: true } }],
  },
  '/v1/conversations/conv_invented_1/ppv-history': {
    data: [{ messageId: 'm2', price: 1500, saleId: 'sale_invented_1', content: 'un mot inventé' }],
  },
  '/v1/conversations/conv_invented_2/ppv-history': { data: [] },
  '/v1/vault/medias': {
    data: [
      { id: 'media_invented_1', status: ['paid'], sentForFree: false },
      { id: 'media_invented_2', status: [], sentForFree: true },
    ],
  },
  '/v1/mass-dms': { data: [{ id: 'mass_invented', sentCount: 12, totalIncome: 4500 }] },
};

function reveal(status = 200, routes = ROUTES) {
  const urls: URL[] = [];
  const fetch: SalesFeedFetch = (raw, init) => {
    const url = new URL(raw);
    urls.push(url);
    expect(init.method).toBe('GET');
    const id = /conversations\/([^/]+)\/messages/u.exec(url.pathname)?.[1];
    // Two pages of conversations, the wanted ones on each.
    const second = url.searchParams.get('cursor') === 'page_2';
    const body =
      routes[url.pathname] ??
      (id === undefined
        ? {
            data: [
              second
                ? { id: 'conv_invented_2', memberId: 'fan_invented_2' }
                : { id: 'conv_invented_1', memberId: 'fan_invented_1' },
              { id: 'conv_other', memberId: 'fan_other' },
            ],
            pageInfo: { hasNextPage: !second, endCursor: second ? null : 'page_2' },
          }
        : { data: MESSAGES[id], pageInfo: { hasNextPage: false, endCursor: null } });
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
    expect(look).toMatchObject({
      calls: 4,
      failed: 0,
      ppv: { sales: 2, conversations: 1, tied: 1, tiedToMassDm: 0 },
      massDm: { sales: 1, conversations: 1, tied: 0, tiedToMassDm: 0 },
      messages: { read: 3, paidContent: 2, paid: 2, withSaleId: 1, withPurchaseDate: 1, withMassDm: 1 },
    });
    expect(urls.some((url) => url.pathname.includes('conv_other'))).toBe(false);
    expect(
      urls
        .findLast((url) => url.pathname.startsWith('/v1/export') && url.pathname.endsWith('/messages'))
        ?.searchParams.get('since'),
    ).toBe('2026-12-06T10:00:00.000Z');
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
    // The export's list, then the routes that need no fan: no fan is known, so none is opened.
    expect(urls.map((url) => url.pathname)).toEqual([
      '/v1/export/conversations',
      '/v1/me',
      '/v1/conversations',
      '/v1/mass-dms',
    ]);
    expect(look.bot.routes.at(-1)).toMatchObject({ failures: ['missing_access'], items: null });
  });

  it('says the fields of the bot routes and whether they name the sale, never a value', async () => {
    const { fetch, urls } = reveal();
    const { bot } = await lookAtRevealExportSales({
      key: 'cle-inventee',
      modelId: 'model',
      sales: SALES,
      fetch,
    });
    expect(bot.sales).toEqual({ looked: 2, named: 1 });
    expect(bot.boughtMedia).toBe(1);
    expect(bot.routes.map(({ what, calls, failures, items }) => [what, calls, failures, items])).toEqual([
      ['me', 1, [], null],
      ['conversations', 1, [], 1],
      ['messages', 1, [], 1],
      ['ppv_history', 2, [], 1],
      ['vault', 1, [], 2],
      ['mass_dms', 1, [], 1],
    ]);
    expect([...(bot.routes.at(-1)?.shape ?? [])]).toContainEqual(['data[].totalIncome', ['entier']]);
    // One vault only: the first buyer's.
    const vaults = urls.filter((url) => url.pathname === '/v1/vault/medias');
    expect(vaults.map((url) => url.searchParams.get('memberId'))).toEqual(['fan_invented_1']);
    const shown = bot.routes.flatMap(({ shape }) => [...shape].flat(2)).join(' ');
    expect(shown).not.toMatch(/invent|https|1500|4500/u);
  });

  it('keeps an answer of another form readable by its fields', async () => {
    const { fetch } = reveal(200, { ...ROUTES, '/v1/mass-dms': { massDms: [{ sentCount: 12 }] } });
    const look = await lookAtRevealExportSales({ key: 'k', modelId: 'model', sales: SALES, fetch });
    const massDms = look.bot.routes.at(-1);
    expect(massDms?.items).toBeNull();
    expect([...(massDms?.shape ?? [])]).toContainEqual(['massDms[].sentCount', ['entier']]);
  });
});
