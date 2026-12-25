import { NotificationRequestSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  camReminderDue,
  creatorNoticeKey,
  creatorNoticeKind,
  creatorNoticeMessage,
  creatorNoticeReason,
  type CreatorNoticeSubject,
} from '../creator-notices';

const REQUEST: CreatorNoticeSubject = {
  kind: 'content_request',
  requestId: 'r-1',
  script: false,
  dueOn: '2026-12-03',
};
const SCRIPT: CreatorNoticeSubject = { ...REQUEST, requestId: 'r-2', script: true };
const PROPOSITION: CreatorNoticeSubject = { kind: 'proposition', suggestionId: 's-1' };
const WEEK: CreatorNoticeSubject = { kind: 'week', week: '2026-11-30' };
const ORDER: CreatorNoticeSubject = { kind: 'fan_order', orderId: 'o-1' };
const INFO: CreatorNoticeSubject = { kind: 'fan_order_info', orderId: 'o-1', answers: 2 };
const CAM: CreatorNoticeSubject = {
  kind: 'cam_reminder',
  orderId: 'o-2',
  startsAt: '2026-12-03T21:00:00.000Z',
};

describe('what the agency asked of her, on her phone (trou 9 du 21/11)', () => {
  it('rings a request, a script and a proposition as an agency request, her week as the week to validate', () => {
    expect([REQUEST, SCRIPT, PROPOSITION, WEEK, ORDER].map(creatorNoticeKind)).toEqual([
      'agency_request',
      'agency_request',
      'agency_request',
      'week_to_validate',
      'agency_request',
    ]);
  });

  it('keys each thing asked once, whatever run sees it', () => {
    expect([REQUEST, SCRIPT, PROPOSITION, WEEK, ORDER].map(creatorNoticeKey)).toEqual([
      'content_request:r-1',
      'content_request:r-2',
      'proposition:s-1',
      'week:2026-11-30',
      'fan_order:o-1',
    ]);
  });

  it('says an order paid and a content to do again, never who nor a word of the agency (audit du 24/12/2026)', () => {
    const paid: CreatorNoticeSubject = { kind: 'order_paid', orderId: 'o-3' };
    const redo: CreatorNoticeSubject = {
      kind: 'drop_redo',
      dropId: 'd-1',
      day: '2026-12-24',
      isOrder: false,
    };
    // What she made for a fan is done again from his order.
    expect(creatorNoticeMessage({ ...redo, isOrder: true }).url).toBe('/agenda/commandes');
    expect([paid, redo].map(creatorNoticeKey)).toEqual(['order_paid:o-3', 'drop_redo:d-1:2026-12-24']);
    expect([paid, redo].map((subject) => creatorNoticeMessage(subject).url)).toEqual([
      '/agenda/commandes',
      '/contenu',
    ]);
  });

  it('says what to do and by when, on the screen where she does it', () => {
    expect(creatorNoticeMessage(REQUEST)).toEqual({
      title: 'Nouvelle demande de l’agence',
      body: 'À déposer pour jeudi 3 décembre.',
      url: '/contenu',
    });
    expect(creatorNoticeMessage(SCRIPT)).toEqual({
      title: 'Un script t’est demandé',
      body: 'À tourner et déposer pour jeudi 3 décembre.',
      url: '/contenu',
    });
    expect(creatorNoticeMessage(PROPOSITION).url).toBe('/agenda');
    expect(creatorNoticeMessage(WEEK)).toEqual({
      title: 'Ta semaine est prête',
      body: 'La semaine du lundi 30 novembre t’attend : ouvre-la pour l’accepter.',
      url: '/agenda?vue=semaine',
    });
  });

  it('tells a fan’s order on her lock screen without his name, what he asks or an amount (audit du 06/12, point 1)', () => {
    expect(creatorNoticeMessage(ORDER)).toEqual({
      title: 'Une commande d’un fan t’attend',
      body: 'Ouvre tes commandes pour l’accepter ou la refuser.',
      url: '/agenda/commandes',
    });
  });

  it('tells her a detail she missed is there, apart from the order that already rang, as generic (ADR 0211)', () => {
    expect(creatorNoticeKey(INFO)).toBe('fan_order_info:o-1:2');
    expect(creatorNoticeMessage(INFO)).toEqual({
      title: 'Il te manquait une info, elle est là',
      body: 'Ouvre tes commandes pour l’accepter ou la refuser.',
      url: '/agenda/commandes',
    });
  });

  it('tells her another hour is agreed, once an hour, generic, and at night only for tonight (ADR 0211 § 7)', () => {
    const hour = (tonight: boolean): CreatorNoticeSubject => ({
      kind: 'cam_hour',
      orderId: 'o-2',
      startsAt: '2026-12-03T21:00:00.000Z',
      tonight,
    });
    expect(creatorNoticeKey(hour(false))).toBe('cam_hour:o-2:2026-12-03T21:00:00.000Z');
    expect([hour(true), hour(false)].map(creatorNoticeReason)).toEqual(['own_cam_start', 'decision']);
    expect(creatorNoticeMessage(hour(true))).toEqual({
      title: 'Une heure a changé dans ta semaine',
      body: 'Ouvre-la pour voir la nouvelle.',
      url: '/agenda/commandes',
    });
  });

  it('reminds her of her paid cam once per slot, generic on the lock screen, through the night (18/12/2026)', () => {
    expect(creatorNoticeKey(CAM)).toBe('cam_reminder:o-2:2026-12-03T21:00:00.000Z');
    expect(creatorNoticeKind(CAM)).toBe('agency_request');
    expect(creatorNoticeMessage(CAM)).toEqual({
      title: 'Ta cam commence bientôt',
      body: 'Ouvre ta semaine pour la voir.',
      url: '/agenda/commandes',
    });
    expect([CAM, ORDER, WEEK].map(creatorNoticeReason)).toEqual(['own_cam_start', 'decision', 'decision']);
  });

  it('finds the reminder due in the window, never before it is paid, never without minutes typed', () => {
    // Invented minutes, never the agency's.
    const at = (value: string) => new Date(value);
    const from = at('2026-12-03T20:00:00Z');
    const to = at('2026-12-03T20:30:00Z');
    const cam = { startsAt: at('2026-12-03T20:47:00Z'), paidAt: at('2026-12-03T10:00:00Z'), minutes: 23 };
    expect(camReminderDue(cam, from, to)).toBe(true);
    expect(camReminderDue({ ...cam, minutes: null }, from, to)).toBe(false);
    expect(camReminderDue({ ...cam, minutes: 5 }, from, to)).toBe(false);
    expect(camReminderDue({ ...cam, minutes: 60 }, from, to)).toBe(false);
    expect(camReminderDue({ ...cam, paidAt: at('2026-12-03T20:30:00Z') }, from, to)).toBe(false);
    expect(camReminderDue({ ...cam, startsAt: at('2026-12-03T20:30:00Z'), minutes: 1 }, from, to)).toBe(
      false,
    );
  });

  it('builds requests the notifications module accepts', () => {
    for (const subject of [REQUEST, SCRIPT, PROPOSITION, WEEK, ORDER, INFO, CAM])
      expect(() =>
        NotificationRequestSchema.parse({
          userId: 'u-1',
          reason: creatorNoticeReason(subject),
          objectKey: creatorNoticeKey(subject),
          timeZone: 'Europe/Paris',
          message: creatorNoticeMessage(subject),
          kind: creatorNoticeKind(subject),
        }),
      ).not.toThrow();
  });
});
