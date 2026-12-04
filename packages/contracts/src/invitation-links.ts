import { z } from 'zod';

import { REAUTHENTICATION_ERROR_CODE } from './auth';
import { CountryCodeSchema } from './team';

/**
 * Invitation links (EQ-10, glossary « Lien d’invitation »): Impera sends no e-mail, so the owner shares a link (WhatsApp, the phone's share
 * sheet) for a member's first access or for a new password. The token travels in the URL fragment, then in a POST
 * body, never in a query string: it reaches neither the server's logs nor a `Referer` header.
 */

/** Why the link exists: the first access of a new member, or a new password chosen without e-mail. */
export const INVITATION_LINK_PURPOSES = ['invitation', 'reset'] as const;
export const InvitationLinkPurposeSchema = z.enum(INVITATION_LINK_PURPOSES);
export type InvitationLinkPurpose = z.infer<typeof InvitationLinkPurposeSchema>;

/** The shortest password Better Auth accepts (`emailAndPassword.minPasswordLength`), said on the page before sending. */
export const PASSWORD_MIN_LENGTH = 12;
/** Better Auth's default ceiling. */
export const PASSWORD_MAX_LENGTH = 128;
/** Fewest different characters of a chosen password: twelve spaces or « aaaaaaaaaaaa » are refused (recette SEC-04). */
export const PASSWORD_MIN_DISTINCT = 4;

/**
 * A password long enough only by its blanks or by one character repeated (recette SEC-04): refused by the server as
 * `too_plain`, which the link page says in clear. The length is in UTF-16 units like `PASSWORD_MIN_LENGTH`, the
 * distinct ones in characters.
 */
export function isPasswordTooPlain(password: string): boolean {
  return password.trim().length < PASSWORD_MIN_LENGTH || new Set(password).size < PASSWORD_MIN_DISTINCT;
}

/**
 * How long a link the agency makes is valid (EQ-10): an invitation, a new password, a creator's account. The pages say
 * it from here, never a figure of their own (recette L08-D04).
 */
export const INVITATION_LINK_HOURS = 72;

/** At least 128 random bits, base64url: what the page reads after `#t=` and posts back. */
export const InvitationLinkTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{22,128}$/);

/**
 * `POST /v1/team/members/:memberId/invitation-link` (owner): a new link cancels the one before; valid 72 h. It needs a
 * recent sign-in (`requireRecentLogin`, otherwise 403 `reauthentication_forbidden`: the page asks for the password and
 * retries), and refuses a member who left (409 `member_left_conflict`, as every route of `/v1/team`). An active manager
 * gets the `invitation` link of a chatter only (ADR 0076 § 3), else 403 `role_forbidden`; once the chatter's password
 * is chosen, 409 `password_chosen_conflict`: a `reset` link is the owner's. An invitation never replaces a password
 * already chosen, whoever made it: such a link answers `invitation_link_not_found`.
 */
export const CreateInvitationLinkBodySchema = z.object({ purpose: InvitationLinkPurposeSchema });
export const InvitationLinkCreatedSchema = z.object({
  /** Built by the server, the token in its fragment: `/bienvenue#t=…` or `/nouveau-mot-de-passe#t=…`. */
  url: z.url(),
  expiresAt: z.iso.datetime(),
});
export type InvitationLinkCreated = z.infer<typeof InvitationLinkCreatedSchema>;

/**
 * `POST /v1/creators/:creatorId/invitation-link` (owner, recent sign-in; CR-02, ADR 0042 § 1): the link of a creator's
 * own account, valid 72 h, a new one cancelling the one before. `invitation` names her e-mail: her account (role
 * `creator`, linked to this creator only) is made with it the first time. Another e-mail corrects her account's while
 * her password is not chosen, the link out revoked (ADR 0071 § 3, audit `creator_account.email`); once it is chosen,
 * 409 `creator_account_conflict`. An e-mail another account has answers 409 `account_email_conflict`. `reset` needs her account already made (404 `creator_account_not_found`). Unknown creator:
 * 404 `creator_not_found`. Answers `InvitationLinkCreatedSchema`.
 */
