import {
  AGENT_STOP_CAUSES,
  EVENT_PAYLOADS,
  MEDIA_UNSEEN_DETAIL,
  type AlertTrigger,
  type ConversationId,
  type CreatorAlertCode,
  type Currency,
  type HandoffCause,
} from '@impera/contracts';

/**
 * Which alert of a creator's tab an event of the outbox is (ADR 0150 § B), pure. A table of the code, never a prompt.
 * Nothing of what a fan wrote is read: only the event's kind, its cause, and the conversation to open.
 */
export interface ClassifiedAlert {
  readonly code: CreatorAlertCode;
  /** The conversation the notification opens, when the event names one. */
  readonly conversationId: ConversationId | null;
  /** A sale's amount and who made it, said in its notification: never the fan (recette 27/11, G19). */
  readonly sale?: SaleSaid;
  /**
   * A word of her persona's « Mots-clés d’alerte » (her name, her family, her places): it rings at once, even at night,
   * and she is told too, without the fan nor the word (decision of 27/11/2026).
   */
  readonly herWords?: true;
  /**
   * A relay for his age (cause `minor`, ADR 0178 § 2): nobody writes to him and nobody takes the hand, so its
   * notification says so instead of asking for someone to take the conversation (recette L08).
   */
  readonly minor?: true;
  /** A tip taken as an order's deposit was refunded (ADR 0159 § 5): its notification says so. */
  readonly depositRefunded?: true;
  /** Why a paid cam comes back to the agency (`custom_order_held`): its notification says what to do. */
  readonly heldWhy?: HeldWhy;
}

export type HeldWhy = 'paused' | 'no_show' | 'lost' | 'no_slot' | 'her_away' | 'unsaid';

/** Whether what set an alert off is one of her persona's words (the system's `keyword`), not one of her own alerts. */
const isHerWord = (trigger: AlertTrigger | undefined): boolean =>
  trigger?.alert.kind === 'system' && trigger.alert.code === 'keyword';

/** What a sale's notification says of it: what the fan paid, and whether the agent, a member or nobody known sold. */
export interface SaleSaid {
  readonly grossMinor: number;
  readonly currency: Currency;
  readonly by: 'agent' | 'member' | 'unknown';
  /** The member who sold, when one did: his name is read when the notification goes (recette 27/11, G19). */
  readonly memberId: string | null;
}

/** The human relays for safety (ADR 0150 § 6): locked on « reçoit » for every role. */
export const SAFETY_HANDOFF_CAUSES = [
  'minor',
  'non_consent',
  'distress',
  'meeting',
  'manipulation',
] as const satisfies readonly HandoffCause[];
const SAFETY_CAUSES: ReadonlySet<HandoffCause> = new Set(SAFETY_HANDOFF_CAUSES);
const AGENT_STOPPED_CAUSES: ReadonlySet<HandoffCause> = new Set(AGENT_STOP_CAUSES);

function handoffAlert(cause: HandoffCause): CreatorAlertCode | null {
  if (SAFETY_CAUSES.has(cause)) return 'safety_handoff';
  if (cause === 'identity_doubt') return 'identity_doubt';
  if (cause === 'keyword' || cause === 'custom_alert') return 'her_alerts';
  // A custom order is something sold outside the scripts, asked by the fan (ADR 0150 § 12).
  if (cause === 'custom_order') return 'offer_proposed';
  // Lyah stopped by the system, not for a human's case (ADR 0195 § 1): somebody must know, a fan waits.
  if (AGENT_STOPPED_CAUSES.has(cause)) return 'agent_stopped';
  return null;
}

/** The event types this router reads; any other is skipped without being parsed. */
export const ROUTED_EVENT_TYPES = [
  'handoff_requested',
  'alert_triggered',
  'sale_detected',
  'budget_threshold_crossed',
  'ai_credits_low',
  'session_state_changed',
  'scripts_exhausted',
  'offer_proposed',
  'account_uncovered',
  'shift_not_taken',
  'custom_order_deposit_recognized',
  'custom_order_deposit_refunded',
  'custom_order_unanswered',
  'custom_order_held',
  'custom_order_late',
] as const;

