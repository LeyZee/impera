import { CreatorIdSchema, NotificationRequestSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  camReminderDue,
  creatorNoticeRequest,
  ringsAtOnce,
  type CreatorNoticeSubject,
} from '../creator-notices';
import { discreetly } from '../discretion';

const ZONE = 'Europe/Paris';
/** Thursday 3 December 2026, 15:00 in Paris. Every hour, delay and amount here is invented. */
const NOW = new Date('2026-12-03T14:00:00Z');
const at = (value: string) => new Date(value);

const REQUEST: CreatorNoticeSubject = { kind: 'content_request', requestId: 'r-1', dueOn: '2026-12-03' };
const ORDER: CreatorNoticeSubject = { kind: 'fan_order', orderId: 'o-1', answerBy: null, tonight: false };
const INFO: CreatorNoticeSubject = { kind: 'fan_order_info', orderId: 'o-1', answers: 2, tonight: false };
const PAID: CreatorNoticeSubject = {
  kind: 'order_paid',
  orderId: 'o-3',
  share: { minor: 1_900, whole: true },
  sendBy: '2026-12-08',
  live: null,
};
const HOUR: CreatorNoticeSubject = { kind: 'cam_hour', orderId: 'o-2', startsAt: '2026-12-03T21:00:00.000Z' };
const CANCELLED: CreatorNoticeSubject = { ...HOUR, kind: 'cam_cancelled' };
const CAM: CreatorNoticeSubject = {
  kind: 'cam_reminder',
  orderId: 'o-2',
  startsAt: '2026-12-03T14:31:00.000Z',
  paidAt: at('2026-12-01T10:00:00Z'),
  minutes: 30,
};
const ALL = [REQUEST, ORDER, INFO, PAID, HOUR, CANCELLED, CAM];

const rung = (subject: CreatorNoticeSubject, now = NOW) => creatorNoticeRequest(subject, now, ZONE);
const said = (subject: CreatorNoticeSubject, now = NOW) => {
  const { title, body } = rung(subject, now).message;
  return [title, body];
};

