import { CurrentUserSchema, DomainError, ShiftIdSchema, type CurrentUser } from '@impera/contracts';
import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import { describe, expect, it, vi } from 'vitest';

import { createExtensionCheckInRoutes } from '../extension-routes';

/* Invented codes and people (ADR 0010). */
const CHATTER_CODE = 'c'.repeat(43);
const CREATOR_CODE = 'k'.repeat(43);
const person = (id: string, role: CurrentUser['role']): CurrentUser =>
  CurrentUserSchema.parse({ id, email: `${role}@exemple.fr`, name: 'Démo', role, creatorIds: [] });
const PEOPLE: Readonly<Record<string, CurrentUser>> = {
  [CHATTER_CODE]: person('0199f2a0-0000-7000-8000-0000000000c1', 'operator'),
  [CREATOR_CODE]: person('0199f2a0-0000-7000-8000-0000000000d1', 'creator'),
};
const SHIFT = ShiftIdSchema.parse('0199f2a0-0000-7000-8000-0000000000e1');

async function serve(checkIn = vi.fn()) {
  const app = Fastify().withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  // The server's handler, cut down: the code is what the extension reads.
  app.setErrorHandler((error, _request, reply) =>
    reply
      .code(error instanceof DomainError ? 418 : 500)
      .send({ code: error instanceof DomainError ? error.code : null }),
  );
  await app.register(
    createExtensionCheckInRoutes({ checkIn }, (token) => Promise.resolve(PEOPLE[token] ?? null)),
    { prefix: '/v1' },
  );
  return { app, checkIn };
}

const url = `/v1/scheduling/extension/shifts/${SHIFT}/check-in`;

describe('POST /v1/scheduling/extension/shifts/:shiftId/check-in (Charles 06/12)', () => {
  it('takes the post of the person the link names, with the CRM’s own check-in', async () => {
    const checkIn = vi.fn(() => Promise.resolve({ shiftId: SHIFT, checkedInAt: '2026-12-06T20:00:00.000Z' }));
    const { app } = await serve(checkIn);
    const answer = await app.inject({ method: 'POST', url, headers: { 'x-extension-link': CHATTER_CODE } });
    expect(answer.statusCode).toBe(200);
    expect(answer.json()).toEqual({ shiftId: SHIFT, checkedInAt: '2026-12-06T20:00:00.000Z' });
    expect(checkIn).toHaveBeenCalledWith(PEOPLE[CHATTER_CODE]?.id, SHIFT);
  });

  it('refuses without a link, with a link that names nobody, and a creator’s', async () => {
    const { app, checkIn } = await serve();
    for (const headers of [
      {},
      { 'x-extension-link': 'x'.repeat(43) },
      { 'x-extension-link': CREATOR_CODE },
    ]) {
      const answer = await app.inject({ method: 'POST', url, headers });
      expect(answer.json()).toEqual({ code: 'extension_link_unauthenticated' });
    }
    expect(checkIn).not.toHaveBeenCalled();
  });

  it('passes the service’s refusals on as they are (a report due, too early)', async () => {
    const refusal = new DomainError('shift_check_in_feedback_due_conflict', 'Rapport à faire');
    const { app } = await serve(vi.fn(() => Promise.reject(refusal)));
    const answer = await app.inject({ method: 'POST', url, headers: { 'x-extension-link': CHATTER_CODE } });
    expect(answer.json()).toEqual({ code: 'shift_check_in_feedback_due_conflict' });
  });
});
