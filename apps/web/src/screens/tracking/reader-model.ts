import {
  ApiErrorSchema,
  type AlertTrigger,
  GuardCodeSchema,
  SYSTEM_ALERT_LABELS,
  type ConnectorErrorCode,
  type ConversationDetail,
  type ConversationEventView,
  type DashboardTodo,
  type DraftScriptStepView,
  type DraftView,
  type GuardCode,
  type MessageView,
} from '@impera/contracts';
import { z } from 'zod';

import { euros } from './flags-model';

import { CAUSE_LABELS, handoffCauseLabel } from '@/agent/causes';
import { GUARD_LABELS } from '@/agent/guards';
import { addDays, clockAt, dayMonth, dayOf, daysFrom, longDay, weekdayOf } from '@/scheduling/time';

/*
 * The reader of Suivi in words: the thread in reading order, the agent's notes where it stopped or a human stepped
 * in, and why a decision on a draft did not go through. Pure functions: the screen only lays them out.
 */

/** A line of « À traiter », in the words of the todo the server computed. */
export function todoLabel(todo: DashboardTodo): string {
  if (todo.kind === 'awaiting_approval') return 'Réponse prête';
  if (todo.kind === 'send_failed') return todo.isUnsure === true ? 'Peut-être parti' : 'Envoi échoué';
  if (todo.kind === 'unanswered') return 'Sans réponse';
  if (todo.kind === 'fragile_proposed') return 'Le marquer fragile ?';
  // The outage is over (IA-07): never « IA indisponible » above « L’IA répond de nouveau ».
  if (todo.kind === 'llm_unavailable' && todo.voiceBack === true) return 'Lyah de retour';
  return CAUSE_LABELS[todo.kind];
}

export type ThreadItem =
  | {
      readonly kind: 'message';
      readonly id: string;
      readonly from: 'fan' | 'creator';
      /** Who wrote it: said once, under the last bubble of the run. */
      readonly author: MessageView['author'];
      /** Inbound only: a ready-made phrase he touched, not words of his own. */
      readonly touched: boolean;
      readonly text: string;
      /** Its media: what kind, and what it shows once the media module described it (SUIVI-26). */
      readonly media: readonly {
        readonly kind: MessageView['media'][number]['kind'];
        readonly label: string;
        readonly description: string | null;
      }[];
      /** A paid media: its price, and whether he bought it. */
      readonly ppv: { readonly price: string; readonly isPaid: boolean } | null;
      /** Taken back from the platform, or asked and nobody knows yet; `null` for any other message. */
      readonly withdrawal: MessageView['withdrawal'];
      /** One of ours he has not bought: the platform can still take it back. */
      readonly isOurs: boolean;
      /** When it was written on the platform (ISO): the reader says it under a run of bubbles (CHAT-24). */
      readonly at: string;
    }
  | {
      readonly kind: 'note';
      readonly id: string;
      readonly text: string;
      /** The agent stepped back or a send failed: a person must read it, it stands out of the thread (CHAT-24). */
      readonly strong: boolean;
    };

/** A media named by its kind in the thread: « Photo », not « Média ». */
const MEDIA_LABELS: Readonly<Record<MessageView['media'][number]['kind'], string>> = {
  image: 'Photo',
  video: 'Vidéo',
  audio: 'Audio',
  // Read with the agency key, which gives no kind: said once the session has read it.
  unknown: 'Média',
};

const withReason = (text: string, reason: string | undefined): string =>
  reason === undefined ? text : `${text} : ${reason}`;

const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'] as const;

/** When her slot opens, from the day the note is written: « à 9 h », « demain à 9 h », « lundi à 9 h ». */
function openingWords(until: string, written: string, timeZone: string): string {
  const day = dayOf(until, timeZone);
  const clock = `à ${clockAt(until, timeZone)}`;
  const from = dayOf(written, timeZone);
  if (day === from) return clock;
  if (day === addDays(from, 1)) return `demain ${clock}`;
  return `${WEEKDAYS[weekdayOf(day) - 1] ?? ''} ${clock}`;
}

