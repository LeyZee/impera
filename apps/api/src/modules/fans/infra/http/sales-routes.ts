import { CreatorIdSchema, FanIdSchema, FanSalesViewSchema } from '@impera/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { FanSalesReader } from '../fan-sales-reader';

import { noFanAccess, readerFor, type FanAccess, type RequireRole } from './flag-routes';

/**
 * `GET /v1/fans/:id/sales` (écran Messages, « ok maquette » du 24/12): what he buys, read by those who read his card,
 * a chatter included (Charles, 24/12), each of his reads traced (ADR 0025). Never the creator (ADR 0063).
 */
export function createSalesRoutes(
  sales: FanSalesReader,
  requireRole: RequireRole,
  access: FanAccess = noFanAccess,
): FastifyPluginAsyncZod {
  return (app) => {
    app.get(
      '/fans/:id/sales',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: {
          params: z.object({ id: FanIdSchema }),
          querystring: z.object({ creatorId: CreatorIdSchema }),
          response: { 200: FanSalesViewSchema },
        },
      },
      async (request) => {
        const { creatorId } = request.query;
        const fanId = request.params.id;
        await readerFor(request, creatorId, fanId, access, 'sales');
        return { fanId, sales: await sales.read(creatorId, fanId) };
      },
    );
    return Promise.resolve();
  };
}