/** The alert an event is, or null when it is none of the tab's (or its payload does not read). */
export function classifyEvent(type: string, payload: unknown): ClassifiedAlert | null {
  switch (type) {
    case 'handoff_requested': {
      const parsed = EVENT_PAYLOADS.handoff_requested.safeParse(payload);
      if (!parsed.success) return null;
      // A media she could not see stops her like an outage does (ADR 0195 § 1): somebody must know, a fan waits.
      const unseen =
        parsed.data.cause === 'other' && parsed.data.detail?.includes(MEDIA_UNSEEN_DETAIL) === true;
      const code = unseen ? 'agent_stopped' : handoffAlert(parsed.data.cause);
      if (code === null) return null;
      const { conversationId, trigger, cause } = parsed.data;
      return {
        code,
        conversationId,
        ...(isHerWord(trigger) && { herWords: true as const }),
        ...(cause === 'minor' && { minor: true as const }),
      };
    }
    case 'alert_triggered': {
      const parsed = EVENT_PAYLOADS.alert_triggered.safeParse(payload);
      if (!parsed.success) return null;
      const { alert } = parsed.data.trigger;
      const conversationId = parsed.data.conversationId;
      if (isHerWord(parsed.data.trigger)) return { code: 'her_alerts', conversationId, herWords: true };
      if (alert.kind === 'custom') return { code: 'her_alerts', conversationId };
      if (alert.code === 'identity_doubt') return { code: 'identity_doubt', conversationId };
      if (alert.code === 'script_price') return { code: 'script_price', conversationId };
      // A service the fan asks for (call, cam, voice, custom content): an offer outside the scripts (§ 12).
      return { code: 'offer_proposed', conversationId };
    }
    case 'sale_detected': {
      const parsed = EVENT_PAYLOADS.sale_detected.safeParse(payload);
      if (!parsed.success) return { code: 'sale', conversationId: null };
      const { grossInclVatMinor, currency, seller } = parsed.data;
      const by = seller.kind === 'agent' ? 'agent' : seller.kind === 'member' ? 'member' : 'unknown';
      const memberId = seller.kind === 'member' ? seller.memberId : null;
      return {
        code: 'sale',
        conversationId: null,
        sale: { grossMinor: grossInclVatMinor, currency, by, memberId },
      };
    }
    case 'budget_threshold_crossed':
    case 'ai_credits_low':
      return { code: 'ai_budget', conversationId: null };
    case 'session_state_changed': {
      const parsed = EVENT_PAYLOADS.session_state_changed.safeParse(payload);
      return parsed.success && parsed.data.to === 'expired' && parsed.data.from !== 'expired'
        ? { code: 'session_expired', conversationId: null }
        : null;
    }
    case 'scripts_exhausted': {
      const parsed = EVENT_PAYLOADS.scripts_exhausted.safeParse(payload);
      return parsed.success
        ? { code: 'scripts_exhausted', conversationId: parsed.data.conversationId }
        : null;
    }
    case 'offer_proposed': {
      const parsed = EVENT_PAYLOADS.offer_proposed.safeParse(payload);
      return parsed.success ? { code: 'offer_proposed', conversationId: parsed.data.conversationId } : null;
    }
    case 'account_uncovered':
      return EVENT_PAYLOADS.account_uncovered.safeParse(payload).success
        ? { code: 'uncovered_account', conversationId: null }
        : null;
    case 'shift_not_taken':
      return EVENT_PAYLOADS.shift_not_taken.safeParse(payload).success
        ? { code: 'shift_not_taken', conversationId: null }
        : null;
    case 'custom_order_deposit_recognized':
      return EVENT_PAYLOADS.custom_order_deposit_recognized.safeParse(payload).success
        ? { code: 'custom_order_deposit', conversationId: null }
        : null;
    case 'custom_order_deposit_refunded':
      return EVENT_PAYLOADS.custom_order_deposit_refunded.safeParse(payload).success
        ? { code: 'custom_order_deposit', conversationId: null, depositRefunded: true }
        : null;
    case 'custom_order_held': {
      const read = EVENT_PAYLOADS.custom_order_held.safeParse(payload);
      return read.success
        ? { code: 'custom_order_held', conversationId: null, heldWhy: read.data.why }
        : null;
    }
    case 'custom_order_late':
      return EVENT_PAYLOADS.custom_order_late.safeParse(payload).success
        ? { code: 'custom_order_late', conversationId: null }
        : null;
    case 'custom_order_unanswered':
      return EVENT_PAYLOADS.custom_order_unanswered.safeParse(payload).success
        ? { code: 'custom_order_unanswered', conversationId: null }
        : null;
    default:
      return null;
  }
}
