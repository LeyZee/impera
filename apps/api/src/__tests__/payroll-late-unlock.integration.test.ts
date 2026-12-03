import {
  AccountPayRulesIdSchema,
  ConversationIdSchema,
  DraftIdSchema,
  FanIdSchema,
  HeldSalesSchema,
  MessageIdSchema,
  PlatformScriptIdSchema,
  newId,
  PayPeriodSchema,
  SalesLineIdSchema,
  ScriptRunIdSchema,
  ShiftIdSchema,
  type TeamMember,
} from '@impera/contracts';
import { and, eq, schema } from '@impera/db';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { ppvSendsForPay, unpaidPpvsForRelaunch } from '../modules/conversations';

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
    values: {
      at: string;
      author: 'human' | 'ai';
      price?: number;
      draftId?: string;
      media?: readonly string[];
      paid?: boolean;
    },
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
        platformMedia: (values.media ?? []).map((ref) => ({
          ref: { platform: 'reveal' as const, id: ref },
          kind: 'image' as const,
          isLocked: true,
        })),
        isPaid: values.paid ?? false,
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

  it('tells the AI which unpaid PPV is a script’s, and never one it cannot tell (ADR 0101 § 27)', async () => {
    const db = team.test.admin.db;
    const conversation = await fan(9);
    // In her catalogue: a step of a script carries this media.
    const scriptId = newId(PlatformScriptIdSchema);
    await db.insert(schema.platformScripts).values({
      id: scriptId,
      creatorId: team.anna,
      platformAccountId: team.annas,
      platformScriptRef: 'script_test_1',
      name: 'Script inventé',
      fingerprint: 'fingerprint_test',
      syncedAt: new Date('2025-05-01T00:00:00Z'),
      versionAt: new Date('2025-05-01T00:00:00Z'),
    });
    await db.insert(schema.platformScriptSteps).values({
      platformScriptId: scriptId,
      creatorId: team.anna,
      position: 0,
      platformStepRef: 'step_test_1',
      platformIndex: 0,
      name: 'Étape inventée',
      text: '',
      priceMinor: 2_500,
      currency: 'EUR',
    });
    await db.insert(schema.platformScriptStepMedia).values({
      platformScriptId: scriptId,
      creatorId: team.anna,
      position: 0,
      role: 'sold',
      rank: 0,
      platformMediaRef: 'media_of_script',
      kind: 'image',
    });
    const fromCatalogue = await message(conversation, {
      at: '2025-05-06T10:00:00Z',
      author: 'human',
      price: 2_500,
      media: ['media_of_script'],
    });
    // A step of his own script run, sent at the same price a minute apart.
    await db.insert(schema.scriptRuns).values({
      id: newId(ScriptRunIdSchema),
      creatorId: team.anna,
      conversationId: conversation,
      scriptRef: 'script_test_2',
      status: 'refused',
      steps: [
        {
          stepIndex: 1,
          kind: 'paid',
          outcome: 'sent',
          priceMinor: 3_000,
          sentAt: '2025-05-06T11:01:00.000Z',
          at: '2025-05-06T11:01:00.000Z',
        },
      ],
      startedAt: new Date('2025-05-06T10:55:00Z'),
      endedAt: new Date('2025-05-06T12:00:00Z'),
    });
    const fromRun = await message(conversation, {
      at: '2025-05-06T11:00:00Z',
      author: 'ai',
      price: 3_000,
      media: ['media_of_run'],
    });
    const unknown = await message(conversation, {
      at: '2025-05-06T12:00:00Z',
      author: 'human',
      price: 1_000,
    });
    const free = await message(conversation, {
      at: '2025-05-06T13:00:00Z',
      author: 'human',
      price: 1_800,
      media: ['media_free'],
    });
    await relaunch(conversation, free, '2025-05-06T14:00:00Z');
    // Bought, or out of the window: not read.
    await message(conversation, {
      at: '2025-05-06T13:30:00Z',
      author: 'human',
      price: 1_200,
      media: ['media_bought'],
      paid: true,
    });
    await message(conversation, {
      at: '2025-05-04T13:00:00Z',
      author: 'human',
      price: 900,
      media: ['media_old'],
    });

    const read = await db.transaction((tx) =>
      unpaidPpvsForRelaunch(tx, conversation, new Date('2025-05-05T00:00:00Z'), 5),
    );
    expect(read.map((one) => [one.messageId, one.inScript, one.relaunched])).toEqual([
      [free, false, true],
      [unknown, null, false],
      [fromRun, true, false],
      [fromCatalogue, true, false],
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
