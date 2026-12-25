import type { NotificationKind, PushMessage } from '@impera/contracts';

/**
 * What the agency asked of a creator, told on her phone (trou 9 du 21/11, ADR 0150 § 16 ter), pure. These ring:
 * a request for content (the agency's, the stock's or a trend idea's), a script the cadence asks, a proposition of the
 * agency for her agenda, her week validated by the owner, ready for her to accept, and a fan's order or cam waiting for
 * her answer (audit des workflows du 06/12, point 1); since the audit of 24/12, a drop to do again and an order just
 * paid too. Each one is told once per
 * account (its object key), on the sort she may turn off. The lock screen says what to do and by when, never what the
 * request says: its words stay in the app.
 */
export type CreatorNoticeSubject =
  | {
      readonly kind: 'content_request';
      readonly requestId: string;
      readonly script: boolean;
      /** Her calendar day to deposit it by (`YYYY-MM-DD`). */
      readonly dueOn: string;
    }
  | { readonly kind: 'proposition'; readonly suggestionId: string }
  /** A fan's order or cam ready for her answer (audit des workflows du 06/12, point 1): she answers in her app. */
  | { readonly kind: 'fan_order'; readonly orderId: string }
  /** What she missed of that order is answered (ADR 0211), the first time, the second…: she may say yes or no. */
  | { readonly kind: 'fan_order_info'; readonly orderId: string; readonly answers: number }
  /** He paid what she said yes to (audit du 24/12/2026): it is hers to do now. */
  | { readonly kind: 'order_paid'; readonly orderId: string }
  /** « À refaire » on her drop, whole or some of its files: once per drop and day, however many files. */
  | {
      readonly kind: 'drop_redo';
      readonly dropId: string;
      readonly day: string;
      /** What a fan ordered: the agency's sentence is on his order, not in Contenu. */
      readonly isOrder: boolean;
    }
  /**
   * Another hour agreed with him for a cam he has paid (ADR 0211 § 7): once per hour. Its start (ISO) is only in the
   * key. `tonight`: it cannot wait for the morning.
   */
  | {
      readonly kind: 'cam_hour';
      readonly orderId: string;
      readonly startsAt: string;
      readonly tonight: boolean;
    }
  /**
   * Her paid cam about to start (« Rappel avant la cam », Charles 18/12/2026): once per slot, so a cam moved rings again
   * for its new slot. Its start (ISO) is only in the key, never on the lock screen.
   */
  | { readonly kind: 'cam_reminder'; readonly orderId: string; readonly startsAt: string }
  | {
      readonly kind: 'week';
      /** Her Monday (`YYYY-MM-DD`). */
      readonly week: string;
    };

export interface CreatorNotice {
  readonly subject: CreatorNoticeSubject;
  /** Her creator's zone: her quiet hours and her day. */
  readonly timeZone: string;
  /** Her own accounts (role `creator`, linked to her creator alone); none yet is fine. */
  readonly accounts: readonly string[];
}

/** Her Contenu screen (requests and drops), her agenda, her agenda on the week view. */
const CONTENT_SCREEN = '/contenu';
const AGENDA_SCREEN = '/agenda';
const WEEK_SCREEN = '/agenda?vue=semaine';
/** Semaine › Commandes de fans, where she answers (maquette « Commandes de fans », 06/12/2026). */
const ORDERS_SCREEN = '/agenda/commandes';

/** A calendar day as she reads it: « jeudi 3 décembre ». The day is hers already, so it is formatted as is. */
const DAY = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
const dayText = (day: string): string => DAY.format(new Date(`${day}T12:00:00.000Z`));

/** The sort she may turn off: the week has its own, every other ask is an agency request. */
export function creatorNoticeKind(subject: CreatorNoticeSubject): NotificationKind {
  return subject.kind === 'week' ? 'week_to_validate' : 'agency_request';
}

/**
 * The reason it rings for: her own cam about to start, or set for tonight, passes the quiet hours and the cap (a cam is
 * often at night);
 * every other notice is a question of hers, held at night and capped.
 */
export function creatorNoticeReason(subject: CreatorNoticeSubject): 'own_cam_start' | 'decision' {
  return subject.kind === 'cam_reminder' || (subject.kind === 'cam_hour' && subject.tonight)
    ? 'own_cam_start'
    : 'decision';
}

/**
 * Whether her reminder before a paid cam falls in the window (after `from`, at or before `to`): `minutes` before its
 * start, the cam not started yet at `to`, and paid before that moment (a cam paid closer to its start than her
 * reminder rings nothing: she has just seen it). No minutes typed, no reminder.
 */
export function camReminderDue(
  cam: { readonly startsAt: Date; readonly paidAt: Date; readonly minutes: number | null },
  from: Date,
  to: Date,
): boolean {
  if (cam.minutes === null) return false;
  const remindAt = cam.startsAt.getTime() - cam.minutes * 60_000;
  return (
    remindAt > from.getTime() &&
    remindAt <= to.getTime() &&
    cam.startsAt.getTime() > to.getTime() &&
    cam.paidAt.getTime() <= remindAt
  );
}

