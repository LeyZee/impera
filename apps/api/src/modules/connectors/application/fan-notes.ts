import type { ConversationSnapshot } from '@impera/contracts';

import type { KeyConversationReader, KeyLinkedAccount } from '../domain/key-reading';
import type { Clock, ConnectorAccount, FanNoteStore, JobLogger } from '../domain/ports';

/**
 * What a list of conversations says of its fans, kept with them (ADR 0018, avenants du 25/12/2026): the team's note, and
 * where he stands on the platform. After the messages: a new fan exists by then. Never logged.
 */
export async function keepFans(
  store: FanNoteStore | undefined,
  account: Pick<ConnectorAccount, 'id' | 'creatorId'>,
  snapshots: readonly Pick<ConversationSnapshot, 'fanRef' | 'note' | 'fanPresence'>[],
): Promise<void> {
  if (store === undefined) return;
  const key = { creatorId: account.creatorId, platformAccountId: account.id };
  const notes = snapshots.flatMap(({ fanRef, note }) =>
    note === undefined ? [] : [{ platformFanId: fanRef.id, note }],
  );
  if (notes.length > 0) await store.keepPlatformNotes(key, notes);
  const presence = snapshots.flatMap(({ fanRef, fanPresence }) =>
    fanPresence === undefined
      ? []
      : [
          {
            platformFanId: fanRef.id,
            blocked: fanPresence.blocked,
            lastOnlineAt: fanPresence.lastOnlineAt === null ? null : new Date(fanPresence.lastOnlineAt),
          },
        ],
  );
  if (presence.length > 0) await store.keepPresence(key, presence);
}

/** Read whole every six hours: the lists the polls read already bring what changes for the fans who talk. */
const EVERY_MS = 6 * 3_600_000;
/** A bound on one reading, far above an account's conversations: past it the platform's pages do not end. */
const PAGES_MAX = 200;

/**
 * `connector.read_fan_notes`, each hour (ADR 0018, avenant du 25/12/2026): the note of every fan of each linked account
 * and where he stands, read with the agency key, for those who have not talked since, whom she will write to first. A page is kept as soon as
 * it is read; one that fails leaves the rest to the next hour, from the start.
 */
export function createReadFanNotesJob(deps: {
  /** The accounts whose linked model is the very one of their session: another model's notes are never hers. */
  readonly accounts: () => Promise<readonly KeyLinkedAccount[]>;
  readonly readerOf: (account: KeyLinkedAccount) => Promise<Pick<KeyConversationReader, 'fansPage'> | null>;
  readonly store: FanNoteStore;
  readonly clock: Clock;
}) {
  // Kept in this process: a restart reads the notes once more.
  const readAt = new Map<string, number>();

  async function readOne(account: KeyLinkedAccount, logger: JobLogger): Promise<void> {
    const reader = await deps.readerOf(account);
    if (reader === null) return;
    const now = deps.clock.now().getTime();
    let after: string | null = null;
    for (let page = 0; page < PAGES_MAX; page += 1) {
      const read: Awaited<ReturnType<KeyConversationReader['fansPage']>> = await reader.fansPage(after);
      if (!read.ok) {
        // The kind and the place, never a value of the answer.
        logger.warn({ platformAccountId: account.id, page, ...read.failure }, 'fan notes: not read whole');
        return;
      }
      await keepFans(deps.store, account, read.value.fans);
      after = read.value.next;
      if (after === null) break;
    }
    readAt.set(account.id, now);
    logger.info({ platformAccountId: account.id }, 'fan notes: read');
  }

  return async (logger: JobLogger): Promise<void> => {
    for (const account of await deps.accounts()) {
      const last = readAt.get(account.id);
      if (last === undefined || deps.clock.now().getTime() - last >= EVERY_MS) await readOne(account, logger);
    }
  };
}
