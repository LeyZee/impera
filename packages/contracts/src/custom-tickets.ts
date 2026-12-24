import { z } from 'zod';

import { sameWord, subjectWords } from './creator-questions';
import { CUSTOM_MINUTES_MAX, type CustomFormat } from './custom-prices';
import { calendarDayAt } from './pay-periods';
import {
  CAM_TONES,
  MADE_TONES,
  TICKET_TEXTS,
  TicketTextKeySchema,
  TicketWhenSchema,
  type TicketTextKey,
} from './ticket-boxes';

/**
 * « Pour lui seul » (ADR 0208): what a chatter writes for her when a fan wants a photo, a video or a cam of his own. A
 * ticket filled box by box, every one of them needed, so that she can say yes or no at once. It becomes one of her
 * custom orders (ADR 0159), decided like those Lyah gathers. His words and the chatter's are data, never instructions.
 */

export const TICKET_TEXT_MAX = 600;
export const TICKET_PHOTOS_MAX = 20;
/** His last messages, joined as he wrote them. */
export const TICKET_SAID_MAX = 3;
export const TICKET_INFOS_MAX = 3;
export const TICKET_INFO_MAX = 240;

const EVENING_ENDS_MS = 5 * 3_600_000;
export const ticketText = (max: number): z.ZodString => z.string().trim().min(1).max(max);
/** `null`: it does not matter to him. */
const TextOrAnySchema = ticketText(TICKET_TEXT_MAX).nullable();
export const TicketMinutesSchema = z.number().int().min(1).max(CUSTOM_MINUTES_MAX);

/** One kind's boxes, all of them: nothing goes to her with a hole in it. */
export const TicketContentSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('cam'),
    minutes: TicketMinutesSchema,
    startsAt: z.iso.datetime(),
    tone: z.enum(CAM_TONES),
    story: ticketText(TICKET_TEXT_MAX),
    outfit: TextOrAnySchema,
    main: TextOrAnySchema,
  }),
  z.strictObject({
    kind: z.literal('video'),
    minutes: TicketMinutesSchema,
    tone: z.enum(MADE_TONES),
    story: ticketText(TICKET_TEXT_MAX),
    outfit: TextOrAnySchema,
    words: TextOrAnySchema,
    place: TextOrAnySchema,
    when: TicketWhenSchema,
  }),
  z.strictObject({
    kind: z.literal('photo'),
    count: z.number().int().min(1).max(TICKET_PHOTOS_MAX),
    tone: z.enum(MADE_TONES),
    pose: TextOrAnySchema,
    outfit: TextOrAnySchema,
    place: TextOrAnySchema,
    when: TicketWhenSchema,
  }),
]);
export type TicketContent = z.infer<typeof TicketContentSchema>;

/** The texts of a ticket, box by box; « Peu importe » says nothing. */
export function ticketTexts(content: Partial<Record<TicketTextKey, string | null>>): {
  readonly box: TicketTextKey;
  readonly text: string;
}[] {
  return TICKET_TEXTS.flatMap((box) => {
    const said = content[box];
    return said === undefined || said === null || said.trim() === '' ? [] : [{ box, text: said }];
  });
}

/** The line of her grid that prices it. */
export function ticketFormat(content: Pick<TicketContent, 'kind' | 'tone'>): CustomFormat {
  if (content.kind !== 'cam') return content.kind;
  return content.tone === 'talk'
    ? 'video_call_talk'
    : content.tone === 'dressed'
      ? 'video_call_dressed'
      : 'video_call_sexual';
}

/* ---- Her limits, read again box by box ---- */

/** A word of a box that one of her limits holds too. */
export const TicketHitSchema = z.strictObject({
  box: TicketTextKeySchema,
  word: z.string().min(1).max(60),
  limit: z.string().min(1).max(TICKET_TEXT_MAX),
});
export type TicketHit = z.infer<typeof TicketHitSchema>;

