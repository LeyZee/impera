import { describe, expect, it } from 'vitest';

import { creatorMomentWords, type WaitingOnHer } from '../creator-moment';

const TODAY = '2026-12-03';
const NOTHING: WaitingOnHer = {
  redo: { photos: 0, videos: 0, contents: 0, ofOrders: false },
  requests: 0,
  orders: 0,
  propositions: 0,
  week: null,
  questions: 0,
  answers: 0,
};
const words = (waiting: Partial<WaitingOnHer>) => creatorMomentWords({ ...NOTHING, ...waiting }, TODAY);

describe('« Ton moment » (maquette validée par Charles le 24/12/2026)', () => {
  it('says nothing when nothing waits', () => {
    expect(words({})).toBeNull();
  });

  it('says all that waits in one sentence, and opens her day', () => {
    expect(words({ redo: { ...NOTHING.redo, photos: 1 }, questions: 2 })).toEqual({
      message: {
        title: 'Quand tu as un moment',
        body: 'Une photo à reprendre et deux questions.',
        url: '/aujourdhui',
      },
      discreet: { title: 'Quand tu as un moment', body: 'Trois choses t’attendent.' },
    });
  });

  it('counts the last sorts together past three: a locked screen cuts a longer sentence', () => {
    expect(words({ requests: 1, orders: 2, propositions: 1, questions: 3 })?.message.body).toBe(
      'Un contenu demandé, deux réponses à donner et quatre autres choses.',
    );
    expect(words({ requests: 1, orders: 2, questions: 12 })?.message.body).toBe(
      'Un contenu demandé, deux réponses à donner et 12 questions.',
    );
  });

  it('opens the very screen when one sort waits alone', () => {
    const urls = [
      { redo: { ...NOTHING.redo, contents: 2 } },
      { redo: { ...NOTHING.redo, videos: 1, ofOrders: true } },
      { orders: 1 },
      { propositions: 1 },
      { questions: 1 },
    ].map((waiting) => words(waiting)?.message.url);
    expect(urls).toEqual(['/contenu', '/agenda/commandes', '/agenda/commandes', '/agenda', '/aujourdhui']);
  });

  it('says her week, or the agency’s answer, by its own name when it is alone', () => {
    expect(words({ week: '2026-12-07' })?.message).toEqual({
      title: 'Ta semaine est prête',
      body: 'À relire quand tu veux, avant lundi.',
      url: '/agenda?vue=semaine',
    });
    expect(words({ week: '2026-11-30' })?.message.body).toBe('À relire quand tu veux.');
    expect(words({ answers: 2 })?.message.title).toBe('L’agence t’a répondu');
    expect(words({ week: '2026-12-07', answers: 1 })?.message.body).toBe(
      'Ta semaine à relire et une réponse de l’agence.',
    );
    expect(words({ answers: 1 })?.discreet?.body).toBe('Une chose t’attend.');
  });
});
