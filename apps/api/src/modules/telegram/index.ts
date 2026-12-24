/**
 * Public entry point of the `telegram` module (ADR 0002, ADR 0080). Other modules import this file only. Since the
 * 27/11/2026, Telegram serves the creators' channels only: the bots that post there and the channels they find. The
 * agency's alerts, digests and private chats left for the Impera notifications (`alerts` module).
 */
import type { TelegramBotId } from '@impera/contracts';
import { parseEncryptionKeys, type Database, type EncryptionKey } from '@impera/db';
import type { LlmGateway } from '@impera/llm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type { TelegramApi } from './application/api';
import { channelView, saveChannel } from './application/channel';
import { tryChannelPost } from './application/channel-post';
import {
  applyGesture,
  channelWeek,
  planWeeks,
  previewDue,
  refreshEve,
  sendDue,
  validateWeek,
  writeTexts,
  type ChannelWeekDeps,
} from './application/channel-week';
import { channelArrivals, inviteFor, type InvitesDeps } from './application/invites';
import { dispatchPolls, pollBot } from './application/poll';
import {
  addBot,
  listen,
  overview,
  removeBot,
  removeChat,
  replaceToken,
  type SettingsDeps,
} from './application/settings';
import { TelegramChannelsUnavailable, TelegramChannelWriterUnavailable } from './domain/errors';
import type {
  BotChannel,
  BotsStore,
  ChannelLinksSource,
  ChannelPersonaSource,
  ChannelsStore,
  InvitesStore,
} from './domain/ports';
import type { ChannelPreview, ChannelVisualsSource, ChannelWeekStore } from './domain/week-ports';
import { channelVoiceOf } from './infra/channel-voice';
import { createChannelWeekStore } from './infra/channel-week.store';
import { createPostgresChannelsStore } from './infra/channels.store';
import { createPostgresInvitesStore } from './infra/invites.store';
import { createPostgresTelegramStore, type ResealReport } from './infra/postgres.store';
import { createTelegramRoutes, type TelegramRoutesOptions } from './infra/routes';
import { createTelegramApi } from './infra/telegram-api';

export type { ChannelLinksSource, ChannelPersonaSource } from './domain/ports';
export type { ChannelPreview, ChannelVisualsSource } from './domain/week-ports';

export interface TelegramDeps {
  readonly bots: BotsStore;
  readonly channel: BotChannel;
  /** ADR 0080: the creators' channels; without it, the channel routes answer 503. */
  readonly channels?: ChannelsStore;
  /** Her redirect links where they are kept since INS-03; without it, the links of the channel's setting are read. */
  readonly channelLinks?: ChannelLinksSource;
  /** ADR 0206 § 9: the invitations to her channel; without it, their routes answer 503. */
  readonly invites?: InvitesStore;
  readonly clock?: { now(): Date };
  /** Re-seals the tokens with the newest key at start (rotation); absent in tests. */
  readonly resealTokens?: () => Promise<ResealReport>;
  /** ADR 0080 § 5: her persona and the voice that write her channel's posts; without them, nothing is written. */
  readonly channelWriter?: ChannelWriter;
  /** ADR 0162: her channel's week and the visuals the code allows; without them, nothing is planned or sent. */
  readonly channelWeek?: ChannelWeekStore;
  readonly channelVisuals?: ChannelVisualsSource;
  /** ADR 0162 § 3.2: the owners' notification before a post leaves; without it, no preview. */
  readonly channelPreview?: ChannelPreview;
}

/** Her persona with her guards (from `agent`) and the gateway's voice, wired by the composition root. */
interface ChannelWriter {
  readonly persona: ChannelPersonaSource;
  readonly gateway: Pick<LlmGateway, 'channelPost'>;
}

/** The job handlers, one per `telegram.*` job (TELEGRAM_JOB_PAYLOADS); the worker wires them. */
interface TelegramJobs {
  dispatchPolls(): Promise<number>;
  pollUpdates(botId: TelegramBotId, waitSeconds: number): Promise<void>;
  /** ADR 0162, hourly: plans the weeks, refreshes the day before, writes the texts ahead. */
  channelWeek(): Promise<number>;
  /** ADR 0162, each minute: the posts whose hour has come. */
  channelSend(): Promise<number>;
}

