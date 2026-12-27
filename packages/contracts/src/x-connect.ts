import { z } from 'zod';

import { refusalBodySchema } from './errors';

/**
 * The connection of her X account (ADR 0177 § 1): the agency's X application, the official consent and the state of
 * the sealed tokens. No answer ever carries a secret or a token, even masked.
 */

/**
 * The rights asked of X: a closed list in the code. Read and write posts, read the account, hand over a media, keep
 * the connection. Never a private message, a follow, a like nor a block.
 */
export const X_SCOPES = ['tweet.read', 'tweet.write', 'users.read', 'media.write', 'offline.access'] as const;

export const SaveXAppBodySchema = z.strictObject({
  clientId: z.string().regex(/^[\w-]{10,100}$/, 'L’identifiant ne contient ni espace ni accent'),
  secret: z.string().regex(/^[\w-]{16,200}$/, 'Le secret ne contient ni espace ni accent'),
});
export type SaveXAppBody = z.infer<typeof SaveXAppBodySchema>;

export const XAppStatusSchema = z.strictObject({
  /** `off`: the server has no key to seal a secret with. `needs_reconnect`: the sealed secret no longer opens. */
  state: z.enum(['off', 'not_configured', 'configured', 'needs_reconnect']),
  /** Public: it travels in the consent's address. */
  clientId: z.string().nullable(),
  /** The fixed address to declare in the X application. */
  redirectUri: z.url(),
});
export type XAppStatus = z.infer<typeof XAppStatusSchema>;

export const XAccountStatusSchema = z.strictObject({
  /** The agency's application is in place: without it there is nothing to connect yet. */
  ready: z.boolean(),
  /** `expired`: X no longer renews the access, the account has to be connected again. */
  state: z.enum(['not_connected', 'connected', 'expired']),
  username: z.string().nullable(),
  connectedAt: z.iso.datetime().nullable(),
});
export type XAccountStatus = z.infer<typeof XAccountStatusSchema>;

export const XConsentSchema = z.strictObject({ url: z.url() });
export type XConsent = z.infer<typeof XConsentSchema>;

/** What X sends back to the fixed address, posted by the page that received it. */
export const XCallbackBodySchema = z.strictObject({
  code: z.string().min(1).max(2048),
  state: z.string().min(16).max(128),
});
export type XCallbackBody = z.infer<typeof XCallbackBodySchema>;

export const XRefusalKindSchema = z.enum([
  'off',
  'not_configured',
  'state_invalid',
  'refused',
  'rights_refused',
  'account_taken',
  'no_credit',
  'unavailable',
]);
export type XRefusalKind = z.infer<typeof XRefusalKindSchema>;

export const X_UNPROCESSABLE = 'x_unprocessable';

export const XRefusalBodySchema = refusalBodySchema(XRefusalKindSchema);
