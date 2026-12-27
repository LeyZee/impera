import { DomainError, ExtensionLinkTokenSchema, type CurrentUser } from '@impera/contracts';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';

/** The person an extension link names, read as a session would read him; `null` for a link that names nobody. */
export type LinkUser = (token: string) => Promise<CurrentUser | null>;

class FansLinkUnauthenticated extends DomainError {
  constructor() {
    super('extension_link_unauthenticated', 'Extension non reliée : relie-la depuis le CRM');
  }
}

export const LinkHeadersSchema = z.looseObject({ 'x-extension-link': z.string().optional() });

interface LinkDoor {
  /** Before the body is read: a request with no link of ours goes no further. */
  readonly open: <P>(request: FastifyRequest, reply: unknown, payload: P) => Promise<P>;
  readonly personOf: (request: FastifyRequest) => CurrentUser;
}

/**
 * The extension's door to a fan (ADR 0086 § 8, ADR 0109): the person's link instead of the dashboard's cookie, for the
 * agency only (`owner`, `operator`), as the CRM's own routes. The right on the fan is read after, by `readerAs`.
 */
export function linkDoor(linkUser: LinkUser): LinkDoor {
  const linked = new WeakMap<FastifyRequest, CurrentUser>();
  return {
    open: async (request, _reply, payload) => {
      const token = ExtensionLinkTokenSchema.safeParse(request.headers['x-extension-link']);
      const user = token.success ? await linkUser(token.data) : null;
      if (user === null || (user.role !== 'owner' && user.role !== 'operator'))
        throw new FansLinkUnauthenticated();
      linked.set(request, user);
      return payload;
    },
    personOf: (request) => {
      const user = linked.get(request);
      if (user === undefined) throw new FansLinkUnauthenticated();
      return user;
    },
  };
}
