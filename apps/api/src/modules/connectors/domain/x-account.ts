import { X_SCOPES } from '@impera/contracts';

import type { KeyActor } from './sales-feed';

/**
 * The connection of her X account (ADR 0177 § 1): the agency's X application, the official consent and the sealed
 * tokens. Ports and pure rules only, no network and no base.
 */

/** X replaces both at each renewal: a renewal token serves once. */
export interface XTokens {
  readonly accessToken: string;
  readonly renewalToken: string;
}

export interface XTokenGrant {
  readonly tokens: XTokens;
  readonly expiresAt: Date;
  /** The rights X says it granted. */
  readonly granted: readonly string[];
}

interface XIdentity {
  /** The stable id of the account. */
  readonly accountRef: string;
  readonly username: string;
}

export interface XApplication {
  readonly clientId: string;
  readonly secret: string;
}

/** The official consent and its tokens. Nothing here posts. */
export interface XAuth {
  consentUrl(input: {
    readonly clientId: string;
    readonly redirectUri: string;
    readonly state: string;
    readonly challenge: string;
  }): string;
  exchange(
    app: XApplication,
    input: { readonly redirectUri: string; readonly code: string; readonly verifier: string },
  ): Promise<XTokenGrant>;
  me(accessToken: string): Promise<XIdentity>;
  renew(app: XApplication, renewalToken: string): Promise<XTokenGrant>;
  /** Ends the access at X. */
  revoke(app: XApplication, renewalToken: string): Promise<void>;
}

/** Whether X granted exactly the closed list: a right missing or a right more, and nothing is kept. */
export function isExactGrant(granted: readonly string[]): boolean {
  const asked: readonly string[] = X_SCOPES;
  return asked.every((scope) => granted.includes(scope)) && granted.every((scope) => asked.includes(scope));
}

export interface XAccount extends XIdentity {
  readonly creatorId: string;
  /** `null` when no listed encryption key opens them: the account has to be connected again. */
  readonly tokens: XTokens | null;
  readonly accessExpiresAt: Date;
  readonly connectedAt: Date;
  readonly lostAt: Date | null;
}

export interface XAccountStore {
  app(): Promise<{ readonly clientId: string; readonly secret: string | null } | null>;
  saveApp(app: XApplication, at: Date, by: KeyActor): Promise<void>;
  /** Keeps the state of one consent; false when the creator does not exist. */
  saveState(input: {
    readonly stateHash: string;
    readonly verifier: string;
    readonly creatorId: string;
    readonly userId: string;
    readonly expiresAt: Date;
  }): Promise<boolean>;
  /** Uses a state once; null when unknown, expired or another person's. */
  takeState(
    stateHash: string,
    userId: string,
    now: Date,
  ): Promise<{ readonly creatorId: string; readonly verifier: string } | null>;
  account(creatorId: string): Promise<XAccount | null>;
  /** `taken` when this X account is already the one of another creator. */
  connect(
    creatorId: string,
    account: XIdentity & Pick<XTokenGrant, 'tokens' | 'expiresAt'>,
    at: Date,
    by: KeyActor,
  ): Promise<'connected' | 'taken'>;
  /** Erases the tokens; false when nothing was connected. */
  disconnect(creatorId: string, by: KeyActor): Promise<boolean>;
  /** The account as it stands, held for one renewal until then; null when another pass holds it. */
  holdForRenewal(creatorId: string, now: Date, until: Date): Promise<XAccount | null>;
  /**
   * Ends a renewal on the connection it started from: the new tokens, `lost` when X renews no more, or null to let a
   * later pass ask again. An account connected again meanwhile is left as it is.
   */
  endRenewal(
    account: Pick<XAccount, 'creatorId' | 'connectedAt'>,
    outcome: Pick<XTokenGrant, 'tokens' | 'expiresAt'> | { readonly lostAt: Date } | null,
  ): Promise<void>;
}
