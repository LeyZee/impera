import {
  ImportSalesFeedModelsBodySchema,
  LinkSalesFeedModelBodySchema,
  NextPayoutSchema,
  PlatformSchema,
  RefusalError,
  SALES_FEED_PLATFORM_BAD_GATEWAY,
  SALES_FEED_PLATFORM_UNPROCESSABLE,
  SalesFeedCheckBodySchema,
  SalesFeedCheckReportSchema,
  SalesFeedImportResultSchema,
  SalesFeedLastCheckSchema,
  SalesFeedListSchema,
  SalesFeedNewModelsSchema,
  SalesFeedOverviewSchema,
  SalesFeedRefusalBodySchema,
  SalesFeedStatusSchema,
  SaveSalesFeedKeyBodySchema,
  SendingKeyRefusalBodySchema,
  SendingKeyViewSchema,
  limitKeyOf,
} from '@impera/contracts';
import type { FastifyRequest, preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { KeyAccess } from '../../application/key-access';
import type { SalesFeeds } from '../../application/sales-feed';
import type { KeyActor } from '../../domain/sales-feed';
import { SENDING_KEY_MESSAGES } from '../../domain/sales-feed-messages';

const PlatformParamsSchema = z.object({ platform: PlatformSchema });
const opaqueId = z.string().min(1).max(200);
const ModelParamsSchema = PlatformParamsSchema.extend({ platformModelId: opaqueId });

/** Each paste calls Reveal twice: per address, far below a person's pace and Reveal's 200 calls a minute. */
const KEY_CALLS_PER_MINUTE = 10;
/** A check calls the statistics twice; Reveal allows ten such calls a minute a key, 500 a day for the agency. */
const CHECKS_PER_MINUTE = 3;
/** An import reads the live list once and writes up to 100 lines: ten clicks a minute is far above a person’s pace. */
const IMPORTS_PER_MINUTE = 10;
/** The dashboard's export as text (2 MB) inside its JSON body. */
const CHECK_BODY_LIMIT = 3 * 1024 * 1024;

export interface SalesFeedRoutesOptions {
  /** `requireRole('owner')`: the key and the links are agency settings (ADR 0050 § 4). */
  readonly guard: preValidationAsyncHookHandler;
  /** `requireRecentLogin` (ADR 0016, ADR 0046): connecting, replacing or removing the key. */
  readonly recentLogin: preValidationAsyncHookHandler;
}

function actorOf(request: FastifyRequest): KeyActor {
  return { userId: request.user?.id ?? null, ip: request.ip };
}

/** The common 429 `rate_limited` (server.ts), as the plugin's own limits answer. */
class OwnerLimitReached extends Error {
  readonly statusCode = 429;

  constructor() {
    super('owner limit reached');
    this.name = 'OwnerLimitReached';
  }
}

/**
 * `/v1/settings/sales-feeds` (CRM-01): the key of a platform's sales feed and the owner's links. No answer ever
 * carries the key, even masked; the request body is redacted from the logs (`*.body`, logger.ts).
 */
export function createSalesFeedRoutes(
  feeds: SalesFeeds,
  access: Pick<KeyAccess, 'connect' | 'disconnect'>,
  options: SalesFeedRoutesOptions,
): FastifyPluginAsyncZod {
  return (app) => {
    app.addHook('preValidation', options.guard);

    /**
     * A limit counted per owner, address and route, run after the guard (recette SEC-05): an anonymous or a chatter's
     * call is refused by it (401, 403) and never spends the owner's quota, even from the same address. 429 as any
     * limit. One limiter per bound: the shared store names a `createRateLimit` limiter by its bounds and refuses two
     * of the same (`rate-limit-store.ts`); the route in the key keeps each gesture's own counter.
     */
    const limiters = new Map<number, ReturnType<typeof app.createRateLimit>>();
    const ownerLimit = (max: number): preValidationAsyncHookHandler => {
      const limit =
        limiters.get(max) ??
        app.createRateLimit({
          max,
          timeWindow: '1 minute',
          keyGenerator: (request) =>
            `sales-feed:${request.routeOptions.url ?? ''}:${request.user?.id ?? ''}:${limitKeyOf(request.ip)}`,
        });
      limiters.set(max, limit);
      return async (request, reply) => {
        const attempt = await limit(request);
        if (attempt.isAllowed || !attempt.isExceeded) return;
        void reply.header('retry-after', attempt.ttlInSeconds);
        throw new OwnerLimitReached();
      };
    };
    const keyCalls = ownerLimit(KEY_CALLS_PER_MINUTE);
    const imports = ownerLimit(IMPORTS_PER_MINUTE);
    const checks = ownerLimit(CHECKS_PER_MINUTE);

    app.get('/settings/sales-feeds', { schema: { response: { 200: SalesFeedListSchema } } }, async () => ({
      feeds: await feeds.list(),
    }));

    // The badge « N nouvelles créatrices sur Reveal » (ADR 0069 § 5): read in the base, never a call to the platform.
    app.get(
      '/settings/sales-feeds/new-models',
      { schema: { response: { 200: SalesFeedNewModelsSchema } } },
      () => feeds.newModels(),
    );

    app.get(
      '/settings/sales-feeds/:platform',
      { schema: { params: PlatformParamsSchema, response: { 200: SalesFeedOverviewSchema } } },
      (request) => feeds.overview(request.params.platform),
    );

    // « Prochain virement » in Paie (ADR 0204): the agency's part, the owner's alone like the rest of the feed.
    app.get(
      '/settings/sales-feeds/:platform/next-payout',
      { schema: { params: PlatformParamsSchema, response: { 200: NextPayoutSchema } } },
      (request) => feeds.nextPayout(request.params.platform),
    );

    app.put(
      '/settings/sales-feeds/:platform/key',
      {
        preValidation: [options.recentLogin, keyCalls],
        schema: {
          params: PlatformParamsSchema,
          body: SaveSalesFeedKeyBodySchema,
          response: { 200: SalesFeedStatusSchema, 422: SalesFeedRefusalBodySchema },
        },
      },
      async (request) => {
        const result = await feeds.connect(request.params.platform, request.body.key, actorOf(request));
        if (!result.ok) throw new RefusalError(SALES_FEED_PLATFORM_UNPROCESSABLE, result.error);
        return result.value;
      },
    );

    app.delete(
      '/settings/sales-feeds/:platform',
      {
        preValidation: options.recentLogin,
        schema: { params: PlatformParamsSchema, response: { 200: SalesFeedStatusSchema } },
      },
      (request) => feeds.disconnect(request.params.platform, actorOf(request)),
    );

    // The second key, the only one that writes to fans (ADR 0213 § 8): kept only when it does nothing else.
    app.put(
      '/settings/sales-feeds/:platform/sending-key',
      {
        preValidation: [options.recentLogin, keyCalls],
        schema: {
          params: PlatformParamsSchema,
          body: SaveSalesFeedKeyBodySchema,
          response: { 200: SendingKeyViewSchema, 422: SendingKeyRefusalBodySchema },
        },
      },
      async (request) => {
        const result = await access.connect(request.params.platform, request.body.key, actorOf(request));
        if (!result.ok)
          throw new RefusalError(SALES_FEED_PLATFORM_UNPROCESSABLE, {
            kind: result.error,
            message: SENDING_KEY_MESSAGES[result.error],
          });
        return result.value;
      },
    );

    app.delete(
      '/settings/sales-feeds/:platform/sending-key',
      {
        preValidation: options.recentLogin,
        schema: { params: PlatformParamsSchema, response: { 200: SendingKeyViewSchema } },
      },
      (request) => access.disconnect(request.params.platform, actorOf(request)),
    );

    app.put(
      '/settings/sales-feeds/:platform/webhook',
      {
        preValidation: [options.recentLogin, keyCalls],
        schema: {
          params: PlatformParamsSchema,
          response: { 200: SalesFeedStatusSchema, 422: SalesFeedRefusalBodySchema },
        },
      },
      async (request) => {
        const result = await feeds.connectWebhook(request.params.platform, actorOf(request));
        if (!result.ok) throw new RefusalError(SALES_FEED_PLATFORM_UNPROCESSABLE, result.error);
        return result.value;
      },
    );

    app.delete(
      '/settings/sales-feeds/:platform/webhook',
      {
        preValidation: options.recentLogin,
        schema: { params: PlatformParamsSchema, response: { 200: SalesFeedStatusSchema } },
      },
      (request) => feeds.disconnectWebhook(request.params.platform, actorOf(request)),
    );

    app.put(
      '/settings/sales-feeds/:platform/models/:platformModelId',
      {
        schema: {
          params: ModelParamsSchema,
          body: LinkSalesFeedModelBodySchema,
          response: { 200: SalesFeedOverviewSchema },
        },
      },
      (request) =>
        feeds.linkModel(
          request.params.platform,
          request.params.platformModelId,
          request.body.platformAccountId,
          request.user?.id ?? null,
        ),
    );

    app.post(
      '/settings/sales-feeds/:platform/import',
      {
        // Creating creators is the owner's, password asked again (ADR 0069 § 6); each click reads the live list once.
        preValidation: [options.recentLogin, imports],
        schema: {
          params: PlatformParamsSchema,
          body: ImportSalesFeedModelsBodySchema,
          response: { 200: SalesFeedImportResultSchema },
        },
      },
      (request) => feeds.importModels(request.params.platform, request.body, request.user?.id ?? null),
    );

    app.put(
      '/settings/sales-feeds/:platform/models/:platformModelId/dismissal',
      { schema: { params: ModelParamsSchema, response: { 200: SalesFeedOverviewSchema } } },
      (request) =>
        feeds.dismissModel(
          request.params.platform,
          request.params.platformModelId,
          true,
          request.user?.id ?? null,
        ),
    );

    app.delete(
      '/settings/sales-feeds/:platform/models/:platformModelId/dismissal',
      { schema: { params: ModelParamsSchema, response: { 200: SalesFeedOverviewSchema } } },
      (request) =>
        feeds.dismissModel(
          request.params.platform,
          request.params.platformModelId,
          false,
          request.user?.id ?? null,
        ),
    );

    app.post(
      '/settings/sales-feeds/:platform/check',
      {
        bodyLimit: CHECK_BODY_LIMIT,
        preValidation: checks,
        schema: {
          params: PlatformParamsSchema,
          body: SalesFeedCheckBodySchema,
          // 502: the platform refused or failed (its kind and sentence); 422 is the export's, a domain error.
          response: { 200: SalesFeedCheckReportSchema, 502: SalesFeedRefusalBodySchema },
        },
      },
      async (request) => {
        const result = await feeds.check(request.params.platform, request.body, request.user?.id ?? null);
        if (!result.ok) throw new RefusalError(SALES_FEED_PLATFORM_BAD_GATEWAY, result.error);
        return result.value;
      },
    );

    app.get(
      '/settings/sales-feeds/:platform/check',
      { schema: { params: PlatformParamsSchema, response: { 200: SalesFeedLastCheckSchema } } },
      (request) => feeds.lastCheck(request.params.platform),
    );

    return Promise.resolve();
  };
}
