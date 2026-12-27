import { AgeDoubtBodySchema, CreatorIdSchema, FanFlagsViewSchema, FanIdSchema } from '@impera/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { FansService } from '../../application/fans';

import { signalAgeDoubt } from './age-routes';
import { LinkHeadersSchema, linkDoor, type LinkUser } from './extension-link';
import { readerAs, type FanAccess } from './flag-routes';

/** A doubt is rare: 10 a minute, a wrong link counted (security.md § 6). Fails closed. */
const DOUBT_LIMIT = { max: 10, timeWindow: '1 minute', skipOnError: false };

/**
 * « Doute sur son âge » from the copilot panel (Charles 06/12, « Oui aux trois », ADR 0109 amendement du 06/12): the
 * CRM's own doubt (`POST /fans/:id/age-doubt`, ADR 0178, scene 14), the same right read by the same function, the
 * same cut, reached with the person's extension link instead of the dashboard's cookie. Nothing on the platform.
 */
export function createExtensionAgeRoutes(
  fans: Pick<FansService, 'suspectMinor' | 'flagsFor'>,
  linkUser: LinkUser,
  access: FanAccess,
): FastifyPluginAsyncZod {
  return (app) => {
    const door = linkDoor(linkUser);
    app.post(
      '/fans/extension/:id/age-doubt',
      {
        // Its secret is in a header: nothing below `warn` is logged, and the extension has its own origin.
        logLevel: 'warn',
        config: { originCheck: false, rateLimit: DOUBT_LIMIT },
        preParsing: door.open,
        schema: {
          headers: LinkHeadersSchema,
          params: z.object({ id: FanIdSchema }),
          querystring: z.object({ creatorId: CreatorIdSchema }),
          body: AgeDoubtBodySchema,
          response: { 200: FanFlagsViewSchema },
        },
      },
      async (request) => {
        const user = door.personOf(request);
        const { creatorId } = request.query;
        const fanId = request.params.id;
        const userId = await readerAs(user, request.ip, creatorId, fanId, access, 'flags');
        return signalAgeDoubt(fans, { creatorId, fanId, userId, correlationId: request.id, ...request.body });
      },
    );
    return Promise.resolve();
  };
}
