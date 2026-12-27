import { createHash, randomBytes } from 'node:crypto';

import type { XAccountStatus, XAppStatus, XRefusalKind } from '@impera/contracts';

import type { KeyActor } from '../domain/sales-feed';
import { isExactGrant, type XAccountStore, type XApplication, type XAuth } from '../domain/x-account';
import { XApiError } from '../domain/x-publishing';

const REFUSALS: Readonly<Record<XRefusalKind, string>> = {
  off: 'Le serveur ne peut pas sceller de secret : X reste éteint.',
  not_configured: 'Enregistre d’abord l’identifiant et le secret de ton application X.',
  state_invalid: 'Cette demande de connexion a expiré ou a déjà servi. Recommence depuis le début.',
  refused: 'X a refusé la connexion. Vérifie le secret et l’adresse de retour de l’application.',
  rights_refused: 'Les droits accordés ne sont pas ceux demandés. Rien n’a été gardé.',
  account_taken: 'Ce compte X est déjà branché sur une autre créatrice.',
  no_credit: 'Ton compte développeur X n’a plus de crédit. Recharge-le, puis recommence.',
  unavailable: 'X ne répond pas. Réessaie dans quelques minutes.',
};

/** Ten minutes to sign in and accept at X. */
const STATE_TTL_MS = 10 * 60 * 1000;
/** An access about to end is renewed first, so that it lasts the whole of a publication's pass. */
const RENEW_UNDER_MS = 10 * 60 * 1000;
/** Longer than the call it protects: a pass that died lets the next one try. */
const RENEWAL_HOLD_MS = 60 * 1000;

export type XResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: { readonly kind: XRefusalKind; readonly message: string } };

export interface XConnection {
  appStatus(): Promise<XAppStatus>;
  saveApp(app: XApplication, by: KeyActor): Promise<XResult<XAppStatus>>;
  status(creatorId: string): Promise<XAccountStatus>;
  /** The address of X's consent for one creator, asking the closed list of rights. */
  start(creatorId: string, userId: string): Promise<XResult<{ readonly url: string }>>;
  /** What X sent back, used once, by the person who started it. */
  complete(
    input: { readonly code: string; readonly state: string },
    by: KeyActor & { readonly userId: string },
  ): Promise<XResult<XAccountStatus>>;
  /** Erases the tokens here, then ends the access at X when it answers. */
  disconnect(creatorId: string, by: KeyActor): Promise<XAccountStatus>;
  /**
   * The access to her account, renewed when it is about to end; null when there is none to use. Throws an `XApiError`
   * when X cannot be asked now, or while another pass renews it: the caller comes back later.
   */
  access(creatorId: string): Promise<{ readonly accessToken: string; readonly accountRef: string } | null>;
}

const sha256 = (value: string) => createHash('sha256').update(value);

const refusalOf = (error: unknown): XRefusalKind => {
  if (!(error instanceof XApiError)) throw error;
  if (error.kind === 'no_credit') return 'no_credit';
  return error.kind === 'refused' || error.kind === 'unauthorized' ? 'refused' : 'unavailable';
};

