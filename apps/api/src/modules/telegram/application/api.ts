import type {
  ChannelGestureRefusalKind,
  ChannelPlannedPost,
  ChannelPlannedPostId,
  ChannelPostGesture,
  ChannelWeek,
} from '@impera/contracts';
import type {
  ChannelInvite,
  ChannelInviteRefusalKind,
  ChannelRefusal,
  ChannelTryRefusalKind,
  CreatorId,
  LinkPlacement,
  Result,
  TelegramBot,
  TelegramBotId,
  TelegramChannelConfig,
  TelegramChannelView,
  TelegramChatId,
  TelegramOverview,
  TelegramRefusal,
  TriedChannelPost,
  TryChannelPostBody,
} from '@impera/contracts';

import type { DaysIn, InviteArrivals } from '../domain/ports';

import type { Reviewer } from './channel-week';

/** What the routes and other modules use; the jobs are separate (index.ts). */
export interface TelegramApi {
  overview(): Promise<TelegramOverview>;
  addBot(token: string): Promise<Result<TelegramBot, TelegramRefusal>>;
  /** Null when the bot does not exist. */
  replaceToken(id: TelegramBotId, token: string): Promise<Result<TelegramBot, TelegramRefusal> | null>;
  removeBot(id: TelegramBotId): Promise<boolean>;
  listen(id: TelegramBotId): Promise<boolean>;
  /** REG-28: `refused` while the bot still sits in the group. */
  removeChat(id: TelegramChatId, userId: string): Promise<'removed' | 'missing' | 'refused'>;
  /** Her Telegram channel (ADR 0080); null when she does not exist or is archived. */
  channel(creatorId: CreatorId): Promise<TelegramChannelView | null>;
  saveChannel(
    creatorId: CreatorId,
    config: TelegramChannelConfig,
    userId: string,
  ): Promise<Result<TelegramChannelView, ChannelRefusal> | null>;
  /** The invitation to her channel for a place (ADR 0206 § 9), the same each time; null when she is not. */
  channelInvite(
    creatorId: CreatorId,
    place: LinkPlacement,
    userId: string,
  ): Promise<Result<ChannelInvite, ChannelInviteRefusalKind> | null>;
  /** How many came into her channel by each invitation over those days; null when she has no channel. */
  channelArrivals(creatorId: CreatorId, days: DaysIn): Promise<readonly InviteArrivals[] | null>;
  /**
   * A post of her channel written as production will, never sent (ADR 0080 § 7, « Post du canal »); null when she
   * does not exist or is archived.
   */
  tryChannelPost(
    creatorId: CreatorId,
    body: TryChannelPostBody,
  ): Promise<Result<TriedChannelPost, ChannelTryRefusalKind> | null>;
  /** Her channel's week (ADR 0162); null when she does not exist or is archived. */
  channelWeek(creatorId: CreatorId, week: string): Promise<ChannelWeek | null>;
  /** A gesture of the review (§ 3.3); null when the post is not hers. */
  channelGesture(
    creatorId: CreatorId,
    postId: ChannelPlannedPostId,
    gesture: ChannelPostGesture,
    reviewer: Reviewer,
  ): Promise<Result<ChannelPlannedPost, ChannelGestureRefusalKind> | null>;
  /** « Tout valider »: how many posts it validated. */
  validateChannelWeek(creatorId: CreatorId, week: string, reviewer: Reviewer): Promise<number>;
}
