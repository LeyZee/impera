import {
  CreatorIdSchema,
  CreatorEarningsSchema,
  CreatorSalesSchema,
  EVENT_PAYLOADS,
  JOB_PAYLOADS,
  FanIdSchema,
  newId,
  PlatformAccountIdSchema,
  TeamMemberIdSchema,
  type CreatorId,
  type PlatformAccountId,
  type SalesTotals,
  type TeamMemberId,
  type UserId,
  UserIdSchema,
} from '@impera/contracts';
import { eq, schema, sql, withCreatorAccount, withTenant } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { creatorSalesReads, revealSalesFeed, salesFeedTotals } from '../modules/connectors';
import { buildServer, type Server } from '../server';

import { createFakeCrm, FAKE_CRM_BASE_URL, FAKE_CRM_KEY, type FakeCrm } from './fake-reveal/crm';
import { testConfig } from './support/config';
import { LogSink } from './support/log-sink';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const OWNER = { email: 'owner@example.test', name: 'Owner', password: 'correct horse battery' };
const CHATTER = { email: 'chatter@example.test', name: 'Chatteur', password: 'staple battery horse' };
const OCTOBER = { from: '2026-10-01', to: '2026-10-31' };

const RungSchema = z.object({ platform_sale_id: z.string(), creator_id: z.string(), payload: z.unknown() });
const ToldSchema = z.object({
  platform_sale_id: z.string(),
  line_id: z.string(),
  key: z.string(),
  event_id: z.string(),
});
const DeliverySchema = z.object({
  object_key: z.string(),
  decision: z.string(),
  title: z.string(),
  body: z.string().nullable(),
  url: z.string(),
});
const StatsSchema = z.object({
  data: z.array(
    z.object({
      date: z.string(),
      modelId: z.string(),
      revenueTtc: z.number(),
      revenueHt: z.number(),
      agencyRevenue: z.number(),
      modelRevenue: z.number(),
    }),
  ),
});

/**
 * CRM-04 lot a through the real app: a sale read in Reveal's register rings once, fresh, with its seller and never its
 * fan; the totals the Dashboard and the evening digest read give Reveal's daily statistics back, to the cent.
 * Everything is invented (ADR 0010).
 */
