/**
 * The refusals of sign-in, session and identity checks (`auth.ts`, `auth-routes.ts`): each a `DomainError` with its
 * French message, and the readers that turn Better Auth's own error codes into them.
 */
import {
  ACCOUNT_CLOSED_ERROR_CODE,
  DomainError,
  REAUTHENTICATION_ERROR_CODE,
  SECOND_FACTOR_ERROR_CODE,
  type PasskeyErrorCode,
} from '@impera/contracts';
import { z } from 'zod';

/** The code of our own refusal of a gesture made without user verification (ADR 0053 § 1). */
export const USER_NOT_VERIFIED = 'USER_NOT_VERIFIED';

export class SessionUnauthenticated extends DomainError {
  constructor() {
    super('session_unauthenticated', 'Connexion requise');
  }
}

export class RoleForbidden extends DomainError {
  constructor() {
    super('role_forbidden', 'Action réservée à un autre rôle');
  }
}

/** A creator named in the route that the operator's `creator_ids` do not hold (ADR 0023, recette 05/11 reco 8). */
export class CreatorForbidden extends DomainError {
  constructor() {
    super('creator_forbidden', 'Créatrice hors de ton périmètre');
  }
}

/** The `:creatorId` of a route, when it has one. */
export const CreatorParamSchema = z.object({ creatorId: z.string() });

/** Too many sign-ins on one account (security.md §6), whatever the addresses they came from. */
export class SignInLimited extends DomainError {
  constructor() {
    super('sign_in_limited', 'Trop de tentatives sur ce compte : réessaie dans quelques minutes');
  }
}

/**
 * Any refused sign-in: a wrong e-mail, a wrong password, or a member who left the team (ADR 0023). One answer for all,
 * so the page never tells whether the account exists or whether the password was right.
 */
export class SignInRefused extends DomainError {
  constructor() {
    super('sign_in_unauthenticated', 'E-mail ou mot de passe incorrect');
  }
}

/** Better Auth's code for the session a member who left may not open, thrown by the session hook. */
export const ACCOUNT_CLOSED = 'ACCOUNT_CLOSED';

/**
 * The right password of a member who left (Charles, 04/12, recette L03-30): his account is closed, said plainly rather
 * than a wrong password he would retry. Said only once the password or the key was checked.
 */
class AccountClosed extends DomainError {
  constructor() {
    super(ACCOUNT_CLOSED_ERROR_CODE, 'Ce compte est fermé : tu ne fais plus partie de l’agence');
  }
}

/** A refusal of any sign-in route that names the closed account first, then the route's own. */
export const closedFirst =
  (refusal: (code: string | undefined) => DomainError | undefined) =>
  (code: string | undefined): DomainError | undefined =>
    code === ACCOUNT_CLOSED ? new AccountClosed() : refusal(code);

/**
 * Better Auth's own refusals on the two routes it still serves, in the common error format and in French (api.md
 * § Erreurs): its body is English and of another shape. A 401 is the caller's to name (sign-in has its own); a status
 * it has no reason to send is an internal error, logged by the central handler.
 */
export function refusalOf(status: number, onUnauthorized: () => DomainError): Error {
  if (status === 400) return new DomainError('request_invalid', 'Requête invalide');
  if (status === 401) return onUnauthorized();
  // Its origin and callback checks; ours has already refused a foreign origin.
  if (status === 403) return new DomainError('origin_forbidden', 'Origine non autorisée');
  return new Error(`Better Auth answered ${String(status)}`);
}

export class ReauthenticationRequired extends DomainError {
  constructor() {
    super(REAUTHENTICATION_ERROR_CODE, 'Mot de passe et code à confirmer pour cette action');
  }
}

/** Every route but the activation's, for an account whose second factor is not active yet (ADR 0046 § 1). */
export class SecondFactorRequired extends DomainError {
  constructor() {
    super(SECOND_FACTOR_ERROR_CODE, 'Active d’abord la validation en deux étapes');
  }
}

export class SecondFactorAlreadyActive extends DomainError {
  constructor() {
    super('second_factor_conflict', 'La validation en deux étapes est déjà active sur ce compte');
  }
}

export class WrongCode extends DomainError {
  constructor() {
    super('second_factor_unauthenticated', 'Code incorrect');
  }
}

