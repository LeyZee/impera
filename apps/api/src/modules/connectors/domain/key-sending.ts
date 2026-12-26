import type { SalesFeedFailure } from './sales-feed';

/**
 * How long the platform remembers a message's key (seven days for Reveal), a day kept aside: past it, the same request
 * would be a second message.
 */
export const REPLAY_WINDOW_MS = 6 * 24 * 3_600_000;

/** What the platform said of a message asked with the agency key. */
type KeySendAnswer =
  /** It took it; its id when the answer named one, which the caller checks against the conversation. */
  | { readonly kind: 'taken'; readonly messageId: string | null }
  /** The same request is still being handled there: ask again in a moment. */
  | { readonly kind: 'in_progress' }
  /** Its moderation refuses these words: the fan never gets them, and asking again changes nothing. */
  | { readonly kind: 'text_refused' }
  | { readonly kind: 'failed'; readonly failure: SalesFeedFailure };

/** Her words sent with the agency key (ADR 0213 § 7). */
export interface KeyMessageSender {
  /** The same `idempotencyKey` (a UUID) never makes two messages while the platform remembers it. */
  sendText(platformConversationId: string, text: string, idempotencyKey: string): Promise<KeySendAnswer>;
}