/** The codes a send keeps: a refusal of the write guard, no connector, or the connector's own failure. */
type SendFailureCode =
  | 'connector_writes_disabled'
  | 'connector_unavailable'
  | 'platform_text_refused'
  | 'key_sends_ceiling'
  | `connector_${ConnectorErrorCode}`;

/**
 * Why a send failed for good, from the code the send job keeps (`send_failed.payload.error`): what a person can act
 * on. A code this screen does not know is left out, never shown raw.
 */
const SEND_FAILURES: Readonly<Record<SendFailureCode, string>> = {
  connector_writes_disabled: 'l’envoi est désactivé pour ce compte Reveal',
  connector_unavailable: 'aucun connecteur n’est branché pour cette plateforme',
  key_sends_ceiling: 'le plafond d’envois par la clé Reveal sur 24 heures est atteint',
  platform_text_refused: 'Reveal refuse ce texte (lien, réseau ou paiement externe)',
  connector_session_expired: 'la session Reveal a expiré',
  connector_rate_limited: 'Reveal a limité les envois',
  connector_not_found: 'Reveal ne trouve plus cette conversation',
  connector_transient: 'Reveal n’a pas répondu',
  connector_fatal: 'Reveal a refusé le message',
};

/** A step of her script the platform must not get as it stands: the bubbles before it may have left. */
const STEP_REFUSALS: ReadonlyMap<string, string> = new Map([
  ['script_step_already_sent', 'ce fan l’a déjà reçue'],
  ['script_price_changed', 'son prix a changé dans Reveal'],
  ['script_step_discounted', 'elle a un prix réduit dans Reveal'],
  ['script_step_media_missing', 'elle n’a plus de média dans Reveal'],
  ['script_step_by_hand', 'elle a un GIF, elle s’envoie depuis Reveal'],
]);

/** The platform may have the message: a person looks there before writing it again. */
const UNSURE_CODE = 'send_outcome_unknown';
/** The note of a send nobody could tell about: left out while the bubble itself says it. */
export const isUnsureSend = (event: ConversationEventView): boolean =>
  event.type === 'send_failed' && event.payload.isFinal === true && event.payload.error === UNSURE_CODE;

export const SEND_UNSURE = 'On ne sait pas si le message est parti';

const isSendFailureCode = (code: string): code is SendFailureCode => Object.hasOwn(SEND_FAILURES, code);

/**
 * An alert that went off and let the agent go on: which one, and her word when a word set it off. The event names her
 * own alert by its id only: the thread calls it « Alerte personnalisée », the history gives its name.
 */
function alertNote(trigger: AlertTrigger): string {
  const name =
    trigger.alert.kind === 'custom'
      ? 'Alerte personnalisée'
      : `Alerte « ${SYSTEM_ALERT_LABELS[trigger.alert.code]} »`;
  const word = trigger.keyword === undefined ? '' : ` (mot « ${trigger.keyword} »)`;
  return `${name}${word} : Lyah continue`;
}

/** The note an event leaves in the thread, or null for the events the messages already show. */
function noteOf(event: ConversationEventView, timeZone: string): string | null {
  if (event.type === 'handoff_requested')
    return withReason(
      `Lyah passe la main (${handoffCauseLabel(event.payload.cause, event.payload.trigger?.keyword)})`,
      event.payload.reason,
    );
  if (event.type === 'takeover_started') return withReason('Un humain reprend la main', event.payload.reason);
  if (event.type === 'alert_triggered') return alertNote(event.payload.trigger);
  if (event.type === 'takeover_ended') return 'La main revient à Lyah';
  if (event.type === 'draft_rejected') return withReason('Brouillon refusé', event.payload.reason);
  if (event.type === 'draft_expired') return withReason('Brouillon abandonné', event.payload.reason);
  if (event.type === 'send_failed' && event.payload.isFinal === true) {
    if (isUnsureSend(event)) return SEND_UNSURE;
    const step = STEP_REFUSALS.get(event.payload.error ?? '');
    if (step !== undefined) return withReason('L’étape du script n’est pas partie', step);
    return withReason(
      'L’envoi a échoué, rien n’est parti',
      event.payload.error === undefined || !isSendFailureCode(event.payload.error)
        ? undefined
        : SEND_FAILURES[event.payload.error],
    );
  }
  if (event.type === 'send_settled')
    return event.payload.left ? 'Le message est bien parti' : 'Le message n’est pas parti';
  if (event.type === 'reply_skipped')
    return event.payload.reason === 'llm_unavailable'
      ? 'Aucune IA n’a répondu : pas de brouillon pour ce message'
      : 'Lyah n’a rien à répondre à ce message';
  if (event.type === 'reply_deferred')
    return `Hors de ses heures : la réponse attend l’ouverture de son créneau, ${openingWords(event.payload.until, event.createdAt, timeZone)}`;
  return null;
}