export class CodeStepExpired extends DomainError {
  constructor() {
    super('second_factor_challenge_unauthenticated', 'La vérification a expiré : reconnecte-toi');
  }
}

export class CodeLocked extends DomainError {
  constructor() {
    super('second_factor_limited', 'Trop de codes faux : réessaie dans un quart d’heure');
  }
}

/** The backup codes are shown at the activation, and once more only until they are said kept. */
export class BackupCodesNoLongerShown extends DomainError {
  constructor() {
    super('backup_codes_gone', 'Ces codes ne sont plus affichés : refais-en dans Sécurité');
  }
}

/** The activation asked without the password on a session that proved it too long ago: the page asks for it. */
export class PasswordMissing extends DomainError {
  constructor() {
    super('password_missing_forbidden', 'Confirme ton mot de passe pour continuer');
  }
}

export class WrongPassword extends DomainError {
  constructor() {
    super('password_unauthenticated', 'Ce n’est pas le bon mot de passe');
  }
}

/** A wrong password or a wrong code on the confirmation: one answer, it does not tell which. */
export class ReauthenticationRefused extends DomainError {
  constructor() {
    super('reauthentication_unauthenticated', 'Mot de passe ou code incorrect');
  }
}

/** A gesture the server refused (ADR 0053 § 6): unknown key, wrong signature, counter, origin, no user verification. */
export class PasskeyRefused extends DomainError {
  constructor() {
    super('passkey_unauthenticated' satisfies PasskeyErrorCode, 'Cette clé d’accès n’a pas été reconnue');
  }
}

export class PasskeyChallengeExpired extends DomainError {
  constructor() {
    super('passkey_challenge_unauthenticated' satisfies PasskeyErrorCode, 'Le geste a expiré : recommence');
  }
}

export class NoPasskey extends DomainError {
  constructor() {
    super('passkey_not_found' satisfies PasskeyErrorCode, 'Aucune clé d’accès sur ce compte');
  }
}

class PasskeyConflict extends DomainError {
  constructor() {
    super('passkey_conflict' satisfies PasskeyErrorCode, 'Cette clé d’accès est déjà sur un compte');
  }
}

/**
 * The plugin's refusals of a gesture, by its error code (ours for a gesture without user verification). A member who
 * left is refused by the session hook (`UNABLE_TO_CREATE_SESSION`): the same refusal as an unknown key.
 */
const PASSKEY_REFUSED_CODES: ReadonlySet<string> = new Set([
  'PASSKEY_NOT_FOUND',
  'AUTHENTICATION_FAILED',
  'FAILED_TO_VERIFY_REGISTRATION',
  'YOU_ARE_NOT_ALLOWED_TO_REGISTER_THIS_PASSKEY',
  'UNABLE_TO_CREATE_SESSION',
  USER_NOT_VERIFIED,
]);

export function passkeyRefusal(code: string | undefined): DomainError | undefined {
  if (code === undefined) return undefined;
  if (code === 'CHALLENGE_NOT_FOUND') return new PasskeyChallengeExpired();
  if (code === 'PREVIOUSLY_REGISTERED') return new PasskeyConflict();
  return PASSKEY_REFUSED_CODES.has(code) ? new PasskeyRefused() : undefined;
}

export class ReauthenticationLimited extends DomainError {
  constructor() {
    super('reauthentication_limited', 'Trop d’essais : réessaie dans quelques minutes');
  }
}

/**
 * Better Auth's refusals on the routes of the second factor, by its own error code: its body is English and of another
 * shape. A code it has no reason to send falls to `refusalOf`.
 */
export function secondFactorRefusal(code: string | undefined): DomainError | undefined {
  switch (code) {
    case 'INVALID_CODE':
    case 'INVALID_BACKUP_CODE':
      return new WrongCode();
    case 'INVALID_TWO_FACTOR_COOKIE':
    case 'TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE':
      return new CodeStepExpired();
    case 'ACCOUNT_TEMPORARILY_LOCKED':
      return new CodeLocked();
    case 'INVALID_PASSWORD':
      return new WrongPassword();
    case 'TOTP_ALREADY_ENABLED':
      return new SecondFactorAlreadyActive();
    case undefined:
    default:
      return undefined;
  }
}
