import { DomainError } from '@impera/contracts';

/** Not the owner, nor an active manager who has her on his list: refused. */
export class ArrivalForbidden extends DomainError {
  constructor() {
    super('creator_forbidden', 'Créatrice hors de ton périmètre');
  }
}

/** A `creator` session whose account is not linked to exactly one creator. */
export class CreatorAccountForbidden extends DomainError {
  constructor() {
    super('creator_forbidden', 'Ce compte n’est lié à aucune créatrice');
  }
}

/** What leaves in her name is the owner's to put in place. */
export class WelcomeForbidden extends DomainError {
  constructor() {
    super('welcome_forbidden', 'Seul le propriétaire met l’accueil en place');
  }
}

/** The server writes nothing at the platform (`REVEAL_WELCOME_WRITES`). */
export class WelcomeOff extends DomainError {
  constructor() {
    super('welcome_conflict', 'L’accueil se colle encore à la main dans Reveal');
  }
}
