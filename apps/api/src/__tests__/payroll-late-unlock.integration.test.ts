import {
  AccountPayRulesIdSchema,
  ConversationIdSchema,
  DraftIdSchema,
  FanIdSchema,
  HeldSalesSchema,
  MessageIdSchema,
  newId,
  PayPeriodSchema,
  SalesLineIdSchema,
  ShiftIdSchema,
  type TeamMember,
} from '@impera/contracts';
import { and, eq, schema } from '@impera/db';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { ppvSendsForPay } from '../modules/conversations';

import { startPayrollTeam, type PayrollTeam } from './support/payroll-team';

// Everything below is invented (ADR 0010): members, fans, prices, and the windows, which are the test's, never the
// agency's (CLAUDE.md § 8 bis).
const P0 = PayPeriodSchema.parse('2025-04-16');
const P1 = PayPeriodSchema.parse('2025-05-01');
const AFTER_SEND_HOURS = 30;
const SalesOfLineSchema = z.array(z.object({ platformSaleId: z.string() }));
const DECISIVE_HOURS = 3;

/**
 * A PPV bought after its sender's shift (ADR 0101 §§ 23–27), through the real reads: the sales feed's line, the
 * conversation's paid message, the AI's relaunch on its draft, the humans' messages, the owner's windows. Théo's shift
 * ends at 21:00; each fan bought his PPV after it.
 */