/** The reader's own clock: times in the thread read as everywhere on its screen. */
const viewerZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Messages and notes in reading order, oldest first; the API pages both newest first. Every message he writes out of
 * her hours puts the answer off to the same opening: one note says it, not one per message.
 */
export function threadOf(
  read: {
    readonly messages: readonly MessageView[];
    readonly events: readonly ConversationEventView[];
  },
  timeZone: string = viewerZone(),
): ThreadItem[] {
  const timed: { readonly at: number; readonly item: ThreadItem }[] = [];
  for (const message of read.messages) {
    timed.push({
      at: Date.parse(message.platformCreatedAt),
      item: {
        kind: 'message',
        id: message.id,
        from: message.direction === 'inbound' ? 'fan' : 'creator',
        author: message.author,
        touched: message.touched,
        text: message.text,
        media: message.media.map((m) => ({
          kind: m.kind,
          label: MEDIA_LABELS[m.kind],
          description: m.description,
        })),
        ppv:
          message.priceMinor === null ? null : { price: euros(message.priceMinor), isPaid: message.isPaid },
        withdrawal: message.withdrawal,
        isOurs: message.direction === 'outbound' && !message.isPaid && message.withdrawal === null,
        at: message.platformCreatedAt,
      },
    });
  }
  const openings = new Map<string, number>();
  for (const event of read.events) {
    if (event.type !== 'reply_deferred') continue;
    const first = openings.get(event.payload.until);
    if (first === undefined || event.seq < first) openings.set(event.payload.until, event.seq);
  }
  for (const event of read.events) {
    if (event.type === 'reply_deferred' && openings.get(event.payload.until) !== event.seq) continue;
    const text = noteOf(event, timeZone);
    if (text !== null)
      timed.push({
        at: Date.parse(event.createdAt),
        item: {
          kind: 'note',
          id: `e${String(event.seq)}`,
          text,
          strong: event.type === 'handoff_requested' || event.type === 'send_failed',
        },
      });
  }
  // Stable: a message and a note at the same instant keep the message first.
  return timed.sort((a, b) => a.at - b.at).map((t) => t.item);
}

/**
 * When a message was written, as a messenger says it under a run of bubbles (CHAT-24): « 14 h 32 » today,
 * « hier, 14 h 32 », else « mar. 3 nov., 14 h 32 », in the reader's own clock.
 */
export function messageTime(at: string, now: Date, timeZone: string = viewerZone()): string {
  const day = dayOf(at, timeZone);
  const today = dayOf(now, timeZone);
  const clock = clockAt(at, timeZone);
  if (day === today) return clock;
  if (day === addDays(today, -1)) return `hier, ${clock}`;
  return `${dayMonth(day)}, ${clock}`;
}

/**
 * Whether the item closes a run of bubbles from the same side: the time goes under the last one only, never under
 * each (CHAT-24). A note or the other side's bubble ends a run, and so does a pause of more than 10 minutes.
 */
