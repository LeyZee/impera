import {
  foldPseudonym,
  type ConversationId,
  type CreatorId,
  type FanId,
  type SilentFan,
  type SilentFans,
  type SilentFansQuery,
  type SilentGroup,
} from '@impera/contracts';

import type { SubscriberFacts } from './ports';

const RECENT_MS = 7 * 86_400_000;

/** A subscriber of now whom somebody may write to, with what Impera holds of him. */
export interface Subscriber {
  readonly subscribedAt: Date;
  /** `null`, his conversation is not read, or not from its start: he may have written before. */
  readonly conversation: {
    readonly id: ConversationId;
    readonly fanId: FanId;
    readonly displayName: string;
    /** Words of his or an opener he tapped. */
    readonly wrote: boolean;
    /** The welcome's last message is still to leave. */
    readonly beingWelcomed: boolean;
    readonly contactedAt: Date | null;
    readonly heldBy: { readonly userId: string; readonly name: string | null; readonly since: Date } | null;
  } | null;
}

const groupOf = (fan: SilentFan, now: Date): SilentGroup => {
  if (fan.contactedAt !== null) return 'contacted';
  return now.getTime() - Date.parse(fan.subscribedAt) < RECENT_MS ? 'recent' : 'older';
};

/** Who never wrote, across her or several creators: a list not read lately says nothing of anyone. */
export function silentFans(
  facts: readonly (SubscriberFacts & { readonly creatorId: CreatorId })[],
  userId: string,
  query: Pick<SilentFansQuery, 'q' | SilentGroup>,
  now: Date,
): SilentFans {
  const wanted = foldPseudonym(query.q ?? '');
  const groups: Record<SilentGroup, SilentFan[]> = { recent: [], older: [], contacted: [] };
  const creators = facts.map(({ creatorId, read, subscribers }) => {
    let unknown = 0;
    for (const { subscribedAt, conversation } of read === 'ok' ? subscribers : []) {
      if (conversation === null) {
        unknown += 1;
        continue;
      }
      if (conversation.wrote || conversation.beingWelcomed) continue;
      if (!foldPseudonym(conversation.displayName).includes(wanted)) continue;
      const { heldBy } = conversation;
      const fan: SilentFan = {
        fanId: conversation.fanId,
        conversationId: conversation.id,
        creatorId,
        displayName: conversation.displayName,
        subscribedAt: subscribedAt.toISOString(),
        contactedAt: conversation.contactedAt?.toISOString() ?? null,
        heldBy:
          heldBy === null
            ? null
            : { you: heldBy.userId === userId, name: heldBy.name, since: heldBy.since.toISOString() },
      };
      groups[groupOf(fan, now)].push(fan);
    }
    return { creatorId, read, unknown };
  });
  const latest = (group: SilentGroup): SilentFan[] =>
    groups[group].sort((a, b) => b.subscribedAt.localeCompare(a.subscribedAt)).slice(0, query[group]);
  return {
    creators,
    counts: {
      recent: groups.recent.length,
      older: groups.older.length,
      contacted: groups.contacted.length,
    },
    recent: latest('recent'),
    older: latest('older'),
    contacted: latest('contacted'),
  };
}
