import { enterCreator, eq, schema, sql, type Transaction } from '@impera/db';

const { commissionStatementLines, commissionStatements, platformAccounts, user } = schema;

/**
 * The statements an active manager reaches (Charles, 03/12/2026): his own, and those of a member who is not a manager
 * (04/12/2026) whose every line is on an account of a creator of his own list (`user.creator_ids`). A statement of several creators with one off his list is the
 * owner's alone. One without a line (a carry-over, a bonus alone) holds no figure of a creator: every active manager
 * reaches it, as before. The owner and a member are not bounded here: the policies already give the first the team's
 * and the second his own.
 *
 * Read in the caller's `withMember` transaction, before what it reads next: the accounts are read creator by creator
 * (their policy holds them to one), and the transaction is left on no creator.
 */
export async function managerReach(
  tx: Transaction,
  userId: string,
  ownMemberId: string | null,
): Promise<ReturnType<typeof sql>> {
  const [row] = await tx.select({ creatorIds: user.creatorIds }).from(user).where(eq(user.id, userId));
  const creatorIds = row?.creatorIds ?? [];
  const accountIds: string[] = [];
  for (const creatorId of creatorIds) {
    await enterCreator(tx, creatorId, creatorIds);
    const accounts = await tx
      .select({ id: platformAccounts.id })
      .from(platformAccounts)
      .where(eq(platformAccounts.creatorId, creatorId));
    accountIds.push(...accounts.map((account) => account.id));
  }
  if (creatorIds.length > 0) await tx.execute(sql`select set_config('app.creator_id', '', true)`);
  const own = ownMemberId === null ? sql`false` : sql`${commissionStatements.memberId} = ${ownMemberId}`;
  const ofStatement = sql`${commissionStatementLines.statementId} = ${commissionStatements.id} and ${commissionStatementLines.revision} = ${commissionStatements.revision}`;
  const offList =
    accountIds.length === 0
      ? sql`true`
      : sql`${commissionStatementLines.platformAccountId} not in (${sql.join(
          accountIds.map((id) => sql`${id}::uuid`),
          sql`, `,
        )})`;
  // Another manager's statement is the owner's alone, whatever its creators (Charles, 04/12/2026).
  const ofManager = sql`exists (select 1 from team_members m where m.id = ${commissionStatements.memberId} and m.team_role = 'manager')`;
  return sql`(${own} or (not ${ofManager} and not exists (select 1 from ${commissionStatementLines} where ${ofStatement} and ${offList})))`;
}