export function endsRun(items: readonly ThreadItem[], index: number): boolean {
  const item = items[index];
  if (item?.kind !== 'message') return false;
  const next = items[index + 1];
  if (next?.kind !== 'message' || next.from !== item.from || next.author !== item.author) return true;
  // Taken back, a bubble has its own line: who did it, and when.
  if (item.withdrawal !== null || next.withdrawal !== null) return true;
  return Date.parse(next.at) - Date.parse(item.at) > 10 * 60_000;
}

/**
 * Why a human has the hand, from the latest change of hand (events come newest first): the agent's handoff, or a
 * person who took it, said to him when the reader is that person (`mine`, EQ-13). A handoff the hand was given back
 * for since is no longer the reason.
 */
export function whyHuman(
  read: { readonly events: readonly ConversationEventView[] },
  mine = false,
): string | null {
  const event = read.events.find(
    (e) => e.type === 'handoff_requested' || e.type === 'takeover_started' || e.type === 'takeover_ended',
  );
  if (event?.type === 'handoff_requested') return noteOf(event, viewerZone());
  if (event?.type === 'takeover_started')
    return withReason(mine ? 'Tu as repris la main' : 'Un humain a repris la main', event.payload.reason);
  return null;
}

/**
 * Whether a refused draft is the last word on who answers him, as the server reads it (ADR 0086, Charles 23/12): in
 * Copilote, once a person answered him, Lyah prepares his next answers again without anyone giving her the hand back.
 */
export function heldByRefusal(read: { readonly events: readonly ConversationEventView[] }): boolean {
  const event = read.events.find(
    (e) =>
      e.type === 'draft_rejected' ||
      e.type === 'handoff_requested' ||
      e.type === 'takeover_started' ||
      e.type === 'takeover_ended',
  );
  return event?.type === 'draft_rejected';
}

/** The handoffs a person must have checked before the agent writes again: a minor, no consent, distress. */
const GRAVE_CAUSES: ReadonlySet<string> = new Set(['minor', 'non_consent', 'distress']);

/**
 * The grave reason the agent stepped back for, while it is still the latest change of hand: giving the hand back then
 * asks for a confirmation (recette 05/11, PRO-26). `null` otherwise.
 */
export function graveHandoffOf(read: { readonly events: readonly ConversationEventView[] }): string | null {
  const event = read.events.find(
    (e) => e.type === 'handoff_requested' || e.type === 'takeover_started' || e.type === 'takeover_ended',
  );
  if (event?.type !== 'handoff_requested' || !GRAVE_CAUSES.has(event.payload.cause)) return null;
  return CAUSE_LABELS[event.payload.cause];
}

/** The drafts sent, the one that failed for good, and the state, as the reader shows them. */
export interface DraftsRead {
  readonly state: ConversationDetail['state'];
  /** Approved or edited, on their way. */
  readonly sending: readonly DraftView[];
  /** What did not leave, to send again in Reveal. */
  readonly failed: DraftView | null;
  /** When it was tried. */
  readonly failedAt: string | null;
  /** What changes the gesture: it may have left, or these very words are refused; `null` otherwise. */
  readonly failure: 'unsure' | 'text_refused' | null;
}

/**
 * The detail and the events are two reads: a send that failed for good between them shows in the events while the
 * detail still says « Envoi en cours ». The final failure wins, so that one screen never says both.
 */
export function draftsOf(read: {
  readonly detail: Pick<ConversationDetail, 'state' | 'openDrafts' | 'failedDraft' | 'failedSend'>;
  readonly events: readonly ConversationEventView[];
}): DraftsRead {
  const { detail } = read;
  const failedIds = new Set(
    read.events.flatMap((e) =>
      e.type === 'send_failed' && e.payload.isFinal === true ? [e.payload.draftId] : [],
    ),
  );
  const sentOrSending = detail.openDrafts.filter((draft) => draft.status !== 'pending');
  const sending = sentOrSending.filter((draft) => !failedIds.has(draft.id));
  const failedNow = sentOrSending.find((draft) => failedIds.has(draft.id));
  const failed = detail.failedDraft ?? failedNow ?? null;
  const state =
    failedNow !== undefined && sending.length === 0 && detail.state === 'sending' ? 'error' : detail.state;
  const last = read.events.find(
    (e) => e.type === 'send_failed' && e.payload.isFinal === true && e.payload.draftId === failed?.id,
  );
  const code = last?.type === 'send_failed' ? last.payload.error : undefined;
  // The detail knows what a person said since of a send nobody could tell about; the events do not.
  const unsure = detail.failedSend === null ? code === UNSURE_CODE : detail.failedSend.isUnsure;
  const failure = unsure ? 'unsure' : code === 'platform_text_refused' ? 'text_refused' : null;
  return { state, sending, failed, failedAt: detail.failedSend?.at ?? last?.createdAt ?? null, failure };
}