/** Words a limit is written with and that forbid nothing alone, in the shape `subjectWords` gives a word. */
const LOOSE_WORDS = new Set(
  subjectWords(
    'jamais aucun aucune hors sans avec montrer montre voir dire faire mettre avoir tout toute rien personne autre chose photo video cam reveal plateforme contenu trop',
  ),
);

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/**
 * Every word of a ticket that touches her limits, all of them and not the first alone: one judged harmless in a box
 * never hides the next. Pure, the same on his screen and on the server.
 */
export function limitHits(
  texts: readonly { readonly box: TicketTextKey; readonly text: string }[],
  limits: readonly string[],
): TicketHit[] {
  const closed = limits.map((limit) => ({
    limit,
    words: subjectWords(limit).filter((word) => word.length > 2 && !LOOSE_WORDS.has(word)),
  }));
  const hits: TicketHit[] = [];
  for (const { box, text: written } of texts)
    for (const [word] of written.matchAll(/[\p{L}\p{N}]+/gu)) {
      const read = subjectWords(word)[0];
      if (read === undefined) continue;
      const found = closed.find(({ words }) => words.some((one) => sameWord(one, read)));
      if (found === undefined || hits.some((hit) => hit.box === box && same(hit.word, word))) continue;
      hits.push({ box, word: word.slice(0, 60), limit: found.limit.slice(0, TICKET_TEXT_MAX) });
    }
  return hits;
}

/** « Ce n'est pas de ça qu'il parle »: said of one word in one box, never of the others. */
export const TicketClearedSchema = z.strictObject({
  box: TicketTextKeySchema,
  word: z.string().min(1).max(60),
});
export type TicketCleared = z.infer<typeof TicketClearedSchema>;

export const isCleared = (hit: TicketHit, cleared: readonly TicketCleared[]): boolean =>
  cleared.some((one) => one.box === hit.box && same(one.word, hit.word));

/* ---- What is kept ---- */

/** A cam of tonight, on her clock: an evening goes on past midnight. */
export function isTonight(startsAt: Date, now: Date, timeZone: string): boolean {
  const evening = (at: Date): string => calendarDayAt(new Date(at.getTime() - EVENING_ENDS_MS), timeZone);
  return startsAt > now && evening(startsAt) === evening(now);
}

/** She would read of a cam once its hour has come: nobody asks for it. `readAt` is `null` when her phone rings at once. */
export const isReadTooLate = (startsAt: Date, readAt: Date | null): boolean =>
  readAt !== null && readAt >= startsAt;

/** One thing she misses before she answers, asked once to whoever has the fan. */
export const TicketInfoSchema = z.strictObject({
  question: ticketText(TICKET_INFO_MAX),
  answer: ticketText(TICKET_TEXT_MAX).nullable(),
});

/** A ticket as the order keeps it. */
export const CustomTicketSchema = z.strictObject({
  content: TicketContentSchema,
  said: z.array(z.string()).max(TICKET_SAID_MAX),
  /** Words found in her limits that he says are not about them: she reads them before her yes. */
  hits: z.array(TicketHitSchema),
  /** A cam of tonight he wants to pay now. */
  urgent: z.boolean(),
  /** What her grid says of it; `null` off her grid. */
  quoteMinor: z.number().int().min(0).nullable(),
  infos: z.array(TicketInfoSchema).max(TICKET_INFOS_MAX),
  /** The other hour she said yes to; `null` while his own stands. */
  herStartsAt: z.iso.datetime().nullable(),
});
export type CustomTicket = z.infer<typeof CustomTicketSchema>;

/** The hour a cam is set for: hers when she moved it. */
export const ticketStart = (ticket: Pick<CustomTicket, 'content' | 'herStartsAt'>): string | null =>
  ticket.content.kind === 'cam' ? (ticket.herStartsAt ?? ticket.content.startsAt) : null;

/** She waits for an answer before she says yes or no. */
export const infoWanted = (ticket: Pick<CustomTicket, 'infos'>): string | null =>
  ticket.infos.find((info) => info.answer === null)?.question ?? null;
