import type { NotificationRequest } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { notifyCreatorSale } from '../../application/creator-sale';
import { creatorSaleWords, type SalesDay } from '../creator-sale';
import { discreetly } from '../discretion';
import type { CreatorSale } from '../ports';

const AT = new Date('2026-11-03T12:00:00Z');
const day = (sales: number, creatorMinor: number): SalesDay => ({ day: '2026-11-03', sales, creatorMinor });
const plain = (text: string | undefined): string | undefined => text?.replace(/\s/gu, ' ');

describe('creatorSaleWords (Charles, 24/12/2026)', () => {
  const words = (creatorMinor: number, today: SalesDay, big = false) =>
    creatorSaleWords({ creatorMinor, currency: 'EUR', big }, today);

  it('says the first of the day, her part alone, on the banner of the day', () => {
    const { message } = words(400, day(1, 400));
    expect(plain(message.body)).toBe('4 € pour toi');
    expect(message).toMatchObject({
      title: 'Première vente du jour',
      url: '/ventes',
      tag: 'sales:2026-11-03',
    });
  });

  it('is a new sale, with the total, when the night already sold', () => {
    const { message } = words(400, day(3, 1_600));
    expect(message.title).toBe('Une nouvelle vente');
    expect(plain(message.body)).toBe('4 € pour toi, 16 € aujourd’hui');
  });

  it('counts the day in the silent banner', () => {
    const { grouped } = words(420, day(3, 900));
    expect(grouped.title).toBe('3 ventes aujourd’hui');
    expect(plain(grouped.body)).toBe('9 € pour toi');
  });

  it('says a big one apart, with the day when there is more to it', () => {
    expect(plain(words(3_800, day(7, 7_600), true).message.title)).toBe('Belle vente, 38 € pour toi');
    expect(plain(words(3_800, day(7, 7_600), true).message.body)).toBe('76 € aujourd’hui, en 7 ventes');
    expect(words(3_800, day(1, 3_800), true).message.body).toBeUndefined();
  });

  it('claims no first sale for one of another day, and never says zero', () => {
    expect(words(400, day(0, 0)).message.title).toBe('Une nouvelle vente');
    expect(words(0, day(1, 0)).message.body).toBeUndefined();
    expect(words(0, day(1, 0), true).message.title).toBe('Première vente du jour');
  });
});

describe('discreetly (avis Sécurité, 24/12)', () => {
  const sale = { title: 'Belle vente, 38 €', body: '76 €', url: '/ventes', tag: 'sales:x' };

  it('drops the amount and the trade, and keeps the page and the banner', () => {
    expect(discreetly({ reason: 'sale' }, sale)).toEqual({
      title: 'Du nouveau pour toi',
      body: 'À voir dans Impera',
      url: '/ventes',
      tag: 'sales:x',
    });
  });

  it('takes the words a notification brings, and never blurs what protects her', () => {
    const own = { title: 'Ton matin est prêt', body: 'À lire dans Impera' };
    expect(discreetly({ reason: 'creator_morning', discreet: own }, sale)).toMatchObject(own);
    expect(discreetly({ reason: 'payout_change' }, sale)).toEqual(sale);
    expect(discreetly({ reason: 'own_cam_start' }, sale).title).toBe('Ton rendez-vous commence bientôt');
  });
});

describe('notifyCreatorSale (CRM-04 lot d2)', () => {
  const sale: CreatorSale = {
    saleId: 'sale-1',
    creatorMinor: 1240,
    currency: 'EUR',
    timeZone: 'Europe/Paris',
    accounts: ['user-a', 'user-b'],
  };

  function run(found: CreatorSale | null) {
    const asked: NotificationRequest[] = [];
    const outcomes = notifyCreatorSale(
      {
        sales: { saleOf: (eventId) => Promise.resolve(eventId === 'event-1' ? found : null) },
        // The second account wants to hear each sale from 10 €.
        choices: {
          get: (userId) =>
            Promise.resolve({
              sales: 'first',
              bigSaleMinor: userId === 'user-b' ? 1_000 : null,
              discreet: false,
              pausedUntil: null,
            }),
        },
        salesDay: () => Promise.resolve(day(1, 1_240)),
        notify: (request) => {
          asked.push(request);
          return Promise.resolve('rang');
        },
      },
      'event-1',
      AT,
    );
    return { asked, outcomes };
  }

  it('tells each of her accounts once, keyed by its line, each with its own amount', async () => {
    const { asked, outcomes } = run(sale);
    expect(await outcomes).toEqual(['rang', 'rang']);
    expect(asked.map((one) => [one.userId, one.reason, one.objectKey, one.timeZone, one.bigSale])).toEqual([
      ['user-a', 'sale', 'sale-1', 'Europe/Paris', false],
      ['user-b', 'sale', 'sale-1', 'Europe/Paris', true],
    ]);
  });

  it('never compares another currency to her amount in euros', async () => {
    const { asked, outcomes } = run({ ...sale, currency: 'USD' });
    await outcomes;
    expect(asked.map((one) => one.bigSale)).toEqual([false, false]);
  });

  it('tells nobody when the event is no sale of hers, or she has no account yet', async () => {
    const gone = run(null);
    expect(await gone.outcomes).toEqual([]);
    expect(gone.asked).toEqual([]);
    const alone = run({ ...sale, accounts: [] });
    expect(await alone.outcomes).toEqual([]);
    expect(alone.asked).toEqual([]);
  });
});
