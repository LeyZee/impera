import {
  AccountPayRulesIdSchema,
  ConversationIdSchema,
  FanIdSchema,
  MessageIdSchema,
  newId,
  PayPeriodSchema,
  SaleProofSchema,
  SalesLineIdSchema,
  SalesToGiveSchema,
  ShiftIdSchema,
  type TeamMember,
} from '@impera/contracts';
import { eq, schema } from '@impera/db';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { startPayrollTeam, type PayrollTeam } from './support/payroll-team';

// Everything below is invented (ADR 0010).
const P1 = PayPeriodSchema.parse('2025-05-01');
const PAID = '2025-05-05T19:47:00.000Z';

/**
 * « D'où elle vient » (ADR 0101 §§ 31 to 35) through the real reads: Théo talks to the fan all evening, Léa sends the
 * paid message, Reveal gives the sale to Léa.
 */
describe('Équipe › Paie : la preuve d’une vente (ADR 0101 §§ 31 à 35)', () => {
  let team: PayrollTeam;
  let theo: TeamMember;
  let theoCookie: string;
  let lea: TeamMember;
  let max: TeamMember;
  let maxCookie: string;
  let conversationId: string;

  const sale = (id: string, patch: Partial<typeof schema.platformSales.$inferInsert> = {}) => ({
    id: newId(SalesLineIdSchema),
    creatorId: team.anna,
    platformAccountId: team.annas,
    platform: 'reveal' as const,
    platformSaleId: id,
    event: 'sale' as const,
    saleType: 'ppv' as const,
    status: 'paid' as const,
    occurredAt: new Date(PAID),
    platformModelId: 'model_test_01',
    platformChatterId: 'chatter_lea',
    platformFanId: 'fan_test_1',
    currency: 'EUR' as const,
    grossInclVatMinor: 1_800,
    grossExclVatMinor: 1_800,
    netMinor: 900,
    agencyMinor: 900,
    creatorMinor: 0,
    position: `${id}:sale`,
    inputsHash: 'hash_test',
    recordedAt: new Date(PAID),
    ...patch,
  });

  let count = 0;
  const message = (at: string, senderLabel: string | null, priceMinor?: number, author = 'human') => {
    count += 1;
    return {
      id: newId(MessageIdSchema),
      creatorId: team.anna,
      platformAccountId: team.annas,
      conversationId,
      platformMessageId: `msg_test_${String(count)}`,
      direction: author === 'fan' ? ('inbound' as const) : ('outbound' as const),
      author: author === 'fan' ? ('fan' as const) : ('human' as const),
      senderLabel,
      text: 'un mot inventé',
      priceMinor: priceMinor ?? null,
      currency: priceMinor === undefined ? null : ('EUR' as const),
      platformMedia:
        priceMinor === undefined
          ? []
          : [{ ref: { platform: 'reveal' as const, id: 'media_1' }, kind: 'image' as const, isLocked: true }],
      platformCreatedAt: new Date(at),
    };
  };

  const ask = (id: string, cookie = team.owner) =>
    team.call('GET', `/payroll/periods/${P1}/sale-proof?platform=reveal&platformSaleId=${id}`, cookie);
  const proofOf = async (id: string, cookie = team.owner) => {
    const response = await ask(id, cookie);
    expect(response.statusCode, response.body).toBe(200);
    return SaleProofSchema.parse(response.json());
  };

  beforeAll(async () => {
    team = await startPayrollTeam(inject('pgSuperuserUrl'));
    ({ member: theo, cookie: theoCookie } = await team.addMember('theo@example.test', 'Théo'));
    ({ member: lea } = await team.addMember('lea@example.test', 'Léa'));
    ({ member: max, cookie: maxCookie } = await team.addMember('max@example.test', 'Max', 'manager'));
    const db = team.test.admin.db;
    await db.insert(schema.accountPayRules).values({
      id: newId(AccountPayRulesIdSchema),
      creatorId: team.anna,
      platformAccountId: team.annas,
      fromPeriod: P1,
      currency: 'EUR',
      vatBps: 0,
      platformFeeBps: 0,
      earningsSource: 'detected',
      createdBy: team.ownerId,
    });
    const linked = new Date('2025-01-01T00:00:00Z');
    await db.insert(schema.salesFeedChatters).values({
      platform: 'reveal',
      platformChatterId: 'chatter_lea',
      kind: 'member',
      memberId: lea.id,
      linkVersionAt: linked,
      linkedAt: linked,
    });
    await db.insert(schema.senderLabelLinks).values({
      platform: 'reveal',
      senderLabel: 'Théo T',
      kind: 'member',
      memberId: theo.id,
      linkedBy: team.ownerId,
    });
    await db.insert(schema.shifts).values(
      [theo, lea].map((one) => ({
        id: newId(ShiftIdSchema),
        creatorId: team.anna,
        platformAccountId: team.annas,
        memberId: one.id,
        startsAt: new Date('2025-05-05T17:00:00Z'),
        endsAt: new Date('2025-05-05T21:00:00Z'),
        createdBy: team.ownerId,
        updatedBy: team.ownerId,
      })),
    );
    const fanId = newId(FanIdSchema);
    await db.insert(schema.fans).values({
      id: fanId,
      creatorId: team.anna,
      platformAccountId: team.annas,
      platformFanId: 'fan_test_1',
      displayName: 'Fan inventé',
    });
    conversationId = newId(ConversationIdSchema);
    await db.insert(schema.conversations).values({
      id: conversationId,
      creatorId: team.anna,
      platformAccountId: team.annas,
      fanId,
      platformConversationId: 'conv_test_1',
    });
    await db.insert(schema.messages).values([
      // Two days before: not of this sale's day.
      message('2025-05-03T18:00:00Z', 'Théo T'),
      message('2025-05-05T18:10:00Z', 'Théo T'),
      message('2025-05-05T18:12:00Z', null, undefined, 'fan'),
      message('2025-05-05T19:28:00Z', 'Théo T'),
      message('2025-05-05T19:34:00Z', 'Une inconnue', 1_800),
      // After he paid, and at another price: neither carried the sale.
      message('2025-05-05T20:00:00Z', 'Théo T', 1_800),
      message('2025-05-05T19:40:00Z', 'Théo T', 2_500),
    ]);
    await db
      .insert(schema.platformSales)
      .values([
        sale('sale_1'),
        sale('sale_other_price', { grossInclVatMinor: 4_000 }),
        sale('sale_no_fan', { platformFanId: 'fan_test_unread' }),
        sale('sale_tip', { saleType: 'tip' }),
      ]);
  });

  afterAll(async () => {
    await team.close();
  });

  it('tells the owner who talked, who sent the message and who was on shift', async () => {
    expect(await proofOf('sale_1')).toEqual({
      platform: 'reveal',
      platformSaleId: 'sale_1',
      saleType: 'ppv',
      paidAt: PAID,
      missing: null,
      conversation: { id: conversationId, creatorId: team.anna, fanName: 'Fan inventé' },
      talks: [
        {
          by: { kind: 'member', memberId: theo.id },
          messages: 3,
          from: '2025-05-05T18:10:00.000Z',
          to: '2025-05-05T19:40:00.000Z',
        },
      ],
      send: {
        at: '2025-05-05T19:34:00.000Z',
        // The name is linked to nobody: Reveal's word on the PPV says it is Léa's.
        by: { kind: 'member', memberId: lea.id },
        priceMinor: 1_800,
        currency: 'EUR',
        media: ['image'],
        candidates: 1,
      },
      onShift: [theo.id, lea.id].sort(),
    });
  });

  it('finds no message at another price, nor looks for one behind a tip, and says when the fan is unread', async () => {
    expect(await proofOf('sale_other_price')).toMatchObject({ missing: null, send: null });
    expect(await proofOf('sale_tip')).toMatchObject({ missing: null, send: null });
    expect(await proofOf('sale_no_fan')).toMatchObject({ missing: 'no_conversation', conversation: null });
  });

  it('keeps the owner’s links from a manager, who reads the rest', async () => {
    const read = await proofOf('sale_1', maxCookie);
    expect(read.conversation?.fanName).toBe('Fan inventé');
    expect(read.talks.map((talk) => talk.by)).toEqual([{ kind: 'unknown' }]);
    // The platform's word on the sale, no more than what the lists of the period already say to them.
    const day = await team.call('GET', `/payroll/periods/${P1}/sales-to-give?day=2025-05-05`, maxCookie);
    const listed = SalesToGiveSchema.parse(day.json()).sales.find((sale) => sale.platformSaleId === 'sale_1');
    expect(listed?.memberId).toBe(lea.id);
    expect(read.send?.by).toEqual({ kind: 'member', memberId: lea.id });
  });

  it('tells a manager nothing of a fan of a creator who is not on his list', async () => {
    const db = team.test.admin.db;
    await db
      .update(schema.user)
      .set({ creatorIds: [team.bea] })
      .where(eq(schema.user.id, max.userId));
    const response = await ask('sale_1', maxCookie);
    expect(response.statusCode, response.body).toBe(200);
    expect(SaleProofSchema.parse(response.json())).toMatchObject({
      missing: 'out_of_reach',
      conversation: null,
      talks: [],
      send: null,
      onShift: [],
    });
    expect(response.body).not.toContain('Fan inventé');
  });

  it('is refused to a chatter, and unknown for a sale the period does not take', async () => {
    const refused = await ask('sale_1', theoCookie);
    expect([refused.statusCode, team.refusal(refused).code]).toEqual([403, 'payroll_forbidden']);
    const unknown = await ask('sale_nowhere');
    expect([unknown.statusCode, team.refusal(unknown).code]).toEqual([404, 'pay_sale_not_found']);
  });
});