/** The refusal of a send while the emergency stop is on: the reader says it at its top, in the reader's words. */
export const KILL_SWITCH_CODE = 'kill_switch_conflict';

/** Whether this refusal is the emergency stop (CHAT-07). */
export function isStopped(body: unknown): boolean {
  const error = ApiErrorSchema.safeParse(body);
  return error.success && error.data.error.code === KILL_SWITCH_CODE;
}

/**
 * The emergency stop, said to whoever reads (CHAT-07): the owner lifts it on the Dashboard; a team member has no
 * Dashboard, he is told to warn the agency.
 */
export const stoppedText = (selfScope: boolean): string =>
  selfScope
    ? // The stop may hold one creator only: never « tout arrêté » while another keeps sending (recette CHAT-07, v2).
      'L’arrêt d’urgence est actif\u00a0: rien ne part pour l’instant. Préviens ton responsable si ça dure.'
    : 'L’arrêt d’urgence est actif\u00a0: rien ne part tant qu’il n’est pas levé sur le Dashboard.';

/**
 * A fan whose age is in doubt (ADR 0178 § 2): nobody takes the hand, nobody gives it back, nothing leaves. Said when the
 * server refuses one of these gestures; never an invitation to write to him in Reveal.
 */
export const AGE_IN_DOUBT_TEXT =
  'Son âge est en doute\u00a0: personne ne lui écrit, ni Lyah ni un chatteur, ni ici ni dans Reveal. Seul un propriétaire ou un manager lève le doute, avec une raison\u00a0; un chatteur peut demander la levée.';

/**
 * Under a draft, discreetly: the first answer a blocking guard set aside before this one was written (IA-08), « 1
 * réponse écartée : un aveu d’IA ». Null when the first answer went through.
 */
export function retriedLine(retried: readonly GuardCode[]): string | null {
  if (retried.length === 0) return null;
  return `1 réponse écartée : ${[...new Set(retried.map((code) => GUARD_LABELS[code]))].join(', ')}`;
}

/** What leaves with a draft of her script, in the words of the reader's foot. */
export interface DraftOffer {
  /** « Propose « La suite » à 12 € »: only what is sold has a title. */
  readonly title: string | null;
  /** « Café, étape 2 ». */
  readonly step: string | null;
  /** A media goes with the text: a person sends it from Reveal. */
  readonly media: boolean;
  /** « 12 € », `null` for what is offered. */
  readonly price: string | null;
}

/** The step of her script a draft carries (REV-03); nothing for words only, or while the server does not say it. */
export function offerOf(step: DraftScriptStepView | null | undefined): DraftOffer {
  if (step === null || step === undefined) return { title: null, step: null, media: false, price: null };
  const price = step.priceMinor === 0 ? null : euros(step.priceMinor);
  const named = step.stepName ?? step.scriptName;
  return {
    title: price === null ? null : `Propose ${named === null ? 'son média' : `« ${named} »`} à ${price}`,
    step: `${step.scriptName ?? 'Son script'}, étape ${String(step.stepIndex + 1)}`,
    media: step.hasMedia,
    price,
  };
}

/** The codes a refusal names; one this screen does not know yet is left out, never shown raw. */
const GuardsSchema = z.object({ guards: z.array(z.string()) });

