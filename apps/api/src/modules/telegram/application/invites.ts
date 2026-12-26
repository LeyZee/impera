import {
  err,
  ok,
  type ChannelInvite,
  type ChannelInviteRefusalKind,
  type CreatorId,
  type LinkPlacement,
  type Result,
  type TelegramChatId,
} from '@impera/contracts';

import type {
  BotChannel,
  BotsStore,
  ChannelsStore,
  DaysIn,
  InviteArrivals,
  InvitesStore,
} from '../domain/ports';

/** The invitations to her channel, one per place her visitors come from (ADR 0206 § 9). */

export interface InvitesDeps {
  readonly bots: BotsStore;
  readonly channels: ChannelsStore;
  readonly invites: InvitesStore;
  readonly telegram: BotChannel;
}

async function chatOf(deps: InvitesDeps, creatorId: CreatorId): Promise<TelegramChatId | null> {
  return (await deps.channels.findChannel(creatorId))?.chatId ?? null;
}

/**
 * The invitation of a place, made by the bot the first time only: asked again, the same address comes back, so what the
 * owner pasted keeps counting. Null when she does not exist or is archived.
 */
export async function inviteFor(
  deps: InvitesDeps,
  creatorId: CreatorId,
  place: LinkPlacement,
  userId: string,
): Promise<Result<ChannelInvite, ChannelInviteRefusalKind> | null> {
  if (!(await deps.channels.creatorActive(creatorId))) return null;
  const chatId = await chatOf(deps, creatorId);
  const chat = chatId === null ? null : await deps.bots.findChat(chatId);
  if (chat === null) return err('no_channel');
  const known = await deps.invites.findInvite(chat.id, place);
  if (known !== null) return ok(known);
  const bot = await deps.bots.findBot(chat.botId);
  if (bot?.token == null || bot.state === 'refused' || chat.membership !== 'member') return err('no_bot');
  // Telegram keeps 32 characters of a name.
  const made = await deps.telegram.createInvite(
    bot.token,
    chat.telegramChatId,
    `Impera ${place}`.slice(0, 32),
  );
  if (made.ok)
    return ok(await deps.invites.saveInvite(chat.id, { place, address: made.value.address }, userId));
  switch (made.failure.kind) {
    case 'unauthorized':
      return err('no_bot');
    case 'forbidden':
    case 'bad_request':
      return err('no_right');
    case 'conflict':
    case 'migrated':
    case 'rate_limited':
    case 'unreachable':
      return err('unreachable');
  }
}

/** Those who came in by each of her invitations over those days; null when she has no channel. */
export async function channelArrivals(
  deps: InvitesDeps,
  creatorId: CreatorId,
  days: DaysIn,
): Promise<readonly InviteArrivals[] | null> {
  const chatId = await chatOf(deps, creatorId);
  return chatId === null ? null : deps.invites.arrivals(chatId, days);
}
