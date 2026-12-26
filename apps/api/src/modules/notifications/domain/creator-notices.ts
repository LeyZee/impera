import {
  calendarDayAt,
  isTonight,
  shortAmount,
  type CreatorId,
  type NotificationReason,
  type NotificationRequest,
  type PushMessage,
} from '@impera/contracts';

import { addDays } from '../../scheduling/pure';

/**
 * « Tout de suite » (ADR 0042 § 7, avenant ; maquette validée par Charles le 24/12/2026), pure: what a creator hears of
 * at once, because it cannot wait for her moment of the day. Everything else asked of her waits for it, in one
 * notification (`creator-moment.ts`). Each is told once per account (its object key), under the one switch she may turn
 * off. A locked screen says what to do and by when: never « fan », « commande » nor « cam » (Sécurité), nor what a
 * request says.
 */
export type CreatorNoticeSubject =
  | {
      readonly kind: 'content_request';
      readonly requestId: string;
      /** Her calendar day to deposit it by (`YYYY-MM-DD`). */
      readonly dueOn: string;
    }
  /** A fan's order or cam ready for her answer (audit des workflows du 06/12, point 1): she answers in her app. */
  | {
      readonly kind: 'fan_order';
      readonly orderId: string;
      /** Before when she answers, by the owner's « Temps pour répondre »; null while none is typed. */
      readonly answerBy: Date | null;
      /** A cam of this evening he wants to pay now. */
      readonly tonight: boolean;
    }
  /** What she missed of that order is answered (ADR 0211), the first time, the second…: she may say yes or no. */
  | {
      readonly kind: 'fan_order_info';
      readonly orderId: string;
      readonly answers: number;
      readonly tonight: boolean;
    }
  /** He paid what she said yes to (audit du 24/12/2026): it is hers to do now. */
  | {
      readonly kind: 'order_paid';
      readonly orderId: string;
      /** Her share of its price, in euro cents, and whether he paid it whole; null when it is not known. */
      readonly share: { readonly minor: number; readonly whole: boolean } | null;
      /** A made order: her calendar day to send it by, when a delay is typed. */
      readonly sendBy: string | null;
      /** A call or a video call: its start, null while the team still has to place it. */
      readonly live: { readonly startsAt: Date | null } | null;
    }
  /** Another hour agreed with him for a cam he has paid (ADR 0211 § 7): once per hour, said nowhere but in the app. */
  | { readonly kind: 'cam_hour'; readonly orderId: string; readonly startsAt: string }
  /** Her booked appointment will not take place: cancelled, or freed by the system. Once per slot. */
  | { readonly kind: 'cam_cancelled'; readonly orderId: string; readonly startsAt: string }
  /**
   * Her paid cam about to start (« Rappel avant la cam », Charles 18/12/2026): once per slot, so a cam moved rings again
   * for its new slot. `minutes`: how long before, by the owner's setting, unless she chose hers.
   */
  | {
      readonly kind: 'cam_reminder';
      readonly orderId: string;
      readonly startsAt: string;
      readonly paidAt: Date;
      readonly minutes: number | null;
    };

export interface CreatorNotice {
  readonly creatorId: CreatorId;
  readonly subject: CreatorNoticeSubject;
  /** When it was asked, paid or cancelled. */
  readonly since: Date;
  /** Her creator's zone: her quiet hours and her day. */
  readonly timeZone: string;
  /** Her own accounts (role `creator`, linked to her creator alone); none yet is fine. */
  readonly accounts: readonly string[];
}

const CONTENT_SCREEN = '/contenu';
/** Semaine › Commandes de fans, where she answers (maquette « Commandes de fans », 06/12/2026). */
const ORDERS_SCREEN = '/agenda/commandes';

const longDay = (options: Intl.DateTimeFormatOptions): ((day: string) => string) => {
  const format = new Intl.DateTimeFormat('fr-FR', { ...options, timeZone: 'UTC' });
  // The day is hers already, so it is formatted as is.
  return (day) => format.format(new Date(`${day}T12:00:00.000Z`));
};
const weekday = longDay({ weekday: 'long' });
const fullDay = longDay({ weekday: 'long', day: 'numeric', month: 'long' });

/** « vendredi » within the week, « vendredi 8 janvier » after it. */
const dayWords = (day: string, today: string): string =>
  day < addDays(today, 7) ? weekday(day) : fullDay(day);

/**
 * Whether it is told at once rather than at her moment: what is paid, cancelled, moved or about to start always; what
 * is asked of her only when her next moment would come too late. `nextMoment` is her first moment after it was asked,
 * null when she chose none: a fan's order then rings at once, for he waits.
 */
export function ringsAtOnce(
  { subject, since, timeZone }: Pick<CreatorNotice, 'subject' | 'since' | 'timeZone'>,
  nextMoment: Date | null,
): boolean {
  if (subject.kind === 'fan_order')
    return (
      subject.tonight || nextMoment === null || (subject.answerBy !== null && subject.answerBy <= nextMoment)
    );
  if (subject.kind === 'content_request')
    return subject.dueOn <= calendarDayAt(nextMoment ?? since, timeZone);
  return true;
}

/** Under which rule it rings: this evening's pass the quiet hours, her own appointments pass a pause too. */
function reasonOf(subject: CreatorNoticeSubject, at: Date, timeZone: string): NotificationReason {
  switch (subject.kind) {
    case 'cam_reminder':
      return 'own_cam_start';
    case 'cam_hour':
    case 'cam_cancelled':
      return isTonight(new Date(subject.startsAt), at, timeZone) ? 'own_cam_change' : 'creator_now';
    case 'fan_order':
    case 'fan_order_info':
      return subject.tonight ? 'creator_tonight' : 'creator_now';
    case 'order_paid': {
      const startsAt = subject.live?.startsAt ?? null;
      return startsAt !== null && isTonight(startsAt, at, timeZone) ? 'creator_tonight' : 'creator_now';
    }
    case 'content_request':
      return 'creator_now';
  }
}

