import {
  PUBLICATION_TEXT_MAX,
  type ChannelPlannedPost,
  type ChannelWeek,
  type PublicationState,
} from '@impera/contracts';

import {
  createPublicationsModule,
  type PublicationsModule,
  type PublicationsSource,
  type SourcedPublication,
} from '../modules/publications';
import type { TelegramModule } from '../modules/telegram';

import type { Routes, Shared } from './shared';

export interface WiredPublications {
  readonly module: PublicationsModule;
  readonly routes: readonly Routes[];
}

/** Where a post of her channel stands, in the screen's words (ADR 0162 § 3: read = a hand on it in the review). */
function stateOf(post: ChannelPlannedPost): PublicationState {
  if (post.state !== 'planned') return post.state;
  return post.review === null ? 'to_review' : 'reviewed';
}

/** The start of a post's text as the list shows it: its words joined, or a poll's question. */
function textOf(post: ChannelPlannedPost): string | null {
  const draft = post.draft;
  if (draft === null) return null;
  const words =
    draft.kind === 'poll' ? draft.question : draft.segments.map((segment) => segment.text).join('');
  const line = words.replace(/\s+/gu, ' ').trim();
  if (line === '') return null;
  return line.length <= PUBLICATION_TEXT_MAX ? line : `${line.slice(0, PUBLICATION_TEXT_MAX - 1)}…`;
}

/** Who read it last, as the review says it: « Validé par Charles », « Modifié par Lou ». */
function reviewedByOf(post: ChannelPlannedPost): string | null {
  return post.review === null || post.review.action === 'removed' ? null : post.review.byName;
}

/** A post of her channel's week (ADR 0162) as the Publications screen reads it. */
export function channelPostAsPublication(post: ChannelPlannedPost, week: ChannelWeek): SourcedPublication {
  return {
    id: `telegram:${post.id}`,
    source: { kind: 'telegram_channel_post', postId: post.id },
    creatorId: post.creatorId,
    network: 'telegram',
    kind: 'channel_post',
    at: post.at,
    day: post.day,
    state: stateOf(post),
    text: textOf(post),
    thumbnail: post.mediaId === null ? null : (week.thumbnails[post.mediaId] ?? null),
    reused: post.repost,
    reviewedBy: reviewedByOf(post),
    reason: post.state === 'skipped' || post.state === 'failed' ? post.reason : null,
  };
}

/** Her Telegram channel's week as a source of the screen; a creator without a channel has none. */
export function telegramPublications(telegram: Pick<TelegramModule, 'channelWeek'>): PublicationsSource {
  return {
    network: 'telegram',
    week: async (creatorId, monday) => {
      const week = await telegram.channelWeek(creatorId, monday);
      return week === null ? [] : week.posts.map((post) => channelPostAsPublication(post, week));
    },
  };
}

/**
 * Publications (ADR 0181): one screen for every network. Today her Telegram channel alone publishes; the Reveal feed
 * and stories (CR-08), Instagram (PUB-02) and X (ADR 0177) are plugged here as each is wired.
 */
export function wirePublications(
  shared: Shared,
  deps: { readonly telegram: TelegramModule | null },
): WiredPublications {
  const sources: PublicationsSource[] = [];
  if (deps.telegram !== null) sources.push(telegramPublications(deps.telegram));
  const module = createPublicationsModule({
    adminDb: shared.adminDb,
    sources,
    requireRole: shared.requireRole,
  });
  return { module, routes: [module.routes] };
}