describe('« Tout de suite » (maquette validée par Charles le 24/12/2026)', () => {
  const notice = (subject: CreatorNoticeSubject) => ({
    creatorId: CreatorIdSchema.parse('01900000-0000-7000-8000-000000000001'),
    subject,
    since: NOW,
    timeZone: ZONE,
  });
  const tonight = at('2026-12-03T17:00:00Z');

  it('rings a content at once only when her next moment is its last day', () => {
    const asked = (dueOn: string) => notice({ kind: 'content_request', requestId: 'r-1', dueOn });
    expect(ringsAtOnce(asked('2026-12-03'), tonight)).toBe(true);
    expect(ringsAtOnce(asked('2026-12-04'), tonight)).toBe(false);
    // Her moment of the day is over: the next one is the day it is wanted.
    expect(ringsAtOnce(asked('2026-12-04'), at('2026-12-04T17:00:00Z'))).toBe(true);
    expect(ringsAtOnce(asked('2026-12-04'), null)).toBe(false);
  });

  it('leaves an order to her moment, unless he waits for this evening, her time is short or she chose none', () => {
    const order = (answerBy: Date | null, forTonight = false) =>
      notice({ kind: 'fan_order', orderId: 'o-1', answerBy, tonight: forTonight });
    expect(ringsAtOnce(order(null), tonight)).toBe(false);
    expect(ringsAtOnce(order(at('2026-12-04T10:00:00Z')), tonight)).toBe(false);
    expect(ringsAtOnce(order(at('2026-12-03T16:00:00Z')), tonight)).toBe(true);
    expect(ringsAtOnce(order(null, true), tonight)).toBe(true);
    expect(ringsAtOnce(order(null), null)).toBe(true);
  });

  it('says what to do and by when, where she does it', () => {
    expect(said(REQUEST)).toEqual(['Un contenu pour ce soir', 'À déposer dans Impera.']);
    expect(said({ ...REQUEST, dueOn: '2026-12-04' })[0]).toBe('Un contenu pour demain');
    expect(said(ORDER)).toEqual(['Une réponse t’attend', 'À donner dans Impera.']);
    expect(said({ ...ORDER, tonight: true })[1]).toBe('Pour ce soir. À donner dans Impera.');
    expect(rung(REQUEST).message.url).toBe('/contenu');
    expect(rung(ORDER).message.url).toBe('/agenda/commandes');
  });

  it('says what a paid order brings her and by when, only what is known', () => {
    expect(said(PAID)).toEqual(['C’est payé, à toi de jouer', '19\u00a0€ pour toi. À envoyer avant mardi.']);
    expect(said({ ...PAID, share: { minor: 1_900, whole: false }, sendBy: '2026-12-14' })[1]).toBe(
      '19\u00a0€ pour toi en tout. À envoyer avant lundi 14 décembre.',
    );
    expect(said({ ...PAID, share: null, sendBy: null })[1]).toBe('À voir dans Impera');
    expect(said({ ...PAID, share: null, sendBy: null, live: { startsAt: null } })[1]).toBe(
      'Ton équipe cale l’heure.',
    );
  });

  it('says an appointment cancelled, by its evening or its day', () => {
    expect(said(CANCELLED)).toEqual(['Ton rendez-vous de ce soir est annulé', 'Plus rien à préparer.']);
    expect(said({ ...CANCELLED, startsAt: '2026-12-05T20:00:00.000Z' })).toEqual([
      'Un rendez-vous est annulé',
      'Celui de samedi. Plus rien à préparer.',
    ]);
  });

  it('says how long she has before an appointment', () => {
    expect(said(CAM)).toEqual([
      'Ton rendez-vous commence bientôt',
      'Dans 30 minutes, le temps de te préparer.',
    ]);
    expect(said({ ...CAM, startsAt: '2026-12-03T15:30:00.000Z' })[1]).toContain('Dans 1 h 30,');
    expect(said({ ...CAM, startsAt: '2026-12-03T16:00:00.000Z' })[1]).toContain('Dans 2 h,');
  });

  it('passes the quiet hours only for this evening, and a pause only for her own appointments', () => {
    const later = '2026-12-05T20:00:00.000Z';
    const reasons = (subjects: CreatorNoticeSubject[]) => subjects.map((subject) => rung(subject).reason);
    expect(reasons([REQUEST, ORDER, INFO, PAID])).toEqual(Array(4).fill('creator_now'));
    expect(
      reasons([
        { ...ORDER, tonight: true },
        { ...INFO, tonight: true },
        { ...PAID, live: { startsAt: at('2026-12-03T21:00:00Z') } },
      ]),
    ).toEqual(Array(3).fill('creator_tonight'));
    expect(reasons([HOUR, CANCELLED])).toEqual(['own_cam_change', 'own_cam_change']);
    expect(
      reasons([
        { ...HOUR, startsAt: later },
        { ...CANCELLED, startsAt: later },
      ]),
    ).toEqual(['creator_now', 'creator_now']);
    expect(reasons([CAM])).toEqual(['own_cam_start']);
  });

  it('never names the trade on a locked screen, nor an amount on a discreet one (Sécurité)', () => {
    for (const subject of ALL) {
      const request = rung(subject);
      expect(`${request.message.title} ${request.message.body ?? ''}`).not.toMatch(/fan|commande|cam\b/iu);
      const { title, body } = discreetly(request, request.message);
      expect(`${title} ${body ?? ''}`).not.toMatch(/€|pay/u);
    }
  });

  it('keys each one once, on the switch she may turn off, in a request the module accepts', () => {
    expect(ALL.map((subject) => rung(subject).objectKey)).toEqual([
      'content_request:r-1',
      'fan_order:o-1',
      'fan_order_info:o-1:2',
      'order_paid:o-3',
      'cam_hour:o-2:2026-12-03T21:00:00.000Z',
      'cam_cancelled:o-2:2026-12-03T21:00:00.000Z',
      'cam_reminder:o-2:2026-12-03T14:31:00.000Z',
    ]);
    for (const subject of ALL)
      expect(NotificationRequestSchema.parse({ userId: 'u-1', ...rung(subject) }).kind).toBe(
        'agency_request',
      );
  });
});

describe('her reminder before a paid cam (Charles, 18/12/2026)', () => {
  it('is due in the window, never before it is paid, never without minutes', () => {
    const from = at('2026-12-03T20:00:00Z');
    const to = at('2026-12-03T20:30:00Z');
    const cam = { startsAt: at('2026-12-03T20:47:00Z'), paidAt: at('2026-12-03T10:00:00Z'), minutes: 23 };
    const due = (change: object) => camReminderDue({ ...cam, ...change }, from, to);
    expect(due({})).toBe(true);
    expect(due({ minutes: null })).toBe(false);
    expect(due({ minutes: 5 })).toBe(false);
    expect(due({ minutes: 60 })).toBe(false);
    expect(due({ paidAt: to })).toBe(false);
    expect(due({ startsAt: to, minutes: 1 })).toBe(false);
  });
});
