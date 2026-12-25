import { CustomOrderIdSchema, type TeamTicket } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  boxHint,
  contentOf,
  hitWords,
  minutesIn,
  missingOf,
  openHits,
  payWords,
  reusable,
  slotSaid,
  slotWords,
  stageWords,
  standOf,
  takenUp,
  ticketTitle,
  type TicketValues,
} from './model';

/* Invented words, hours and prices (ADR 0010). */
const ZONE = 'Europe/Paris';
const NOW = new Date('2030-03-04T15:00:00.000Z');
const CAM: TicketValues = {
  minutes: 60,
  startsAt: '2030-03-04T20:30:00.000Z',
  tone: 'talk',
  story: 'Tu lui racontes ta journée',
  outfit: null,
  main: 'Un clin d’œil',
};
const content = contentOf('cam', CAM);
if (content === null) throw new Error('the ticket is whole');
const ticket = {
  content,
  said: [],
  hits: [],
  urgent: false,
  quoteMinor: null,
  infos: [],
  herStartsAt: null,
};
const one = (over: Partial<TeamTicket>): TeamTicket => ({
  id: CustomOrderIdSchema.parse('30000000-0000-4000-8000-000000000001'),
  state: 'awaiting_creator',
  ticket,
  priceMinor: null,
  depositMinor: null,
  askedBy: 'Chatteur Un',
  mine: true,
  askedAt: NOW.toISOString(),
  readAt: '2030-03-04T18:00:00.000Z',
  decidedAt: null,
  cam: null,
  payBy: null,
  deliverBy: null,
  needsHour: false,
  ...over,
});

/** The hours carry spaces that never break. */
const plain = (words: string): string => words.replace(/[\u00a0\u202f]/gu, ' ');

describe('a ticket being filled', () => {
  it('wants every box, « peu importe » being an answer', () => {
    expect(missingOf('cam', {})).toHaveLength(6);
    expect(missingOf('cam', { ...CAM, story: '  ' })).toEqual(['story']);
    expect(missingOf('cam', CAM)).toEqual([]);
    expect(contentOf('cam', { ...CAM, main: '' })).toBeNull();
  });

  it('keeps what belongs to another kind out of what is sent', () => {
    expect(contentOf('cam', { ...CAM, place: 'Sur le canapé', count: 3 })).toEqual({ kind: 'cam', ...CAM });
  });

  it('reads a length a fan wrote, and nothing else', () => {
    expect(minutesIn('1 h ce serait parfait')).toBe(60);
    expect(minutesIn('plutôt 1h30')).toBe(90);
    expect(minutesIn('2 heures ?')).toBe(120);
    expect(minutesIn('une petite de 20 min')).toBe(20);
    expect(minutesIn('j’ai 3 hamsters')).toBeNull();
  });

  it('takes his words up after what is written, once', () => {
    const lines = [
      'Avec ta guitare pas loin de toi',
      '1 h ce serait parfait',
      'Tu en penses quoi, dis-moi ?',
    ];
    expect(reusable(lines)).toBe('Avec ta guitare pas loin de toi');
    expect(takenUp('Tu lui parles', 'Avec ta guitare')).toBe('Tu lui parles. Avec ta guitare');
    expect(takenUp('Avec ta guitare.', 'Avec ta guitare')).toBe('Avec ta guitare.');
  });

  it('finds her limits box by box, an exception being for that word there alone', () => {
    const values = { ...CAM, story: 'Une rencontre', main: 'Parler de la rencontre' };
    const limits = ['Rencontre'];
    expect(openHits('cam', { values, cleared: [] }, limits).map((hit) => hit.box)).toEqual(['story', 'main']);
    const left = openHits('cam', { values, cleared: [{ box: 'main', word: 'rencontre' }] }, limits);
    expect(left.map((hit) => hit.box)).toEqual(['story']);
    // What was written for another kind does not hold this one back.
    expect(openHits('photo', { values, cleared: [] }, limits)).toEqual([]);
  });

  it('names the limit only when it says more than the word', () => {
    expect(hitWords({ box: 'main', word: 'rencontre', limit: 'Rencontre' })).toBe(
      '« rencontre » est dans ses limites',
    );
    expect(hitWords({ box: 'main', word: 'appel', limit: 'Appel hors plateforme' })).toBe(
      '« appel » touche à ses limites : appel hors plateforme',
    );
  });

  it('asks to write to her, whoever she is', () => {
    expect(boxHint('outfit', 'photo', 'Demo')).toContain('Écris-le pour Demo');
  });
});

