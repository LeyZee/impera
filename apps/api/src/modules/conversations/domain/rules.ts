import type {
  ConversationState,
  DraftStatus,
  FanAvailabilityRecord,
  FanAvailabilitySignal,
  FanFlags,
} from '@impera/contracts';

import type { LastVisit } from './ports';

/** Default wait after the last fan message before answering, so that three messages get one answer. */
export const DEFAULT_DEBOUNCE_SECONDS = 45;
const MIN_DEBOUNCE_SECONDS = 30;
const MAX_DEBOUNCE_SECONDS = 90;

/** The persona may set its own pace; it stays within the bounds message-flow.md §1 gives. */
export function debounceFor(persona?: { readonly debounceSeconds?: number }): number {
  const wanted = persona?.debounceSeconds ?? DEFAULT_DEBOUNCE_SECONDS;
  return Math.min(MAX_DEBOUNCE_SECONDS, Math.max(MIN_DEBOUNCE_SECONDS, wanted));
}

/**
 * How long he stays silent before she starts on her answer (Charles, 23/12/2026): an answer takes about as long to write
 * as the usual wait itself, so she writes during it. Never sooner on his side: `waitLeftMs`.
 */
export const PREPARE_AFTER_SECONDS = 15;

/**
 * What is left of the usual wait after his last message once her answer is ready: a burst still gets one answer. Zero
 * once the wait is over; never more than the whole wait, whatever the clocks say.
 */
export function waitLeftMs(lastInboundAt: Date | null, now: Date): number {
  if (lastInboundAt === null) return 0;
  const wait = debounceFor() * 1_000;
  return Math.min(wait, Math.max(0, lastInboundAt.getTime() + wait - now.getTime()));
}

/** Her answers to one fan in an hour at her usual pace; past them she slows down, and never stops. */
const REPLIES_PER_HOUR_BEFORE_SLOWING = 60;
/** Slowed down: one answer every three minutes. */
const SLOWED_REPLY_SECONDS = 180;

/**
 * When she starts on the answer to his message: after a short silence (`PREPARE_AFTER_SECONDS`); and, once she has
 * answered him 60 times within the hour, not before three minutes after her last answer. The slow pace is counted
 * from her last answer, not from his last message: a fan who never stops writing still gets his answer.
 */
export function respondAt(input: {
  readonly now: Date;
  readonly repliesLastHour: number;
  readonly lastReplyAt: Date | null;
}): Date {
  const usual = input.now.getTime() + PREPARE_AFTER_SECONDS * 1_000;
  if (input.repliesLastHour < REPLIES_PER_HOUR_BEFORE_SLOWING || input.lastReplyAt === null) {
    return new Date(usual);
  }
  return new Date(Math.max(usual, input.lastReplyAt.getTime() + SLOWED_REPLY_SECONDS * 1_000));
}

/** What one fan message keeps of its words and of its media: beyond, it is cut, never refused. */
const FAN_TEXT_MAX_CHARS = 4_000;
export const FAN_MEDIA_MAX = 20;