export const CreateCreatorInvitationLinkBodySchema = z.discriminatedUnion('purpose', [
  z.strictObject({ purpose: z.literal('invitation'), email: z.email() }),
  z.strictObject({ purpose: z.literal('reset') }),
]);
export type CreateCreatorInvitationLinkBody = z.infer<typeof CreateCreatorInvitationLinkBodySchema>;

/**
 * `GET /v1/creators/:creatorId/account` (owner; CR-02): her own account, for the Accès tab of her sheet. `account` is
 * `null` before her first invitation. Unknown creator: 404 `creator_not_found`.
 */
export const CreatorAccountSchema = z.strictObject({
  account: z
    .strictObject({
      email: z.email(),
      /** No password yet: her invitation link has not been used. */
      invitationPending: z.boolean(),
      /**
       * When the link out stops working, for « Lien valable jusqu'à… » or « Lien expiré »; `null` with none out (none
       * made yet, used or cancelled).
       */
      invitationExpiresAt: z.iso.datetime().nullable(),
    })
    .nullable(),
});
export type CreatorAccount = z.infer<typeof CreatorAccountSchema>;

/**
 * `POST /v1/invitation-links/inspect`: what the page shows before the link is used (« Bienvenue, Théo », the e-mail read
 * only); reading does not use it. Unknown, used, cancelled or expired all answer `invitation_link_not_found`, so the
 * answer tells nothing about which.
 */
export const InspectInvitationLinkBodySchema = z.object({ token: InvitationLinkTokenSchema });
const previewFields = {
  purpose: InvitationLinkPurposeSchema,
  email: z.email(),
  expiresAt: z.iso.datetime(),
};
/** Whose link it is: a team member's, or a creator's own account (CR-02), which has no country on file. */
export const InvitationLinkPreviewSchema = z.discriminatedUnion('account', [
  z.object({
    ...previewFields,
    account: z.literal('member'),
    /** The member's display name, which he checks with his country (EQ-10). */
    displayName: z.string().min(1),
    country: CountryCodeSchema,
  }),
  z.object({
    ...previewFields,
    account: z.literal('creator'),
    /** Her creator's display name. */
    displayName: z.string().min(1),
  }),
]);
export type InvitationLinkPreview = z.infer<typeof InvitationLinkPreviewSchema>;

/**
 * `POST /v1/invitation-links/redeem`: uses the link once (an atomic update), sets the password, ends the member's other
 * sessions, opens his own and answers `MeSchema`. A refused password answers 400 `password_invalid` with
 * `details.reason` (`PasswordInvalidReasonSchema`) and leaves the link unused: the member tries again.
 */
export const RedeemInvitationLinkBodySchema = z.object({
  token: InvitationLinkTokenSchema,
  password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
});
export type RedeemInvitationLinkBody = z.infer<typeof RedeemInvitationLinkBodySchema>;

/**
 * `details.reason` of `password_invalid`: too short, too long, found in a known data breach (ADR 0046 § 4), or refused
 * by Better Auth.
 */
export const PasswordInvalidReasonSchema = z.enum([
  'too_short',
  'too_long',
  'too_plain',
  'breached',
  'refused',
]);
export type PasswordInvalidReason = z.infer<typeof PasswordInvalidReasonSchema>;

/** The error codes of these routes, besides `rate_limited` from the limiter of the redeem and inspect routes. */
export const INVITATION_LINK_ERROR_CODES = [
  'invitation_link_not_found',
  'password_invalid',
  'member_not_found',
  'member_left_conflict',
  'creator_not_found',
  'creator_account_not_found',
  'creator_account_conflict',
  'account_email_conflict',
  'password_chosen_conflict',
  'role_forbidden',
  REAUTHENTICATION_ERROR_CODE,
] as const;
export type InvitationLinkErrorCode = (typeof INVITATION_LINK_ERROR_CODES)[number];