/** Why an approval, a refusal or a takeover did not go through: the draft stays as it was, the sentence says why. */
export function decisionError(status: number, body: unknown): string {
  const error = ApiErrorSchema.safeParse(body);
  const code = error.success ? error.data.error.code : null;
  if (code === 'draft_unprocessable') {
    const guards = GuardsSchema.safeParse(error.success ? error.data.error.details : null);
    const found = guards.success
      ? guards.data.guards.flatMap((raw) => {
          const guard = GuardCodeSchema.safeParse(raw);
          return guard.success ? [GUARD_LABELS[guard.data]] : [];
        })
      : [];
    return found.length === 0
      ? 'Ce message ne peut pas partir : une garde le bloque. Retouche-le ou refuse-le.'
      : `Ce message ne peut pas partir : ${[...new Set(found)].join(', ')}. Retouche-le ou refuse-le.`;
  }
  if (code === 'script_step_cut_unprocessable')
    return 'Ce message porte une étape payante que ses limites interdisent maintenant (soin, ventes gelées, âge en doute ou « ne plus lui écrire »). Refuse-le et réponds-lui sans l’étape.';
  if (code === 'persona_inactive_unprocessable')
    return 'Ce message ne peut pas partir : cette créatrice n’a pas de persona active. Active une version dans Créatrices › Persona.';
  if (code === 'age_in_doubt_conflict') return AGE_IN_DOUBT_TEXT;
  if (code === 'creator_archived_conflict')
    return 'Cette créatrice est archivée : rien ne part en son nom. Rouvre-la dans Créatrices pour reprendre.';
  if (code === KILL_SWITCH_CODE)
    return 'L’arrêt est actif : rien ne part tant qu’il n’est pas levé sur le Dashboard.';
  if (code === 'session_expired_conflict')
    return 'La session Reveal a expiré : rien ne part tant qu’elle n’est pas reconnectée depuis l’extension.';
  if (code === 'draft_conflict' || code === 'transition_conflict')
    return 'La conversation a changé entre-temps : ce brouillon n’attend plus de décision.';
  if (code === 'message_withdraw_conflict') return 'Ce message ne peut plus être retiré d’ici.';
  if (code === 'send_settled_conflict') return 'On sait déjà si ce message est parti.';
  if (status === 400)
    return 'Ce message ne peut pas partir tel quel : une bulle est vide ou trop longue (2 000 caractères au plus, 10 bulles au plus).';
  if (status === 401) return 'Ta session a expiré : reconnecte-toi.';
  // The owner sees everything and a creator has no button: a 403 is a chatter whose shift or handover closed.
  if (status === 403)
    return 'Cette conversation n’est plus ouverte pour toi (shift terminé ou passation rendue).';
  if (status === 404) return 'Cette conversation ou ce brouillon n’existe plus.';
  return 'Le serveur ne répond pas : rien n’a changé. Réessaie dans un instant.';
}

/** The refusals of a gesture someone else, or the conversation itself, settled first. */
const MOVED_ON: ReadonlySet<string> = new Set([
  'draft_conflict',
  'transition_conflict',
  'message_withdraw_conflict',
  'send_settled_conflict',
]);

/**
 * The decision came too late: the draft was decided elsewhere, the conversation moved on or is gone. What shows is
 * out of date, and the reader reads it again at once.
 */
export function isOutdated(status: number, body: unknown): boolean {
  const error = ApiErrorSchema.safeParse(body);
  const code = error.success ? error.data.error.code : null;
  return (code !== null && MOVED_ON.has(code)) || status === 404;
}

/**
 * The care mode's banner title (ADR 0088, trou béant 4): since which day, and for how long once it lasts, so that an
 * episode forgotten for weeks is seen at a glance.
 */
export function careSinceText(since: string, now: Date, timeZone: string = viewerZone()): string {
  const day = dayOf(since, timeZone);
  const days = daysFrom(day, dayOf(now, timeZone));
  if (days <= 0) return 'Mode soin depuis aujourd’hui';
  if (days === 1) return 'Mode soin depuis hier';
  return `Mode soin depuis le ${longDay(day)} (${String(days)} jours)`;
}
