import type {
  CreatorId,
  Platform,
  SenderLabelLinkBody,
  SenderLabelLinkId,
  SenderLabelsView,
  SenderLabelTarget,
  UserId,
} from '@impera/contracts';

import { MemberNotFound, SenderLabelLinkNotFound, SenderLabelsForbidden } from '../domain/errors';
import { attributionOf } from '../domain/message-sender';

/** A name seen on a creator's human messages, as the store reads it. */
interface SeenLabel {
  readonly platform: Platform;
  readonly senderLabel: string;
  readonly messages: number;
  readonly lastAt: Date;
}

/** One of the owner's links, as the store reads it. */
export interface StoredLabelLink {
  readonly id: SenderLabelLinkId;
  readonly platform: Platform;
  readonly senderLabel: string;
  readonly target: SenderLabelTarget;
}

/** The `team` side of the names on messages (migration 0318): the owner alone, the policies say it again. */
export interface SenderLabelStore {
  /** The names on her human messages and the owner's links of them; `null` for anyone but the owner. */
  labels(
    userId: UserId,
    creatorId: CreatorId,
  ): Promise<{ readonly seen: readonly SeenLabel[]; readonly links: readonly StoredLabelLink[] } | null>;
  /** Poses a link; posing it again changes nothing. */
  link(userId: UserId, body: SenderLabelLinkBody): Promise<'linked' | 'member_not_found' | 'forbidden'>;
  /** Removes a link; the name's messages are attributed again by what links remain. */
  unlink(userId: UserId, linkId: SenderLabelLinkId): Promise<'unlinked' | 'not_found' | 'forbidden'>;
}

export interface SenderLabelService {
  /** `GET /v1/team/sender-labels`: each name with its links and what they make of it (ADR 0170 § 7). */
  labels(userId: UserId, creatorId: CreatorId): Promise<SenderLabelsView>;
  link(userId: UserId, body: SenderLabelLinkBody): Promise<void>;
  unlink(userId: UserId, linkId: SenderLabelLinkId): Promise<void>;
}

const keyOf = (platform: Platform, senderLabel: string): string => JSON.stringify([platform, senderLabel]);

export function createSenderLabelService(store: SenderLabelStore): SenderLabelService {
  return {
    async labels(userId, creatorId) {
      const read = await store.labels(userId, creatorId);
      if (read === null) throw new SenderLabelsForbidden();
      const byLabel = new Map<string, StoredLabelLink[]>();
      for (const link of read.links) {
        const key = keyOf(link.platform, link.senderLabel);
        byLabel.set(key, [...(byLabel.get(key) ?? []), link]);
      }
      return {
        labels: read.seen.map((seen) => {
          const links = byLabel.get(keyOf(seen.platform, seen.senderLabel)) ?? [];
          return {
            platform: seen.platform,
            senderLabel: seen.senderLabel,
            messages: seen.messages,
            lastAt: seen.lastAt.toISOString(),
            links: links.map((link) => ({ linkId: link.id, target: link.target })),
            attribution: attributionOf(links.map((link) => link.target)),
          };
        }),
      };
    },

    async link(userId, body) {
      const done = await store.link(userId, body);
      if (done === 'forbidden') throw new SenderLabelsForbidden();
      if (done === 'member_not_found') throw new MemberNotFound();
    },

    async unlink(userId, linkId) {
      const done = await store.unlink(userId, linkId);
      if (done === 'forbidden') throw new SenderLabelsForbidden();
      if (done === 'not_found') throw new SenderLabelLinkNotFound();
    },
  };
}
