import { X_SCOPES } from '@impera/contracts';
import { z } from 'zod';

import type { XApplication, XAuth, XTokenGrant } from '../../domain/x-account';

import { callX, parsed, type XFetch } from './x-api';

/** Where a person accepts, on X itself. */
const CONSENT_URL = 'https://x.com/i/oauth2/authorize';

const GrantSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number().positive(),
  scope: z.string(),
});
const MeSchema = z.object({
  data: z.object({ id: z.string().regex(/^\d{1,19}$/), username: z.string().min(1).max(64) }),
});

/** The official consent of X: OAuth 2.0 at the account's name, with PKCE (ADR 0177 § 1). */
export function createXAuth(fetch: XFetch, now: () => Date): XAuth {
  const asApp = (app: XApplication) =>
    `Basic ${Buffer.from(`${app.clientId}:${app.secret}`).toString('base64')}`;
  const grant = async (app: XApplication, form: Record<string, string>): Promise<XTokenGrant> => {
    const body = new URLSearchParams(form);
    const answer = parsed(
      GrantSchema,
      await callX(fetch, asApp(app), '/2/oauth2/token', { method: 'POST', body }),
    );
    return {
      tokens: { accessToken: answer.access_token, renewalToken: answer.refresh_token },
      expiresAt: new Date(now().getTime() + answer.expires_in * 1000),
      granted: answer.scope.split(' ').filter((scope) => scope !== ''),
    };
  };

  return {
    consentUrl({ clientId, redirectUri, state, challenge }) {
      const url = new URL(CONSENT_URL);
      url.searchParams.set('response_type', 'code');
      url.searchParams.set('client_id', clientId);
      url.searchParams.set('redirect_uri', redirectUri);
      url.searchParams.set('scope', X_SCOPES.join(' '));
      url.searchParams.set('state', state);
      url.searchParams.set('code_challenge', challenge);
      url.searchParams.set('code_challenge_method', 'S256');
      return url.toString();
    },

    exchange: (app, { redirectUri, code, verifier }) =>
      grant(app, {
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        code_verifier: verifier,
      }),

    async me(accessToken) {
      const body = await callX(fetch, `Bearer ${accessToken}`, '/2/users/me', { method: 'GET' });
      const { data } = parsed(MeSchema, body);
      return { accountRef: data.id, username: data.username };
    },

    renew: (app, renewalToken) => grant(app, { grant_type: 'refresh_token', refresh_token: renewalToken }),

    async revoke(app, renewalToken) {
      const body = new URLSearchParams({ token: renewalToken });
      await callX(fetch, asApp(app), '/2/oauth2/revoke', { method: 'POST', body });
    },
  };
}