describe('sales rung and totals (CRM-04 lot a)', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let crm: FakeCrm;
  let owner: string;
  let creatorId: CreatorId;
  let accountId: PlatformAccountId;
  let otherCreatorId: CreatorId;
  let otherAccountId: PlatformAccountId;
  let memberId: TeamMemberId;
  let creatorUser: UserId;
  let jobLogger: ReturnType<typeof createLogger>;
  const sink = new LogSink();

  const read = () => app.modules.connectors.jobs.readSales(jobLogger, 'test', true);

  /** Every `sale_detected`, with the register's key of its line. */
  async function rung() {
    const result = await test.admin.db.execute(sql`
      select l.platform_sale_id, e.creator_id, e.payload
        from domain_events e
        join platform_sales l on l.id = (e.payload->>'saleId')::uuid
       where e.type = 'sale_detected'
       order by l.platform_sale_id`);
    return z
      .array(RungSchema)
      .parse(result.rows)
      .map((row) => ({ ...row, payload: EVENT_PAYLOADS.sale_detected.parse(row.payload) }));
  }

  /** Every `notifications.creator_sale` waiting, with the register's key of its sale (CRM-04 lot d2). */
  async function told() {
    const result = await test.admin.db.execute(sql`
      select l.platform_sale_id, l.id as line_id, j.key, e.id as event_id
        from graphile_worker._private_jobs j
        join graphile_worker._private_tasks t on t.id = j.task_id
        join domain_events e on e.id = (j.payload->>'eventId')::uuid
        join platform_sales l on l.id = (e.payload->>'saleId')::uuid
       where t.identifier = 'notifications.creator_sale'
       order by l.platform_sale_id`);
    return z.array(ToldSchema).parse(result.rows);
  }

  /** Every `conversation.after_sale` waiting (ADR 0156 § 2), with the register's key of its sale. */
  async function woken() {
    const result = await test.admin.db.execute(sql`
      select l.platform_sale_id, l.id as line_id, j.key, j.payload
        from graphile_worker._private_jobs j
        join graphile_worker._private_tasks t on t.id = j.task_id
        join platform_sales l on l.id = (j.payload->>'saleId')::uuid
       where t.identifier = 'conversation.after_sale'
       order by l.platform_sale_id`);
    return z
      .array(
        z.object({
          platform_sale_id: z.string(),
          line_id: z.string(),
          key: z.string(),
          payload: JOB_PAYLOADS['conversation.after_sale'],
        }),
      )
      .parse(result.rows);
  }

  /** Every `custom_orders.deposit` waiting (ADR 0159 § 5): a tip of a known fan, or its refund, by its line. */
  async function deposits() {
    const result = await test.admin.db.execute(sql`
      select l.platform_sale_id, l.id as line_id, j.key, j.payload
        from graphile_worker._private_jobs j
        join graphile_worker._private_tasks t on t.id = j.task_id
        join platform_sales l on l.id = (j.payload->>'saleId')::uuid
       where t.identifier = 'custom_orders.deposit'
       order by l.platform_sale_id, l.event`);
    return z
      .array(
        z.object({
          platform_sale_id: z.string(),
          line_id: z.string(),
          key: z.string(),
          payload: JOB_PAYLOADS['custom_orders.deposit'],
        }),
      )
      .parse(result.rows);
  }

  const api = (method: 'PUT', url: string, payload: object) =>
    server.inject({ method, url, headers: { cookie: owner, origin: DASHBOARD_ORIGIN }, payload });

  async function creatorWithAccount(handle: string): Promise<[CreatorId, PlatformAccountId]> {
    const creator = newId(CreatorIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: creator, nameKey: handle, displayName: handle, timezone: 'Europe/Paris' });
    const account = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: account, creatorId: creator, platform: 'reveal', handle });
    return [creator, account];
  }

  /** Reveal's statistics of the days for the creator's model, by day. */
  async function revealStats(from: string, to: string) {
    const answer = await crm.fetch(`${FAKE_CRM_BASE_URL}/v1/stats/daily?from=${from}&to=${to}`, {
      headers: { 'x-api-key': FAKE_CRM_KEY },
      redirect: 'error',
      signal: new AbortController().signal,
    });
    const stats = StatsSchema.parse(JSON.parse(await answer.text()));
    return new Map(
      stats.data
        .filter((row) => row.modelId === 'model_test_01')
        .map((row) => [
          row.date,
          {
            grossInclVat: row.revenueTtc,
            grossExclVat: row.revenueHt,
            agency: row.agencyRevenue,
            creator: row.modelRevenue,
          },
        ]),
    );
  }

  /** The totals summed by day over every account, kind and seller, as Reveal's statistics are. */
  function byDay(totals: { readonly rows: readonly Omit<SalesTotals['rows'][number], 'seller'>[] }) {
    const days = new Map<
      string,
      { grossInclVat: number; grossExclVat: number; agency: number; creator: number }
    >();
    for (const row of totals.rows) {
      const day = days.get(row.day) ?? { grossInclVat: 0, grossExclVat: 0, agency: 0, creator: 0 };
      days.set(row.day, {
        grossInclVat: day.grossInclVat + row.grossInclVatMinor,
        grossExclVat: day.grossExclVat + row.grossExclVatMinor,
        agency: day.agency + row.agencyMinor,
        creator: day.creator + row.creatorMinor,
      });
    }
    return days;
  }

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    crm = createFakeCrm();
    crm.statsFromRegister();
    const config = testConfig({
      DATABASE_URL: test.appUrl,
      DATABASE_SERVICE_URL: test.serviceUrl,
      CREDENTIALS_ENCRYPTION_KEYS: `v1:${Buffer.alloc(32, 9).toString('base64')}`,
    });
    const logger = createLogger(config, sink);
    jobLogger = logger;
    app = await createApp(config, logger, {
      salesFeeds: { reveal: revealSalesFeed(crm.fetch, FAKE_CRM_BASE_URL) },
    });
    server = await buildServer({ config, logger, routes: app.routes, readiness: app.readiness });
    await createOwner(app.auth, app.db.db, OWNER);
    const { userId } = await createOwner(app.auth, app.db.db, CHATTER);
    await test.admin.db.update(schema.user).set({ role: 'operator' }).where(eq(schema.user.id, userId));
    owner = await signIn(server, OWNER.email, OWNER.password);
    memberId = newId(TeamMemberIdSchema);
    await test.admin.db.insert(schema.teamMembers).values({
      id: memberId,
      userId,
      teamRole: 'chatter',
      firstName: 'Prénom',
      lastName: 'Inventé',
      displayName: 'Chatteur',
      country: 'BJ',
      timeZone: 'Africa/Porto-Novo',
      joinedOn: '2026-10-01',
    });
    await test.admin.db.insert(schema.salesFeedChatters).values([
      { platform: 'reveal', platformChatterId: 'chatter_test_01', kind: 'member', memberId },
      { platform: 'reveal', platformChatterId: 'bot_test_01', kind: 'agent' },
    ]);
    // The handle of FakeReveal's first model: linked on its own at connection. The second one waits in quarantine.
    [creatorId, accountId] = await creatorWithAccount('creatrice_test');
    [otherCreatorId, otherAccountId] = await creatorWithAccount('compte_sans_lien');
    const connected = await api('PUT', '/v1/settings/sales-feeds/reveal/key', { key: FAKE_CRM_KEY });
    expect(connected.statusCode).toBe(200);
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await crm.app.close();
    await test.close();
  });

  it('rings a fresh sale once, with its seller and never its fan; a replay, a late sale, a refund and the quarantine ring nothing', async () => {
    const fresh = new Date(Date.now() - 60_000).toISOString();
    crm.sell({ id: 'sale_member', createdAt: fresh });
    crm.sell({ id: 'sale_agent', createdAt: fresh, chatterId: 'bot_test_01', type: 'tip' });
    crm.sell({ id: 'sale_nobody', createdAt: fresh, chatterId: null });
    crm.sell({ id: 'sale_unlinked', createdAt: fresh, chatterId: 'chatter_test_02' });
    // Reveal names who made the campaign; a Mass DM counts for nobody all the same (ADR 0101 § 29).
    crm.sell({ id: 'sale_mass_dm', createdAt: fresh, type: 'mass_dm' });
    // Read late: a webhook missed, the cursor catching up. It counts, and rings nothing.
    crm.sell({ id: 'sale_late', createdAt: '2026-10-20T18:00:00.000Z' });
    crm.sell({ id: 'sale_quarantine', modelId: 'model_test_02', createdAt: fresh });
    await read();

    const first = await rung();
    expect(first.map((one) => [one.platform_sale_id, one.payload.seller])).toEqual([
      ['sale_agent', { kind: 'agent' }],
      ['sale_mass_dm', { kind: 'none' }],
      ['sale_member', { kind: 'member', memberId }],
      ['sale_nobody', { kind: 'none' }],
      ['sale_unlinked', { kind: 'unlinked' }],
    ]);
    expect(first[2]).toMatchObject({
      creator_id: creatorId,
      payload: {
        platform: 'reveal',
        platformAccountId: accountId,
        saleType: 'ppv',
        occurredAt: fresh,
        currency: 'EUR',
        grossInclVatMinor: 1200,
        netMinor: 800,
        agencyMinor: 300,
        creatorMinor: 500,
      },
    });
    expect(first[0]?.payload.saleType).toBe('tip');
    // Never the fan: neither his id nor his pseudo.
    for (const one of first) {
      expect(JSON.stringify(one.payload)).not.toMatch(/member_test_01|fan_test_01/);
    }
    // Her accounts are told of the same sales, by one job per sale, keyed by its line (CRM-04 lot d2).
    const firstTold = await told();
    expect(firstTold.map((one) => one.platform_sale_id)).toEqual(first.map((one) => one.platform_sale_id));
    for (const one of firstTold) expect(one.key).toBe(`notifications.creator_sale:${one.line_id}`);
    // Pay's open periods are computed again soon after, one waiting run for the page (recette 04/12, L03-21). Each page
    // replaces it and pushes it back: under a stream that never stops it may never run, and the hourly
    // `payroll.recalculate_open` stays the net (relecture Sécurité, 04/12).
    const recalculations = await test.admin.db.execute(sql`
      select j.key
        from graphile_worker._private_jobs j
        join graphile_worker._private_tasks t on t.id = j.task_id
       where t.identifier = 'payroll.recalculate_open'`);
    expect(recalculations.rows).toEqual([{ key: 'payroll.recalculate_open:sales' }]);
    // A step he bought or a tip wakes his conversation, by his member id, once per line (ADR 0156 § 2).
    const firstWoken = await woken();
    expect(firstWoken.map((one) => one.platform_sale_id)).toEqual(
      first.map((one) => one.platform_sale_id).filter((id) => id !== 'sale_mass_dm'),
    );
    for (const one of firstWoken) {
      expect(one.key).toBe(`conversation.after_sale:${one.line_id}`);
      expect(one.payload).toMatchObject({
        creatorId,
        platformAccountId: accountId,
        platformFanId: 'member_test_01',
      });
    }
    expect(firstWoken.find((one) => one.platform_sale_id === 'sale_agent')?.payload.saleType).toBe('tip');
    // The one tip is read by the custom orders as a possible deposit, once per line; a step he bought is not.
    const firstDeposits = await deposits();
    expect(firstDeposits.map((one) => [one.platform_sale_id, one.payload.event])).toEqual([
      ['sale_agent', 'sale'],
    ]);
    expect(firstDeposits[0]?.key).toBe(`custom_orders.deposit:${firstDeposits[0]?.line_id ?? ''}`);
    expect(firstDeposits[0]?.payload).toMatchObject({
      creatorId,
      platformAccountId: accountId,
      currency: 'EUR',
    });

    // The register read again from its start, two refunds: nothing rings again; the tip's refund is read too.
    crm.refund('sale_member', new Date().toISOString());
    crm.refund('sale_agent', new Date().toISOString());
    await test.admin.db
      .update(schema.salesFeedCursors)
      .set({ position: null })
      .where(eq(schema.salesFeedCursors.platform, 'reveal'));
    await read();
    expect(await rung()).toEqual(first);
    expect(await told()).toEqual(firstTold);
    expect(await woken()).toEqual(firstWoken);
    expect((await deposits()).map((one) => [one.platform_sale_id, one.payload.event])).toEqual([
      ['sale_agent', 'refund'],
      ['sale_agent', 'sale'],
    ]);

    // The quarantined sale joins the register when its model is linked: late, it rings nothing.
    const linked = await api('PUT', '/v1/settings/sales-feeds/reveal/models/model_test_02', {
      platformAccountId: otherAccountId,
    });
    expect(linked.statusCode).toBe(200);
    const released = await test.admin.db
      .select({ creatorId: schema.platformSales.creatorId })
      .from(schema.platformSales)
      .where(eq(schema.platformSales.platformSaleId, 'sale_quarantine'));
    expect(released).toEqual([{ creatorId: otherCreatorId }]);
    expect(await rung()).toEqual(first);
    expect(await told()).toEqual(firstTold);
    expect(await woken()).toEqual(firstWoken);
  });

  it('gives a month of totals equal to Reveal’s statistics to the cent, a refund taken off its sale’s day', async () => {
    // 23:30 UTC on 30/09 is the 1st of October in Paris; 22:30 UTC on 31/10 is the 1st of November.
    crm.sell({ id: 'sale_oct_first', createdAt: '2026-09-30T23:30:00.000Z' });
    crm.sell({ id: 'sale_nov_first', createdAt: '2026-10-31T23:30:00.000Z' });
    crm.sell({
      id: 'sale_oct_tip',
      createdAt: '2026-10-12T14:00:00.000Z',
      type: 'tip',
      amountTtc: 600,
      amountHt: 500,
      agencyRevenue: 150,
      modelRevenue: 250,
    });
    crm.sell({
      id: 'sale_oct_bot',
      createdAt: '2026-10-12T15:00:00.000Z',
      chatterId: 'bot_test_01',
      amountTtc: 2400,
      amountHt: 2000,
      agencyRevenue: 600,
      modelRevenue: 1000,
    });
    // Made by a member, as Reveal names it now: in the totals, sold by nobody.
    crm.sell({ id: 'sale_oct_mass_dm', createdAt: '2026-10-12T16:00:00.000Z', type: 'mass_dm' });
    crm.sell({ id: 'sale_oct_refunded', createdAt: '2026-10-25T09:00:00.000Z' });
    // Refunded in November: taken off the 25th of October, as Reveal does.
    crm.refund('sale_oct_refunded', '2026-11-02T10:00:00.000Z');
    await read();

    const totals = await withTenant(app.db.db, creatorId, (tx) =>
      salesFeedTotals.totalsOf(tx, { creatorId, ...OCTOBER }),
    );
    expect(totals.refundsWithoutSale).toBe(0);
    expect(byDay(totals)).toEqual(await revealStats(OCTOBER.from, OCTOBER.to));
    expect(totals.rows.find((row) => row.day === '2026-10-25')).toMatchObject({
      sales: 1,
      refunds: 1,
      grossInclVatMinor: 0,
      creatorMinor: 0,
    });
    // A row per seller and kind: the agent's sale stays apart from the member's tip.
    expect(
      totals.rows
        .filter((row) => row.day === '2026-10-12')
        .map((row) => [row.saleType, row.seller.kind, row.grossInclVatMinor]),
    ).toEqual([
      ['mass_dm', 'none', 1200],
      ['ppv', 'agent', 2400],
      ['tip', 'member', 600],
    ]);

    // The evening digest's job reads as the admin role: the same figures. Another creator's tenant reads none of them.
    const asAdmin = await test.admin.db.transaction((tx) =>
      salesFeedTotals.totalsOf(tx, { creatorId, ...OCTOBER }),
    );
    expect(asAdmin).toEqual(totals);
    const elsewhere = await withTenant(app.db.db, otherCreatorId, (tx) =>
      salesFeedTotals.totalsOf(tx, { creatorId, ...OCTOBER }),
    );
    expect(elsewhere.rows).toEqual([]);
  });

  it('says a day’s refunds on their own day, an older sale’s included, and how far each register was read', async () => {
    // `sale_oct_refunded` was refunded on the 2nd of November: in no totals of that day, here on its own.
    const refunds = await withTenant(app.db.db, creatorId, (tx) =>
      salesFeedTotals.refundsOf(tx, { creatorId, day: '2026-11-02' }),
    );
    expect(refunds.day).toBe('2026-11-02');
    expect(refunds.rows).toHaveLength(1);
    expect(refunds.rows[0]).toMatchObject({
      platform: 'reveal',
      platformAccountId: accountId,
      currency: 'EUR',
      saleType: 'ppv',
      sale: 'earlier_day',
      refunds: 1,
      grossInclVatMinor: 1200,
    });
    expect(JSON.stringify(refunds)).not.toMatch(/fan_test_01/);
    // Another creator's tenant reads none of them.
    const elsewhere = await withTenant(app.db.db, otherCreatorId, (tx) =>
      salesFeedTotals.refundsOf(tx, { creatorId, day: '2026-11-02' }),
    );
    expect(elsewhere.rows).toEqual([]);

    const readings = await withTenant(app.db.db, creatorId, (tx) =>
      salesFeedTotals.readingsOf(tx, creatorId),
    );
    expect(readings.map(({ platform, pausedUntil }) => ({ platform, pausedUntil }))).toEqual([
      { platform: 'reveal', pausedUntil: null },
    ]);
    // Read by the runs above: the last read that went through, not a day without a sale.
    expect(readings[0]?.readAt).not.toBeNull();
    const [unlinked] = await creatorWithAccount('sans_lien_test');
    expect(await withTenant(app.db.db, unlinked, (tx) => salesFeedTotals.readingsOf(tx, unlinked))).toEqual(
      [],
    );
  });

  it('gives the creator, through her own account, Reveal’s figures to the cent, with no seller and her fan by his card', async () => {
    creatorUser = newId(UserIdSchema);
    await test.admin.db.insert(schema.user).values({
      id: creatorUser,
      name: 'Créatrice test',
      email: 'creatrice@example.test',
      role: 'creator',
      creatorIds: [creatorId],
    });
    // The fan of FakeReveal's sales has a card in her creator: his id comes with her lines, never the platform's.
    const fanId = newId(FanIdSchema);
    await withTenant(app.db.db, creatorId, (tx) =>
      tx.insert(schema.fans).values({
        id: fanId,
        creatorId,
        platformAccountId: accountId,
        platformFanId: 'member_test_01',
        displayName: 'Fan test',
      }),
    );

    const mine = await withCreatorAccount(app.db.db, creatorUser, (tx) =>
      creatorSalesReads.salesOf(tx, OCTOBER),
    );
    // The strict contract of her screen: a field of who sold, or of the platform's fan, would fail it.
    expect(CreatorSalesSchema.parse(mine)).toEqual(mine);
    expect(byDay(mine)).toEqual(await revealStats(OCTOBER.from, OCTOBER.to));
    const totals = await withTenant(app.db.db, creatorId, (tx) =>
      salesFeedTotals.totalsOf(tx, { creatorId, ...OCTOBER }),
    );
    const part = (rows: readonly { creatorMinor: number }[]) =>
      rows.reduce((sum, row) => sum + row.creatorMinor, 0);
    expect(part(mine.rows)).toBe(part(totals.rows));
    // The refund of November sits on its sale's day, the 25th of October, beside its sale.
    expect(
      mine.lines
        .filter((line) => line.saleDay === '2026-10-25')
        .map((line) => [line.event, line.creatorMinor]),
    ).toEqual([
      ['sale', 500],
      ['refund', 500],
    ]);
    expect(new Set(mine.lines.map((line) => line.fanId))).toEqual(new Set([fanId]));
    expect(JSON.stringify(mine)).not.toMatch(/member_test_01|fan_test_01|chatter_test_01|bot_test_01/);

    // Any other door reads nothing from her view: the agency in her creator, and the job's admin role.
    const asAgency = await withTenant(app.db.db, creatorId, (tx) => creatorSalesReads.salesOf(tx, OCTOBER));
    expect(asAgency.rows).toEqual([]);
    const asAdmin = await test.admin.db.transaction((tx) => creatorSalesReads.salesOf(tx, OCTOBER));
    expect(asAdmin.lines).toEqual([]);
  });

  it('tells her own accounts of each fresh sale once, her part only, and no one else', async () => {
    const { creatorSale } = app.modules.notifications;
    if (creatorSale === null) throw new Error('push is off');
    // The other creator's own account: her sales are not this one's.
    await test.admin.db.insert(schema.user).values({
      id: newId(UserIdSchema),
      name: 'Autre créatrice',
      email: 'autre-creatrice@example.test',
      role: 'creator',
      creatorIds: [otherCreatorId],
    });
    // 13 h in Paris, out of her quiet hours: the first rings, the others update its banner (Charles, 24/12).
    const at = new Date('2026-11-03T12:00:00Z');
    const jobs = await told();
    expect(jobs.map((one) => one.platform_sale_id)).toEqual([
      'sale_agent',
      'sale_mass_dm',
      'sale_member',
      'sale_nobody',
      'sale_unlinked',
    ]);
    const outcomes = [];
    for (const job of jobs) outcomes.push(await creatorSale(job.event_id, at));
    expect(outcomes).toEqual([['rang'], ['grouped'], ['grouped'], ['grouped'], ['grouped']]);
    // A job run again tells nobody twice.
    for (const job of jobs) expect(await creatorSale(job.event_id, at)).toEqual(['duplicate']);

    const deliveries = await test.admin.db.execute(sql`
      select user_id, object_key, decision, title, body, url from notification_deliveries order by object_key collate "C"`);
    const rows = z.array(DeliverySchema.extend({ user_id: z.string() })).parse(deliveries.rows);
    // Hers alone: neither the chatter, nor the owner, nor the other creator; the late sale and the refund told nothing.
    expect(new Set(rows.map((row) => row.user_id))).toEqual(new Set([creatorUser]));
    expect(
      rows.map(({ object_key, decision, title, body, url }) => ({
        object_key,
        decision,
        // Sales of October told in November: neither the first of the day nor a day's total.
        title,
        body: body?.endsWith(' pour toi') === true ? 'sa part' : body,
        url,
      })),
    ).toEqual(
      [...jobs]
        .sort((a, b) => (a.line_id < b.line_id ? -1 : 1))
        .map((job) => ({
          object_key: job.line_id,
          decision: job.platform_sale_id === 'sale_agent' ? 'rang' : 'grouped',
          title: 'Une nouvelle vente',
          body: 'sa part',
          url: '/ventes',
        })),
    );
  });

  it('shows her the whole path of her sales on her Ventes, never the seller nor the team (CR-04, ADR 0157)', async () => {
    const account = async (email: string, role: 'creator' | 'operator', creatorIds: CreatorId[]) => {
      const { userId } = await createOwner(app.auth, app.db.db, {
        email,
        name: 'Compte',
        password: OWNER.password,
      });
      await test.admin.db.update(schema.user).set({ role, creatorIds }).where(eq(schema.user.id, userId));
      return { userId, cookie: await signIn(server, email, OWNER.password) };
    };
    const { userId, cookie } = await account('creatrice-ventes@example.test', 'creator', [creatorId]);
    const earnings = (query: string, as = cookie) =>
      server.inject({
        method: 'GET',
        url: `/v1/creator-space/earnings?${query}`,
        headers: { cookie: as, origin: DASHBOARD_ORIGIN },
      });

    const logged = sink.lines.length;
    const month = await earnings('period=month&day=2026-10-15');
    expect(month.statusCode).toBe(200);
    const read = CreatorEarningsSchema.parse(month.json());
    const mine = await withCreatorAccount(app.db.db, userId, (tx) => creatorSalesReads.salesOf(tx, OCTOBER));
    const sum = (pick: (row: (typeof mine.rows)[number]) => number) =>
      mine.rows.reduce((total, row) => total + pick(row), 0);
    const total = (pick: (one: (typeof read.totals)[number]) => number) =>
      read.totals.reduce((all, one) => all + pick(one), 0);
    expect(read).toMatchObject({ period: 'month', from: '2026-10-01', to: '2026-10-31', estimated: false });
    // Each step of the path as the register holds it, summed and never computed again.
    expect(total((one) => one.grossInclVatMinor)).toBe(sum((row) => row.grossInclVatMinor));
    expect(total((one) => one.grossExclVatMinor)).toBe(sum((row) => row.grossExclVatMinor));
    expect(total((one) => one.netMinor)).toBe(sum((row) => row.netMinor));
    expect(total((one) => one.agencyMinor)).toBe(sum((row) => row.agencyMinor));
    expect(total((one) => one.creatorMinor)).toBe(sum((row) => row.creatorMinor));
    expect(read.lines.length).toBe(mine.lines.length);
    // Her fan by the name of his card in her creator; never the platform's id, the seller nor a member.
    expect(new Set(read.lines.map((line) => line.fanName))).toEqual(new Set(['Fan test']));
    expect(month.body).not.toMatch(/seller|chatter|member|agent|shift|source|member_test_01|fan_test_01/iu);
    // None of her amounts in the logs.
    const written = JSON.stringify(sink.lines.slice(logged));
    for (const one of read.totals) {
      for (const amount of [one.grossInclVatMinor, one.netMinor, one.agencyMinor, one.creatorMinor]) {
        expect(written).not.toMatch(new RegExp(`[^0-9]${String(amount)}[^0-9]`, 'u'));
      }
    }

    const fortnight = CreatorEarningsSchema.parse((await earnings('period=fortnight&day=2026-10-25')).json());
    expect([fortnight.from, fortnight.to]).toEqual(['2026-10-16', '2026-10-31']);

    // Another creator's own account reads none of hers.
    const other = await account('autre-ventes@example.test', 'creator', [otherCreatorId]);
    const theirs = CreatorEarningsSchema.parse(
      (await earnings('period=month&day=2026-10-15', other.cookie)).json(),
    );
    expect([theirs.totals, theirs.lines]).toEqual([[], []]);
    // Hers begins at her own oldest line, the same whatever the period read (ADR 0146 § 4).
    expect(read.since).toMatch(/^2026-/u);
    expect(fortnight.since).toBe(read.since);
    expect(theirs.since).not.toBe(read.since);

    // An account of two creators cannot even be written: the base holds a creator's account to one.
    await expect(
      account('deux-ventes@example.test', 'creator', [creatorId, otherCreatorId]),
    ).rejects.toThrow();
    // A day ahead is refused; the owner and the team never read her door.
    const team = await account('equipe-ventes@example.test', 'operator', [creatorId]);
    expect((await earnings('period=day&day=2099-01-01')).statusCode).toBe(400);
    for (const refused of [owner, team.cookie]) {
      expect((await earnings('period=month', refused)).statusCode).toBe(403);
    }
  });

  it('asks pay to recompute its open periods when a sale or a refund is read, once a burst, never for a replay (L08-E02)', async () => {
    /** The `payroll.recalculate_open` waiting for read sales: one at most, by its key. */
    const asked = async () => {
      const result = await test.admin.db.execute(sql`
        select j.key
          from graphile_worker._private_jobs j
          join graphile_worker._private_tasks t on t.id = j.task_id
         where t.identifier = 'payroll.recalculate_open'`);
      return z.array(z.object({ key: z.string().nullable() })).parse(result.rows);
    };
    const forget = () =>
      test.admin.db.execute(sql`
        delete from graphile_worker._private_jobs
         where key = 'payroll.recalculate_open:sales'`);
    await forget();

    const at = new Date(Date.now() - 30_000).toISOString();
    crm.sell({ id: 'sale_pay_one', createdAt: at });
    crm.sell({ id: 'sale_pay_two', createdAt: at, type: 'tip' });
    await read();
    expect(await asked()).toEqual([{ key: 'payroll.recalculate_open:sales' }]);

    // Nothing new read: nothing asked.
    await forget();
    await test.admin.db
      .update(schema.salesFeedCursors)
      .set({ position: null })
      .where(eq(schema.salesFeedCursors.platform, 'reveal'));
    await read();
    expect(await asked()).toEqual([]);

    // A refund read asks again, once.
    crm.refund('sale_pay_one', new Date().toISOString());
    await read();
    expect(await asked()).toEqual([{ key: 'payroll.recalculate_open:sales' }]);
  });
});
