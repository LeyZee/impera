import { createHash, randomBytes } from 'node:crypto';

import {
  META_READ_SCOPES,
  type InstagramAccountStatus,
  type InstagramAppStatus,
  type InstagramRefusalKind,
} from '@impera/contracts';

import {
  InstagramApiError,
  type InstagramAccountStore,
  type InstagramAuth,
} from '../domain/instagram-account';
import { grantOf, readingFailureAlert, tokenState } from '../domain/instagram-insights';
import type { KeyActor } from '../domain/sales-feed';

const REFUSALS: Readonly<Record<InstagramRefusalKind, string>> = {
  off: 'Le serveur ne peut pas sceller de secret : Instagram reste éteint.',
  not_configured: 'Enregistre d’abord l’identifiant et le secret de ton application Meta.',
  state_invalid: 'Cette demande de connexion a expiré ou a déjà servi. Recommence depuis le début.',
  refused: 'Instagram a refusé la connexion. Vérifie le secret et le rôle du compte sur l’application.',
  rights_refused: 'Les droits accordés ne sont pas ceux de la lecture seule. Rien n’a été gardé.',
  account_taken: 'Ce compte Instagram est déjà branché sur une autre créatrice.',
  unavailable: 'Instagram ne répond pas. Réessaie dans quelques minutes.',
};

/** Ten minutes to sign in and accept at Instagram. */
const STATE_TTL_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

interface InstagramRefusal {
  readonly kind: InstagramRefusalKind;
  readonly message: string;
}

export type InstagramResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: InstagramRefusal };

export interface InstagramConnection {
  appStatus(): Promise<InstagramAppStatus>;
  saveApp(appId: string, secret: string, by: KeyActor): Promise<InstagramResult<InstagramAppStatus>>;
  status(creatorId: string): Promise<InstagramAccountStatus>;
  /** The address of Instagram's consent for one creator, asking the rights to read and nothing else. */
  start(creatorId: string, userId: string): Promise<InstagramResult<{ readonly url: string }>>;
  /** What Instagram sent back, used once, by the person who started it. */
  complete(
    input: { readonly code: string; readonly state: string },
    by: KeyActor & { readonly userId: string },
  ): Promise<InstagramResult<InstagramAccountStatus>>;
  disconnect(creatorId: string, by: KeyActor): Promise<InstagramAccountStatus>;
}

const hashOf = (state: string): string => createHash('sha256').update(state).digest('hex');

export function createInstagramConnection(deps: {
  /** `null` without a key to seal a secret with. */
  readonly store: InstagramAccountStore | null;
  readonly auth: InstagramAuth;
  readonly redirectUri: string;
  readonly now: () => Date;
}): InstagramConnection {
  const { store, auth, redirectUri, now } = deps;
  const refused = (kind: InstagramRefusalKind) => ({
    ok: false as const,
    error: { kind, message: REFUSALS[kind] },
  });

  async function appStatus(): Promise<InstagramAppStatus> {
    if (store === null) return { state: 'off', appId: null, redirectUri };
    const app = await store.app();
    if (app === null) return { state: 'not_configured', appId: null, redirectUri };
    return {
      state: app.secret === null ? 'needs_reconnect' : 'configured',
      appId: app.appId,
      redirectUri,
    };
  }

  async function status(creatorId: string): Promise<InstagramAccountStatus> {
    const account = store === null ? null : await store.account(creatorId);
    const ready = store !== null && Boolean((await store.app())?.secret);
    if (account === null) {
      return {
        ready,
        state: 'not_connected',
        username: null,
        connectedAt: null,
        expiresAt: null,
        lastReadAt: null,
        readingAlert: false,
      };
    }
    const at = now();
    const token = account.accessToken === null ? 'expired' : tokenState(account.expiresAt, at);
    const failedNights =
      account.failingSince === null
        ? 0
        : Math.floor((at.getTime() - account.failingSince.getTime()) / DAY_MS) + 1;
    return {
      ready,
      state: token === 'valid' ? 'connected' : token,
      username: account.username,
      connectedAt: account.connectedAt.toISOString(),
      expiresAt: account.expiresAt.toISOString(),
      lastReadAt: account.lastReadAt?.toISOString() ?? null,
      readingAlert: readingFailureAlert(failedNights),
    };
  }

  return {
    appStatus,
    status,

    async saveApp(appId, secret, by) {
      if (store === null) return refused('off');
      await store.saveApp(appId, secret, now(), by);
      return { ok: true, value: await appStatus() };
    },

    async start(creatorId, userId) {
      if (store === null) return refused('off');
      const app = await store.app();
      if (!app?.secret) return refused('not_configured');
      const state = randomBytes(32).toString('base64url');
      const kept = await store.saveState({
        stateHash: hashOf(state),
        creatorId,
        userId,
        expiresAt: new Date(now().getTime() + STATE_TTL_MS),
      });
      if (!kept) return refused('state_invalid');
      const url = auth.consentUrl({ appId: app.appId, redirectUri, state, scopes: META_READ_SCOPES });
      return { ok: true, value: { url } };
    },

    async complete({ code, state }, by) {
      if (store === null) return refused('off');
      const creatorId = await store.takeState(hashOf(state), by.userId, now());
      if (creatorId === null) return refused('state_invalid');
      const app = await store.app();
      if (!app?.secret) return refused('not_configured');
      let token;
      try {
        token = await auth.exchange({ appId: app.appId, secret: app.secret, redirectUri, code });
      } catch (error) {
        if (!(error instanceof InstagramApiError)) throw error;
        return refused(error.kind === 'unavailable' ? 'unavailable' : 'refused');
      }
      if (!grantOf(META_READ_SCOPES, token.granted).accepted) return refused('rights_refused');
      if ((await store.connect(creatorId, token, now(), by)) === 'taken') return refused('account_taken');
      return { ok: true, value: await status(creatorId) };
    },

    async disconnect(creatorId, by) {
      if (store !== null) await store.disconnect(creatorId, by);
      return status(creatorId);
    },
  };
}
