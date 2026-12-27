import {
  AddFanNoteBodySchema,
  CreatorIdSchema,
  DomainError,
  FAN_CARD_FIELD_FORBIDDEN,
  FanCardFieldSchema,
  FanCardViewSchema,
  FanIdSchema,
  PanelFanCardFieldSchema,
  SetFanCardFieldBodySchema,
} from '@impera/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { FansService } from '../../application/fans';

import { cardView } from './card-routes';
import { LinkHeadersSchema, linkDoor, type LinkUser } from './extension-link';
import { readerAs, type FanAccess } from './flag-routes';

/** A whole sheet saved writes a field at a time: room for two in a minute, a wrong link counted. Fails closed. */
const WRITE_LIMIT = { max: 60, timeWindow: '1 minute', skipOnError: false };

class FanCardFieldForbidden extends DomainError {
  constructor() {
    super(FAN_CARD_FIELD_FORBIDDEN, 'Son âge se corrige dans le CRM');
  }
}

const CreatorQuerySchema = z.object({ creatorId: CreatorIdSchema });

/**
 * His sheet corrected from the copilot panel (« ok maquette », Charles, 25/12; ADR 0086, amendement du 25/12): the
 * CRM's own gestures (`PUT /fans/:id/card/:field`, `POST /fans/:id/card/notes`), the same right read by the same
 * function, the same service and author, reached with the person's extension link. Nothing on the platform, and
 * nothing else of the card is writable from there.
 */
export function createExtensionCardRoutes(
  fans: Pick<FansService, 'editCard' | 'addNote'>,
  linkUser: LinkUser,
  access: FanAccess,
): FastifyPluginAsyncZod {
  return (app) => {
    const door = linkDoor(linkUser);
    // Its secret is in a header: nothing below `warn` is logged, and the extension has its own origin.
    const opts = {
      logLevel: 'warn',
      config: { originCheck: false, rateLimit: WRITE_LIMIT },
      preParsing: door.open,
    } as const;
    app.put(
      '/fans/extension/:id/card/:field',
      {
        ...opts,
        schema: {
          headers: LinkHeadersSchema,
          params: z.object({ id: FanIdSchema, field: FanCardFieldSchema }),
          querystring: CreatorQuerySchema,
          body: SetFanCardFieldBodySchema,
          response: { 200: FanCardViewSchema },
        },
      },
      async (request) => {
        const { creatorId } = request.query;
        const { id: fanId, field } = request.params;
        const author = await readerAs(door.personOf(request), request.ip, creatorId, fanId, access, 'card');
        // Only what the panel offers: a link never writes his age.
        if (!PanelFanCardFieldSchema.safeParse(field).success) throw new FanCardFieldForbidden();
        return cardView(
          access,
          creatorId,
          fanId,
          await fans.editCard(creatorId, fanId, field, request.body, author),
        );
      },
    );
    app.post(
      '/fans/extension/:id/card/notes',
      {
        ...opts,
        schema: {
          headers: LinkHeadersSchema,
          params: z.object({ id: FanIdSchema }),
          querystring: CreatorQuerySchema,
          body: AddFanNoteBodySchema,
          response: { 200: FanCardViewSchema },
        },
      },
      async (request) => {
        const { creatorId } = request.query;
        const fanId = request.params.id;
        const author = await readerAs(door.personOf(request), request.ip, creatorId, fanId, access, 'card');
        return cardView(
          access,
          creatorId,
          fanId,
          await fans.addNote(creatorId, fanId, request.body.note, author),
        );
      },
    );
    return Promise.resolve();
  };
}
