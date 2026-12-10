import { AiSessionListSchema } from '@impera/contracts';
import type { preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type { ConnectorSessions } from '../../application/sessions';
import { sessionEndsSoon } from '../../domain/session-life';

/**
 * `GET /v1/settings/ai-sessions` (audit métier, robustesse, 06/12): each AI account's session and when its token dies,
 * for the owner's « À faire ». The owner's alone, as the « Sync » that mends it. Never a value of the session.
 */
export function createAiSessionRoutes(
  sessions: Pick<ConnectorSessions, 'clocks'>,
  guard: preValidationAsyncHookHandler,
  now: () => Date,
): FastifyPluginAsyncZod {
  return (app) => {
    app.get(
      '/settings/ai-sessions',
      { preValidation: guard, schema: { response: { 200: AiSessionListSchema } } },
      async () => {
        const at = now();
        const clocks = await sessions.clocks();
        return {
          sessions: clocks.map((clock) => ({
            platformAccountId: clock.platformAccountId,
            platform: clock.platform,
            creatorName: clock.creatorName,
            state: clock.state,
            expiresAt: clock.expiresAt?.toISOString() ?? null,
            endsSoon: sessionEndsSoon(clock.expiresAt, at),
          })),
        };
      },
    );
    return Promise.resolve();
  };
}
