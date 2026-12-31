import type { ConnectorSend, SendJournal, SentStep } from '../../domain/ports';

/**
 * `connector_sends` in memory, for the adapter's unit and contract tests: the same rules as the table (one row per
 * key, its first start kept, Reveal's id set once). The integration tests run the real table.
 */
export class MemorySendJournal implements SendJournal {
  readonly rows = new Map<string, ConnectorSend>();
  private readonly refused = new Set<string>();

  find(key: string): Promise<ConnectorSend | null> {
    return Promise.resolve(this.refused.has(key) ? null : (this.rows.get(key) ?? null));
  }

  begin(send: Omit<ConnectorSend, 'platformMessageId' | 'sentAt'>): Promise<ConnectorSend> {
    const kept = this.refused.delete(send.idempotencyKey) ? undefined : this.rows.get(send.idempotencyKey);
    const row = kept ?? { ...send, platformMessageId: null, sentAt: null };
    this.rows.set(send.idempotencyKey, row);
    return Promise.resolve(row);
  }

  settle(key: string, platformMessageId: string, sentAt: Date): Promise<void> {
    const row = this.rows.get(key);
    if (row?.platformMessageId === null) {
      this.rows.set(key, { ...row, platformMessageId, sentAt });
    }
    return Promise.resolve();
  }

  refuse(key: string): Promise<void> {
    this.refused.add(key);
    return Promise.resolve();
  }

  /** The platform ids of what he bought. */
  readonly paid = new Set<string>();

  stepsIn(conversationId: string): Promise<readonly SentStep[]> {
    return Promise.resolve(
      [...this.rows.values()].flatMap((row) =>
        row.platformConversationId === conversationId &&
        row.scriptRef !== null &&
        !this.refused.has(row.idempotencyKey)
          ? [
              {
                idempotencyKey: row.idempotencyKey,
                platformMessageId: row.platformMessageId,
                via: row.via,
                stepRef: row.scriptRef,
                isPaid: row.platformMessageId !== null && this.paid.has(row.platformMessageId),
              },
            ]
          : [],
      ),
    );
  }

  countByKey(since: Date): Promise<number> {
    const asked = [...this.rows.values()].filter((row) => row.via === 'key' && row.startedAt >= since);
    return Promise.resolve(asked.length);
  }

  ownIds(conversationId: string, ids: readonly string[]): Promise<ReadonlySet<string>> {
    const own = [...this.rows.values()]
      .filter((row) => row.platformConversationId === conversationId)
      .flatMap((row) => (row.platformMessageId === null ? [] : [row.platformMessageId]));
    return Promise.resolve(new Set(ids.filter((id) => own.includes(id))));
  }
}
