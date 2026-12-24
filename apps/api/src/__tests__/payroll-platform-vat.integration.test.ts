import {
  AccountPayRulesListSchema,
  newId,
  PayPeriodSchema,
  SalesLineIdSchema,
  UserIdSchema,
  type TeamMember,
} from '@impera/contracts';
import { and, eq, schema } from '@impera/db';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { startPayrollTeam, type PayrollTeam } from './support/payroll-team';

// Everything below is invented (ADR 0010). Periods of 2025: they have ended.
const P1 = PayPeriodSchema.parse('2025-05-01');
const P2 = PayPeriodSchema.parse('2025-05-16');

/**
 * The VAT of pay is the one the platform read (Charles, 04/12/2026, recette L01-16): a declared report counts with the
 * VAT the platform took off its account's sales of the same fortnight; the rules' own VAT (0 % here) only fills a
 * fortnight where it read none.
 */
describe('Équipe › Paie : la TVA lue par la plateforme (L01-16)', () => {
  let team: PayrollTeam;
  let theo: TeamMember;

  const lineOf = async (period: string) => {
    const statement = await team.statementOf(theo, PayPeriodSchema.parse(period));
    const [line] = await team.test.admin.db
      .select()
      .from(schema.commissionStatementLines)
      .where(
        and(
          eq(schema.commissionStatementLines.statementId, statement.id),
          eq(schema.commissionStatementLines.revision, statement.revision),
        ),
      );
    return line;
  };

  beforeAll(async () => {
    team = await startPayrollTeam(inject('pgSuperuserUrl'));
    ({ member: theo } = await team.addMember('theo@example.test', 'Théo'));
    // In P1 the platform read 20 % on Anna's account: 120 paid, 100 without VAT. Nothing read in P2.
    await team.test.admin.db.insert(schema.platformSales).values({
      id: newId(SalesLineIdSchema),
      creatorId: team.anna,
      platformAccountId: team.annas,
      platform: 'reveal',
      platformSaleId: 'sale_vat_p1',
      event: 'sale',
      saleType: 'ppv',
      status: 'paid',
      occurredAt: new Date('2025-05-05T10:00:00Z'),
      platformModelId: 'model_test_01',
      platformChatterId: null,
      platformFanId: null,
      currency: 'EUR',
      grossInclVatMinor: 12_000,
      grossExclVatMinor: 10_000,
      netMinor: 8_000,
      agencyMinor: 4_000,
      creatorMinor: 4_000,
      position: 'sale_vat_p1:sale',
      inputsHash: 'hash_test',
      recordedAt: new Date('2025-05-05T10:00:00Z'),
    });
    await team.report(theo, P1, 12_000);
    await team.report(theo, P2, 12_000);
  });

  afterAll(async () => {
    await team.close();
  });

  it('takes the VAT the platform read on the fortnight, and the rules’ where it read none', async () => {
    await team.recalculate(P1);
    expect(await lineOf(P1)).toMatchObject({ vatBps: 2_000, grossMinor: 12_000, exclVatMinor: 10_000 });
    await team.recalculate(P2);
    expect(await lineOf(P2)).toMatchObject({ vatBps: 0, grossMinor: 12_000, exclVatMinor: 12_000 });
  });

  // Recette du 23/12: « Mes records » said a net without the VAT the same fortnight's statement took off.
  it('gives the member’s own figures and the game the VAT of the statement', async () => {
    const own = await team.app.modules.scheduling.game.ownValidatedShifts(UserIdSchema.parse(theo.userId));
    expect(own.map((shift) => [shift.period, shift.grossMinor, shift.vatBps])).toEqual([
      [P1, 12_000, 2_000],
      [P2, 12_000, 0],
    ]);
  });

  it('reads the same VAT when the owner validates, as her member creator by creator (Sécurité, #1156)', async () => {
    await team.recalculate(P1);
    expect((await team.validate(team.owner, theo, P1)).statusCode).toBe(200);
    expect(await lineOf(P1)).toMatchObject({ vatBps: 2_000, grossMinor: 12_000, exclVatMinor: 10_000 });
  });
  it('keeps the owner’s sample of the read VAT, and says how many sales the fortnight read (L01-16)', async () => {
    const { cookie: manager } = await team.addMember('nora@example.test', 'Nora', 'manager');
    // Nothing set: no sample, nothing said.
    const before = AccountPayRulesListSchema.parse(
      (await team.call('GET', '/team/pay-rules', team.owner)).json(),
    );
    expect(before.vatMinSales).toBeNull();
    // The owner alone sets it (an invented figure); a manager reads it and is refused the write.
    expect((await team.call('PUT', '/scheduling/vat-sample', manager, { minSales: 9 })).statusCode).toBe(403);
    const put = await team.call('PUT', '/scheduling/vat-sample', team.owner, { minSales: 9 });
    expect(put.statusCode).toBe(200);
    expect((await team.call('GET', '/scheduling/vat-sample', manager)).json()).toEqual({ minSales: 9 });
    expect((await team.call('PUT', '/scheduling/vat-sample', team.owner, { minSales: 0 })).statusCode).toBe(
      400,
    );
    // One sale read now on Anna's account: the fortnight running counts it, for the owner alone.
    await team.test.admin.db.insert(schema.platformSales).values({
      id: newId(SalesLineIdSchema),
      creatorId: team.anna,
      platformAccountId: team.annas,
      platform: 'reveal',
      platformSaleId: 'sale_vat_now',
      event: 'sale',
      saleType: 'ppv',
      status: 'paid',
      occurredAt: new Date(),
      platformModelId: 'model_test_01',
      platformChatterId: null,
      platformFanId: null,
      currency: 'EUR',
      grossInclVatMinor: 1_200,
      grossExclVatMinor: 1_000,
      netMinor: 800,
      agencyMinor: 400,
      creatorMinor: 400,
      position: 'sale_vat_now:sale',
      inputsHash: 'hash_test',
      recordedAt: new Date(),
    });
    const owner = AccountPayRulesListSchema.parse(
      (await team.call('GET', '/team/pay-rules', team.owner)).json(),
    );
    expect(owner.vatMinSales).toBe(9);
    const annas = owner.accounts.find((entry) => entry.account.id === team.annas);
    const beas = owner.accounts.find((entry) => entry.account.id === team.beas);
    expect(annas?.fortnightSales).toBe(1);
    expect(beas?.fortnightSales).toBe(0);
    const read = AccountPayRulesListSchema.parse((await team.call('GET', '/team/pay-rules', manager)).json());
    expect(read.accounts.every((entry) => entry.fortnightSales === null)).toBe(true);
  });
});