export function createXConnection(deps: {
  /** `null` without a key to seal a secret with. */
  readonly store: XAccountStore | null;
  readonly auth: XAuth;
  readonly redirectUri: string;
  readonly now: () => Date;
}): XConnection {
  const { store, auth, redirectUri, now } = deps;
  const refused = (kind: XRefusalKind) => ({
    ok: false as const,
    error: { kind, message: REFUSALS[kind] },
  });

  async function application(): Promise<XApplication | null> {
    const app = store === null ? null : await store.app();
    return app?.secret ? { clientId: app.clientId, secret: app.secret } : null;
  }

  /** Ends at X an access we do not keep. X out of reach changes nothing here: the tokens are already forgotten. */
  async function revoke(app: XApplication, renewalToken: string): Promise<void> {
    try {
      await auth.revoke(app, renewalToken);
    } catch (error) {
      if (!(error instanceof XApiError)) throw error;
    }
  }

  async function appStatus(): Promise<XAppStatus> {
    if (store === null) return { state: 'off', clientId: null, redirectUri };
    const app = await store.app();
    if (app === null) return { state: 'not_configured', clientId: null, redirectUri };
    const state = app.secret === null ? 'needs_reconnect' : 'configured';
    return { state, clientId: app.clientId, redirectUri };
  }

  async function status(creatorId: string): Promise<XAccountStatus> {
    const ready = (await application()) !== null;
    const account = store === null ? null : await store.account(creatorId);
    if (account === null) return { ready, state: 'not_connected', username: null, connectedAt: null };
    return {
      ready,
      state: account.tokens === null || account.lostAt !== null ? 'expired' : 'connected',
      username: account.username,
      connectedAt: account.connectedAt.toISOString(),
    };
  }

  return {
    appStatus,
    status,

    async saveApp(app, by) {
      if (store === null) return refused('off');
      await store.saveApp(app, now(), by);
      return { ok: true, value: await appStatus() };
    },

    async start(creatorId, userId) {
      if (store === null) return refused('off');
      const app = await application();
      if (app === null) return refused('not_configured');
      const state = randomBytes(32).toString('base64url');
      const verifier = randomBytes(48).toString('base64url');
      const kept = await store.saveState({
        stateHash: sha256(state).digest('hex'),
        verifier,
        creatorId,
        userId,
        expiresAt: new Date(now().getTime() + STATE_TTL_MS),
      });
      if (!kept) return refused('state_invalid');
      const challenge = sha256(verifier).digest('base64url');
      const url = auth.consentUrl({ clientId: app.clientId, redirectUri, state, challenge });
      return { ok: true, value: { url } };
    },

    async complete({ code, state }, by) {
      if (store === null) return refused('off');
      const consent = await store.takeState(sha256(state).digest('hex'), by.userId, now());
      if (consent === null) return refused('state_invalid');
      const app = await application();
      if (app === null) return refused('not_configured');
      let grant;
      try {
        grant = await auth.exchange(app, { redirectUri, code, verifier: consent.verifier });
      } catch (error) {
        return refused(refusalOf(error));
      }
      const drop = async (kind: XRefusalKind) => {
        await revoke(app, grant.tokens.renewalToken);
        return refused(kind);
      };
      if (!isExactGrant(grant.granted)) return drop('rights_refused');
      let identity;
      try {
        identity = await auth.me(grant.tokens.accessToken);
      } catch (error) {
        return drop(refusalOf(error));
      }
      const { tokens, expiresAt } = grant;
      const kept = await store.connect(consent.creatorId, { ...identity, tokens, expiresAt }, now(), by);
      // The same account and application as the other creator's: revoking could end her access too.
      if (kept === 'taken') return refused('account_taken');
      return { ok: true, value: await status(consent.creatorId) };
    },

    async disconnect(creatorId, by) {
      if (store !== null) {
        const [account, app] = [await store.account(creatorId), await application()];
        await store.disconnect(creatorId, by);
        if (app !== null && account?.tokens) await revoke(app, account.tokens.renewalToken);
      }
      return status(creatorId);
    },

    async access(creatorId) {
      const app = await application();
      if (store === null || app === null) return null;
      const lasts = (expiresAt: Date) => expiresAt.getTime() - now().getTime() > RENEW_UNDER_MS;

      const account = await store.account(creatorId);
      if (!account?.tokens || account.lostAt !== null) return null;
      const { accountRef } = account;
      if (lasts(account.accessExpiresAt)) return { accessToken: account.tokens.accessToken, accountRef };

      const until = new Date(now().getTime() + RENEWAL_HOLD_MS);
      const held = await store.holdForRenewal(creatorId, now(), until);
      if (held === null) throw new XApiError('unavailable');
      if (held.tokens === null || held.lostAt !== null || lasts(held.accessExpiresAt)) {
        // Another pass ended its own renewal between our reading and our hold.
        await store.endRenewal(held, null);
        if (held.tokens === null || held.lostAt !== null) return null;
        return { accessToken: held.tokens.accessToken, accountRef: held.accountRef };
      }
      try {
        const grant = await auth.renew(app, held.tokens.renewalToken);
        await store.endRenewal(held, { tokens: grant.tokens, expiresAt: grant.expiresAt });
        return { accessToken: grant.tokens.accessToken, accountRef: held.accountRef };
      } catch (error) {
        if (!(error instanceof XApiError)) throw error;
        // Refused is said of the renewal token itself; any other answer leaves it to a later pass.
        const lost = error.kind === 'refused';
        await store.endRenewal(held, lost ? { lostAt: now() } : null);
        if (lost) return null;
        throw error;
      }
    },
  };
}
