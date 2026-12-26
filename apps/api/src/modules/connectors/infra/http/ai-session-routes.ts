import { AiSessionListSchema, type AiSession } from '@impera/contracts';
import type { preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type { ConnectorSessions } from '../../application/sessions';
import { sessionEndsSoon } from '../../domain/session-life';

/** Each AI account's session as the owner reads it, the route's and « À toi »'s (ADR 0188, lot 2). */
export async function aiSessionsOf(
  sessions: Pick<ConnectorSessions, 'clocks'>,
  at: Date,
): Promise<AiSession[]> {
  const clocks = await sessions.clocks();
  return clocks.map((clock) => ({
    platformAccountId: clock.platformAccountId,
    platform: clock.platform,
    creatorName: clock.creatorName,
    state: clock.state,
    expiresAt: clock.expiresAt?.toISOString() ?? null,
    endsSoon: sessionEndsSoon(clock.expiresAt, at),
  }));
}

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
      async () => ({ sessions: await aiSessionsOf(sessions, now()) }),
    );
    return Promise.resolve();
  };
}
