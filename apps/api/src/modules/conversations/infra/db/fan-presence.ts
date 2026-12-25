import type { ConversationDetail } from '@impera/contracts';
import { eq, schema, type Transaction } from '@impera/db';

interface PresenceRow {
  readonly blocked: boolean;
  readonly lastOnlineAt: Date | null;
  readonly readAt: Date;
}

/** Where he stands on the platform, as last read there; `null` before any reading. */
export async function presenceOf(tx: Transaction, fanId: string): Promise<PresenceRow | null> {
  const [row] = await tx
    .select({
      blocked: schema.fanPlatformPresence.blocked,
      lastOnlineAt: schema.fanPlatformPresence.lastOnlineAt,
      readAt: schema.fanPlatformPresence.readAt,
    })
    .from(schema.fanPlatformPresence)
    .where(eq(schema.fanPlatformPresence.fanId, fanId));
  return row ?? null;
}

/** The same, for who opens his conversation. */
export async function presenceViewOf(
  tx: Transaction,
  fanId: string,
): Promise<ConversationDetail['presence']> {
  const row = await presenceOf(tx, fanId);
  return row === null
    ? null
    : { blocked: row.blocked, lastOnlineAt: row.lastOnlineAt?.toISOString() ?? null };
}
