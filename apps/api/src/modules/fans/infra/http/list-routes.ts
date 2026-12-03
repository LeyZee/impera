import {
  CreatorIdSchema,
  DomainError,
  FAN_WAITING_PER_CREATOR_MAX,
  FanListPageSchema,
  FanListQuerySchema,
  FanWaitingPageSchema,
  UserIdSchema,
  type CreatorId,
  type FanListFilter,
  type FanWaitingItem,
  type FanWaitingPage,
} from '@impera/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type { FanListReader } from '../fan-list-reader';

import type { RequireRole } from './flag-routes';

class CreatorForbidden extends DomainError {
  constructor() {
    super('creator_forbidden', 'Créatrice hors de ton périmètre');
  }
}

/**
 * `GET /v1/fans?creatorId=…` (ADR 0124): every fan the CRM knows for her, for the owner and an active manager of her
 * list (§ 4), as `GET /dashboard/agency` allows it. A chatter, a manager who is not active and a creator get a 403:
 * the list is never theirs (0043 § 7, 0063). Read only (§ 6).
 */
export function createListRoutes(
  reader: FanListReader,
  requireRole: RequireRole,
  allCreatorIds: () => Promise<readonly CreatorId[]> = () => Promise.resolve([]),
  now: () => Date = () => new Date(),
): FastifyPluginAsyncZod {
  return (app) => {
    /**
     * `GET /v1/fans/waiting` (« À répondre », écran des fans): the same list, its « Sans réponse » and « Sans IA » lines,
     * across every creator the reader follows (all of them for the owner, his list for an active manager), read creator
     * by creator in her tenant with his scope as `GET /fans` reads it. One after the other: a refresh holds one
     * connection of the pool. Read only.
     */
    app.get(
      '/fans/waiting',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: { response: { 200: FanWaitingPageSchema } },
      },
      async (request) => {
        const { user } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        const userId = UserIdSchema.parse(user.id);
        const followed =
          user.role === 'owner'
            ? await allCreatorIds()
            : user.creatorIds.map((id) => CreatorIdSchema.parse(id));
        const at = now();
        const page: { items: FanWaitingItem[]; perCreator: FanWaitingPage['perCreator'] } = {
          items: [],
          perCreator: [],
        };
        let readable = user.role === 'owner';
        for (const creatorId of followed) {
          const seen = new Set<string>();
          let counts: { unanswered: number; noAi: number } | null = null;
          for (const filter of ['unanswered', 'no_ai'] satisfies FanListFilter[]) {
            const found = await reader.read(
              creatorId,
              userId,
              FanListQuerySchema.parse({
                creatorId,
                filter,
                sort: 'waiting',
                limit: FAN_WAITING_PER_CREATOR_MAX,
              }),
              at,
            );
            // His scope is his own (a manager on leave): nothing of hers is his to read.
            if (found === null) break;
            readable = true;
            counts = found.counts;
            for (const item of found.items) {
              if (seen.has(item.fanId)) continue;
              seen.add(item.fanId);
              page.items.push({ ...item, creatorId });
            }
          }
          if (counts !== null) page.perCreator.push({ creatorId, ...counts });
        }
        if (!readable) throw new CreatorForbidden();
        page.items.sort(byWait);
        return {
          items: page.items,
          perCreator: page.perCreator,
          counts: {
            unanswered: page.perCreator.reduce((sum, one) => sum + one.unanswered, 0),
            noAi: page.perCreator.reduce((sum, one) => sum + one.noAi, 0),
          },
        };
      },
    );
    app.get(
      '/fans',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: { querystring: FanListQuerySchema, response: { 200: FanListPageSchema } },
      },
      async (request) => {
        const { user } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        const { creatorId } = request.query;
        if (user.role !== 'owner' && !user.creatorIds.includes(creatorId)) throw new CreatorForbidden();
        const page = await reader.read(creatorId, UserIdSchema.parse(user.id), request.query, now());
        if (page === null) throw new CreatorForbidden();
        return page;
      },
    );
    return Promise.resolve();
  };
}

/** Who waits first, longest wait first; then the fans without the agent, the latest message first. */
function byWait(a: FanWaitingItem, b: FanWaitingItem): number {
  if (a.waitingSince !== null && b.waitingSince !== null) return a.waitingSince.localeCompare(b.waitingSince);
  if (a.waitingSince !== null) return -1;
  if (b.waitingSince !== null) return 1;
  return (b.lastMessageAt ?? '').localeCompare(a.lastMessageAt ?? '');
}
