import {
  InstagramApiError,
  type InstagramAccount,
  type InstagramAccountStore,
  type InstagramAuth,
  type InstagramReaderOf,
  type InstagramStoryStore,
} from '../domain/instagram-account';
import { callsLeft, type InstagramInsightsPort, type MediaInsightStore } from '../domain/instagram-insights';

import { readMediaInsights } from './media-insights';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** The calls an account may cost in one hour: well under what Meta allows the smallest account. */
const HOURLY_CALLS = 200;
/** A token is renewed once under thirty days are left: Meta renews one at least a day old, for sixty days more. */
const REFRESH_UNDER_MS = 30 * DAY_MS;

export interface InstagramPass {
  readonly outcome: 'off' | 'done';
  readonly accounts: number;
  readonly read: number;
  readonly missed: number;
  readonly deferred: number;
  readonly calls: number;
  readonly failedAccounts: number;
}

interface PassLogger {
  info(fields: object, message: string): void;
  warn(fields: object, message: string): void;
}

/**
 * The `connector.read_instagram` job (ADR 0120 § 2), hourly: each connected account in turn, its token renewed when
 * due, its recent media read where a step is to fill, its stories online kept. Hourly so that the step of one hour is
 * filled without knowing when she publishes. One account that fails does not stop the others, and the next hour is
 * the retry. Neither a token, a name nor a caption is logged.
 */
export function createReadInstagramJob(deps: {
  readonly accounts: InstagramAccountStore | null;
  readonly auth: InstagramAuth;
  readonly readerOf: InstagramReaderOf;
  readonly insights: MediaInsightStore & InstagramStoryStore;
  readonly now: () => Date;
}): (logger: PassLogger) => Promise<InstagramPass> {
  const { accounts, auth, readerOf, insights } = deps;

  async function renewed(account: InstagramAccount, token: string, now: Date, logger: PassLogger) {
    const due =
      account.expiresAt.getTime() - now.getTime() < REFRESH_UNDER_MS &&
      now.getTime() - account.refreshedAt.getTime() >= DAY_MS;
    if (!due || accounts === null) return token;
    try {
      const next = await auth.refresh(token);
      await accounts.saveToken(account.creatorId, next, now);
      return next.accessToken;
    } catch (error) {
      if (!(error instanceof InstagramApiError)) throw error;
      // The old token still reads until its end: renewed at a later hour.
      logger.warn({ creatorId: account.creatorId, failure: error.kind }, 'instagram: token not renewed');
      return token;
    }
  }

  return async (logger) => {
    const pass = { accounts: 0, read: 0, missed: 0, deferred: 0, calls: 0, failedAccounts: 0 };
    if (accounts === null) return { outcome: 'off', ...pass };
    for (const account of await accounts.accounts()) {
      const now = deps.now();
      // An expired token reads nothing: the account turns amber until she connects again.
      if (account.accessToken === null || account.expiresAt.getTime() <= now.getTime()) continue;
      const { callsWindowStart } = account;
      const sameHour = callsWindowStart !== null && now.getTime() - callsWindowStart.getTime() < HOUR_MS;
      const windowStart = sameHour ? callsWindowStart : now;
      let calls = sameHour ? account.callsInWindow : 0;
      let failed: boolean;
      try {
        const token = await renewed(account, account.accessToken, now, logger);
        const reader = readerOf(token, () => {
          calls += 1;
          pass.calls += 1;
        });
        // The adapter's refusals reach the run as a flag: the port is watched for the one that ends the token.
        const seen = { refused: false };
        const watched: InstagramInsightsPort = {
          capabilities: reader.capabilities,
          listMedia: (since) =>
            reader.listMedia(since).catch((error: unknown) => {
              if (error instanceof InstagramApiError && error.kind === 'unauthorized') seen.refused = true;
              throw error;
            }),
          readInsights: (ref) => reader.readInsights(ref),
          listLiveStories: () => reader.listLiveStories(),
        };
        const run = await readMediaInsights(
          { instagram: watched, store: insights },
          { creatorId: account.creatorId, now, callsLeft: callsLeft(calls, HOURLY_CALLS) },
        );
        pass.accounts += 1;
        pass.read += run.read;
        pass.missed += run.missed;
        pass.deferred += run.deferred;
        failed = run.failed;
        if (seen.refused) await accounts.expire(account.creatorId, now);
        else if (callsLeft(calls, HOURLY_CALLS) > 0) {
          try {
            await insights.recordStories(account.creatorId, await watched.listLiveStories(), now);
          } catch (error) {
            // Her media are read: the stories alone wait for the next hour.
            if (!(error instanceof InstagramApiError)) throw error;
            logger.warn({ creatorId: account.creatorId, failure: error.kind }, 'instagram: stories not read');
          }
        }
      } catch {
        // Hers alone: the others are still read. The error may carry a row, so only the fact is logged.
        failed = true;
        logger.warn({ creatorId: account.creatorId }, 'instagram: an account could not be read');
      }
      if (failed) pass.failedAccounts += 1;
      await accounts.recordRun(account.creatorId, {
        at: now,
        failed,
        callsWindowStart: windowStart,
        callsInWindow: calls,
      });
    }
    logger.info({ ...pass }, 'instagram read');
    return { outcome: 'done', ...pass };
  };
}
