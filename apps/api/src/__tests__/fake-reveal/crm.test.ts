import { createServer } from 'node:http';

import { afterEach, describe, expect, it } from 'vitest';

import { revealSalesFeed } from '../../modules/connectors';

import {
  createFakeCrm,
  FAKE_CRM_BASE_URL,
  FAKE_CRM_KEY,
  IMPORT_MODELS,
  revealSignature,
  standardSignature,
  type FakeCrm,
} from './crm';
import { TRACKING_LINKS, trackingDay } from './crm-tracking';

const opened: FakeCrm[] = [];

const revealSalesFeedFactory = () => revealSalesFeed(fetch, FAKE_CRM_BASE_URL);

function setup(key = FAKE_CRM_KEY) {
  const crm = createFakeCrm();
  opened.push(crm);
  return { crm, feed: revealSalesFeed(crm.fetch, FAKE_CRM_BASE_URL).create(key) };
}

afterEach(async () => {
  await Promise.all(opened.splice(0).map((crm) => crm.app.close()));
});

/** Reveal's CRM adapter against FakeReveal's CRM API (ADR 0050 § 9). */
describe('Reveal sales feed adapter', () => {
  it('reads the register by cursor in its own order, a late sale after newer ones, with its amounts in cents', async () => {
    const { crm, feed } = setup();
    crm.sell({ id: 'sale_a', createdAt: '2026-10-20T18:00:00.000Z' });
    crm.sell({
      id: 'sale_b',
      createdAt: '2026-10-20T18:05:00.000Z',
      type: 'tip',
      chatterId: null,
      fan: null,
    });

    const first = await feed.readSales(null);
    if (!first.ok) throw new Error('read failed');
    expect(first.value.sales.map((sale) => sale.platformSaleId)).toEqual(['sale_a', 'sale_b']);
    expect(first.value.sales[0]).toMatchObject({
      event: 'sale',
      type: 'ppv',
      status: 'paid',
      platformModelId: 'model_test_01',
      platformChatterId: 'chatter_test_01',
      platformFanId: 'member_test_01',
      currency: 'EUR',
      amounts: { grossInclVat: 1200, grossExclVat: 1000, net: 800, agency: 300, creator: 500 },
    });
    expect(first.value.sales[1]).toMatchObject({ type: 'tip', platformChatterId: null, platformFanId: null });
    expect(first.value.hasMore).toBe(false);

    // Confirmed late (3-D Secure): dated before the others, registered after them; the cursor still reaches it.
    crm.sell({ id: 'sale_late', createdAt: '2026-10-20T17:00:00.000Z' });
    const next = await feed.readSales(first.value.endPosition);
    if (!next.ok) throw new Error('read failed');
    expect(next.value.sales.map((sale) => sale.platformSaleId)).toEqual(['sale_late']);
    expect(next.value.sales[0]?.occurredAt).toBe('2026-10-20T17:00:00.000Z');

    const empty = await feed.readSales(next.value.endPosition);
    expect(empty.ok && empty.value).toMatchObject({ sales: [], endPosition: next.value.endPosition });
  });

  it('never carries the fan pseudo past the adapter', async () => {
    const { crm, feed } = setup();
    crm.sell({ id: 'sale_a' });
    const read = await feed.readSales(null);
    expect(JSON.stringify(read)).not.toContain('fan_test_01');
  });

  it('reads a refund as its own line carrying the sale amounts', async () => {
    const { crm, feed } = setup();
    crm.sell({ id: 'sale_a' });
    crm.refund('sale_a', '2026-10-22T09:00:00.000Z');
    const read = await feed.readSales(null);
    if (!read.ok) throw new Error('read failed');
    expect(read.value.sales.map((sale) => [sale.platformSaleId, sale.event, sale.status])).toEqual([
      // Reveal gives each line the sale's status at the time of reading: the sale itself reads `refunded` once refunded.
      ['sale_a', 'sale', 'refunded'],
      ['sale_a', 'refund', 'refunded'],
    ]);
    expect(read.value.sales[1]?.amounts.net).toBe(800);
    expect(read.value.sales[1]?.occurredAt).toBe('2026-10-22T09:00:00.000Z');
  });

  it('reads an unknown type or status as other and keeps it; skips an unknown event; all three reported', async () => {
    const { crm, feed } = setup();
    crm.sell({ id: 'sale_a', type: 'live_ticket', status: 'disputed' });
    crm.appendRaw('sale_disputed', rawSale('sale_b'), '2026-10-20T18:00:00.000Z');
    const read = await feed.readSales(null);
    if (!read.ok) throw new Error('read failed');
    expect(read.value.sales).toHaveLength(1);
    expect(read.value.sales[0]).toMatchObject({
      type: 'other',
      rawType: 'live_ticket',
      status: 'other',
      rawStatus: 'disputed',
    });
    expect(read.value.unknown).toEqual([
      { field: 'type', value: 'live_ticket' },
      { field: 'status', value: 'disputed' },
      { field: 'event', value: 'sale_disputed' },
    ]);
    // The skipped line still moves the cursor: it is never read again.
    expect(read.value.endPosition).toBe('1002');
  });

  it('refuses a page whose net is not agency + model, and one whose shape changed, without a value in the detail', async () => {
    const { crm, feed } = setup();
    crm.sell({ id: 'sale_a', netAmount: 801 });
    const broken = await feed.readSales(null);
    expect(broken).toEqual({
      ok: false,
      failure: { kind: 'unexpected_answer', detail: '/v1/sales: netAmount ≠ agency + model' },
    });

    const swapped = setup();
    swapped.crm.sell({ id: 'sale_a', amountTtc: 1000, amountHt: 1200 });
    expect(await swapped.feed.readSales(null)).toEqual({
      ok: false,
      failure: { kind: 'unexpected_answer', detail: '/v1/sales: net ≤ amountHt ≤ amountTtc broken' },
    });

    const second = setup();
    second.crm.sell({ id: 'sale_a' });
    second.crm.breakShape(1);
    const reshaped = await second.feed.readSales(null);
    expect(reshaped).toEqual({
      ok: false,
      failure: { kind: 'unexpected_answer', detail: '/v1/sales: pageInfo' },
    });
  });

  it('honours Retry-After on a 429, stops on a 401 or a 403', async () => {
    const limited = setup();
    limited.crm.rateLimit(1, 42);
    expect(await limited.feed.readSales(null)).toEqual({
      ok: false,
      failure: { kind: 'rate_limited', retryAfterMs: 42_000 },
    });

    const revoked = setup();
    revoked.crm.revoke();
    expect(await revoked.feed.readSales(null)).toEqual({
      ok: false,
      failure: { kind: 'refused', errorKind: 'unauthorized' },
    });

    const withheld = setup();
    withheld.crm.withhold('sales');
    expect(await withheld.feed.readSales(null)).toEqual({
      ok: false,
      failure: { kind: 'refused', errorKind: 'missing_access' },
    });
  });

  it('verifies a key on both accesses before it is trusted', async () => {
    expect(await setup().feed.verify()).toEqual({ ok: true, value: ['sales', 'stats', 'team'] });
    expect(await setup('rvl_fake_key_revoked').feed.verify()).toEqual({
      ok: false,
      failure: { kind: 'refused', errorKind: 'unauthorized' },
    });
    const statsOnly = setup();
    statsOnly.crm.withhold('sales');
    expect(await statsOnly.feed.verify()).toEqual({
      ok: false,
      failure: { kind: 'refused', errorKind: 'missing_access' },
    });
    expect(statsOnly.crm.calls.map((call) => `${call.path} ${String(call.status)}`)).toEqual([
      '/v1/models 200',
      '/v1/sales 403',
    ]);
  });

  it('never follows a redirect: the key goes nowhere but to the address called', async () => {
    const asked: string[] = [];
    const server = createServer((request, response) => {
      asked.push(request.url ?? '');
      response.writeHead(302, { location: '/elsewhere' }).end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('no port');
    const feed = revealSalesFeed(fetch, `http://127.0.0.1:${String(address.port)}`).create(FAKE_CRM_KEY);

    expect(await feed.readSales(null)).toEqual({ ok: false, failure: { kind: 'unreachable' } });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('/v1/sales');
    await new Promise((resolve) => server.close(resolve));
  });

  it('waits an hour at most, however long the refusal says', async () => {
    const { crm, feed } = setup();
    crm.rateLimit(1, 86_400);
    expect(await feed.readSales(null)).toEqual({
      ok: false,
      failure: { kind: 'rate_limited', retryAfterMs: 3_600_000 },
    });
  });

  it('registers a webhook, gets its secret once, removes it; a webhook Reveal no longer knows counts as removed', async () => {
    const { crm, feed } = setup();
    const created = await feed.createWebhook('https://impera.example.test/v1/webhooks/sales-feeds/reveal');
    if (!created.ok) throw new Error('webhook refused');
    expect(crm.webhooks.get(created.value.platformWebhookId)?.secret).toBe(created.value.secret);
    expect(await feed.deleteWebhook(created.value.platformWebhookId)).toEqual({ ok: true, value: null });
    expect(crm.webhooks.size).toBe(0);
    expect(await feed.deleteWebhook(created.value.platformWebhookId)).toEqual({ ok: true, value: null });

    crm.withhold('webhooks');
    const refused = await feed.createWebhook('https://impera.example.test/v1/webhooks/sales-feeds/reveal');
    expect(refused).toMatchObject({ ok: false, failure: { kind: 'refused', errorKind: 'missing_access' } });
  });

  it('names the model of a key limited to one, which Reveal asks for; with several, nothing is registered', async () => {
    const url = 'https://impera.example.test/v1/webhooks/sales-feeds/reveal';
    const { crm, feed } = setup();
    crm.limitTo(['model_test_01']);
    const created = await feed.createWebhook(url);
    if (!created.ok) throw new Error('webhook refused');
    expect(crm.webhooks.get(created.value.platformWebhookId)?.modelId).toBe('model_test_01');

    const several = setup();
    several.crm.limitTo(['model_test_01', 'model_test_02']);
    expect(await several.feed.createWebhook(url)).toMatchObject({
      ok: false,
      failure: { kind: 'unexpected_answer' },
    });
    expect(several.crm.webhooks.size).toBe(0);
  });

  it('reads a delivery only when signed with the secret, within five minutes, over its raw bytes', async () => {
    const { crm, feed } = setup();
    const created = await feed.createWebhook('https://impera.example.test/v1/webhooks/sales-feeds/reveal');
    if (!created.ok) throw new Error('webhook refused');
    const { secret } = created.value;
    const position = crm.sell({ id: 'sale_a' });
    const now = new Date();
    const read = (body: string, headers: Record<string, string>, at = now) =>
      revealSalesFeedFactory().readDelivery({ rawBody: Buffer.from(body), headers, secret, now: at });

    const signed = crm.delivery(position);
    expect(read(signed.body, signed.headers)).toEqual({
      ok: true,
      deliveryId: `delivery_${position}`,
      event: 'sale_created',
      position,
    });
    expect(read(signed.body, signed.headers, new Date(now.getTime() + 6 * 60_000))).toEqual({
      ok: false,
      reason: 'stale',
    });
    expect(read(`${signed.body} `, signed.headers)).toEqual({ ok: false, reason: 'bad_signature' });
    expect(read(signed.body, {})).toEqual({ ok: false, reason: 'unsigned' });
    const forged = crm.delivery(position, { secret: `whsec_${Buffer.from('other').toString('base64')}` });
    expect(read(forged.body, forged.headers)).toEqual({ ok: false, reason: 'bad_signature' });
    // The id is signed too: the same delivery under another one is refused.
    expect(read(signed.body, { ...signed.headers, 'webhook-id': 'delivery_other' })).toEqual({
      ok: false,
      reason: 'bad_signature',
    });
    // Signed, but not a delivery: nothing of it is read.
    const t = Math.floor(now.getTime() / 1000);
    const odd = '{"hello":"world"}';
    expect(read(odd, standardSignature(secret, 'odd', t, odd))).toEqual({ ok: false, reason: 'malformed' });
    // A second signature, as during a rotation of Reveal's secret, is accepted when one of them holds.
    const both = `v1,${Buffer.from('old').toString('base64')} ${signed.headers['webhook-signature'] ?? ''}`;
    expect(read(signed.body, { ...signed.headers, 'webhook-signature': both })).toMatchObject({ ok: true });
    // A secret with nothing behind its prefix would make a key anyone knows.
    expect(
      revealSalesFeedFactory().readDelivery({
        rawBody: Buffer.from(odd),
        headers: standardSignature('whsec_', 'odd', t, odd),
        secret: 'whsec_',
        now,
      }),
    ).toEqual({ ok: false, reason: 'unsigned' });
  });

  it('still reads a delivery signed as the first documentation said', () => {
    const { crm } = setup();
    const position = crm.sell({ id: 'sale_first' });
    const secret = 'whsec_first';
    const { body } = crm.delivery(position, { secret });
    const now = new Date();
    const t = Math.floor(now.getTime() / 1000);
    const read = (signature: string) =>
      revealSalesFeedFactory().readDelivery({
        rawBody: Buffer.from(body),
        headers: { 'x-reveal-signature': signature },
        secret,
        now,
      });
    expect(read(revealSignature(secret, t, body))).toMatchObject({ ok: true, position });
    expect(read(revealSignature('whsec_other', t, body))).toEqual({ ok: false, reason: 'bad_signature' });
    expect(read('v1=abc')).toEqual({ ok: false, reason: 'unsigned' });
  });

  it('reads each model status in the contract’s words, an unknown one as other, and keeps only an https photo', async () => {
    const { crm, feed } = setup();
    crm.setModels(IMPORT_MODELS);
    const models = await feed.listModels();
    expect(
      models.ok && models.value.map((model) => [model.platformModelId, model.status, model.avatarUrl]),
    ).toEqual([
      ['model_imp_valid', 'validated', 'https://cdn.example.test/avatars/valide.jpg'],
      ['model_imp_pending', 'pending', null],
      ['model_imp_changes', 'onboarding_changes_requested', null],
      ['model_imp_refused', 'refused', null],
      ['model_imp_banned', 'banned', null],
      ['model_imp_unknown', 'other', null],
      ['model_imp_inactive', 'validated', null],
      ['model_imp_noname', 'validated', null],
      ['model_imp_handle', 'validated', null],
      ['model_imp_double', 'validated', null],
    ]);
    // Reveal's own word stays beside it, for the signal of an unknown status (CRM-07 a2).
    expect(models.ok && models.value.find((model) => model.status === 'other')?.rawStatus).toBe(
      'suspendedForReview',
    );
  });

  it('lists models, team and statistics in the contract shape', async () => {
    const { feed } = setup();
    const models = await feed.listModels();
    expect(models.ok && models.value[0]).toEqual({
      platformModelId: 'model_test_01',
      handle: 'creatrice_test',
      displayName: 'Créatrice test',
      isActive: true,
      status: 'validated',
      rawStatus: 'validated',
      avatarUrl: null,
    });
    const chatters = await feed.listChatters();
    expect(
      chatters.ok && chatters.value.map((chatter) => [chatter.platformChatterId, chatter.isBot]),
    ).toEqual([
      ['chatter_test_01', false],
      ['bot_test_01', true],
      ['manager_test_01', false],
      ['presta_test_01', false],
      ['ancien_test_01', false],
    ]);
    const daily = await feed.dailyStats({ from: '2026-10-20', to: '2026-10-20' });
    expect(daily.ok && daily.value[0]).toMatchObject({
      date: '2026-10-20',
      revenueInclVat: 1200,
      agency: 300,
      creator: 500,
      messagesSent: null,
    });
    const perChatter = await feed.chatterDailyStats({ from: '2026-10-20', to: '2026-10-20' });
    expect(perChatter.ok && perChatter.value.map((row) => row.platformChatterId)).toEqual([
      'chatter_test_01',
      null,
    ]);
  });

  it('reads the days by chatter as it reads the rest: a 429 waits, a changed shape is refused (ADR 0092 § 1)', async () => {
    const range = { from: '2026-10-20', to: '2026-10-20' };
    const limited = setup();
    limited.crm.rateLimit(1, 42);
    expect(await limited.feed.chatterDailyStats(range)).toEqual({
      ok: false,
      failure: { kind: 'rate_limited', retryAfterMs: 42_000 },
    });

    const reshaped = setup();
    reshaped.crm.breakChatterStatsShape(1);
    const broken = await reshaped.feed.chatterDailyStats(range);
    expect(broken.ok).toBe(false);
    expect(!broken.ok && broken.failure.kind).toBe('unexpected_answer');
    expect((await reshaped.feed.chatterDailyStats(range)).ok).toBe(true);
  });
});

describe('Reveal sales feed adapter, tracking links (ADR 0177 § 6)', () => {
  it('reads the links with their totals in cents, and the days with activity of a range in their own shape', async () => {
    const { feed } = setup();
    const links = await feed.trackingLinks();
    if (!links.ok) throw new Error('read failed');
    expect(links.value.map((link) => [link.platformLinkId, link.platformModelId])).toEqual(
      TRACKING_LINKS.map((link) => [link.trackingLinkId, link.modelId]),
    );
    for (const link of links.value) {
      expect(link.url).toMatch(/^https:\/\/reveal\.me\//u);
      expect(link.paidSubscribers).toBeLessThanOrEqual(link.newSubscribers);
      expect(Date.parse(link.createdAt)).not.toBeNaN();
    }

    const range = { from: '2026-10-20', to: '2026-10-21' };
    const days = await feed.trackingLinkDays(range);
    if (!days.ok) throw new Error('read failed');
    const expected = TRACKING_LINKS.flatMap((link) =>
      ['2026-10-20', '2026-10-21']
        .filter((date) => date >= link.createdAt.slice(0, 10))
        .map((date) => trackingDay(link, date))
        .filter((day) => day.clicks > 0 || day.newSubscribers > 0 || day.revenueTtc > 0)
        .map((day) => ({
          date: day.date,
          platformLinkId: link.trackingLinkId,
          platformModelId: link.modelId,
          clicks: day.clicks,
          newSubscribers: day.newSubscribers,
          revenueInclVat: day.revenueTtc,
          revenueNet: day.netRevenue,
        })),
    );
    expect(days.value).toEqual(expected);
  });

  it.each(['absent', 'odd'] as const)(
    'reads the links and their days all the same when their net is %s: it says « not given », never zero',
    async (as) => {
      const { crm, feed } = setup();
      crm.setNetRevenue(as);
      const links = await feed.trackingLinks();
      const days = await feed.trackingLinkDays({ from: '2026-10-20', to: '2026-10-21' });
      if (!links.ok || !days.ok) throw new Error('read failed');
      expect(links.value.length).toBe(TRACKING_LINKS.length);
      expect(days.value.length).toBeGreaterThan(0);
      expect([...links.value, ...days.value].every((row) => row.revenueNet === null)).toBe(true);
    },
  );

  it('reads the tracking links as it reads the rest: a 429 waits, a refused key is refused', async () => {
    const limited = setup();
    limited.crm.rateLimit(1, 42);
    expect(await limited.feed.trackingLinks()).toEqual({
      ok: false,
      failure: { kind: 'rate_limited', retryAfterMs: 42_000 },
    });
    const refused = setup('rvl_not_the_key_0000');
    expect(await refused.feed.trackingLinkDays({ from: '2026-10-20', to: '2026-10-20' })).toEqual({
      ok: false,
      failure: { kind: 'refused', errorKind: 'unauthorized' },
    });
  });
});

function rawSale(id: string) {
  return {
    id,
    modelId: 'model_test_01',
    type: 'ppv',
    status: 'paid',
    createdAt: '2026-10-20T18:00:00.000Z',
    amountTtc: 1200,
    amountHt: 1000,
    agencyRevenue: 300,
    modelRevenue: 500,
    fan: null,
    chatterId: null,
  };
}
