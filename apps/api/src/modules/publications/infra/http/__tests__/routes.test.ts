import {
  CreatorIdSchema,
  PublicationsTodaySchema,
  PublicationsWeekSchema,
  type UserRole,
} from '@impera/contracts';
import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import { describe, expect, it } from 'vitest';

import { createPublicationsRoutes } from '../routes';

/* An invented creator (ADR 0010). */
const LEA = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-000000000001');

async function serve(role: UserRole) {
  const app = Fastify().withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  await app.register(
    createPublicationsRoutes({
      creators: () => Promise.resolve([{ id: LEA, name: 'Léa', timezone: 'Europe/Paris' }]),
      sources: [
        {
          network: 'telegram',
          week: (creatorId) =>
            Promise.resolve([
              {
                id: 'telegram:0199f2a0-0000-7000-8000-00000000aa01',
                source: { kind: 'telegram_channel_post', postId: '0199f2a0-0000-7000-8000-00000000aa01' },
                creatorId,
                network: 'telegram',
                kind: 'channel_post',
                at: '2026-12-04T19:00:00.000Z',
                day: '2026-12-04',
                state: 'to_review',
                text: 'Ce soir je teste une tenue',
                thumbnail: null,
                reused: false,
                reviewedBy: null,
                reason: null,
              },
            ]),
        },
      ],
      requireRole:
        (...roles) =>
        async (_request, reply) => {
          if (!roles.includes(role)) await reply.code(403).send({ error: 'forbidden' });
        },
      clock: () => new Date('2026-12-04T17:00:00Z'),
    }),
    { prefix: '/v1' },
  );
  return app;
}

describe('GET /v1/publications', () => {
  it('answers À faire to the owner', async () => {
    const app = await serve('owner');
    const response = await app.inject({ method: 'GET', url: '/v1/publications' });
    expect(response.statusCode).toBe(200);
    const view = PublicationsTodaySchema.parse(response.json());
    expect(view.toReview.map((one) => one.creatorName)).toEqual(['Léa']);
    expect(view.verdict.tone).toBe('urgent');
  });

  it('refuses anyone else', async () => {
    const app = await serve('creator');
    const response = await app.inject({ method: 'GET', url: '/v1/publications' });
    expect(response.statusCode).toBe(403);
  });
});

describe('GET /v1/publications/week', () => {
  it('answers the week named by its Monday', async () => {
    const app = await serve('owner');
    const response = await app.inject({ method: 'GET', url: '/v1/publications/week?week=2026-12-04' });
    expect(response.statusCode).toBe(200);
    expect(PublicationsWeekSchema.parse(response.json()).week).toBe('2026-11-30');
  });

  it('refuses a week that is no day', async () => {
    const app = await serve('owner');
    const response = await app.inject({ method: 'GET', url: '/v1/publications/week?week=demain' });
    expect(response.statusCode).toBe(400);
  });
});
