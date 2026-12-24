import type { LiveStory } from '@impera/contracts';

import type { InstagramInsightsPort } from './instagram-insights';
import type { KeyActor } from './sales-feed';

/**
 * The connection of her Instagram account read only (ADR 0120 § 1): the agency's Meta application, the official
 * consent, the sealed token and the calls of the hour. Ports only, no network and no base.
 */

/** Why Instagram did not answer. Never carries its address, a token nor its words. */
export type InstagramFailure =
  'refused' | 'unauthorized' | 'rate_limited' | 'unavailable' | 'media_unreadable';

export class InstagramApiError extends Error {
  constructor(readonly kind: InstagramFailure) {
    super(`instagram: ${kind}`);
    this.name = 'InstagramApiError';
  }
}

interface InstagramToken {
  readonly accessToken: string;
  readonly expiresAt: Date;
}

interface InstagramGrantedToken extends InstagramToken {
  /** The stable id of the professional account, as `/me` gives it. */
  readonly accountRef: string;
  readonly username: string;
  /** The rights Meta says it granted, read again after the exchange. */
  readonly granted: readonly string[];
}

/** The official consent and its tokens. Nothing here publishes. */
export interface InstagramAuth {
  consentUrl(input: {
    readonly appId: string;
    readonly redirectUri: string;
    readonly state: string;
    readonly scopes: readonly string[];
  }): string;
  exchange(input: {
    readonly appId: string;
    readonly secret: string;
    readonly redirectUri: string;
    readonly code: string;
  }): Promise<InstagramGrantedToken>;
  refresh(accessToken: string): Promise<InstagramToken>;
}

/** Her account, read with her token. `onCall` is told of every request made, to count Meta's quota. */
export type InstagramReaderOf = (accessToken: string, onCall: () => void) => InstagramInsightsPort;

export interface InstagramAccount {
  readonly creatorId: string;
  readonly username: string;
  /** `null` when no listed encryption key opens it: she has to connect again. */
  readonly accessToken: string | null;
  readonly connectedAt: Date;
  readonly expiresAt: Date;
  readonly refreshedAt: Date;
  readonly lastReadAt: Date | null;
  /** Since when every reading has failed; `null` when the last one went through. */
  readonly failingSince: Date | null;
  readonly callsWindowStart: Date | null;
  readonly callsInWindow: number;
}

/** What one reading leaves on the account. */
interface InstagramRunRecord {
  readonly at: Date;
  readonly failed: boolean;
  readonly callsWindowStart: Date;
  readonly callsInWindow: number;
}

export interface InstagramAccountStore {
  app(): Promise<{ readonly appId: string; readonly secret: string | null } | null>;
  saveApp(appId: string, secret: string, at: Date, by: KeyActor): Promise<void>;
  /** Keeps the state of one consent; false when the creator does not exist. */
  saveState(input: {
    readonly stateHash: string;
    readonly creatorId: string;
    readonly userId: string;
    readonly expiresAt: Date;
  }): Promise<boolean>;
  /** Uses a state once: the creator it was started for, or null when unknown, expired or another person's. */
  takeState(stateHash: string, userId: string, now: Date): Promise<string | null>;
  account(creatorId: string): Promise<InstagramAccount | null>;
  accounts(): Promise<readonly InstagramAccount[]>;
  /** `taken` when this Instagram account is already the one of another creator. */
  connect(
    creatorId: string,
    token: InstagramGrantedToken,
    at: Date,
    by: KeyActor,
  ): Promise<'connected' | 'taken'>;
  /** Erases the token; false when nothing was connected. */
  disconnect(creatorId: string, by: KeyActor): Promise<boolean>;
  saveToken(creatorId: string, token: InstagramToken, at: Date): Promise<void>;
  /** Meta no longer accepts the token: the account reads as expired from `at`. */
  expire(creatorId: string, at: Date): Promise<void>;
  recordRun(creatorId: string, run: InstagramRunRecord): Promise<void>;
}

/** Her stories seen online, one row each, its numbers those of the last reading made while it was online. */
export interface InstagramStoryStore {
  recordStories(creatorId: string, stories: readonly LiveStory[], at: Date): Promise<void>;
}
