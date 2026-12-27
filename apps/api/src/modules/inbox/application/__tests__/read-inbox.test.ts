import type { BackupStatus } from '@impera/contracts';
import { describe, expect, it, vi } from 'vitest';

import type { InboxSources } from '../../domain/ports';
import { readInbox } from '../read-inbox';

const NOW = new Date('2026-12-24T12:00:00Z');
const NEVER: BackupStatus = {
  state: 'never',
  lastSucceededAt: null,
  overdueAfterHours: 26,
  lastRun: null,
  lastRestoreTest: null,
  restoreTestFresh: false,
};

const sources = (patch: Partial<InboxSources> = {}): InboxSources => ({
  backup: () => Promise.resolve(NEVER),
  salesFeeds: () => Promise.resolve([]),
  aiSessions: () => Promise.resolve([]),
  ...patch,
});

describe('readInbox', () => {
  it('reads nothing for another role than the owner: these lines are hers alone', async () => {
    const backup = vi.fn(() => Promise.resolve(NEVER));
    for (const role of ['operator', 'creator'] as const) {
      expect(await readInbox(sources({ backup }), role, NOW, vi.fn())).toEqual({ lines: [], unread: [] });
    }
    expect(backup).not.toHaveBeenCalled();
  });

  it('keeps the other lines when one read fails, names it and tells it', async () => {
    const failed = vi.fn();
    const error = new Error('down');
    const inbox = await readInbox(sources({ salesFeeds: () => Promise.reject(error) }), 'owner', NOW, failed);
    expect(inbox.lines.map((line) => line.key)).toEqual(['backup']);
    expect(inbox.unread).toEqual(['sales_feed']);
    expect(failed).toHaveBeenCalledWith('sales_feed', error);
  });
});
