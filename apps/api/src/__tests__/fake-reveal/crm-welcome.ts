import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

/**
 * FakeReveal's welcome messages (`/v1/welcome-message`), invented (ADR 0010), as Reveal's bot documentation of
 * 2026-12-26 says them: one to three, the whole chain replaced at once, none to stop it. Not in the documentation, so
 * chosen here: the reading answers as the writing asks.
 */
export interface FakeWelcomeStep {
  readonly content: string;
  readonly mediaIds?: readonly string[];
  readonly delaySeconds: number;
}

export interface FakeWelcome {
  chain(modelId: string): readonly FakeWelcomeStep[];
  /** Changed by hand at Reveal. */
  set(modelId: string, steps: readonly FakeWelcomeStep[]): void;
  /** The next chain is put and its answer lost (`lost`), or not put and its answer lost (`dropped`). */
  nextWrite(answers: 'lost' | 'dropped'): void;
  /** The next `times` readings get no answer, or one of another shape. */
  breakReads(times: number, as: 'silent' | 'odd'): void;
  /** Every `PUT` as it was received. */
  readonly written: readonly unknown[];
}

const DAY_SECONDS = 86_400;
const BodySchema = z.object({
  modelId: z.string().min(1),
  skipIfFanWritesFirst: z.boolean().optional(),
  steps: z
    .array(
      z.object({
        content: z.string().min(1),
        mediaIds: z.array(z.string()).optional(),
        delaySeconds: z.number().int().min(0).max(DAY_SECONDS),
      }),
    )
    .max(3)
    .refine((steps) => steps.slice(1).every((step) => step.delaySeconds >= 15)),
});

export function createFakeWelcome(
  app: FastifyInstance,
  world: { readonly inScope: (modelId: string) => boolean },
): FakeWelcome {
  const chains = new Map<string, readonly FakeWelcomeStep[]>();
  const written: unknown[] = [];
  let next: 'lost' | 'dropped' | null = null;
  let broken: { times: number; as: 'silent' | 'odd' } = { times: 0, as: 'silent' };

  app.get('/v1/welcome-message', (request, reply) => {
    const parsed = z.object({ modelId: z.string() }).safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ code: 'validation', message: 'Refusé' });
    if (!world.inScope(parsed.data.modelId)) return reply.code(403).send({ code: 'generic/not-authorized' });
    if (broken.times > 0) {
      broken.times -= 1;
      return broken.as === 'odd' ? { messages: [] } : reply.code(504).send({ message: 'timeout' });
    }
    return { skipIfFanWritesFirst: true, steps: chains.get(parsed.data.modelId) ?? [] };
  });

  app.put('/v1/welcome-message', (request, reply) => {
    written.push(request.body);
    const parsed = BodySchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ code: 'validation', message: 'Refusé' });
    const { modelId, steps } = parsed.data;
    if (!world.inScope(modelId)) return reply.code(403).send({ code: 'generic/not-authorized' });
    if (steps.some((step) => /https?:\/\//u.test(step.content)))
      return reply.code(400).send({ code: 'content/forbidden-external', message: 'Refusé' });
    const answers = next;
    next = null;
    if (answers !== 'dropped')
      chains.set(
        modelId,
        steps.map(({ mediaIds, ...step }) => ({ ...step, ...(mediaIds !== undefined && { mediaIds }) })),
      );
    return answers === null ? { steps } : reply.code(504).send({ message: 'timeout' });
  });

  return {
    chain: (modelId) => chains.get(modelId) ?? [],
    set: (modelId, steps) => void chains.set(modelId, steps),
    nextWrite(answers) {
      next = answers;
    },
    breakReads(times, as) {
      broken = { times, as };
    },
    written,
  };
}
