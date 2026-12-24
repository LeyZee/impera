import { describe, expect, it } from 'vitest';

import {
  infoWanted,
  isCleared,
  isReadTooLate,
  isTonight,
  limitHits,
  TicketContentSchema,
  ticketStart,
} from './custom-tickets';
import { mayNotMatter, TICKET_KINDS, TICKET_ORDER } from './ticket-boxes';

/* Invented words, hours and people only (ADR 0010). */
const CAM = {
  kind: 'cam',
  minutes: 120,
  startsAt: '2030-01-10T20:00:00.000Z',
  tone: 'talk',
  story: 'Il veut lui montrer ses plantes',
  outfit: null,
  main: null,
};

describe('a ticket « Pour lui seul » (ADR 0208)', () => {
  it('goes to her whole or not at all', () => {
    expect(TicketContentSchema.safeParse(CAM).success).toBe(true);
    for (const box of ['minutes', 'startsAt', 'tone', 'story', 'outfit', 'main'] as const)
      expect(TicketContentSchema.safeParse({ ...CAM, [box]: undefined }).success, box).toBe(false);
    expect(TicketContentSchema.safeParse({ ...CAM, story: '   ' }).success).toBe(false);
    // What happens is never « Peu importe ».
    expect(TicketContentSchema.safeParse({ ...CAM, story: null }).success).toBe(false);
    expect(mayNotMatter('story')).toBe(false);
    expect(mayNotMatter('minutes')).toBe(false);
    expect(mayNotMatter('outfit')).toBe(true);
  });

  it('asks of each kind the very boxes its content holds', () => {
    const sample = {
      cam: CAM,
      video: {
        kind: 'video',
        minutes: 3,
        tone: 'soft',
        story: 'x',
        outfit: null,
        words: null,
        place: null,
        when: 'week',
      },
      photo: {
        kind: 'photo',
        count: 2,
        tone: 'soft',
        pose: null,
        outfit: null,
        place: null,
        when: 'no_rush',
      },
    };
    for (const kind of TICKET_KINDS) {
      const read = TicketContentSchema.parse(sample[kind]);
      const boxes = Object.keys(read)
        .filter((key) => key !== 'kind')
        .map((key) => (key === 'startsAt' ? 'slot' : key));
      expect(boxes.sort()).toEqual([...TICKET_ORDER[kind]].sort());
    }
  });
});

describe('her limits, read in every box', () => {
  const limits = ['Jamais de rencontre', 'Fumer', 'Hors de la plateforme'];

  it('finds every word that touches one, in every box', () => {
    const hits = limitHits(
      [
        { box: 'story', text: 'Une rencontre, puis elle va fumer' },
        { box: 'words', text: 'Dis-lui « vivement nos rencontres »' },
      ],
      limits,
    );
    expect(hits).toEqual([
      { box: 'story', word: 'rencontre', limit: 'Jamais de rencontre' },
      { box: 'story', word: 'fumer', limit: 'Fumer' },
      { box: 'words', word: 'rencontres', limit: 'Jamais de rencontre' },
    ]);
  });

  it('is not stopped by the small words a limit is written with', () => {
    expect(limitHits([{ box: 'story', text: 'Jamais trop vite, hors du lit' }], limits)).toEqual([]);
  });

  it('clears one word of one box, never the same word elsewhere', () => {
    const cleared = [{ box: 'story', word: 'Rencontre' }] as const;
    expect(isCleared({ box: 'story', word: 'rencontre', limit: 'x' }, cleared)).toBe(true);
    expect(isCleared({ box: 'words', word: 'rencontre', limit: 'x' }, cleared)).toBe(false);
  });
});

describe('a cam of tonight', () => {
  const at = (iso: string) => new Date(iso);
  // 21:00 in Paris, in winter.
  const now = at('2030-01-10T20:00:00Z');

  it('goes on past midnight, and stops before the next morning', () => {
    expect(isTonight(at('2030-01-10T22:00:00Z'), now, 'Europe/Paris')).toBe(true);
    expect(isTonight(at('2030-01-11T00:30:00Z'), now, 'Europe/Paris')).toBe(true);
    expect(isTonight(at('2030-01-11T09:00:00Z'), now, 'Europe/Paris')).toBe(false);
    expect(isTonight(at('2030-01-10T19:00:00Z'), now, 'Europe/Paris')).toBe(false);
  });

  it('reads a cam too late once its hour has come, never when her phone rings at once', () => {
    const start = at('2030-01-10T21:00:00Z');
    expect(isReadTooLate(start, at('2030-01-10T20:59:00Z'))).toBe(false);
    expect(isReadTooLate(start, start)).toBe(true);
    expect(isReadTooLate(start, null)).toBe(false);
  });
});

describe('what stands of a ticket', () => {
  it('holds her hour once she moved his, and what she still misses', () => {
    const content = TicketContentSchema.parse(CAM);
    expect(ticketStart({ content, herStartsAt: null })).toBe(CAM.startsAt);
    expect(ticketStart({ content, herStartsAt: '2030-01-11T20:00:00.000Z' })).toBe(
      '2030-01-11T20:00:00.000Z',
    );
    expect(infoWanted({ infos: [{ question: 'Quel prénom ?', answer: 'Aucun' }] })).toBeNull();
    expect(infoWanted({ infos: [{ question: 'Quel prénom ?', answer: null }] })).toBe('Quel prénom ?');
  });
});
