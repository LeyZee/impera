import { z } from 'zod';

/** The boxes of a ticket « Pour lui seul » (ADR 0208), apart from the ticket: her grid names them too. */

export const TICKET_KINDS = ['photo', 'video', 'cam'] as const;
export const TicketKindSchema = z.enum(TICKET_KINDS);
export type TicketKind = z.infer<typeof TicketKindSchema>;

export const CAM_TONES = ['talk', 'dressed', 'sexual'] as const;
export const MADE_TONES = ['soft', 'suggestive', 'sexual'] as const;
export const TicketToneSchema = z.enum(['talk', 'dressed', 'soft', 'suggestive', 'sexual']);
export type TicketTone = z.infer<typeof TicketToneSchema>;

export const TICKET_WHENS = ['tomorrow', 'week', 'no_rush'] as const;
export const TicketWhenSchema = z.enum(TICKET_WHENS);
export type TicketWhen = z.infer<typeof TicketWhenSchema>;

/** The boxes he writes in; the others are chosen. */
export const TICKET_TEXTS = ['story', 'pose', 'outfit', 'main', 'words', 'place'] as const;
export const TicketTextKeySchema = z.enum(TICKET_TEXTS);
export type TicketTextKey = z.infer<typeof TicketTextKeySchema>;

export const TICKET_BOXES = ['minutes', 'slot', 'count', 'tone', ...TICKET_TEXTS, 'when'] as const;
export const TicketBoxSchema = z.enum(TICKET_BOXES);
export type TicketBox = z.infer<typeof TicketBoxSchema>;

/** What she needs to know of each, in the order it is asked. */
export const TICKET_ORDER: Readonly<Record<TicketKind, readonly TicketBox[]>> = {
  cam: ['minutes', 'slot', 'tone', 'story', 'outfit', 'main'],
  video: ['minutes', 'tone', 'story', 'outfit', 'words', 'place', 'when'],
  photo: ['count', 'tone', 'pose', 'outfit', 'place', 'when'],
};

/** What happens is always said; for the rest, « Peu importe pour lui » is an answer. */
export const mayNotMatter = (box: TicketBox): boolean => isTextBox(box) && box !== 'story';
export const isTextBox = (box: TicketBox): box is TicketTextKey => TICKET_TEXTS.some((one) => one === box);

/** Longest question the agency gives a chatter to ask a fan. */
export const TICKET_ASK_MAX = 240;
