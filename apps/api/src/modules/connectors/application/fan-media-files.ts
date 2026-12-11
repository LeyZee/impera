import type { CreatorId, PlatformAccountId } from '@impera/contracts';

import { ConnectorError } from '../domain/platform-connector';
import type { AccountStore, Clock, JobLogger } from '../domain/ports';

import { recordConnectorFailure } from './failures';
import { loadActiveAccount } from './poll';
import type { ConnectorResolver } from './resolver';

/** One file a fan sent, named as `fetchMessages` gave it (ADR 0199). */
interface FanMediaAsk {
  readonly creatorId: CreatorId;
  readonly platformAccountId: PlatformAccountId;
  readonly platformConversationId: string;
  readonly platformMessageId: string;
  readonly platformMediaId: string;
  /** A fixed name in a folder the caller made for this file alone, and removes, read or not. */
  readonly path: string;
  readonly correlationId: string;
}

/**
 * What became of a read, as for a vault file (ADR 0113 § 2 to 4). `unavailable`: the account cannot be read now.
 * `later`: this file failed for a while. `gone`: no such file of his in the recent pages. `unreadable`: a form we do not
 * read or a broken bound.
 */
type FanMediaOutcome =
  | { readonly status: 'fetched'; readonly bytes: number; readonly contentType: string | null }
  | { readonly status: 'unavailable'; readonly reason: string }
  | { readonly status: 'later' | 'gone' | 'unreadable' };

export interface FanMediaFiles {
  fetch(ask: FanMediaAsk, logger: JobLogger): Promise<FanMediaOutcome>;
}

/**
 * A fan's file read for the agent's sight (ADR 0199), through the resolver as the jobs read, behind the `mediaDownload`
 * flag. Never a write to the platform. A session the platform refuses stops the account and a rate limit feeds the
 * breaker, as a poll's do; a file's own failure never counts against the account.
 */
export function createFanMediaFiles(deps: {
  readonly accounts: AccountStore;
  readonly resolver: ConnectorResolver;
  readonly clock: Clock;
}): FanMediaFiles {
  return {
    async fetch(ask, logger) {
      const now = deps.clock.now();
      const account = await loadActiveAccount(
        deps,
        {
          creatorId: ask.creatorId,
          platformAccountId: ask.platformAccountId,
          correlationId: ask.correlationId,
        },
        now,
      );
      if (typeof account === 'string') return { status: 'unavailable', reason: account };
      const connector = await deps.resolver.forAccount(account);
      if (connector?.capabilities.mediaDownload !== true || connector.fetchFanMedia === undefined) {
        return { status: 'unavailable', reason: 'no media download' };
      }
      const named = (id: string) => ({ platform: account.platform, id });
      try {
        const fetched = await connector.fetchFanMedia(
          named(ask.platformConversationId),
          named(ask.platformMessageId),
          named(ask.platformMediaId),
          { path: ask.path },
        );
        return { status: 'fetched', bytes: fetched.bytes, contentType: fetched.contentType };
      } catch (error) {
        if (!(error instanceof ConnectorError)) throw error;
        switch (error.code) {
          case 'not_found':
            return { status: 'gone' };
          case 'fatal':
            return { status: 'unreadable' };
          case 'transient':
            return { status: 'later' };
          case 'session_expired':
          case 'rate_limited': {
            await recordConnectorFailure(deps.accounts, account, error, {
              meta: { correlationId: ask.correlationId, at: now },
              logger,
              jobName: 'fan_media_file',
            });
            return { status: 'unavailable', reason: error.code };
          }
        }
      }
    },
  };
}
