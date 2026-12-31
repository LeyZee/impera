import type { SalesFeedFailure, SalesFeedResult } from './sales-feed';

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

/** One message as it leaves with the key: her words, and the media sold or offered with them. */
export interface KeyOutgoing {
  readonly text: string;
  readonly bundle: {
    /** In euro cents; 0 offers the media. */
    readonly priceMinor: number;
    readonly mediaIds: readonly string[];
    readonly teasingMediaIds: readonly string[];
  } | null;
}

/** A script step as the platform holds it now. */
interface KeyStep {
  readonly text: string;
  readonly priceMinor: number;
  readonly mediaIds: readonly string[];
  readonly teasingMediaIds: readonly string[];
  readonly isDiscounted: boolean;
  /** A GIF goes with it, which a message sent with the key cannot carry. */
  readonly hasGif: boolean;
}

/** Her messages sent with the sending key, which reads nothing (ADR 0213 §§ 7 and 8). */
export interface KeyMessageSender {
  /** The same `idempotencyKey` (a UUID) never makes two messages while the platform remembers it. */
  send(platformConversationId: string, message: KeyOutgoing, idempotencyKey: string): Promise<KeySendAnswer>;
  /** Takes a message of hers back from his conversation; never one of his, nor a media he bought. */
  withdraw(platformConversationId: string, messageId: string): Promise<SalesFeedResult<null>>;
  /** « En train d'écrire », a few seconds long. */
  showTyping(platformConversationId: string): Promise<SalesFeedResult<null>>;
}

/** What an answer needs to read first, with the reading key. */
export interface KeyMessageReader {
  /** The step of one of her scripts; `null` when the platform holds it no more. */
  readStep(platformModelId: string, stepRef: string): Promise<SalesFeedResult<KeyStep | null>>;
  /**
   * The picture of the story this message of his answers, by a link that lives a few minutes; `null` when the message
   * is no longer among the latest, answers no story, or its picture is gone.
   */
  storyPicture(platformConversationId: string, messageId: string): Promise<SalesFeedResult<string | null>>;
}
