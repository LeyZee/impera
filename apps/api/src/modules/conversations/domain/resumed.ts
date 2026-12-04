/**
 * A fan « repris » (Charles, 03/12/2026): his conversation existed before Impera first read her account, so people
 * followed him first. Read by code from what is stored, never by a model.
 *
 * 1. The platform's reading, made once by the poll (`fans.resumed`): his conversation started before her account's
 *    first read. When it was made, it decides, either way: the platform dates the conversation itself.
 * 2. Until it is made (a poll that could not read it, a fan stored before 03/12): a message of his conversation dated
 *    before her account's first read (read by that first poll, so there before Impera), or a pay-per-view he bought in
 *    her sales register before the first message Impera holds of him (a chatter sold it to him before).
 */
export interface ResumedSignals {
  /** The poll's reading (`fans.resumed`); `null`, not made yet. */
  readonly read: boolean | null;
  /** His seniority as the platform gave it (`fans.platform_since`). */
  readonly platformSince: Date | null;
  /** The first message Impera holds of his conversation, by the platform's date. */
  readonly firstMessageAt: Date | null;
  /** Her account's first read by Impera (`platform_accounts.first_poll_at`); `null`, never read. */
  readonly firstPollAt: Date | null;
  /** A pay-per-view of his in her register before `firstMessageAt` (any, when Impera holds no message of his). */
  readonly boughtBefore: boolean;
}

/** Resumed, with his seniority as the platform gave it; `undefined`, he is not. */
export function resumedOf(signals: ResumedSignals): { readonly platformSince: Date | null } | undefined {
  const resumed =
    signals.read ??
    ((signals.firstMessageAt !== null &&
      signals.firstPollAt !== null &&
      signals.firstMessageAt.getTime() < signals.firstPollAt.getTime()) ||
      signals.boughtBefore);
  return resumed ? { platformSince: signals.platformSince } : undefined;
}