export interface TelegramModule extends TelegramApi {
  readonly name: 'telegram';
  readonly jobs: TelegramJobs;
  /** Re-seals tokens left on an older encryption key; call once at start-up. */
  readonly start: () => Promise<ResealReport>;
  /** `/v1/settings/telegram`, behind the guards given here. */
  readonly routes: (options: TelegramRoutesOptions) => FastifyPluginAsyncZod;
}

export function createTelegramModule(deps: TelegramDeps): TelegramModule {
  const clock = deps.clock ?? { now: () => new Date() };
  const base: SettingsDeps = { bots: deps.bots, channel: deps.channel };
  const channels = deps.channels;
  const links = deps.channelLinks === undefined ? {} : { links: deps.channelLinks };
  const writer = deps.channelWriter;
  const weekDeps: ChannelWeekDeps | null =
    channels === undefined ||
    writer === undefined ||
    deps.channelWeek === undefined ||
    deps.channelVisuals === undefined
      ? null
      : {
          bots: deps.bots,
          channels,
          ...links,
          persona: writer.persona,
          voice: channelVoiceOf(writer.gateway),
          week: deps.channelWeek,
          telegram: deps.channel,
          visuals: deps.channelVisuals,
          ...(deps.channelPreview !== undefined && { preview: deps.channelPreview }),
        };
  const withWeek = <T>(run: (week: ChannelWeekDeps) => Promise<T>): Promise<T> =>
    weekDeps === null ? Promise.reject(new TelegramChannelsUnavailable()) : run(weekDeps);
  const invites = deps.invites;
  const withInvites = <T>(run: (on: InvitesDeps) => Promise<T>): Promise<T> =>
    channels === undefined || invites === undefined
      ? Promise.reject(new TelegramChannelsUnavailable())
      : run({ bots: deps.bots, channels, invites, telegram: deps.channel });
  const api: TelegramApi = {
    overview: () => overview(base),
    addBot: (token) => addBot(base, token),
    replaceToken: (id, token) => replaceToken(base, id, token),
    removeBot: (id) => removeBot(base, id),
    listen: (id) => listen(base, id),
    removeChat: (id, userId) => removeChat(base, id, userId),
    channel: (creatorId) =>
      channels === undefined
        ? Promise.reject(new TelegramChannelsUnavailable())
        : channelView({ bots: deps.bots, channels, ...links }, creatorId),
    saveChannel: (creatorId, config, userId) =>
      channels === undefined
        ? Promise.reject(new TelegramChannelsUnavailable())
        : saveChannel({ bots: deps.bots, channels, ...links }, creatorId, config, userId),
    channelInvite: (creatorId, place, userId) => withInvites((on) => inviteFor(on, creatorId, place, userId)),
    channelArrivals: (creatorId, days) => withInvites((on) => channelArrivals(on, creatorId, days)),
    tryChannelPost: (creatorId, body) =>
      channels === undefined
        ? Promise.reject(new TelegramChannelsUnavailable())
        : writer === undefined
          ? Promise.reject(new TelegramChannelWriterUnavailable())
          : tryChannelPost(
              { channels, ...links, persona: writer.persona, voice: channelVoiceOf(writer.gateway) },
              creatorId,
              body,
            ),
    channelWeek: (creatorId, week) => withWeek((wd) => channelWeek(wd, creatorId, week)),
    channelGesture: (creatorId, postId, gesture, reviewer) =>
      withWeek((wd) => applyGesture(wd, creatorId, postId, gesture, reviewer, clock.now())),
    validateChannelWeek: (creatorId, week, reviewer) =>
      withWeek((wd) => validateWeek(wd, creatorId, week, reviewer, clock.now())),
  };
  return {
    ...api,
    name: 'telegram',
    jobs: {
      dispatchPolls: () => dispatchPolls(base),
      pollUpdates: (botId, waitSeconds) => pollBot({ ...base, clock }, botId, waitSeconds),
      channelWeek: async () => {
        if (weekDeps === null) return 0;
        const now = clock.now();
        const planned = await planWeeks(weekDeps, now);
        const emptied = await refreshEve(weekDeps, now);
        return planned + emptied + (await writeTexts(weekDeps, now));
      },
      channelSend: async () => {
        if (weekDeps === null) return 0;
        const now = clock.now();
        // The owners hear of what leaves soon before what is due leaves.
        await previewDue(weekDeps, now);
        return sendDue(weekDeps, now);
      },
    },
    start: () => deps.resealTokens?.() ?? Promise.resolve({ rewritten: 0, unreadable: [] }),
    routes: (options) => createTelegramRoutes(api, options),
  };
}

