import { z } from 'zod';

import { refusalBodySchema } from './errors';

/**
 * The connection of her Instagram account read only (ADR 0120 § 1): the agency's Meta application, the official
 * consent and the state of the sealed token. No answer ever carries a secret or a token, even masked.
 */

/** The Instagram application id Meta gives the agency: digits only. */
export const InstagramAppIdSchema = z
  .string()
  .regex(/^\d{5,32}$/, 'L’identifiant ne contient que des chiffres');

export const SaveInstagramAppBodySchema = z.strictObject({
  appId: InstagramAppIdSchema,
  secret: z.string().trim().min(16).max(200),
});
export type SaveInstagramAppBody = z.infer<typeof SaveInstagramAppBodySchema>;

export const InstagramAppStatusSchema = z.strictObject({
  /** `off`: the server has no key to seal a secret with. `needs_reconnect`: the sealed secret no longer opens. */
  state: z.enum(['off', 'not_configured', 'configured', 'needs_reconnect']),
  /** The application id is public: it travels in the consent's address. */
  appId: z.string().nullable(),
  /** The fixed address to declare in the Meta application. */
  redirectUri: z.url(),
});
export type InstagramAppStatus = z.infer<typeof InstagramAppStatusSchema>;

export const InstagramAccountStatusSchema = z.strictObject({
  /** The agency's application is in place: without it there is nothing to connect yet. */
  ready: z.boolean(),
  /** `expired`: she has to connect again. `expiring`: under seven days, amber. */
  state: z.enum(['not_connected', 'connected', 'expiring', 'expired']),
  username: z.string().nullable(),
  connectedAt: z.iso.datetime().nullable(),
  expiresAt: z.iso.datetime().nullable(),
  /** The last reading that went through. */
  lastReadAt: z.iso.datetime().nullable(),
  /** Two nights in a row without a reading (ADR 0120 § 6). */
  readingAlert: z.boolean(),
});
export type InstagramAccountStatus = z.infer<typeof InstagramAccountStatusSchema>;

export const InstagramConsentSchema = z.strictObject({ url: z.url() });
export type InstagramConsent = z.infer<typeof InstagramConsentSchema>;

/** What Instagram sends back to the fixed address, posted by the page that received it. */
export const InstagramCallbackBodySchema = z.strictObject({
  code: z.string().min(1).max(2048),
  state: z.string().min(16).max(128),
});
export type InstagramCallbackBody = z.infer<typeof InstagramCallbackBodySchema>;

export const InstagramRefusalKindSchema = z.enum([
  'off',
  'not_configured',
  'state_invalid',
  'refused',
  'rights_refused',
  'account_taken',
  'unavailable',
]);
export type InstagramRefusalKind = z.infer<typeof InstagramRefusalKindSchema>;

export const INSTAGRAM_UNPROCESSABLE = 'instagram_unprocessable';

export const InstagramRefusalBodySchema = refusalBodySchema(InstagramRefusalKindSchema);
