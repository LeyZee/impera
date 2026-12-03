import { PayPeriodSchema, type TeamMember } from '@impera/contracts';
import { eq, schema } from '@impera/db';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { startPayrollTeam, type PayrollTeam } from './support/payroll-team';

/** A period of 2025: it has ended. */
const P1 = PayPeriodSchema.parse('2025-05-01');

describe('Équipe › Paie : un manager et les relevés des créatrices de sa liste (Charles, 03/12/2026)', () => {
  let team: PayrollTeam;
  let theo: TeamMember;
  let lou: TeamMember;
  let zoe: TeamMember;
  let iris: TeamMember;
  let irisCookie: string;

  const period = async (cookie: string) => {
    const response = await team.call('GET', `/payroll/periods/${P1}`, cookie);
    expect(response.statusCode, response.body).toBe(200);
    const body: { statements: { memberId: string }[] } = response.json();
    return body.statements.map((one) => one.memberId).toSorted();
  };
  const drafts = async (cookie: string) => {
    const response = await team.call('GET', '/payroll/periods', cookie);
    expect(response.statusCode, response.body).toBe(200);
    const body: { items: { window: { period: string }; statements: { draft: number } }[] } = response.json();
    return body.items.find((item) => item.window.period === P1)?.statements.draft ?? 0;
  };

  beforeAll(async () => {
    team = await startPayrollTeam(inject('pgSuperuserUrl'));
    ({ member: theo } = await team.addMember('theo@example.test', 'Théo'));
    ({ member: lou } = await team.addMember('lou@example.test', 'Lou'));
    ({ member: zoe } = await team.addMember('zoe@example.test', 'Zoé'));
    ({ member: iris, cookie: irisCookie } = await team.addMember('iris@example.test', 'Iris', 'manager'));
    // Iris follows Anna alone.
    await team.test.admin.db
      .update(schema.user)
      .set({ creatorIds: [team.anna] })
      .where(eq(schema.user.id, iris.userId));
    // Théo sold on Anna, Lou on Béa, Zoé on both, Iris herself on Béa.
    await team.report(theo, P1, 10_000);
    await team.report(lou, P1, 5_000, { account: team.beas });
    await team.report(zoe, P1, 4_000);
    await team.report(zoe, P1, 3_000, { account: team.beas });
    await team.report(iris, P1, 2_000, { account: team.beas });
    await team.recalculate(P1);
  });

  afterAll(async () => {
    await team.close();
  });

  it('shows her the statements whose every creator is on her list, and her own', async () => {
    expect(await period(team.owner)).toEqual([theo.id, lou.id, zoe.id, iris.id].toSorted());
    expect(await period(irisCookie)).toEqual([theo.id, iris.id].toSorted());
    // Her list of periods counts what she reaches, never the team's.
    expect(await drafts(team.owner)).toBe(4);
    expect(await drafts(irisCookie)).toBe(2);
  });

  it('lets her validate one of her list, never one with a creator off it, which she does not find', async () => {
    for (const hidden of [lou, zoe]) {
      const refused = await team.validate(irisCookie, hidden, P1);
      expect(refused.statusCode, refused.body).toBe(404);
      expect(team.refusal(refused).code).toBe('commission_statement_not_found');
      expect((await team.statementOf(hidden, P1)).status).toBe('draft');
    }
    const validated = await team.validate(irisCookie, theo, P1);
    expect(validated.statusCode, validated.body).toBe(200);
    expect((await team.statementOf(theo, P1)).status).toBe('validated');
    // The owner validates the others, hers included: her own is never hers to validate.
    expect((await team.validate(irisCookie, iris, P1)).statusCode).toBe(403);
    for (const other of [lou, zoe, iris]) {
      const done = await team.validate(team.owner, other, P1);
      expect(done.statusCode, done.body).toBe(200);
    }
  });
});
