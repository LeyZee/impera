import type {
  MessageAuthor,
  MessageDirection,
  MessageOrigin,
  SenderLabelAttribution,
  SenderLabelTarget,
  TeamMemberId,
} from '@impera/contracts';

/**
 * Who wrote a message, as the chatters' review reads it (ADR 0170 §§ 7 and 40). Four origins on the creator's side:
 *
 * - the agent: a message Impera sent (`author = 'ai'`), or a name the owner linked to the agent;
 * - an automation of the platform: her welcome or her reminder, recognised by the connector (`origin`, ADR 0110);
 * - a chatter: a human message whose name exactly one of the owner's links gives to a member;
 * - unattributed: a human message with no name, a name nobody linked, or one linked to several members. It is never
 *   counted against anyone; nothing is deduced from the planning or from a resemblance of names.
 *
 * Mass messages: the platform does not say yet whether a message went to many fans (Reveal's message `type` was only
 * seen as `default` and `tips`; its Mass DM id is given on a bundle of the purchase history only). Until it does, a
 * human message carries `mass: 'unknown'`, never a guess: what reads a chatter's messages must not take a copied text
 * as proof of a fault while it may be a Mass DM.
 */
export type MessageSender =
  | { readonly kind: 'fan' }
  | { readonly kind: 'agent'; readonly by: 'impera' | 'link' }
  | { readonly kind: 'automation'; readonly origin: AutomationOrigin }
  | { readonly kind: 'chatter'; readonly memberId: TeamMemberId; readonly mass: 'unknown' }
  | {
      readonly kind: 'unattributed';
      readonly reason: 'no_label' | 'unknown_label' | 'ambiguous_label' | 'set_aside';
      readonly mass: 'unknown';
    };

type AutomationOrigin = Extract<MessageOrigin, 'welcome' | 'expiration_reminder'>;

/** What the review needs of a stored message. */
export interface SenderMessage {
  readonly direction: MessageDirection;
  readonly author: MessageAuthor;
  readonly origin: MessageOrigin | null;
  readonly senderLabel: string | null;
}

/** The owner's links of one name, on the message's platform: zero, one or several. */
export type LabelLinks = readonly SenderLabelTarget[];

/**
 * What the owner's links make of a name: exactly one link names its author; none, or several (two members, or a member
 * and the agent), leave it unattributed. The same link posed twice is one link (the table keeps it once). A name set aside names nobody: it is unattributed, and any other link of it wins.
 */
export function attributionOf(links: LabelLinks): SenderLabelAttribution {
  const [only, ...others] = links.flatMap((link) => (link.kind === 'none' ? [] : [link]));
  if (only === undefined)
    return { kind: 'unattributed', reason: links.length > 0 ? 'set_aside' : 'unknown_label' };
  if (others.length > 0) return { kind: 'unattributed', reason: 'ambiguous_label' };
  return only.kind === 'agent' ? { kind: 'agent' } : { kind: 'chatter', memberId: only.memberId };
}

function isAutomation(origin: MessageOrigin | null): origin is AutomationOrigin {
  return origin === 'welcome' || origin === 'expiration_reminder';
}

/**
 * Who wrote `message`, given the owner's links of its name (empty when it has none). Computed at each reading, never
 * kept: a link removed or changed by the owner re-attributes, or un-attributes, every past message of that name.
 */
export function senderOf(message: SenderMessage, links: LabelLinks): MessageSender {
  if (message.direction === 'inbound' || message.author === 'fan') return { kind: 'fan' };
  if (message.author === 'ai') return { kind: 'agent', by: 'impera' };
  // A chatter who types her welcome word for word is read as the automation: the safe way, never a fault of his.
  if (isAutomation(message.origin)) return { kind: 'automation', origin: message.origin };
  if (message.senderLabel === null) return { kind: 'unattributed', reason: 'no_label', mass: 'unknown' };
  const attribution = attributionOf(links);
  switch (attribution.kind) {
    case 'agent':
      return { kind: 'agent', by: 'link' };
    case 'chatter':
      return { kind: 'chatter', memberId: attribution.memberId, mass: 'unknown' };
    case 'unattributed':
      return { kind: 'unattributed', reason: attribution.reason, mass: 'unknown' };
  }
}
