import type { InboxList, InboxServerKind, InboxServerLine, UserRole } from '@impera/contracts';

import { aiSessionLines, backupLines, composeInbox, salesFeedLines, type KindRead } from '../domain/lines';
import type { InboxSources } from '../domain/ports';

/**
 * The reader's lines (ADR 0188, lot 2). The kinds composed here are the owner's alone, as their reads are: any other
 * role gets none of them. Each read stands alone: one that fails is named in `unread` and told to `failed`, the others
 * still show.
 */
export async function readInbox(
  sources: InboxSources,
  role: UserRole,
  now: Date,
  failed: (kind: InboxServerKind, error: unknown) => void,
): Promise<InboxList> {
  if (role !== 'owner') return { lines: [], unread: [] };
  const read = async (kind: InboxServerKind, lines: () => Promise<InboxServerLine[]>): Promise<KindRead> => {
    try {
      return [kind, await lines()];
    } catch (error) {
      failed(kind, error);
      return [kind, null];
    }
  };
  return composeInbox(
    await Promise.all([
      read('sales_feed', async () => salesFeedLines(await sources.salesFeeds())),
      read('ai_session', async () => aiSessionLines(await sources.aiSessions(), now)),
      read('backup', async () => backupLines(await sources.backup())),
    ]),
  );
}