/** Once per account and thing asked: a replayed job, or the next run seeing it again, rings nothing twice. */
export function creatorNoticeKey(subject: CreatorNoticeSubject): string {
  switch (subject.kind) {
    case 'content_request':
      return `content_request:${subject.requestId}`;
    case 'proposition':
      return `proposition:${subject.suggestionId}`;
    case 'week':
      return `week:${subject.week}`;
    case 'fan_order':
      return `fan_order:${subject.orderId}`;
    case 'fan_order_info':
      return `fan_order_info:${subject.orderId}:${String(subject.answers)}`;
    case 'cam_hour':
      return `cam_hour:${subject.orderId}:${subject.startsAt}`;
    case 'order_paid':
      return `order_paid:${subject.orderId}`;
    case 'drop_redo':
      return `drop_redo:${subject.dropId}:${subject.day}`;
    case 'cam_reminder':
      return `cam_reminder:${subject.orderId}:${subject.startsAt}`;
  }
}

export function creatorNoticeMessage(subject: CreatorNoticeSubject): PushMessage {
  switch (subject.kind) {
    case 'content_request':
      return subject.script
        ? {
            title: 'Un script t’est demandé',
            body: `À tourner et déposer pour ${dayText(subject.dueOn)}.`,
            url: CONTENT_SCREEN,
          }
        : {
            title: 'Nouvelle demande de l’agence',
            body: `À déposer pour ${dayText(subject.dueOn)}.`,
            url: CONTENT_SCREEN,
          };
    case 'proposition':
      return {
        title: 'Nouvelle proposition pour ton agenda',
        body: 'Ouvre ton agenda pour l’accepter ou la refuser.',
        url: AGENDA_SCREEN,
      };
    case 'fan_order':
      // Generic on the lock screen (Charles 06/12/2026): neither his name, nor what he asks, nor an amount.
      return {
        title: 'Une commande d’un fan t’attend',
        body: 'Ouvre tes commandes pour l’accepter ou la refuser.',
        url: ORDERS_SCREEN,
      };
    case 'fan_order_info':
      // As generic as the order itself: neither what she asked nor what he says.
      return {
        title: 'Il te manquait une info, elle est là',
        body: 'Ouvre tes commandes pour l’accepter ou la refuser.',
        url: ORDERS_SCREEN,
      };
    case 'cam_hour':
      // Neither what it is, nor for whom, nor when: her orders say it.
      return {
        title: 'Une heure a changé dans ta semaine',
        body: 'Ouvre-la pour voir la nouvelle.',
        url: ORDERS_SCREEN,
      };
    case 'order_paid':
      return {
        title: 'Un fan a payé sa commande',
        body: 'Ouvre tes commandes pour voir la suite.',
        url: ORDERS_SCREEN,
      };
    case 'drop_redo':
      // The agency's words stay in the app, under the drop itself, or on the fan's order it answers.
      if (subject.isOrder)
        return {
          title: 'Une commande est à refaire',
          body: 'L’agence t’a laissé un mot dans Commandes de fans.',
          url: ORDERS_SCREEN,
        };
      return {
        title: 'Un contenu est à refaire',
        body: 'L’agence t’a laissé un mot dans Contenu.',
        url: CONTENT_SCREEN,
      };
    case 'cam_reminder':
      // Generic too: neither his name, nor the hour, nor an amount; the hour is in the app, at the top of her orders.
      return {
        title: 'Ta cam commence bientôt',
        body: 'Ouvre ta semaine pour la voir.',
        url: ORDERS_SCREEN,
      };
    case 'week':
      return {
        title: 'Ta semaine est prête',
        body: `La semaine du ${dayText(subject.week)} t’attend : ouvre-la pour l’accepter.`,
        url: WEEK_SCREEN,
      };
  }
}

interface OrderNotice {
  readonly reason: ReturnType<typeof creatorNoticeReason>;
  readonly objectKey: string;
  readonly message: PushMessage;
}
const noticeOf = (subject: CreatorNoticeSubject): OrderNotice => ({
  reason: creatorNoticeReason(subject),
  objectKey: creatorNoticeKey(subject),
  message: creatorNoticeMessage(subject),
});

/** What rings her for one fan's order, whoever tells it first: one key, so that she is never told twice. */
export const fanOrderNotice = (orderId: string): OrderNotice => noticeOf({ kind: 'fan_order', orderId });

/** What rings her once a detail she missed is given: one key an answer, apart from the order's. */
export const fanOrderInfoNotice = (orderId: string, answers: number): OrderNotice =>
  noticeOf({ kind: 'fan_order_info', orderId, answers });

/** What rings her once another hour is agreed for a paid cam: one key an hour. */
export const camHourNotice = (orderId: string, startsAt: string, tonight: boolean): OrderNotice =>
  noticeOf({ kind: 'cam_hour', orderId, startsAt, tonight });
