import {
  ContentIdeaIdSchema,
  ContentIdeaListSchema,
  ContentIdeaSchema,
  ContentIdeasQuerySchema,
  CreateExtensionLinkBodySchema,
  CreatorIdSchema,
  DomainError,
  ExtensionLinkCreatedSchema,
  ExtensionLinkCreatorsSchema,
  ExtensionLinkHolderSchema,
  ExtensionLinkIdSchema,
  ExtensionLinkListSchema,
  ExtensionLinkTokenSchema,
  ExtensionVersionSchema,
  ExtensionVersionsSchema,
  PastedTrendLinkSchema,
  PasteTrendLinkBodySchema,
  RefuseContentIdeaBodySchema,
  TREND_CAPTURE_MAX_BYTES,
  TREND_CAPTURES_MAX,
  TrendCapturesBodySchema,
  TrendCapturesDescribedSchema,
  TrendReadingsAcceptedSchema,
  TrendReadingsBatchSchema,
  UserIdSchema,
  ValidateContentIdeaBodySchema,
  ValidatedContentIdeaSchema,
  type UserRole,
} from '@impera/contracts';
import { DEFAULT_LLM_CONFIG, startOfLocalDay } from '@impera/llm';
import type { FastifyRequest, preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { describeCaptures } from '../../application/captures';
import { validateIdea, type DecideDeps } from '../../application/decide';
import { pasteLink } from '../../application/links';
import {
  ExtensionLinkForbidden,
  ExtensionLinkNotFound,
  ExtensionLinksFull,
  ExtensionLinkUnauthenticated,
  TrendWatchBudgetLimited,
  TrendWatchForbidden,
} from '../../domain/errors';
import type {
  CaptureVision,
  ExtensionLinkStore,
  LinkHolder,
  ReadingStore,
  SignalStore,
  TrendActor,
} from '../../domain/ports';

/** The composition root's `requireRole`: 401 without a session, 403 with another role; sets `request.user`. */
export type RequireRole = (...roles: UserRole[]) => preValidationAsyncHookHandler;

/** 30 calls a minute at most per address on the extension's doors, a wrong token counted: a batch is sent when a watch session pauses or ends. */
const READINGS_LIMIT = { max: 30, timeWindow: '1 minute', skipOnError: false };

/** Four captures in base64 (4/3 of their bytes) and the JSON around them: the server's 1 MiB would refuse them. */
const CAPTURES_BODY_LIMIT = Math.ceil((TREND_CAPTURES_MAX * TREND_CAPTURE_MAX_BYTES * 4) / 3) + 16_384;

/** Seconds until the next midnight in the budget's zone, when the trend watch's cap starts again (ADR 0060 § 7). */
function secondsUntilBudgetDay(now: Date): number {
  const { timeZone } = DEFAULT_LLM_CONFIG.dailyBudget;
  const today = startOfLocalDay(now, timeZone);
  // 36 h after this midnight is always within the next day, whatever the clock change.
  const tomorrow = startOfLocalDay(new Date(today.getTime() + 36 * 3_600_000), timeZone);
  return Math.max(1, Math.ceil((tomorrow.getTime() - now.getTime()) / 1_000));
}

const LinkHeadersSchema = z.looseObject({
  'x-extension-link': z.string().optional(),
  'x-extension-version': z.string().max(32).optional(),
});

function actorOf(request: FastifyRequest): TrendActor {
  if (request.user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return { userId: UserIdSchema.parse(request.user.id), role: request.user.role, ip: request.ip };
}

/**
 * `/v1/trends` (VEI-01 lot b, ADR 0060 § 2). « Coller un lien » for the owner, a member and a creator; « Relier
 * l'extension », one link per browser, for the same; the readings and the creators one may mark for, asked by the
 * extension with its link and no dashboard session. No route
 * here opens a connection outward: an address is read by its form, a reading is only received.
 */
export function createTrendRoutes(
  stores: {
    readonly signals: SignalStore;
    readonly links: ExtensionLinkStore;
    readonly readings: ReadingStore;
    readonly vision: CaptureVision;
  },
  decide: DecideDeps,
  requireRole: RequireRole,
  /** `requireRecentLogin` (ADR 0046 § 3): a link is a lasting credential, its creation asks for the password and a code. */
  recentLogin: preValidationAsyncHookHandler,
): FastifyPluginAsyncZod {
  return (app) => {
    const person = { preValidation: requireRole('owner', 'operator', 'creator') };
    /** The person each batch of readings names, read from its `x-extension-link` before the body is. */
    const holders = new WeakMap<FastifyRequest, LinkHolder>();

    app.post(
      '/trends/links',
      { ...person, schema: { body: PasteTrendLinkBodySchema, response: { 200: PastedTrendLinkSchema } } },
      (request) => pasteLink(stores.signals, actorOf(request), request.body, new Date()),
    );

    app.get(
      '/trends/extension-links',
      { ...person, schema: { response: { 200: ExtensionLinkListSchema } } },
      async (request) => ({ items: await stores.links.live(actorOf(request).userId) }),
    );

    // Each member's extension version (Charles 06/12): Équipe shows who must update. The owner only.
    app.get(
      '/trends/extension-links/versions',
      { preValidation: requireRole('owner'), schema: { response: { 200: ExtensionVersionsSchema } } },
      async () => ({ items: await stores.links.versions() }),
    );

    app.post(
      '/trends/extension-links',
      {
        preValidation: [person.preValidation, recentLogin],
        schema: { body: CreateExtensionLinkBodySchema, response: { 201: ExtensionLinkCreatedSchema } },
      },
      async (request, reply) => {
        const created = await stores.links.create(actorOf(request), request.body.label);
        if (created === null) throw new ExtensionLinkForbidden();
        if (created === 'full') throw new ExtensionLinksFull();
        // Shown once: never kept on the way.
        return reply.code(201).header('cache-control', 'no-store').send(created);
      },
    );

    app.delete(
      '/trends/extension-links/:id',
      { ...person, schema: { params: z.object({ id: ExtensionLinkIdSchema }) } },
      async (request, reply) => {
        if (!(await stores.links.revoke(actorOf(request), request.params.id)))
          throw new ExtensionLinkNotFound();
        return reply.code(204).send();
      },
    );

    // The extension's doors: its link is the key, exempt from the dashboard's Origin check, the extension having its own
    // origin. The link is read in `preParsing`, after the rate limit's `onRequest` (a wrong token counts against the
    // limit) and before the body is parsed (401 before any 400). Its secret is in a header: the routes log nothing
    // below `warn`, and a body (what she watched) is never logged nor echoed.
    const doorFor = (watchOnly: boolean) => ({
      logLevel: 'warn' as const,
      config: { originCheck: false, rateLimit: READINGS_LIMIT },
      preParsing: async (request: FastifyRequest, _reply: unknown, payload: unknown) => {
        const token = ExtensionLinkTokenSchema.safeParse(request.headers['x-extension-link']);
        // Only a batch counts as its last use: asking for the creators does not.
        const touch = request.method === 'POST';
        // Its version, said by the extension beside its link (Charles 06/12): kept for Équipe, never required.
        const version = ExtensionVersionSchema.safeParse(request.headers['x-extension-version']).data;
        const holder = token.success ? await stores.links.holder(token.data, { touch, version }) : null;
        if (holder === null) throw new ExtensionLinkUnauthenticated();
        // A chatter's link is for the copilot panel only: the watch stays closed to him (ADR 0060 § 2, ADR 0086 § 8).
        if (watchOnly && !holder.watch) throw new TrendWatchForbidden();
        holders.set(request, holder);
        return payload;
      },
    });
    const extensionDoor = doorFor(true);
    const holderOf = (request: FastifyRequest): LinkHolder => {
      const holder = holders.get(request);
      if (holder === undefined) throw new ExtensionLinkUnauthenticated();
      return holder;
    };

    // Whether a code names someone, asked when the extension is linked: open to every holder, a chatter's too, whose
    // link serves the copilot's gestures (EXT-01). It says no more than whether the watch is his; it opens nothing.
    app.get(
      '/trends/extension-links/holder',
      {
        ...doorFor(false),
        schema: { headers: LinkHeadersSchema, response: { 200: ExtensionLinkHolderSchema } },
      },
      (request) => Promise.resolve({ watch: holderOf(request).watch }),
    );

    app.get(
      '/trends/readings/creators',
      {
        ...extensionDoor,
        schema: { headers: LinkHeadersSchema, response: { 200: ExtensionLinkCreatorsSchema } },
      },
      async (request) => ({ items: await stores.readings.markable(holderOf(request)) }),
    );

    app.post(
      '/trends/readings',
      {
        ...extensionDoor,
        schema: {
          headers: LinkHeadersSchema,
          body: TrendReadingsBatchSchema,
          response: { 200: TrendReadingsAcceptedSchema },
        },
      },
      async (request) => ({ accepted: await stores.readings.record(holderOf(request), request.body) }),
    );

    // The captures of a marked post: held for the vision call only, never written, logged nor echoed (ADR 0060 § 2).
    app.post(
      '/trends/readings/captures',
      {
        ...extensionDoor,
        bodyLimit: CAPTURES_BODY_LIMIT,
        schema: {
          headers: LinkHeadersSchema,
          body: TrendCapturesBodySchema,
          response: { 200: TrendCapturesDescribedSchema },
        },
      },
      async (request, reply) => {
        try {
          return await describeCaptures(stores.readings, stores.vision, holderOf(request), request.body);
        } catch (error) {
          // The cap is spent until midnight in the budget's zone: the extension waits that long, not a minute.
          if (error instanceof TrendWatchBudgetLimited)
            void reply.header('retry-after', String(secondsUntilBudgetDay(new Date())));
          throw error;
        }
      },
    );
    // « Idées du jour » (VEI-01 d, ADR 0060 § 5): the owner and an active manager, checked again in the store.
    const agency = { preValidation: requireRole('owner', 'operator') };
    const IdeaParamsSchema = z.object({ creatorId: CreatorIdSchema, ideaId: ContentIdeaIdSchema });

    app.get(
      '/creators/:creatorId/ideas',
      {
        ...agency,
        schema: {
          params: z.object({ creatorId: CreatorIdSchema }),
          querystring: ContentIdeasQuerySchema,
          response: { 200: ContentIdeaListSchema },
        },
      },
      async (request) => {
        const { unreadable, ...day } = await decide.ideas.ofDay(
          request.params.creatorId,
          actorOf(request).userId,
          request.query.day,
          new Date(),
        );
        // Left out of her day rather than failing it (recette PIL-19), and said here, never in silence.
        if (unreadable.length > 0)
          request.log.warn({ ideaIds: unreadable }, 'content ideas unreadable: left out of the day');
        return day;
      },
    );

    app.post(
      '/creators/:creatorId/ideas/:ideaId/validate',
      {
        ...agency,
        schema: {
          params: IdeaParamsSchema,
          body: ValidateContentIdeaBodySchema,
          response: { 200: ValidatedContentIdeaSchema },
        },
      },
      (request) =>
        validateIdea(
          decide,
          request.params.creatorId,
          actorOf(request).userId,
          request.params.ideaId,
          request.body.correction,
          new Date(),
        ),
    );

    app.post(
      '/creators/:creatorId/ideas/:ideaId/refuse',
      {
        ...agency,
        schema: {
          params: IdeaParamsSchema,
          body: RefuseContentIdeaBodySchema,
          response: { 200: ContentIdeaSchema },
        },
      },
      (request) =>
        decide.ideas.refuse(
          request.params.creatorId,
          actorOf(request).userId,
          request.params.ideaId,
          request.body.reason,
          new Date(),
        ),
    );
    return Promise.resolve();
  };
}
