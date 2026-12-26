/**
 * The chain of welcome messages a platform sends by itself to a new subscriber, read and replaced with the agency's key
 * (ADR 0214). Replacing puts the whole chain, so the same request twice leaves one chain; an empty one stops it.
 */
export interface PlatformWelcomeStep {
  readonly text: string;
  /** Media of her vault on the platform. They leave for free. */
  readonly mediaRefs: readonly string[];
  /** After he subscribes for the first one, after the message before it for the others. */
  readonly delaySeconds: number;
}

/** Why the platform did not answer, or refused. Never carries its words, a text or the key. */
export type PlatformWelcomeFailure =
  /** The key is dead, lacks the access, or does not cover this model. */
  | 'no_access'
  | 'text_refused'
  | 'refused'
  /** Surely not done: asked too much, it can be asked again. */
  | 'rate_limited'
  /** No answer, or one nobody can read: it says nothing of what the platform did. */
  | 'unavailable';

export type PlatformWelcomeResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly reason: PlatformWelcomeFailure };

export interface PlatformWelcomePort {
  /** The chain sent today, in order; empty, none is. */
  read(): Promise<PlatformWelcomeResult<readonly PlatformWelcomeStep[]>>;
  /** Asks for this chain instead. Accepted is not in place: only `read` says what is sent. */
  replace(steps: readonly PlatformWelcomeStep[]): Promise<PlatformWelcomeResult<null>>;
}

/** One key, one model of the platform. */
export type PlatformWelcomeOf = (platformModelId: string) => PlatformWelcomePort;
