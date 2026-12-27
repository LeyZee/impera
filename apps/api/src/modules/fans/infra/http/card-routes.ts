import {
  AddFanNoteBodySchema,
  CreatorIdSchema,
  FanCardFieldSchema,
  FanCardViewSchema,
  FanIdSchema,
  FanPlatformNoteViewSchema,
  RetractFanCardOtherBodySchema,
  SetFanCardFieldBodySchema,
  type CreatorId,
  type FanCardView,
  type FanId,
  type MessageId,
} from '@impera/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { FansService } from '../../application/fans';
import { quoteOf, type Card, type CardValue } from '../../domain/card';

import { noFanAccess, readerFor, type FanAccess, type RequireRole } from './flag-routes';

const CardParamsSchema = z.object({ id: FanIdSchema });
const CardFieldParamsSchema = z.object({ id: FanIdSchema, field: FanCardFieldSchema });
const CreatorQuerySchema = z.object({ creatorId: CreatorIdSchema });

/**
 * The card as the contract says it (`strict`, the same on the CRM and the extension, ADR 0085 § 10), each value with
 * the words of his message it was read in (§ 5), read from `conversations` in one call.
 */
export async function cardView(
  access: FanAccess,
  creatorId: CreatorId,
  fanId: FanId,
  card: Card,
): Promise<FanCardView> {
  const values = card.fields.flatMap((entry) => [
    ...(entry.current === null ? [] : [entry.current]),
    ...entry.toCheck,
  ]);
  const ids = [
    ...new Set(values.flatMap((value) => (value.sourceMessageId === null ? [] : [value.sourceMessageId]))),
  ];
  const texts =
    ids.length === 0 ? new Map<string, string>() : await access.messageTexts(creatorId, fanId, ids);
  const quote = (id: MessageId | null): string | null => {
    const text = id === null ? undefined : texts.get(id);
    return text === undefined ? null : quoteOf(text);
  };
  const valueView = (value: CardValue) => ({
    items: [...value.items],
    source: value.source,
    observedAt: value.observedAt.toISOString(),
    notedBy: value.notedBy,
    notedByName: value.notedByName,
    sourceMessageId: value.sourceMessageId,
    sourceQuote: quote(value.sourceMessageId),
  });
  return {
    fanId,
    fields: card.fields.map((entry) => ({
      field: entry.field,
      current: entry.current === null ? null : valueView(entry.current),
      toCheck: entry.toCheck.map(valueView),
    })),
    others: card.others.map((other) => ({ ...other, observedAt: other.observedAt.toISOString() })),
  };
}

/**
 * `/v1/fans/:id/card` (ADR 0085 § 10): his card, read and corrected by those who can open the fan, as his limits are
 * read (the owner, the chatters on her list, a chatter whose access window is open on her or who holds a conversation
 * of his, each read traced, ADR 0025). A chatter corrects what he reads (§ 6: the card spares him the note, he
 * corrects it): the same reader writes. Never the creator (ADR 0063). A fan unknown to this creator is 404.
 */
export function createCardRoutes(
  fans: FansService,
  requireRole: RequireRole,
  access: FanAccess = noFanAccess,
): FastifyPluginAsyncZod {
  return (app) => {
    app.get(
      '/fans/:id/card',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: {
          params: CardParamsSchema,
          querystring: CreatorQuerySchema,
          response: { 200: FanCardViewSchema },
        },
      },
      async (request) => {
        const { creatorId } = request.query;
        const fanId = request.params.id;
        await readerFor(request, creatorId, fanId, access, 'card');
        return cardView(access, creatorId, fanId, await fans.card(creatorId, fanId));
      },
    );

    // What the team wrote on him on the platform (ADR 0018, avenant du 25/12/2026): read here, changed there.
    app.get(
      '/fans/:id/platform-note',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: {
          params: CardParamsSchema,
          querystring: CreatorQuerySchema,
          response: { 200: FanPlatformNoteViewSchema },
        },
      },
      async (request) => {
        const { creatorId } = request.query;
        const fanId = request.params.id;
        await readerFor(request, creatorId, fanId, access, 'card');
        const note = await fans.platformNote(creatorId, fanId);
        return { fanId, canvas: [...(note?.canvas ?? [])], others: [...(note?.others ?? [])] };
      },
    );

    app.put(
      '/fans/:id/card/:field',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: {
          params: CardFieldParamsSchema,
          querystring: CreatorQuerySchema,
          body: SetFanCardFieldBodySchema,
          response: { 200: FanCardViewSchema },
        },
      },
      async (request) => {
        const { creatorId } = request.query;
        const { id: fanId, field } = request.params;
        const author = await readerFor(request, creatorId, fanId, access, 'card');
        return cardView(
          access,
          creatorId,
          fanId,
          await fans.editCard(creatorId, fanId, field, request.body, author),
        );
      },
    );

    // A note of the team (écran Messages, 24/12): the same readers as a field, the same author line.
    app.post(
      '/fans/:id/card/notes',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: {
          params: CardParamsSchema,
          querystring: CreatorQuerySchema,
          body: AddFanNoteBodySchema,
          response: { 200: FanCardViewSchema },
        },
      },
      async (request) => {
        const { creatorId } = request.query;
        const fanId = request.params.id;
        const author = await readerFor(request, creatorId, fanId, access, 'card');
        return cardView(
          access,
          creatorId,
          fanId,
          await fans.addNote(creatorId, fanId, request.body.note, author),
        );
      },
    );

    // « Retirer » on a line of « Autres » (trou béant 17): the same readers as a field, the same author line.
    app.post(
      '/fans/:id/card/others/retract',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: {
          params: CardParamsSchema,
          querystring: CreatorQuerySchema,
          body: RetractFanCardOtherBodySchema,
          response: { 200: FanCardViewSchema },
        },
      },
      async (request) => {
        const { creatorId } = request.query;
        const fanId = request.params.id;
        const author = await readerFor(request, creatorId, fanId, access, 'card');
        return cardView(
          access,
          creatorId,
          fanId,
          await fans.retractOther(creatorId, fanId, request.body.factId, author),
        );
      },
    );
    return Promise.resolve();
  };
}