/** The keys of what may also be counted at her moment: rung at once, it is not news there. */
export const creatorNoticeKey = {
  request: (requestId: string): string => `content_request:${requestId}`,
  order: (orderId: string): string => `fan_order:${orderId}`,
  info: (orderId: string, answers: number): string => `fan_order_info:${orderId}:${String(answers)}`,
};

/** Once per account and thing: a replayed job, or the next run seeing it again, rings nothing twice. */
function keyOf(subject: CreatorNoticeSubject): string {
  switch (subject.kind) {
    case 'content_request':
      return creatorNoticeKey.request(subject.requestId);
    case 'fan_order':
      return creatorNoticeKey.order(subject.orderId);
    case 'fan_order_info':
      return creatorNoticeKey.info(subject.orderId, subject.answers);
    case 'order_paid':
      return `order_paid:${subject.orderId}`;
    case 'cam_hour':
    case 'cam_cancelled':
    case 'cam_reminder':
      return `${subject.kind}:${subject.orderId}:${subject.startsAt}`;
  }
}

/** « Dans 30 minutes », to five minutes: the job runs that often. */
function inMinutes(startsAt: Date, at: Date): string {
  const minutes = Math.max(5, Math.round((startsAt.getTime() - at.getTime()) / 300_000) * 5);
  if (minutes < 60) return `Dans ${String(minutes)} minutes`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `Dans ${String(hours)} h${rest === 0 ? '' : ` ${String(rest).padStart(2, '0')}`}`;
}

type Words = Pick<NotificationRequest, 'message' | 'discreet'>;
const TO_SEE = 'À voir dans Impera';

/** Words that name neither the trade nor an amount: a discreet phone shows them as they are. */
const plain = (title: string, body: string, url: string): Words => ({
  message: { title, body, url },
  discreet: { title, body },
});

function paidWords(subject: Extract<CreatorNoticeSubject, { kind: 'order_paid' }>, today: string): Words {
  const { share, sendBy, live } = subject;
  const amount =
    share === null ? null : `${shortAmount(share.minor, 'EUR')} pour toi${share.whole ? '' : ' en tout'}.`;
  const next =
    live !== null
      ? live.startsAt === null
        ? 'Ton équipe cale l’heure.'
        : 'Ton rendez-vous est confirmé.'
      : sendBy === null
        ? null
        : `À envoyer avant ${dayWords(sendBy, today)}.`;
  const body = [amount, next].filter((part) => part !== null).join(' ');
  const message: PushMessage = {
    title: 'C’est payé, à toi de jouer',
    body: body === '' ? TO_SEE : body,
    url: ORDERS_SCREEN,
  };
  return { message, discreet: { title: 'Une chose à faire', body: TO_SEE } };
}

function wordsOf(subject: CreatorNoticeSubject, at: Date, timeZone: string): Words {
  const today = calendarDayAt(at, timeZone);
  switch (subject.kind) {
    case 'content_request': {
      const when =
        subject.dueOn <= today
          ? 'pour ce soir'
          : subject.dueOn === addDays(today, 1)
            ? 'pour demain'
            : `pour ${dayWords(subject.dueOn, today)}`;
      return plain(`Un contenu ${when}`, 'À déposer dans Impera.', CONTENT_SCREEN);
    }
    case 'fan_order':
      return plain(
        'Une réponse t’attend',
        subject.tonight ? 'Pour ce soir. À donner dans Impera.' : 'À donner dans Impera.',
        ORDERS_SCREEN,
      );
    case 'fan_order_info':
      return plain('Il te manquait une info, elle est là', 'Tu peux répondre dans Impera.', ORDERS_SCREEN);
    case 'order_paid':
      return paidWords(subject, today);
    case 'cam_hour':
      return plain('Une heure a changé dans ta semaine', 'Ouvre-la pour voir la nouvelle.', ORDERS_SCREEN);
    case 'cam_cancelled': {
      const startsAt = new Date(subject.startsAt);
      return isTonight(startsAt, at, timeZone)
        ? plain('Ton rendez-vous de ce soir est annulé', 'Plus rien à préparer.', ORDERS_SCREEN)
        : plain(
            'Un rendez-vous est annulé',
            `Celui de ${dayWords(calendarDayAt(startsAt, timeZone), today)}. Plus rien à préparer.`,
            ORDERS_SCREEN,
          );
    }
    case 'cam_reminder':
      return plain(
        'Ton rendez-vous commence bientôt',
        `${inMinutes(new Date(subject.startsAt), at)}, le temps de te préparer.`,
        ORDERS_SCREEN,
      );
  }
}

/** The whole request but its account: the same whoever tells it first, so that she is never told twice. */
export function creatorNoticeRequest(
  subject: CreatorNoticeSubject,
  at: Date,
  timeZone: string,
): Omit<NotificationRequest, 'userId'> {
  return {
    reason: reasonOf(subject, at, timeZone),
    objectKey: keyOf(subject),
    timeZone,
    kind: 'agency_request',
    ...wordsOf(subject, at, timeZone),
  };
}

/**
 * Whether her reminder before a paid cam falls in the window (after `from`, at or before `to`): `minutes` before its
 * start, the cam not started yet at `to`, and paid before that moment (a cam paid closer to its start than her
 * reminder rings nothing: she has just seen it). No minutes, no reminder.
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
