import { CurrentUserSchema, DomainError, FanFlagsSchema, type CurrentUser } from '@impera/contracts';
import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import { describe, expect, it, vi } from 'vitest';

import { createExtensionAgeRoutes } from '../extension-age-routes';
import { noFanAccess } from '../flag-routes';

/* Invented codes and people (ADR 0010). */
const CREATOR = '0199f2a0-0000-7000-8000-0000000000a1';
const FAN = '0199f2a0-0000-7000-8000-0000000000b1';
const ON_SHIFT = 'c'.repeat(43);
const OFF_SHIFT = 'o'.repeat(43);
const HER = 'k'.repeat(43);
const person = (id: string, role: CurrentUser['role'], shiftCreatorIds: string[]): CurrentUser =>
  CurrentUserSchema.parse({
    id,
    email: `${role}@exemple.fr`,
    name: 'Démo',
    role,
    creatorIds: [],
    routedCreatorIds: [CREATOR],
    shiftCreatorIds,
  });
const PEOPLE: Readonly<Record<string, CurrentUser>> = {
  [ON_SHIFT]: person('0199f2a0-0000-7000-8000-0000000000c1', 'operator', [CREATOR]),
  [OFF_SHIFT]: person('0199f2a0-0000-7000-8000-0000000000c2', 'operator', []),
  [HER]: person('0199f2a0-0000-7000-8000-0000000000d1', 'creator', [CREATOR]),
};

async function serve() {
  const suspectMinor = vi.fn(() => Promise.resolve(FanFlagsSchema.parse({})));
  const flagsFor = vi.fn(() =>
    Promise.resolve({ flags: FanFlagsSchema.parse({}), mayConfirmDisputedAge: false }),
  );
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
    createExtensionAgeRoutes(
      { suspectMinor, flagsFor },
      (token) => Promise.resolve(PEOPLE[token] ?? null),
      noFanAccess,
    ),
    { prefix: '/v1' },
  );
  return { app, suspectMinor };
}

const url = `/v1/fans/extension/${FAN}/age-doubt?creatorId=${CREATOR}`;

describe('POST /v1/fans/extension/:id/age-doubt (Charles 06/12)', () => {
  it('cuts at once for a chatter on shift on her, as the CRM does, in his name', async () => {
    const { app, suspectMinor } = await serve();
    const answer = await app.inject({
      method: 'POST',
      url,
      headers: { 'x-extension-link': ON_SHIFT },
      payload: { reason: 'Il parle de son lycée' },
    });
    expect(answer.statusCode).toBe(200);
    expect(suspectMinor).toHaveBeenCalledWith(
      CREATOR,
      FAN,
      { by: 'human', strong: false, alert: { reason: 'team' } },
      expect.objectContaining({
        author: `human:${PEOPLE[ON_SHIFT]?.id ?? ''}`,
        reason: 'Il parle de son lycée',
      }),
    );
  });

  it('refuses off shift, without a link, and a creator’s link', async () => {
    const { app, suspectMinor } = await serve();
    const ask = (headers: Record<string, string>) =>
      app.inject({ method: 'POST', url, headers, payload: {} }).then((answer) => answer.json<unknown>());
    expect(await ask({ 'x-extension-link': OFF_SHIFT })).toEqual({ code: 'creator_forbidden' });
    expect(await ask({})).toEqual({ code: 'extension_link_unauthenticated' });
    expect(await ask({ 'x-extension-link': HER })).toEqual({ code: 'extension_link_unauthenticated' });
    expect(suspectMinor).not.toHaveBeenCalled();
  });
});
