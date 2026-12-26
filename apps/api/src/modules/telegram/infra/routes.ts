import {
  ChannelInviteBodySchema,
  ChannelInviteRefusalBodySchema,
  ChannelInviteSchema,
  TELEGRAM_CHANNEL_INVITE_REFUSED,
  type ChannelInviteRefusalKind,
  ChannelGestureRefusalBodySchema,
  ChannelPlannedPostIdSchema,
  ChannelPlannedPostSchema,
  ChannelPostGestureSchema,
  ChannelWeekQuerySchema,
  ChannelWeekSchema,
  TELEGRAM_CHANNEL_GESTURE_REFUSED,
  type ChannelGestureRefusalKind,
  ChannelTryRefusalBodySchema,
  CreatorIdSchema,
  RefusalError,
  TELEGRAM_CHANNEL_TRY_REFUSED,
  TriedChannelPostSchema,
  TryChannelPostBodySchema,
  SaveTelegramChannelBodySchema,
  TELEGRAM_CHANNEL_INVALID,
  TelegramChannelRefusalBodySchema,
  TelegramChannelViewSchema,
  SaveTelegramTokenBodySchema,
  TelegramBotIdSchema,
  TelegramBotSchema,
  TelegramChatIdSchema,
  TELEGRAM_TOKEN_UNPROCESSABLE,
  TelegramOverviewSchema,
  TelegramRefusalBodySchema,
  type ChannelTryRefusalKind,
} from '@impera/contracts';
import type { preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { TelegramApi } from '../application/api';
import {
  TelegramBotNotFound,
  TelegramChatMemberConflict,
  TelegramChannelCreatorNotFound,
  TelegramChatNotFound,
} from '../domain/errors';

export interface TelegramRoutesOptions {
  /** `requireRole('owner')`: the bots are agency settings. */
  readonly guard: preValidationAsyncHookHandler;
  /** `requireRecentLogin` (ADR 0016): adding, replacing or removing a bot needs a sign-in under 10 minutes. */
  readonly recentLogin: preValidationAsyncHookHandler;
}

const BotParamsSchema = z.object({ id: TelegramBotIdSchema });
const ChatParamsSchema = z.object({ id: TelegramChatIdSchema });
const CreatorParamsSchema = z.object({ creatorId: CreatorIdSchema });
const PostParamsSchema = z.object({ creatorId: CreatorIdSchema, postId: ChannelPlannedPostIdSchema });

const GESTURE_REFUSALS: Readonly<Record<ChannelGestureRefusalKind, string>> = {
  too_late: 'Son heure est passée : il est parti ou il part.',
  not_planned: 'Il n’attend plus : il est parti, a été retiré ou sauté.',
  no_other_visual: 'Il n’y a pas d’autre visuel permis pour ce post.',
  not_a_text: 'Un sondage se réécrit, il ne se modifie pas à la main.',
  llm_unavailable: 'Aucun modèle n’a répondu, ou le budget du jour est atteint. Réessaie plus tard.',
  guarded:
    'Ce texte ne passe pas les règles du canal (ses limites, une adresse, une fausse rareté, trop long) : corrige-le.',
};

const TRY_REFUSALS: Readonly<Record<ChannelTryRefusalKind, string>> = {
  no_persona: 'Elle n’a pas de persona active : active une version dans Créatrices › Persona.',
  link_unknown: 'Ce lien n’existe plus dans son canal : choisis-en un autre.',
  llm_unavailable: 'Aucun modèle n’a répondu, ou le budget du jour est atteint. Réessaie plus tard.',
};

const INVITE_REFUSALS: Readonly<Record<ChannelInviteRefusalKind, string>> = {
  no_channel: 'Elle n’a pas encore de canal : choisis-le dans sa fiche, Canal Telegram.',
  no_bot: 'Le bot n’est plus dans son canal, ou son jeton est refusé : regarde Canal Telegram.',
  no_right: 'Le bot n’a pas le droit d’inviter : donne-lui ce droit parmi les administrateurs du canal.',
  unreachable: 'Telegram ne répond pas. Réessaie dans un instant.',
};

/**
 * `/v1/settings/telegram` (task P3-07). No answer ever carries a token; the request body is redacted from the logs
 * (`*.body`, logger.ts).
 */
export function createTelegramRoutes(
  telegram: TelegramApi,
  options: TelegramRoutesOptions,
): FastifyPluginAsyncZod {
  return (app) => {
    app.addHook('preValidation', options.guard);

    app.get('/settings/telegram', { schema: { response: { 200: TelegramOverviewSchema } } }, () =>
      telegram.overview(),
    );

    app.post(
      '/settings/telegram/bots',
      {
        preValidation: options.recentLogin,
        schema: {
          body: SaveTelegramTokenBodySchema,
          response: { 201: TelegramBotSchema, 422: TelegramRefusalBodySchema },
        },
      },
      async (request, reply) => {
        const result = await telegram.addBot(request.body.token);
        if (!result.ok) throw new RefusalError(TELEGRAM_TOKEN_UNPROCESSABLE, result.error);
        return reply.code(201).send(result.value);
      },
    );

    app.put(
      '/settings/telegram/bots/:id/token',
      {
        preValidation: options.recentLogin,
        schema: {
          params: BotParamsSchema,
          body: SaveTelegramTokenBodySchema,
          response: { 200: TelegramBotSchema, 422: TelegramRefusalBodySchema },
        },
      },
      async (request) => {
        const result = await telegram.replaceToken(request.params.id, request.body.token);
        if (result === null) throw new TelegramBotNotFound();
        if (!result.ok) throw new RefusalError(TELEGRAM_TOKEN_UNPROCESSABLE, result.error);
        return result.value;
      },
    );

    app.post(
      '/settings/telegram/bots/:id/listen',
      { schema: { params: BotParamsSchema, response: { 202: z.null() } } },
      async (request, reply) => {
        if (!(await telegram.listen(request.params.id))) throw new TelegramBotNotFound();
        return reply.code(202).send(null);
      },
    );

    app.delete(
      '/settings/telegram/bots/:id',
      {
        preValidation: options.recentLogin,
        schema: { params: BotParamsSchema, response: { 204: z.null() } },
      },
      async (request, reply) => {
        if (!(await telegram.removeBot(request.params.id))) throw new TelegramBotNotFound();
        return reply.code(204).send(null);
      },
    );

    // REG-28: « Retirer de la liste », only a channel the bot left or was banned from. No token is touched: the owner's
    // guard is enough, without the password asked again.
    app.delete(
      '/settings/telegram/chats/:id',
      { schema: { params: ChatParamsSchema, response: { 204: z.null() } } },
      async (request, reply) => {
        if (request.user === null) throw new Error('requireRole ran without a user');
        const result = await telegram.removeChat(request.params.id, request.user.id);
        if (result === 'missing') throw new TelegramChatNotFound();
        if (result === 'refused') throw new TelegramChatMemberConflict();
        return reply.code(204).send(null);
      },
    );

    // ADR 0080 § 6: Réglages › Créatrices › Canal Telegram. A change asks for a sign-in under 10 minutes: the redirect
    // links decide where her readers land.
    app.get(
      '/creators/:creatorId/telegram-channel',
      { schema: { params: CreatorParamsSchema, response: { 200: TelegramChannelViewSchema } } },
      async (request) => {
        const view = await telegram.channel(request.params.creatorId);
        if (view === null) throw new TelegramChannelCreatorNotFound();
        return view;
      },
    );

    app.put(
      '/creators/:creatorId/telegram-channel',
      {
        preValidation: options.recentLogin,
        schema: {
          params: CreatorParamsSchema,
          body: SaveTelegramChannelBodySchema,
          response: { 200: TelegramChannelViewSchema, 400: TelegramChannelRefusalBodySchema },
        },
      },
      async (request) => {
        if (request.user === null) throw new Error('requireRole ran without a user');
        const result = await telegram.saveChannel(
          request.params.creatorId,
          request.body.config,
          request.user.id,
        );
        if (result === null) throw new TelegramChannelCreatorNotFound();
        if (!result.ok) throw new RefusalError(TELEGRAM_CHANNEL_INVALID, result.error);
        return result.value;
      },
    );

    // ADR 0206 § 9: the invitation of a place, to paste in the link service. Asked again, the same address comes back.
    app.post(
      '/creators/:creatorId/telegram-channel/invites',
      {
        schema: {
          params: CreatorParamsSchema,
          body: ChannelInviteBodySchema,
          response: { 200: ChannelInviteSchema, 409: ChannelInviteRefusalBodySchema },
        },
      },
      async (request) => {
        if (request.user === null) throw new Error('requireRole ran without a user');
        const result = await telegram.channelInvite(
          request.params.creatorId,
          request.body.place,
          request.user.id,
        );
        if (result === null) throw new TelegramChannelCreatorNotFound();
        if (!result.ok) {
          throw new RefusalError(TELEGRAM_CHANNEL_INVITE_REFUSED, {
            kind: result.error,
            message: INVITE_REFUSALS[result.error],
          });
        }
        return result.value;
      },
    );

    // ADR 0080 § 7: the playground's « Post du canal », written as production will and never sent. A model call each
    // time, journaled against her under the daily cap.
    app.post(
      '/creators/:creatorId/telegram-channel/try',
      {
        schema: {
          params: CreatorParamsSchema,
          body: TryChannelPostBodySchema,
          response: { 200: TriedChannelPostSchema, 400: ChannelTryRefusalBodySchema },
        },
      },
      async (request) => {
        const result = await telegram.tryChannelPost(request.params.creatorId, request.body);
        if (result === null) throw new TelegramChannelCreatorNotFound();
        if (!result.ok) {
          throw new RefusalError(TELEGRAM_CHANNEL_TRY_REFUSED, {
            kind: result.error,
            message: TRY_REFUSALS[result.error],
          });
        }
        return result.value;
      },
    );

    // ADR 0162: « Ma semaine à valider », the owner's side. Her own side comes with her screen.
    app.get(
      '/creators/:creatorId/telegram-channel/week',
      {
        schema: {
          params: CreatorParamsSchema,
          querystring: ChannelWeekQuerySchema,
          response: { 200: ChannelWeekSchema },
        },
      },
      async (request) => {
        const week = await telegram.channelWeek(request.params.creatorId, request.query.week);
        if (week === null) throw new TelegramChannelCreatorNotFound();
        return week;
      },
    );

    app.post(
      '/creators/:creatorId/telegram-channel/week/validate',
      {
        schema: {
          params: CreatorParamsSchema,
          body: ChannelWeekQuerySchema,
          response: { 200: z.object({ validated: z.number().int().nonnegative() }) },
        },
      },
      async (request) => {
        if (request.user === null) throw new Error('requireRole ran without a user');
        const reviewer = { userId: request.user.id, name: request.user.name };
        return {
          validated: await telegram.validateChannelWeek(
            request.params.creatorId,
            request.body.week,
            reviewer,
          ),
        };
      },
    );

    app.post(
      '/creators/:creatorId/telegram-channel/posts/:postId',
      {
        schema: {
          params: PostParamsSchema,
          body: ChannelPostGestureSchema,
          response: { 200: ChannelPlannedPostSchema, 400: ChannelGestureRefusalBodySchema },
        },
      },
      async (request) => {
        if (request.user === null) throw new Error('requireRole ran without a user');
        const reviewer = { userId: request.user.id, name: request.user.name };
        const result = await telegram.channelGesture(
          request.params.creatorId,
          request.params.postId,
          request.body,
          reviewer,
        );
        if (result === null) throw new TelegramChannelCreatorNotFound();
        if (!result.ok) {
          throw new RefusalError(TELEGRAM_CHANNEL_GESTURE_REFUSED, {
            kind: result.error,
            message: GESTURE_REFUSALS[result.error],
          });
        }
        return result.value;
      },
    );

    return Promise.resolve();
  };
}