/** His words, cut at 4 000 characters without splitting a character in two. */
export function boundFanText(text: string): string {
  if (text.length <= FAN_TEXT_MAX_CHARS) return text;
  const cut = text.slice(0, FAN_TEXT_MAX_CHARS);
  const last = cut.charCodeAt(cut.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

export interface SendCheck {
  readonly draftStatus: DraftStatus;
  readonly draftCreatedAt: Date;
  readonly conversationState: ConversationState;
  /** The latest fan message, if any. */
  readonly lastInboundAt: Date | null;
}

/** How far back the guards read what she already sent (P3-13): the conversation's last twenty messages. */
export const GUARD_HISTORY_MESSAGES = 20;

/**
 * Invariant 3 of message-flow.md §8: a draft leaves only if it was approved, the conversation is sending it, and
 * no fan message arrived after it was written (the answer would ignore it).
 */
export function canSend(check: SendCheck): boolean {
  const isApproved = check.draftStatus === 'approved' || check.draftStatus === 'edited';
  const isStale = check.lastInboundAt !== null && check.lastInboundAt > check.draftCreatedAt;
  return isApproved && check.conversationState === 'sending' && !isStale;
}

/**
 * The fan's last message has no answer yet: nothing left after it. A follow-up (P3-10) answers no message, so a
 * conversation whose last word is hers never counts as waiting.
 */
export function fanAwaitsAnswer(conversation: {
  readonly lastInboundAt: Date | null;
  readonly lastOutboundAt: Date | null;
}): boolean {
  const { lastInboundAt, lastOutboundAt } = conversation;
  return lastInboundAt !== null && (lastOutboundAt === null || lastOutboundAt < lastInboundAt);
}

/**
 * A message of the creator's side answers his last message only if nothing of his came after it on the platform: the
 * dates are the platform's, never the order the messages reached us. A history read late (his first message brings
 * the older thread with it) never answers him with a message from before his (recette REV-04).
 */
export function answersHisLastMessage(
  history: readonly { readonly direction: 'inbound' | 'outbound'; readonly at: Date }[],
  sentAt: Date,
): boolean {
  return !history.some((message) => message.direction === 'inbound' && message.at > sentAt);
}

/** One key per bubble, so a retried send never posts the same bubble twice (invariant 4). */
export function bubbleIdempotencyKey(draftId: string, index: number): string {
  return `${draftId}:${String(index)}`;
}

const HOUR_MS = 3_600_000;

/** A follow-up due: which delay of the persona, and when. */
export interface FollowUpSlot {
  readonly step: number;
  readonly runAt: Date;
}

/**
 * The next follow-up after her message reached him (P3-10): the first delay of `persona.follow_ups`, counted from his
 * last message (`anchor`), that is still ahead. None past the last delay, nor without any message of his: she never
 * writes first.
 */
export function nextFollowUp(
  anchor: Date | null,
  delaysHours: readonly number[],
  now: Date,
  notBefore: Date | null = null,
): FollowUpSlot | null {
  if (anchor === null) return null;
  const step = delaysHours.findIndex((hours) => anchor.getTime() + hours * HOUR_MS > now.getTime());
  const hours = delaysHours[step];
  if (hours === undefined) return null;
  const due = anchor.getTime() + hours * HOUR_MS;
  return { step, runAt: new Date(Math.max(due, notBefore?.getTime() ?? due)) };
}

/**
 * How long she lets him be after he said goodbye (ADR 0158 § A): a night after a goodnight, a few hours after « je
 * suis occupé » or « je dois y aller ». Her hours then put the follow-up in one of her slots.
 */
const FAREWELL_QUIET_HOURS: Readonly<Partial<Record<FanAvailabilitySignal, number>>> = {
  says_goodnight: 9,
  busy_now: 3,
  leaving_soon: 3,
};

/**
 * Not before when her next follow-up may go out, when his last message (`anchor`) said goodbye; `null` otherwise. The
 * signal counts only when read on that message: one from before he wrote again says nothing of now.
 */
export function farewellNotBefore(
  availability: FanAvailabilityRecord | null,
  anchor: Date | null,
): Date | null {
  if (availability === null || anchor === null) return null;
  const { signal, at } = availability;
  const hours = signal === null ? undefined : FAREWELL_QUIET_HOURS[signal];
  if (hours === undefined || at === null || at.getTime() < anchor.getTime()) return null;
  return new Date(at.getTime() + hours * HOUR_MS);
}

/** One follow-up draft per silence and per step: a replayed job cannot write a second one. */
export function followUpIdempotencyKey(conversationId: string, anchor: Date, step: number): string {
  return `follow_up:${conversationId}:${String(anchor.getTime())}:${String(step)}`;
}

/** One word after a sale, whatever the replays (ADR 0156 § 2): keyed by the sale's line. */
export function aftercareIdempotencyKey(saleId: string): string {
  return `aftercare:${saleId}`;
}

/**
 * One draft per conversation, step and trigger (ADR 0112 § 9 bis): a job replayed never writes a message after the
 * media twice. The step is named by its rank and its ref: a branch that left is the one its message follows.
 */
export function afterMediaIdempotencyKey(
  conversationId: string,
  target: { readonly scriptRef: string; readonly stepIndex: number; readonly trigger: string },
): string {
  return `script-after-media:${conversationId}:${target.scriptRef}:${String(target.stepIndex)}:${target.trigger}`;
}

/** Its job's key: one queued per conversation, step and trigger. */
export function afterMediaJobKey(
  conversationId: string,
  target: { readonly scriptRef: string; readonly stepIndex: number; readonly trigger: string },
): string {
  return `conversation.script_after_media:${conversationId}:${target.scriptRef}:${String(target.stepIndex)}:${target.trigger}`;
}

/** The delays she set for the messages after a step's media, in seconds (ADR 0112 § 9 bis). */
interface AfterMediaDelays {
  readonly enabled: boolean;
  readonly justAfterSeconds: number | null;
  readonly unreadSeconds: number | null;
  readonly readNotBoughtSeconds: number | null;
}

/**
 * When each message after a step's media is due, from when the step left (ADR 0112 § 9 bis): « juste après » at its
 * delay; the one nudge of a paid step at the earlier of « pas lu » and « lu, pas acheté » (which of the two texts it
 * says is read when it runs). Off, or a delay unset: none of it. Pure.
 */
export function afterMediaRuns(
  setting: AfterMediaDelays,
  sentAt: Date,
  paid: boolean,
): readonly { readonly trigger: 'just_after' | 'nudge'; readonly runAt: Date }[] {
  if (!setting.enabled) return [];
  const at = (seconds: number) => new Date(sentAt.getTime() + seconds * 1_000);
  const nudges = [setting.unreadSeconds, setting.readNotBoughtSeconds].filter(
    (seconds): seconds is number => seconds !== null,
  );
  return [
    ...(setting.justAfterSeconds === null
      ? []
      : [{ trigger: 'just_after' as const, runAt: at(setting.justAfterSeconds) }]),
    ...(paid && nudges.length > 0 ? [{ trigger: 'nudge' as const, runAt: at(Math.min(...nudges)) }] : []),
  ];
}

/**
 * The platform says « last seen » a little late: seen this shortly before her message, he may well have read it live.
 */
const LAST_VISIT_SLACK_MS = 10 * 60_000;
/** A follow-up waiting for his return is looked at again after as long as he has been away, within these bounds. */
const RETURN_CHECK_MIN_MS = 6 * HOUR_MS;
const RETURN_CHECK_MAX_MS = 24 * HOUR_MS;
/** Away this long, he is no longer waited for: the follow-up is dropped. */
const RETURN_WAIT_MAX_MS = 30 * 24 * HOUR_MS;

/**
 * A follow-up to a fan who has not come back since her last message would only pile up under it (Charles 25/12/2026):
 * it waits for his return. `null`: he came back, or the platform does not say; a time: when to look again; `gone`: too
 * long. What the platform said is true up to `readAt` only: read before her message, it says nothing.
 */
export function awaitsReturn(
  visit: LastVisit | null,
  lastOutboundAt: Date | null,
  now: Date,
): Date | 'gone' | null {
  if (visit === null || lastOutboundAt === null) return null;
  const sent = lastOutboundAt.getTime();
  if (visit.readAt.getTime() <= sent) return null;
  if (visit.lastOnlineAt.getTime() >= sent - LAST_VISIT_SLACK_MS) return null;
  const away = now.getTime() - sent;
  if (away >= RETURN_WAIT_MAX_MS) return 'gone';
  return new Date(now.getTime() + Math.min(RETURN_CHECK_MAX_MS, Math.max(RETURN_CHECK_MIN_MS, away)));
}

const MINUTE_MS = 60_000;
const DEFERRED_RESPOND_MIN_MINUTES = 5;
const DEFERRED_RESPOND_MAX_MINUTES = 25;

/**
 * When her deferred answer is tried again (P3-11), or `null` when the engine asked for none or out of bounds: not
 * before 5 minutes, and never after 25, so the « À traiter » net of 30 minutes always comes after it.
 */
export function deferredRespondAt(retryAt: Date | undefined, now: Date): Date | null {
  if (retryAt === undefined) return null;
  const ahead = retryAt.getTime() - now.getTime();
  return ahead >= DEFERRED_RESPOND_MIN_MINUTES * MINUTE_MS &&
    ahead <= DEFERRED_RESPOND_MAX_MINUTES * MINUTE_MS
    ? retryAt
    : null;
}

/**
 * How far ahead the engine may put a follow-up off (her night, or her next reply slot, P3-14): a week of slots and a
 * day of margin. Beyond, it is cancelled.
 */
const FOLLOW_UP_RETRY_MAX_HOURS = 8 * 24;

/** The time a follow-up put off goes out again, or `null` when the engine asked for none or for too far ahead. */
export function followUpRetry(retryAt: Date | undefined, now: Date): Date | null {
  if (retryAt === undefined) return null;
  const ahead = retryAt.getTime() - now.getTime();
  return ahead > 0 && ahead <= FOLLOW_UP_RETRY_MAX_HOURS * HOUR_MS ? retryAt : null;
}

/** Why a paid step of her script may no longer leave, read again at the approval and at the send. */
export type StepCut = 'care' | 'do_not_contact' | 'sales_frozen' | 'age_disputed' | 'limits_unreadable';

/**
 * His limits as they are now, against the step a draft carries (relecture Sécurité de #812, même logique que la borne
 * 21 de l'ADR 0143): a care episode, « ne plus lui écrire », sales frozen or his age in doubt keep it from leaving,
 * whoever approved the draft and whenever. Limits that cannot be read keep it too (fail closed). `null`: it may leave.
 */
export function stepCutBy(flags: FanFlags | null, careSince: Date | null): StepCut | null {
  if (careSince !== null) return 'care';
  if (flags === null) return 'limits_unreadable';
  if (flags.doNotContact === true) return 'do_not_contact';
  if (flags.salesFrozen !== undefined) return 'sales_frozen';
  if (flags.ageDisputed !== undefined) return 'age_disputed';
  return null;
}

/** Why the system gave the hand back to the agent once his age was confirmed (ADR 0178 § 3): said in « Suivi ». */
export const AGE_CLEARED_RELEASE_REASON = 'Rendue automatiquement : son âge est confirmé, Lyah reprend.';

/**
 * Why the system gave the hand back to Lyah after she stopped and nobody took the conversation (ADR 0195 § 2): said in
 * « Suivi », and read back to allow one such resume per message of his, never two.
 */
export const AGENT_RESUME_REASON =
  'Rendue automatiquement : Lyah s’était arrêtée et personne n’a repris la conversation.';

/** Why a draft expired at the send while his age is in doubt (ADR 0178 § 2): said in « Suivi ». */
export const AGE_MUTED_REASON = 'Âge du fan en doute : personne ne lui écrit';

/**
 * Nobody writes to him from Impera while his age is in doubt, nor once « Bloquer et signaler » was decided (ADR 0178
 * § 2, Charles 03/12: « au moindre doute, ni l'IA ni les chatteurs »): no draft approved, no bubble sent, whoever wrote
 * it. Limits that cannot be read keep it too (fail closed, like `stepCutBy`). A weak signal only (`ageDisputed.weak`,
 * Charles 10/12/2026) mutes no one: Lyah writes neutral, the chatters follow their own rules, nothing paid leaves
 * (`stepCutBy`).
 */
export function ageMuted(flags: FanFlags | null): boolean {
  return (
    flags === null ||
    (flags.ageDisputed !== undefined && flags.ageDisputed.weak !== true) ||
    flags.minorReport !== undefined
  );
}

/**
 * When a media of his that could not be read is looked at again, in seconds after each failure (ADR 0199): short, a fan
 * waits. Past the last, a human answers him. A technical pace, not a rule of the agency.
 */
const MEDIA_RETRY_SECONDS = [30, 120] as const;

/** The next look at his media after `tries` that failed, or null when a human takes over. */
export function nextMediaLook(tries: number, now: Date): Date | null {
  const wait = MEDIA_RETRY_SECONDS[tries];
  return wait === undefined ? null : new Date(now.getTime() + wait * 1_000);
}
