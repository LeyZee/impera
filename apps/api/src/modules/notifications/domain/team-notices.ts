import {
  PUSH_TITLE_MAX,
  type NotificationReason,
  type NotificationRequest,
  type PushMessage,
} from '@impera/contracts';

import { planningMessage, type PlanningChange } from './planning-notices';
import { clockText, daysText, minuteText, spanText } from './words';

/**
 * What the team is told on its phones (EQ-12, ADR 0045 § 4; audit des workflows du 24/12/2026), pure. Each handover
 * rings whoever has the next gesture: what a creator says or sends to her agency, what a member asks of it, and what
 * the agency or a colleague answers a member. A notice says who and what kind; the words anyone wrote stay in the app,
 * behind a sign-in, and so does every amount.
 */
interface Creator {
  readonly creatorId: string;
  readonly creatorName: string;
}

interface Span {
  readonly startsAt: Date;
  readonly endsAt: Date;
}

/** What a creator told her agency: to the owners and to the active managers who work on her. */
type FromHer = Creator &
  (
    | { readonly kind: 'absence'; readonly id: string; readonly from: string; readonly to: string }
    | { readonly kind: 'absence_cancelled'; readonly id: string }
    | { readonly kind: 'stop'; readonly id: string }
    /** Her drops and her corrections ring once a day each: one evening of deposits is one notice. */
    | { readonly kind: 'drops'; readonly day: string }
    /** What she made for a fan's order: its own notice, somebody waits for it. */
    | { readonly kind: 'order_drop'; readonly id: string }
    | { readonly kind: 'corrections'; readonly day: string }
    | { readonly kind: 'request_refused'; readonly id: string }
  );

/** What a member asks of the agency: to the owners and to the active managers of his creators. */
type FromMember =
  | {
      readonly kind: 'leave_asked';
      readonly id: string;
      readonly memberName: string;
      readonly from: string;
      readonly to: string;
    }
  | {
      readonly kind: 'claim_made';
      readonly id: string;
      readonly memberName: string;
      readonly creatorName: string;
    };

/** What concerns one member: his shift, his planning, and the answers he waits for. */
type ToMember =
  | ({ readonly kind: 'shift_start'; readonly shiftId: string; readonly creatorName: string } & Span)
  | { readonly kind: 'planning'; readonly key: string; readonly changes: readonly PlanningChange[] }
  | {
      readonly kind: 'regular_shift';
      readonly id: string;
      readonly isGiven: boolean;
      readonly creatorName: string;
      /** ISO: 1 is Monday. */
      readonly weekday: number;
      readonly startMinute: number;
      readonly endMinute: number;
    }
  | ({ readonly kind: 'swap_asked'; readonly id: string; readonly byName: string } & Span)
  | ({
      readonly kind: 'swap_answered';
      readonly id: string;
      readonly status: 'accepted' | 'declined' | 'lapsed' | 'reverted';
      readonly byName: string;
    } & Span)
  | {
      readonly kind: 'leave_answered';
      readonly id: string;
      readonly status: 'approved' | 'refused' | 'cancelled';
      readonly from: string;
      readonly to: string;
    }
  | ({ readonly kind: 'report_returned'; readonly id: string; readonly version: number } & Span)
  | { readonly kind: 'claim_answered'; readonly id: string }
  | { readonly kind: 'announcement'; readonly id: string };

export type TeamNoticeSubject = FromHer | FromMember | ToMember;

/** One phone holder: `plans`, an owner or a manager, whose planning is the team's. */
export interface TeamReader {
  readonly userId: string;
  readonly timeZone: string;
  readonly plans: boolean;
}

export interface TeamNotice {
  readonly subject: TeamNoticeSubject;
  readonly readers: readonly TeamReader[];
}

/** Once per account and object: a run that sees it again rings nothing twice. */
function teamNoticeKey(subject: TeamNoticeSubject): string {
  switch (subject.kind) {
    case 'drops':
    case 'corrections':
      return `team:${subject.kind}:${subject.creatorId}:${subject.day}`;
    case 'shift_start':
      return `shift:${subject.shiftId}:${subject.startsAt.toISOString()}`;
    case 'planning':
      return `team:planning:${subject.key}`;
    case 'regular_shift':
      return `team:regular_shift:${subject.id}:${subject.isGiven ? 'given' : 'ended'}`;
    case 'swap_answered':
    case 'leave_answered':
      return `team:${subject.kind}:${subject.id}:${subject.status}`;
    case 'report_returned':
      return `team:report_returned:${subject.id}:${String(subject.version)}`;
    case 'absence':
    case 'absence_cancelled':
    case 'stop':
    case 'order_drop':
    case 'request_refused':
    case 'swap_asked':
    case 'leave_asked':
    case 'claim_made':
    case 'claim_answered':
    case 'announcement':
      return `team:${subject.kind}:${subject.id}`;
  }
}

/** The start of one's own shift rings at night too and outside the cap (glossary, « Heures calmes »). */
const reasonOf = (subject: TeamNoticeSubject): NotificationReason =>
  subject.kind === 'shift_start' ? 'own_shift_start' : 'team';

const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'] as const;

const sheetOf = (creatorId: string, tab: string): string => `/creatrices?${tab}creatrice=${creatorId}`;

