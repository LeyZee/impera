import {
  calendarDayAt,
  CreatorIdSchema,
  DomainError,
  FAN_SOURCE_SPANS,
  FanBoostBodySchema,
  FanBoostIdSchema,
  FanSourceHoursBodySchema,
  FanSourcePlacementBodySchema,
  FanSourceSettingsPatchSchema,
  FanSourceSpanSchema,
  FanSourcesReadSchema,
  TrackingLinkKeySchema,
  UserIdSchema,
  type CreatorId,
  type FanSourceSpan,
  type FanSourcesRead,
  type UserId,
  type UserRole,
} from '@impera/contracts';
import type { FastifyRequest, preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { addDays } from '../../domain/days';
import { FanSourcesError } from '../../domain/errors';
import {
  comparedRange,
  fanSourcesRead,
  spanOf,
  subscriberRange,
  type DayRange,
  type VisibilityOf,
} from '../../domain/read';
import type { AsOwner, OwnerSession } from '../db/store';

/** How many came into her Telegram channel by the invitation of each place, over those days; null without a channel. */
export type ChannelArrivals = (
  creatorId: CreatorId,
  days: DayRange,
) => Promise<readonly NonNullable<FanSourcesRead['channelArrivals']>[number][] | null>;

/** The composition root's `requireRole`: 401 without a session, 403 with another role; sets `request.user`. */
export type RequireRole = (...roles: UserRole[]) => preValidationAsyncHookHandler;

function ownerOf(request: FastifyRequest): UserId {
  if (request.user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return UserIdSchema.parse(request.user.id);
}

const CreatorParams = z.object({ creatorId: CreatorIdSchema });
const BoostParams = CreatorParams.extend({ boostId: FanBoostIdSchema });
const LinkParams = CreatorParams.extend(TrackingLinkKeySchema.shape);
const SpanQuery = z.object({
  days: z.coerce.number().pipe(FanSourceSpanSchema).default(FAN_SOURCE_SPANS[1]),
});

/**
 * `/v1/creators/:creatorId/fan-sources…` (ADR 0206): the owner's alone, one creator at a time. A write answers
 * nothing: the screen reads the whole again, every figure may have moved.
 */
export function createFanSourcesRoutes(deps: {
  readonly asOwner: AsOwner;
  readonly requireRole: RequireRole;
  /** The zone the platform counts its days in. */
  readonly timeZone: string;
  readonly visibility: VisibilityOf | null;
  readonly channelArrivals: ChannelArrivals;
  readonly clock: () => Date;
}): FastifyPluginAsyncZod {
  const { asOwner, visibility } = deps;
  const today = (): string => calendarDayAt(deps.clock(), deps.timeZone);

  const read = (userId: UserId, creatorId: CreatorId, days: FanSourceSpan): Promise<FanSourcesRead> =>
    asOwner(userId, creatorId, async (session: OwnerSession) => {
      const firstLinkDay = await session.reads.firstLinkDay();
      const span = spanOf({ days, today: today() }, firstLinkDay);
      const compared = comparedRange(span);
      const boosts = await session.boosts();
      // The bonus counts its own days, whatever the span.
      const bonusFrom = visibility === null ? compared.from : addDays(span.to, 1 - visibility.days);
      return fanSourcesRead({
        span,
        boosts,
        visibility,
        links: await session.reads.links(),
        linkDays: await session.reads.linkDays({
          from: bonusFrom < compared.from ? bonusFrom : compared.from,
          to: span.to,
        }),
        subscribers: await session.reads.subscriberDays(subscriberRange(span, boosts)),
        trails: await session.reads.trails(),
        redirectDays: await session.reads.redirectDays(compared),
        redirectHours: await session.reads.redirectHours(span),
        channelArrivals: await deps.channelArrivals(creatorId, span),
        firstLinkDay,
        minutes: await session.minutes(),
        settings: await session.settings(),
      });
    });

  return (app) => {
    const owner = { preValidation: deps.requireRole('owner') };

    app.get(
      '/creators/:creatorId/fan-sources',
      {
        ...owner,
        schema: { params: CreatorParams, querystring: SpanQuery, response: { 200: FanSourcesReadSchema } },
      },
      (request) => read(ownerOf(request), request.params.creatorId, request.query.days),
    );

    app.put(
      '/creators/:creatorId/fan-sources/hours',
      { ...owner, schema: { params: CreatorParams, body: FanSourceHoursBodySchema } },
      async (request, reply) => {
        await asOwner(ownerOf(request), request.params.creatorId, (session) =>
          session.saveMinutes(request.body.hours),
        );
        return reply.code(204).send();
      },
    );

    app.patch(
      '/creators/:creatorId/fan-sources/settings',
      { ...owner, schema: { params: CreatorParams, body: FanSourceSettingsPatchSchema } },
      async (request, reply) => {
        const { lastPublicPostOn, discover } = request.body;
        // Both say what happened: a day to come is a slip.
        const last = today();
        if ([lastPublicPostOn, discover?.day].some((day) => typeof day === 'string' && day > last))
          throw new FanSourcesError('day_to_come');
        await asOwner(ownerOf(request), request.params.creatorId, (session) =>
          session.saveSettings(request.body),
        );
        return reply.code(204).send();
      },
    );

    // A boost may be of a day to come: he notes it when he buys it.
    app.put(
      '/creators/:creatorId/fan-sources/boosts/:boostId',
      { ...owner, schema: { params: BoostParams, body: FanBoostBodySchema } },
      async (request, reply) => {
        const { creatorId, boostId } = request.params;
        await asOwner(ownerOf(request), creatorId, (session) => session.saveBoost(boostId, request.body));
        return reply.code(204).send();
      },
    );

    app.delete(
      '/creators/:creatorId/fan-sources/boosts/:boostId',
      { ...owner, schema: { params: BoostParams } },
      async (request, reply) => {
        const { creatorId, boostId } = request.params;
        await asOwner(ownerOf(request), creatorId, (session) => session.removeBoost(boostId));
        return reply.code(204).send();
      },
    );

    app.put(
      '/creators/:creatorId/fan-sources/links/:platform/:platformLinkId',
      { ...owner, schema: { params: LinkParams, body: FanSourcePlacementBodySchema } },
      async (request, reply) => {
        const { creatorId, platform, platformLinkId } = request.params;
        await asOwner(ownerOf(request), creatorId, (session) =>
          session.place({ platform, platformLinkId }, request.body.placement),
        );
        return reply.code(204).send();
      },
    );

    return Promise.resolve();
  };
}
