import { z } from 'zod';

import { CustomOrderStateSchema } from './custom-orders';
import {
  CustomTicketSchema,
  TICKET_INFO_MAX,
  TICKET_PHOTOS_MAX,
  TICKET_SAID_MAX,
  TICKET_TEXT_MAX,
  TicketClearedSchema,
  TicketContentSchema,
  TicketMinutesSchema,
  ticketText,
} from './custom-tickets';
import { ConversationIdSchema, CreatorIdSchema, CustomOrderIdSchema } from './ids';
import { TicketBoxSchema, TicketKindSchema, TicketToneSchema } from './ticket-boxes';

/** The routes of a ticket « Pour lui seul » (ADR 0208): her team's, and hers. */

/** `POST /v1/creators/:creatorId/tickets`. `id` is the order's: a replay writes nothing twice. */
export const SendTicketBodySchema = z.strictObject({
  id: CustomOrderIdSchema,
  conversationId: ConversationIdSchema,
  content: TicketContentSchema,
  /** The messages he keeps to join: their words are read on the server. */
  messageIds: z.array(z.uuid()).max(TICKET_SAID_MAX),
  cleared: z.array(TicketClearedSchema).max(40),
  /** He wants to pay now: with a cam of tonight, her phone rings at once. */
  payNow: z.boolean(),
});
export type SendTicketBody = z.infer<typeof SendTicketBodySchema>;

/** A ticket as her team reads it, in the fan's conversation. */
export const TeamTicketSchema = z.strictObject({
  id: CustomOrderIdSchema,
  state: CustomOrderStateSchema,
  ticket: CustomTicketSchema,
  /** Her price, once she said yes. */
  priceMinor: z.number().int().nullable(),
  depositMinor: z.number().int().nullable(),
  askedBy: z.string(),
  mine: z.boolean(),
  askedAt: z.iso.datetime(),
  /** The moment of hers it reaches her at; `null` when her phone rang at once. */
  readAt: z.iso.datetime().nullable(),
  decidedAt: z.iso.datetime().nullable(),
  cam: z.strictObject({ startsAt: z.iso.datetime(), endsAt: z.iso.datetime() }).nullable(),
  /** Before when the fan pays; past it the request closes by itself. */
  payBy: z.iso.datetime().nullable().default(null),
  /** Before when she delivers a photo or a video, once it is hers to do. */
  deliverBy: z.iso.datetime().nullable().default(null),
  /** A paid cam without an hour: whoever has the fan agrees on another one with him. */
  needsHour: z.boolean().default(false),
});
export type TeamTicket = z.infer<typeof TeamTicketSchema>;

/** `GET /v1/creators/:creatorId/tickets?conversationId=`: what is asked for this fan, and what helps to ask. */
export const TeamTicketsSchema = z.strictObject({
  creatorId: CreatorIdSchema,
  /** Her clock: the hours told to him are hers. */
  timeZone: z.string(),
  /** When she would read one sent now; `null` while she chose no moment: her phone rings at once. */
  nextReadAt: z.iso.datetime().nullable(),
  /** The latest of this fan's, the last first. */
  tickets: z.array(TeamTicketSchema),
  /** Another request of his already waits on her: one at a time. */
  waiting: z.boolean(),
  /** What to ask the fan for each box, in the agency's words. */
  asks: z.partialRecord(TicketBoxSchema, z.string()),
});
export type TeamTickets = z.infer<typeof TeamTicketsSchema>;

/** One of his own on his « Aujourd'hui », with the fan it is for. */
export const MyTicketSchema = TeamTicketSchema.extend({
  fan: z.strictObject({ conversationId: ConversationIdSchema.nullable(), name: z.string() }),
});
export type MyTicket = z.infer<typeof MyTicketSchema>;
/** `GET /v1/creators/:creatorId/tickets/mine`: what he asked that still moves, or that she has just refused. */
export const MyTicketsSchema = z.strictObject({ timeZone: z.string(), tickets: z.array(MyTicketSchema) });
export type MyTickets = z.infer<typeof MyTicketsSchema>;

/** The part of a day of hers where a cam of these minutes fits, and when it may start. */
export const TicketDaySchema = z.strictObject({
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  starts: z.array(z.iso.datetime()),
});
export type TicketDay = z.infer<typeof TicketDaySchema>;

/** `GET …/tickets/slots?minutes=`. `set` is false while the agency has not typed her cam delays: nothing is offered. */
export const TicketSlotsSchema = z.strictObject({ set: z.boolean(), days: z.array(TicketDaySchema) });
export type TicketSlots = z.infer<typeof TicketSlotsSchema>;
export const TicketSlotsQuerySchema = z.object({ minutes: z.coerce.number().pipe(TicketMinutesSchema) });

/** `GET …/tickets/quote`: her grid's price alone, never her grid. */
export const TicketQuoteQuerySchema = z.object({
  kind: TicketKindSchema,
  tone: TicketToneSchema,
  minutes: z.coerce.number().pipe(TicketMinutesSchema).optional(),
  count: z.coerce.number().int().min(1).max(TICKET_PHOTOS_MAX).optional(),
});
export type TicketQuoteQuery = z.infer<typeof TicketQuoteQuerySchema>;
export const TicketQuoteSchema = z.strictObject({
  /** She does not do it: the answer is known without asking her. */
  declined: z.boolean(),
  quoteMinor: z.number().int().min(0).nullable(),
});
export type TicketQuote = z.infer<typeof TicketQuoteSchema>;

export const TeamTicketsParamsSchema = z.object({ creatorId: CreatorIdSchema });
export const TeamTicketParamsSchema = z.object({ creatorId: CreatorIdSchema, orderId: CustomOrderIdSchema });
export const TeamTicketsQuerySchema = z.object({ conversationId: ConversationIdSchema });
/** `POST …/tickets/:orderId/info`: what the fan answered to what she missed. */
export const TicketInfoAnswerBodySchema = z.strictObject({ answer: ticketText(TICKET_TEXT_MAX) });
/** `POST …/tickets/:orderId/hour`: another hour agreed with the fan for a cam he has paid, among her free ones. */
export const TicketHourBodySchema = z.strictObject({ startsAt: z.iso.datetime() });
/** `POST /v1/creator-space/custom-orders/:orderId/info`: « Il me manque une info ». */
export const TicketInfoAskBodySchema = z.strictObject({ question: ticketText(TICKET_INFO_MAX) });

export const TICKET_ERROR_CODES = [
  'ticket_not_found',
  /** The hour he chose is taken since: the rest of the ticket stands. */
  'ticket_slot_conflict',
  'ticket_late_conflict',
  /** A box touches her limits and nobody said it is about something else. */
  'ticket_limit_conflict',
  /** Her grid says she does not do it. */
  'ticket_declined_conflict',
  /** Another request of this fan already waits on her. */
  'ticket_waiting_conflict',
  /** Taken back, answered or answered already since the screen read it. */
  'ticket_moved_conflict',
  /** Nobody writes to this fan any more. */
  'ticket_fan_conflict',
  /** On her list, but not on shift now. */
  'ticket_shift_forbidden',
] as const;
export type TicketErrorCode = (typeof TICKET_ERROR_CODES)[number];