const SWAP_TITLES = {
  accepted: 'Échange accepté',
  declined: 'Échange refusé',
  lapsed: 'Échange plus possible',
  reverted: 'Échange annulé par l’agence',
} as const;

const LEAVE_TITLES = {
  approved: 'Congé accepté',
  refused: 'Congé refusé',
  cancelled: 'Congé annulé par l’agence',
} as const;

function messageOf(subject: TeamNoticeSubject, reader: TeamReader): PushMessage {
  const zone = reader.timeZone;
  const planning = reader.plans ? '/equipe/planning' : '/planning';
  const day = reader.plans ? '/' : '/aujourdhui';
  switch (subject.kind) {
    case 'absence':
      return {
        title: `${subject.creatorName} · Absence`,
        body: `Elle ne sera pas là ${daysText(subject.from, subject.to)}.`,
        url: sheetOf(subject.creatorId, 'onglet=semaine&'),
      };
    case 'absence_cancelled':
      return {
        title: `${subject.creatorName} · Absence annulée`,
        body: 'Elle sera là, finalement.',
        url: sheetOf(subject.creatorId, 'onglet=semaine&'),
      };
    case 'stop':
      return {
        title: `${subject.creatorName} · Ce qu’elle ne fait plus`,
        body: 'Elle a ajouté une limite. Lyah en tient déjà compte : mets sa fiche à jour.',
        url: '/',
      };
    case 'drops':
      return {
        title: `${subject.creatorName} · Nouveau contenu`,
        body: 'Elle vient de déposer du contenu.',
        url: sheetOf(subject.creatorId, 'onglet=contenu&'),
      };
    case 'order_drop':
      // Neither the fan's name nor what he ordered: that waits in the app, behind a sign-in.
      return {
        title: `${subject.creatorName} · Commande à envoyer`,
        body: 'Elle a déposé ce qu’un fan a commandé : envoie-le-lui.',
        url: sheetOf(subject.creatorId, 'onglet=contenu&vue=commandes&'),
      };
    case 'corrections':
      return {
        title: `${subject.creatorName} · Sa fiche`,
        body: 'Elle propose une correction : relis-la.',
        url: sheetOf(subject.creatorId, 'onglet=persona&'),
      };
    case 'request_refused':
      return {
        title: `${subject.creatorName} · Demande refusée`,
        body: 'Elle a refusé une demande de contenu.',
        url: sheetOf(subject.creatorId, 'onglet=semaine&vue=demandes&'),
      };
    case 'leave_asked':
      return {
        title: `${subject.memberName} · Demande de congé`,
        body: `Pour ${daysText(subject.from, subject.to).replace(/^le |^du /u, '')} : réponds dans le planning.`,
        url: planning,
      };
    case 'claim_made':
      return {
        title: `${subject.memberName} · Vente signalée`,
        body: `« Une vente grâce à moi » sur ${subject.creatorName} : réponds dans Paie.`,
        url: '/paie/quinzaine',
      };
    case 'shift_start':
      return {
        title: 'Ton shift commence',
        body: `${subject.creatorName}, jusqu’à ${clockText(subject.endsAt, zone)} : prends ton poste.`,
        url: day,
      };
    case 'planning':
      return planningMessage(subject.changes, zone, planning);
    case 'regular_shift':
      return {
        title: `${subject.isGiven ? 'Nouveau shift régulier' : 'Shift régulier arrêté'} · ${subject.creatorName}`,
        body: `Le ${WEEKDAYS[subject.weekday - 1] ?? 'même jour'}, ${minuteText(subject.startMinute)} – ${minuteText(subject.endMinute)}.`,
        url: planning,
      };
    case 'swap_asked':
      return {
        title: `${subject.byName} te propose un échange`,
        body: `Son shift : ${spanText(subject, zone)}. Réponds dans ton planning.`,
        url: planning,
      };
    case 'swap_answered':
      return {
        title: SWAP_TITLES[subject.status],
        body: `Avec ${subject.byName}, shift : ${spanText(subject, zone)}.`,
        url: planning,
      };
    case 'leave_answered':
      return {
        title: LEAVE_TITLES[subject.status],
        body: `Ta demande ${subject.from === subject.to ? 'pour ' : ''}${daysText(subject.from, subject.to)}.`,
        url: planning,
      };
    case 'report_returned':
      return {
        title: 'Rapport à reprendre',
        body: `Shift : ${spanText(subject, zone)}. L’agence t’a laissé un mot.`,
        url: day,
      };
    case 'claim_answered':
      return {
        title: 'Vente signalée : l’agence a répondu',
        body: 'Sa réponse est dans tes commissions.',
        url: '/commissions',
      };
    case 'announcement':
      return { title: 'Nouvelle annonce de l’agence', body: 'Ouvre l’app pour la lire.', url: day };
  }
}

/** One request per reader, in his zone and with the address his role opens. */
export function teamNoticeRequests({ subject, readers }: TeamNotice): NotificationRequest[] {
  return readers.map((reader) => {
    const message = messageOf(subject, reader);
    return {
      userId: reader.userId,
      reason: reasonOf(subject),
      objectKey: teamNoticeKey(subject),
      timeZone: reader.timeZone,
      message: { ...message, title: message.title.slice(0, PUSH_TITLE_MAX) },
    };
  });
}
