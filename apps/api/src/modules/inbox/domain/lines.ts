import {
  INBOX_LEVELS,
  type AiSession,
  type BackupStatus,
  type InboxServerKind,
  type InboxServerLine,
  type SalesFeedStatus,
} from '@impera/contracts';

/**
 * « À toi », lot 2 (ADR 0188 § 7): the lines composed by the server, each from the facts its module gives. Pure: whether
 * a line is there, its key (the same as lot 1's, so that a line put aside stays aside) and its level. The words are the
 * screen's.
 */

/**
 * The nightly export: a line while it is late or never done, or while its restore test is stale. Amber: a copy is
 * missing or unproven, not an urgency of a fan (the red stays the urgencies').
 */
export function backupLines(status: BackupStatus): InboxServerLine[] {
  if (status.state === 'ok' && status.restoreTestFresh) return [];
  return [{ kind: 'backup', key: 'backup', level: 'today', status }];
}

/** A platform whose key was refused: no sale comes in, pay's figures stop with them. Red. */
export function salesFeedLines(feeds: readonly SalesFeedStatus[]): InboxServerLine[] {
  return feeds
    .filter((feed) => feed.state === 'needs_reconnect')
    .map((feed) => ({ kind: 'sales_feed', key: `sales-feed-${feed.platform}`, level: 'urgent', feed }));
}

/**
 * Lyah's sessions: red when the token is dead (she neither reads nor answers there), amber when it will not last until
 * the next day's reminder (`endsSoon`, the connector's own notion). A session whose expiry cannot be read says nothing
 * until it dies.
 */
export function aiSessionLines(sessions: readonly AiSession[], now: Date): InboxServerLine[] {
  return sessions.flatMap((session): InboxServerLine[] => {
    const left = session.expiresAt === null ? null : Date.parse(session.expiresAt) - now.getTime();
    const dead = session.state === 'expired' || (left !== null && left <= 0);
    if (!dead && !session.endsSoon) return [];
    return [
      {
        kind: 'ai_session',
        key: `ai-session-${session.platformAccountId}`,
        level: dead ? 'urgent' : 'today',
        session,
      },
    ];
  });
}

/** One kind's read: its lines, or `null` when the read failed. */
export type KindRead = readonly [InboxServerKind, readonly InboxServerLine[] | null];

/**
 * Every line, urgent first, then before tonight, then the rest; inside a level, the order of the kinds as given. A
 * kind whose read failed is named in `unread`, never taken for « nothing waits ».
 */
export function composeInbox(reads: readonly KindRead[]): {
  lines: InboxServerLine[];
  unread: InboxServerKind[];
} {
  const lines = reads.flatMap(([, read]) => read ?? []);
  return {
    lines: INBOX_LEVELS.flatMap((level) => lines.filter((line) => line.level === level)),
    unread: reads.filter(([, read]) => read === null).map(([kind]) => kind),
  };
}