export interface TelegramStartOptions {
  readonly adminDb: Database;
  /** The app role: her channel's week, one creator at a time (`withTenantJob`, ADR 0162). */
  readonly db: Database;
  /** CREDENTIALS_ENCRYPTION_KEYS: the bot tokens are sealed with the AI service keys' encryption keys. */
  readonly encryptionKeys: string;
  /** Tokens no listed key opens, found at start: the caller logs them (the old key was dropped too early). */
  readonly onUnreadableTokens: (bots: readonly string[]) => void;
  readonly channelWriter?: ChannelWriter;
  readonly channelLinks?: ChannelLinksSource;
  /** ADR 0162: her visuals the code allows on her channel (the media module). */
  readonly channelVisuals?: ChannelVisualsSource;
  /** ADR 0162 § 3.2: the owners' notification before a post leaves (the `alerts` and `notifications` modules). */
  readonly channelPreview?: ChannelPreview;
}

/** Builds the module on Postgres and the Telegram Bot API, and re-seals the tokens of a past rotation. */
export async function startTelegramModule(options: TelegramStartOptions): Promise<TelegramModule> {
  const store = createPostgresTelegramStore({
    adminDb: options.adminDb,
    keys: parseEncryptionKeys(options.encryptionKeys, 'CREDENTIALS_ENCRYPTION_KEYS'),
  });
  const module = createTelegramModule({
    bots: store.bots,
    channels: createPostgresChannelsStore(options.adminDb),
    invites: createPostgresInvitesStore(options.adminDb),
    channelWeek: createChannelWeekStore(options.db),
    ...(options.channelVisuals !== undefined && { channelVisuals: options.channelVisuals }),
    ...(options.channelPreview !== undefined && { channelPreview: options.channelPreview }),
    channel: createTelegramApi({ fetch }),
    resealTokens: store.resealTokens,
    ...(options.channelWriter !== undefined && { channelWriter: options.channelWriter }),
    ...(options.channelLinks !== undefined && { channelLinks: options.channelLinks }),
  });
  const report = await module.start();
  if (report.unreadable.length > 0) options.onUnreadableTokens(report.unreadable);
  return module;
}

/** `pnpm ops:reencrypt-credentials`: the bot tokens, next to the AI service keys (rotate-secrets.md). */
export function resealTelegramTokens(
  adminDb: Database,
  keys: readonly EncryptionKey[],
): Promise<ResealReport> {
  return createPostgresTelegramStore({ adminDb, keys }).resealTokens();
}

/**
 * `pnpm ops:check-keys` (ADR 0028 § 7): how many bot tokens the given keys open, read only, nothing sent to Telegram.
 * The unreadable ones are named by the bot's username, never by a token.
 */
export async function checkTelegramTokens(
  adminDb: Database,
  keys: readonly EncryptionKey[],
): Promise<{ readonly total: number; readonly unreadable: readonly string[] }> {
  const bots = await createPostgresTelegramStore({ adminDb, keys }).bots.listBots();
  return {
    total: bots.length,
    unreadable: bots.filter((bot) => bot.token === null).map((bot) => bot.username),
  };
}