describe('a ticket once sent', () => {
  it('says the hour on her clock, an evening going on past midnight', () => {
    expect(plain(slotWords('2030-03-04T20:30:00.000Z', ZONE, NOW))).toBe('Ce soir, 21 h 30');
    expect(plain(slotSaid('2030-03-05T00:00:00.000Z', ZONE, NOW))).toBe('cette nuit à 1 h');
    expect(plain(slotSaid('2030-03-05T20:00:00.000Z', ZONE, NOW))).toBe('demain à 21 h');
  });

  it('names what is asked, her own hour once she moved it', () => {
    expect(plain(ticketTitle(ticket, ZONE, NOW))).toBe('Une cam de 1 h, ce soir à 21 h 30');
    expect(plain(ticketTitle({ ...ticket, herStartsAt: '2030-03-05T20:00:00.000Z' }, ZONE, NOW))).toBe(
      'Une cam de 1 h, demain à 21 h',
    );
  });

  it('says where it stands in one line', () => {
    const words = (over: Partial<TeamTicket>): string =>
      plain(stageWords(one(over), 'Demo', ZONE, NOW, ZONE));
    expect(words({})).toBe('Demo la reçoit à 19 h');
    expect(words({ readAt: null })).toBe('Son téléphone a sonné');
    expect(words({ ticket: { ...ticket, infos: [{ question: 'Quel morceau ?', answer: null }] } })).toBe(
      'Demo demande une précision',
    );
    expect(words({ state: 'creator_yes', priceMinor: 5000 })).toBe('Demo dit oui, 50 €');
    expect(
      words({ state: 'creator_yes', ticket: { ...ticket, herStartsAt: '2030-03-05T20:00:00.000Z' } }),
    ).toBe('Demo propose demain à 21 h');
    expect(words({ state: 'creator_no' })).toBe('Demo dit non');
  });

  it('says on his day whose turn it is, and until when', () => {
    const stand = (over: Partial<TeamTicket>): string => {
      const { look, lead, rest } = standOf(one(over), 'Demo', ZONE, NOW, ZONE);
      return plain(`${look}: ${lead}${rest === null ? '' : `, ${rest}`}`);
    };
    const tonight = { startsAt: '2030-03-04T20:30:00.000Z', endsAt: '2030-03-04T21:30:00.000Z' };
    expect(stand({})).toBe('soft: Demo la reçoit à 19 h');
    expect(stand({ state: 'creator_yes', payBy: '2030-03-04T19:30:00.000Z' })).toBe(
      'full: Fais-le payer, avant 20 h 30',
    );
    expect(stand({ state: 'creator_yes', payBy: '2030-03-05T19:00:00.000Z' })).toBe(
      'full: Fais-le payer, avant demain 20 h',
    );
    expect(stand({ state: 'deposit_paid', needsHour: true })).toBe(
      'full: Trouve une autre heure avec lui, il a déjà payé',
    );
    expect(stand({ state: 'deposit_paid', cam: tonight })).toBe('soft: Payé, ce soir à 21 h 30');
    expect(stand({ state: 'deposit_paid', deliverBy: '2030-03-07T17:00:00.000Z' })).toBe(
      'soft: Payé, à déposer avant jeudi 7 mars à 18 h',
    );
    expect(stand({ state: 'expired' })).toBe('off: Fermée, il n’a pas payé');
    expect(stand({ state: 'creator_no' })).toBe('off: Demo dit non, dis-le-lui avec tact');
  });

  it('leaves the gesture to whoever has the fan once his shift is over', () => {
    const stand = (over: Partial<TeamTicket>): string => {
      const { look, lead, rest } = standOf(one(over), 'Demo', ZONE, NOW, ZONE, false);
      return plain(`${look}: ${lead}${rest === null ? '' : `, ${rest}`}`);
    };
    expect(stand({ state: 'creator_yes', priceMinor: 5000 })).toBe('soft: Demo dit oui, 50 €');
    expect(stand({ state: 'deposit_paid', needsHour: true })).toBe(
      'soft: Payé, l’équipe cale l’heure avec lui',
    );
  });

  it('forgets the hour of a paid cam that lost it', () => {
    expect(plain(ticketTitle(ticket, ZONE, NOW, true))).toBe('Une cam de 1 h');
  });

  it('never cuts the line between « à » and the hour', () => {
    expect(slotSaid('2030-03-05T20:00:00.000Z', ZONE, NOW)).toContain('demain à\u00a021');
  });

  it('tells what he pays before anything is made', () => {
    const said = (depositMinor: number | null): string =>
      payWords({ priceMinor: 5000, depositMinor })
        .map((part) => (typeof part === 'string' ? part : part.amount))
        .join('')
        .replace(/\s/gu, ' ');
    expect(said(5000)).toBe('Annonce 50 € et demande-lui de payer d’avance.');
    expect(said(2500)).toBe('Annonce 50 € et demande 25 € d’acompte.');
    expect(said(null)).toBe('Annonce 50 €, payés à la livraison.');
  });
});
