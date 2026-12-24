import { createHash } from 'node:crypto';

import type {
  ConversationId,
  Currency,
  MessageId,
  PlatformAccountId,
  SeenFaultCode,
  ShiftId,
  TeamMemberId,
} from '@impera/contracts';

import type { MessageSender } from './message-sender';

/**
 * What the code sees of a shift by itself (ADR 0170 § 42), pure and with no call to a model: two faults that the
 * messages alone prove, and the shift's best sale. Only a message its author signed counts (§ 7): never the agent's, an
 * automation's nor an unattributed one, and never one that may be a mass message. What needs one of the method's
 * numbers (a delay, a threshold) is not here: it waits for its setting.
 */

/** A message of the creator's side that carries a price or a media, as the review reads it. */
export interface ReviewedMessage {
  readonly id: MessageId;
  readonly conversationId: ConversationId;
  readonly platformAccountId: PlatformAccountId;
  readonly at: Date;
  readonly sender: MessageSender;
  /** Null or zero: free. */
  readonly priceMinor: number | null;
  readonly currency: Currency | null;
  readonly isPaid: boolean;
  /** The platform's ids of the media it carries. */
  readonly mediaRefs: readonly string[];
  /** The same content went to another fan at the same moment: it may be a mass message. */
  readonly maybeMass: boolean;
}

export interface ReviewedShift {
  readonly id: ShiftId;
  readonly memberId: TeamMemberId;
  readonly platformAccountId: PlatformAccountId;
  readonly startsAt: Date;
  readonly endsAt: Date;
}

export interface SeenRemark {
  readonly id: string;
  readonly kind: 'fault' | 'well_done';
  readonly faultCode: SeenFaultCode | null;
  readonly memberId: TeamMemberId;
  readonly shiftId: ShiftId;
  readonly conversationId: ConversationId;
  /** The messages it quotes, oldest first; the last is the one it is about. */
  readonly messageIds: readonly MessageId[];
  readonly occurredAt: Date;
  readonly earned: { readonly minor: number; readonly currency: Currency } | null;
}

/**
 * The remark's id, the same at each reading: what the code saw, about that message. A version 8 UUID (RFC 9562, its
 * content free), so that a decision, a contest and its ruling always name the same remark.
 */
export function seenRemarkId(what: SeenFaultCode | 'well_done', about: MessageId): string {
  const hex = createHash('sha256').update(`${what}:${about}`).digest('hex');
  const variant = ((Number.parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const isOffer = (message: ReviewedMessage): boolean => message.priceMinor !== null && message.priceMinor > 0;

/** He holds the media of this message: it was free, or he bought it. */
const isHis = (message: ReviewedMessage): boolean => !isOffer(message) || message.isPaid;

export function seenRemarks(
  messages: readonly ReviewedMessage[],
  shifts: readonly ReviewedShift[],
): readonly SeenRemark[] {
  const conversations = new Map<ConversationId, ReviewedMessage[]>();
  for (const message of [...messages].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    const thread = conversations.get(message.conversationId);
    if (thread === undefined) conversations.set(message.conversationId, [message]);
    else thread.push(message);
  }

  /** The shift its author wrote it on; none when he wrote out of his hours, or when it may be a mass message. */
  const shiftOf = (message: ReviewedMessage): ReviewedShift | undefined => {
    const { sender } = message;
    if (sender.kind !== 'chatter' || message.maybeMass) return undefined;
    return shifts.find(
      (shift) =>
        shift.memberId === sender.memberId &&
        shift.platformAccountId === message.platformAccountId &&
        message.at >= shift.startsAt &&
        message.at < shift.endsAt,
    );
  };

  const remarks: SeenRemark[] = [];
  const best = new Map<ShiftId, { readonly message: ReviewedMessage; readonly shift: ReviewedShift }>();
  const add = (
    what: SeenFaultCode,
    shift: ReviewedShift,
    message: ReviewedMessage,
    before: ReviewedMessage,
  ): void => {
    remarks.push({
      id: seenRemarkId(what, message.id),
      kind: 'fault',
      faultCode: what,
      memberId: shift.memberId,
      shiftId: shift.id,
      conversationId: message.conversationId,
      messageIds: [before.id, message.id],
      occurredAt: message.at,
      earned: null,
    });
  };

  for (const thread of conversations.values()) {
    for (const [index, message] of thread.entries()) {
      if (!isOffer(message)) continue;
      const shift = shiftOf(message);
      if (shift === undefined) continue;
      const earlier = thread.slice(0, index);

      const unopened = earlier.findLast(
        (one) => isOffer(one) && !one.isPaid && shiftOf(one)?.id === shift.id,
      );
      if (unopened !== undefined && !message.isPaid)
        add('fault.offer_after_unopened', shift, message, unopened);

      const received = earlier.findLast(
        (one) => isHis(one) && one.mediaRefs.some((ref) => message.mediaRefs.includes(ref)),
      );
      if (received !== undefined) add('fault.media_already_received', shift, message, received);

      if (message.isPaid) {
        const held = best.get(shift.id);
        if (held === undefined || (message.priceMinor ?? 0) > (held.message.priceMinor ?? 0))
          best.set(shift.id, { message, shift });
      }
    }
  }

  for (const { message, shift } of best.values())
    remarks.push({
      id: seenRemarkId('well_done', message.id),
      kind: 'well_done',
      faultCode: null,
      memberId: shift.memberId,
      shiftId: shift.id,
      conversationId: message.conversationId,
      messageIds: [message.id],
      occurredAt: message.at,
      earned:
        message.priceMinor === null || message.currency === null
          ? null
          : { minor: message.priceMinor, currency: message.currency },
    });
  return remarks.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
}
