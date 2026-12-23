import { createHash } from 'node:crypto';

import { McpCallRefusalSchema, McpGestureResultSchema } from '@impera/contracts';
import { and, eq, schema, sql, withMember, type Database } from '@impera/db';
import { z } from 'zod';

import type { GestureLedger } from '../../domain/ports';

const { mcpGestures } = schema;

const AnswerSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), result: McpGestureResultSchema }),
  z.strictObject({ ok: z.literal(false), refusal: McpCallRefusalSchema }),
]);

/** The same arguments in another order are the same gesture. */
function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([name, item]) => [name, sorted(item)]),
  );
}

const fingerprintOf = (tool: string, args: unknown): string =>
  createHash('sha256')
    .update(JSON.stringify([tool, sorted(args)]))
    .digest('base64url');

/**
 * `mcp_gestures` (migration 0337): the unique key decides who runs a gesture sent twice at once. The arguments stay out
 * of the base: a title written by an agent is only fingerprinted.
 */
export function createDrizzleGestureLedger(db: Database): GestureLedger {
  return {
    claim: ({ userId, grantId, key, tool, args }) =>
      withMember(db, userId, async (tx) => {
        const fingerprint = fingerprintOf(tool, args);
        const claimed = await tx
          .insert(mcpGestures)
          .values({ grantId, key, tool, fingerprint })
          .onConflictDoNothing()
          .returning({ key: mcpGestures.key });
        if (claimed.length > 0) return { kind: 'new' };
        const [row] = await tx
          .select({ fingerprint: mcpGestures.fingerprint, answer: mcpGestures.answer })
          .from(mcpGestures)
          .where(and(eq(mcpGestures.grantId, grantId), eq(mcpGestures.key, key)));
        if (row === undefined) throw new Error('mcp gesture claimed by another and not readable');
        if (row.fingerprint !== fingerprint) return { kind: 'reused' };
        if (row.answer === null) return { kind: 'unanswered' };
        return { kind: 'answered', answer: AnswerSchema.parse(row.answer) };
      }),

    answer: (userId, grantId, key, answer) =>
      withMember(db, userId, async (tx) => {
        await tx
          .update(mcpGestures)
          .set({ answer, answeredAt: sql`now()` })
          .where(and(eq(mcpGestures.grantId, grantId), eq(mcpGestures.key, key)));
      }),
  };
}
