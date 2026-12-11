import {
  ExtensionLinkTokenSchema,
  ShiftCheckInSchema,
  ShiftIdSchema,
  UserIdSchema,
  type CurrentUser,
} from '@impera/contracts';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { SchedulingService } from '../application/scheduling';
import { SchedulingLinkUnauthenticated } from '../domain/errors';

/** The person an extension link names, read as a session would read him; `null` for a link that names nobody. */
export type LinkUser = (token: string) => Promise<CurrentUser | null>;

/** Taking one's post is rare: 10 a minute, a wrong link counted (security.md § 6). Fails closed. */
const CHECK_IN_LIMIT = { max: 10, timeWindow: '1 minute', skipOnError: false };

const LinkHeadersSchema = z.looseObject({ 'x-extension-link': z.string().optional() });

/**
 * « Prendre mon poste » from the extension's popup (Charles 06/12, « Oui aux trois », ADR 0109 § 8): the CRM's own
 * check-in (EQ-12), the same service and the same refusals (too early, a report due, ended), reached with the person's
 * extension link instead of the dashboard's cookie. Nothing else, and nothing on the platform.
 */
export function createExtensionCheckInRoutes(
  scheduling: Pick<SchedulingService, 'checkIn'>,
  linkUser: LinkUser,
): FastifyPluginAsyncZod {
  return (app) => {
    const linked = new WeakMap<FastifyRequest, CurrentUser>();
    app.post(
      '/scheduling/extension/shifts/:shiftId/check-in',
      {
        // Its secret is in a header: nothing below `warn` is logged, and the extension has its own origin.
        logLevel: 'warn',
        config: { originCheck: false, rateLimit: CHECK_IN_LIMIT },
        preParsing: async (request, _reply, payload) => {
          const token = ExtensionLinkTokenSchema.safeParse(request.headers['x-extension-link']);
          const user = token.success ? await linkUser(token.data) : null;
          // The team's door only, as the CRM's (`owner`, `operator`): a creator never takes a post.
          if (user === null || (user.role !== 'owner' && user.role !== 'operator'))
            throw new SchedulingLinkUnauthenticated();
          linked.set(request, user);
          return payload;
        },
        schema: {
          headers: LinkHeadersSchema,
          params: z.object({ shiftId: ShiftIdSchema }),
          response: { 200: ShiftCheckInSchema },
        },
      },
      (request) => {
        const user = linked.get(request);
        if (user === undefined) throw new SchedulingLinkUnauthenticated();
        return scheduling.checkIn(UserIdSchema.parse(user.id), request.params.shiftId);
      },
    );
    return Promise.resolve();
  };
}
