import { sql } from '@impera/db';

/** A piece of SQL, as `sql` builds it. */
type SQL = ReturnType<typeof sql>;

/**
 * Nobody writes to him because of his age, as `ageMutedOf` reads it (ADR 0178 § 2 and § 7): a real doubt, or « Bloquer
 * et signaler » decided; never a weak signal alone. One rule for every list that says who waits for an answer.
 */
export const ageMutedSql = (flags: SQL): SQL =>
  sql`((${flags} ? 'ageDisputed' and (${flags}->'ageDisputed'->>'weak') is distinct from 'true')
  or ${flags} ? 'minorReport')`;