describe('Équipe › Paie : le PPV débloqué après le shift (ADR 0101 §§ 23–27)', () => {
  let team: PayrollTeam;
  let theo: TeamMember;

  const fan = async (n: number) => {
    const db = team.test.admin.db;
    const [row] = await db
      .insert(schema.fans)
      .values({
        id: newId(FanIdSchema),
        creatorId: team.anna,
        platformAccountId: team.annas,
        platformFanId: `fan_test_${String(n)}`,
        displayName: `Fan inventé ${String(n)}`,
      })
      .returning({ id: schema.fans.id });
    if (row === undefined) throw new Error('no fan');
    const [conversation] = await db
      .insert(schema.conversations)
      .values({
        id: newId(ConversationIdSchema),
        creatorId: team.anna,
        platformAccountId: team.annas,
        fanId: row.id,
        platformConversationId: `conv_test_${String(n)}`,
      })
      .returning({ id: schema.conversations.id });
    if (conversation === undefined) throw new Error('no conversation');
    return conversation.id;
  };

  let messageNumber = 0;
  const message = async (
    conversationId: string,
    values: { at: string; author: 'human' | 'ai'; price?: number; draftId?: string },
  ) => {
    messageNumber += 1;
    const [row] = await team.test.admin.db
      .insert(schema.messages)
      .values({
        id: newId(MessageIdSchema),
        creatorId: team.anna,
        platformAccountId: team.annas,
        conversationId,
        platformMessageId: `msg_test_${String(messageNumber)}`,
        direction: 'outbound',
        author: values.author,
        text: values.price === undefined ? 'un mot inventé' : '',
        priceMinor: values.price ?? null,
        currency: values.price === undefined ? null : 'EUR',
        platformCreatedAt: new Date(values.at),
        ...(values.draftId !== undefined && { draftId: values.draftId }),
      })
      .returning({ id: schema.messages.id });
    if (row === undefined) throw new Error('no message');
    return row.id;
  };

  /** The AI's draft relaunching `paid`, sent at `at`. */
  const relaunch = async (conversationId: string, paid: string, at: string) => {
    const [draft] = await team.test.admin.db
      .insert(schema.drafts)
      .values({
        id: newId(DraftIdSchema),
        creatorId: team.anna,
        conversationId,
        status: 'sent',
        relaunchesMessageId: paid,
        idempotencyKey: `relaunch_test_${paid}`,
      })
      .returning({ id: schema.drafts.id });
    if (draft === undefined) throw new Error('no draft');
    await message(conversationId, { at, author: 'ai', draftId: draft.id });
  };

  const sale = (id: string, n: number, at: string, net: number) => ({
    id: newId(SalesLineIdSchema),
    creatorId: team.anna,
    platformAccountId: team.annas,
    platform: 'reveal',
    platformSaleId: id,
    event: 'sale',
    saleType: 'ppv',
    status: 'paid',
    occurredAt: new Date(at),
    platformModelId: 'model_test_01',
    platformChatterId: 'chatter_theo',
    platformFanId: `fan_test_${String(n)}`,
    currency: 'EUR',
    grossInclVatMinor: 2_000,
    grossExclVatMinor: 2_000,
    netMinor: net,
    agencyMinor: net,
    creatorMinor: 0,
    position: `${id}:sale`,
    inputsHash: 'hash_test',
    recordedAt: new Date(at),
  });

  const salesOf = async (member: TeamMember) => {
    const statement = await team.statementOf(member, P1);
    const lines = await team.test.admin.db
      .select()
      .from(schema.commissionStatementLines)
      .where(
        and(
          eq(schema.commissionStatementLines.statementId, statement.id),
          eq(schema.commissionStatementLines.revision, statement.revision),
        ),
      );
    return lines
      .flatMap((line) => SalesOfLineSchema.parse(line.sales).map((one) => one.platformSaleId))
      .sort();
  };

  const held = async () => {
    const response = await team.call('GET', `/payroll/periods/${P1}/held-sales`, team.owner);
    expect(response.statusCode, response.body).toBe(200);
    return HeldSalesSchema.parse(response.json())
      .sales.map((one) => [one.platformSaleId, one.reason])
      .sort();
  };

  beforeAll(async () => {
    team = await startPayrollTeam(inject('pgSuperuserUrl'));
    ({ member: theo } = await team.addMember('theo@example.test', 'Théo'));
    const db = team.test.admin.db;
    await db.insert(schema.accountPayRules).values({
      id: newId(AccountPayRulesIdSchema),
      creatorId: team.anna,
      platformAccountId: team.annas,
      fromPeriod: P0,
      currency: 'EUR',
      vatBps: 0,
      platformFeeBps: 0,
      earningsSource: 'detected',
      createdBy: team.ownerId,
    });
    const linked = new Date('2025-01-01T00:00:00Z');
    await db.insert(schema.salesFeedChatters).values({
      platform: 'reveal',
      platformChatterId: 'chatter_theo',
      kind: 'member',
      memberId: theo.id,
      linkVersionAt: linked,
      linkedAt: linked,
    });
    await db.insert(schema.shifts).values({
      id: newId(ShiftIdSchema),
      creatorId: team.anna,
      platformAccountId: team.annas,
      memberId: theo.id,
      startsAt: new Date('2025-05-05T17:00:00Z'),
      endsAt: new Date('2025-05-05T21:00:00Z'),
      createdBy: team.ownerId,
      updatedBy: team.ownerId,
    });

    // 1. Nobody wrote since: Théo's.
    const quiet = await fan(1);
    await message(quiet, { at: '2025-05-05T20:30:00Z', author: 'human', price: 2_000 });
    // 2. The AI relaunched this very PPV an hour before the purchase: the AI's, nobody's in pay.
    const relaunched = await fan(2);
    const paid = await message(relaunched, { at: '2025-05-05T20:30:00Z', author: 'human', price: 2_000 });
    await relaunch(relaunched, paid, '2025-05-05T22:00:00Z');
    // 3. Someone wrote after his shift, half an hour before the purchase: to decide.
    const contested = await fan(3);
    await message(contested, { at: '2025-05-05T20:30:00Z', author: 'human', price: 2_000 });
    await message(contested, { at: '2025-05-05T22:30:00Z', author: 'human' });
    // 4. The paid message is not found (another price): held as before.
    const unknown = await fan(4);
    await message(unknown, { at: '2025-05-05T20:30:00Z', author: 'human', price: 1_500 });

    await db
      .insert(schema.platformSales)
      .values([
        sale('sale_quiet', 1, '2025-05-05T23:00:00Z', 1_000),
        sale('sale_ai', 2, '2025-05-05T23:00:00Z', 1_100),
        sale('sale_contested', 3, '2025-05-05T23:00:00Z', 1_200),
        sale('sale_unknown', 4, '2025-05-05T23:00:00Z', 1_300),
      ]);
  });

  afterAll(async () => {
    await team.close();
  });

  it('holds every PPV bought after the shift while the owner set no window', async () => {
    await team.recalculate(P1);
    expect(await held()).toEqual([
      ['sale_ai', 'off_shift'],
      ['sale_contested', 'off_shift'],
      ['sale_quiet', 'off_shift'],
      ['sale_unknown', 'off_shift'],
    ]);
  });

  it('reads the paid message, the AI’s relaunch and the humans’ writes of each PPV', async () => {
    const facts = await team.test.admin.db.transaction((tx) =>
      ppvSendsForPay(
        tx,
        [
          {
            key: 'quiet',
            platformAccountId: team.annas,
            platformFanId: 'fan_test_1',
            saleAt: new Date('2025-05-05T23:00:00Z'),
            priceMinor: 2_000,
            currency: 'EUR',
          },
          {
            key: 'ai',
            platformAccountId: team.annas,
            platformFanId: 'fan_test_2',
            saleAt: new Date('2025-05-05T23:00:00Z'),
            priceMinor: 2_000,
            currency: 'EUR',
          },
          {
            key: 'unknown',
            platformAccountId: team.annas,
            platformFanId: 'fan_test_4',
            saleAt: new Date('2025-05-05T23:00:00Z'),
            priceMinor: 2_000,
            currency: 'EUR',
          },
        ],
        AFTER_SEND_HOURS,
      ),
    );
    expect(facts.get('quiet')).toEqual({
      sends: [{ sentAt: new Date('2025-05-05T20:30:00Z'), aiRelaunchesAt: [] }],
      humanWritesAt: [new Date('2025-05-05T20:30:00Z')],
    });
    expect(facts.get('ai')?.sends).toEqual([
      { sentAt: new Date('2025-05-05T20:30:00Z'), aiRelaunchesAt: [new Date('2025-05-05T22:00:00Z')] },
    ]);
    expect(facts.get('unknown')).toEqual({
      sends: [],
      humanWritesAt: [new Date('2025-05-05T20:30:00Z')],
    });
  });

  it('gives each PPV to its sender, the AI or the validator once the owner sets the windows', async () => {
    const response = await team.call('PUT', '/payroll/settings', team.owner, {
      payoutDelayBusinessDays: null,
      lateUnlock: { afterSendHours: AFTER_SEND_HOURS, decisiveHours: DECISIVE_HOURS },
    });
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({
      lateUnlock: { afterSendHours: AFTER_SEND_HOURS, decisiveHours: DECISIVE_HOURS },
    });
    await team.recalculate(P1);
    expect(await salesOf(theo)).toEqual(['sale_quiet']);
    expect(await held()).toEqual([
      ['sale_contested', 'late_unlock_contested'],
      ['sale_unknown', 'off_shift'],
    ]);
  });

  it('refuses a window past its bound, and leaves them as they are when the delay alone is sent', async () => {
    const wrong = await team.call('PUT', '/payroll/settings', team.owner, {
      payoutDelayBusinessDays: null,
      lateUnlock: { afterSendHours: 0, decisiveHours: DECISIVE_HOURS },
    });
    expect(wrong.statusCode).toBe(400);
    const delay = await team.call('PUT', '/payroll/settings', team.owner, { payoutDelayBusinessDays: 3 });
    expect(delay.statusCode, delay.body).toBe(200);
    expect(delay.json()).toMatchObject({
      payoutDelayBusinessDays: 3,
      lateUnlock: { afterSendHours: AFTER_SEND_HOURS, decisiveHours: DECISIVE_HOURS },
    });
  });
});
