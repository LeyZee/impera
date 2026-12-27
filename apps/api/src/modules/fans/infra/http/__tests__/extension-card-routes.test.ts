import {
  CurrentUserSchema,
  DomainError,
  FAN_CARD_FIELDS,
  UserIdSchema,
  type CurrentUser,
} from '@impera/contracts';
import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import { describe, expect, it, vi } from 'vitest';

import type { Card } from '../../../domain/card';
import { createExtensionCardRoutes } from '../extension-card-routes';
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
const ID = '0199f2a0-0000-7000-8000-0000000000c1';
const PEOPLE: Readonly<Record<string, CurrentUser>> = {
  [ON_SHIFT]: person(ID, 'operator', [CREATOR]),
  [OFF_SHIFT]: person('0199f2a0-0000-7000-8000-0000000000c2', 'operator', []),
  [HER]: person('0199f2a0-0000-7000-8000-0000000000d1', 'creator', [CREATOR]),
};
const CARD: Card = {
  fields: FAN_CARD_FIELDS.map(({ field }) => ({ field, current: null, toCheck: [] })),
  others: [],
};

async function serve() {
  const editCard = vi.fn(() => Promise.resolve(CARD));
  const addNote = vi.fn(() => Promise.resolve(CARD));
  const app = Fastify().withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  // The server's handler, cut down: the code is what the extension reads.
  app.setErrorHandler((error, _request, reply) =>
    error instanceof DomainError
      ? reply.code(418).send({ code: error.code })
      : reply.code(400).send({ code: null }),
  );
  await app.register(
    createExtensionCardRoutes(
      { editCard, addNote },
      (token) => Promise.resolve(PEOPLE[token] ?? null),
      noFanAccess,
    ),
    { prefix: '/v1' },
  );
  return { app, editCard, addNote };
}

const of = (path: string): string => `/v1/fans/extension/${FAN}/card/${path}?creatorId=${CREATOR}`;
const field = { method: 'PUT', url: of('limits'), payload: { items: ['les vocaux'] } } as const;
const note = { method: 'POST', url: of('notes'), payload: { note: 'Écrit le soir' } } as const;

describe('/v1/fans/extension/:id/card (Charles, 25/12)', () => {
  it('writes a field and a note for a chatter on shift on her, as the CRM does, in his name', async () => {
    const { app, editCard, addNote } = await serve();
    const headers = { 'x-extension-link': ON_SHIFT };
    const written = await app.inject({ ...field, headers });
    expect([written.statusCode, written.json<{ fanId: string }>().fanId]).toEqual([200, FAN]);
    expect(editCard).toHaveBeenCalledWith(
      CREATOR,
      FAN,
      'limits',
      { items: ['les vocaux'] },
      UserIdSchema.parse(ID),
    );
    expect((await app.inject({ ...note, headers })).statusCode).toBe(200);
    expect(addNote).toHaveBeenCalledWith(CREATOR, FAN, 'Écrit le soir', UserIdSchema.parse(ID));
  });

  it('refuses off shift, without a link, and a creator’s link', async () => {
    const { app, editCard, addNote } = await serve();
    for (const gesture of [field, note]) {
      const ask = (headers: Record<string, string>) =>
        app.inject({ ...gesture, headers }).then((answer) => answer.json<unknown>());
      expect(await ask({ 'x-extension-link': OFF_SHIFT })).toEqual({ code: 'creator_forbidden' });
      expect(await ask({})).toEqual({ code: 'extension_link_unauthenticated' });
      expect(await ask({ 'x-extension-link': HER })).toEqual({ code: 'extension_link_unauthenticated' });
    }
    expect(editCard).not.toHaveBeenCalled();
    expect(addNote).not.toHaveBeenCalled();
  });

  it('refuses his age, which stays a gesture of the CRM, and takes every other field of the card', async () => {
    const { app, editCard } = await serve();
    const headers = { 'x-extension-link': ON_SHIFT };
    for (const payload of [{ items: ['38'] }, { clear: true }]) {
      const answer = await app.inject({ ...field, url: of('age'), payload, headers });
      expect(answer.json<unknown>()).toEqual({ code: 'fan_card_field_forbidden' });
    }
    expect(editCard).not.toHaveBeenCalled();
    const others = FAN_CARD_FIELDS.map((one) => one.field).filter((one) => one !== 'age');
    for (const one of others)
      expect(
        (await app.inject({ ...field, url: of(one), payload: { clear: true }, headers })).statusCode,
      ).toBe(200);
    expect(editCard).toHaveBeenCalledTimes(others.length);
  });

  it('takes no field outside the card, and no other shape', async () => {
    const { app, editCard } = await serve();
    const headers = { 'x-extension-link': ON_SHIFT };
    expect((await app.inject({ ...field, url: of('flags'), headers })).statusCode).toBe(400);
    expect((await app.inject({ ...field, payload: { items: [] }, headers })).statusCode).toBe(400);
    expect(editCard).not.toHaveBeenCalled();
  });
});
