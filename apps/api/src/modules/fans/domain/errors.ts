import {
  AGE_DISPUTE_FORBIDDEN,
  AGE_LIFT_REQUEST_MISSING,
  AGE_LIFT_REQUEST_STRONG,
  AGE_NOT_DISPUTED,
  MINOR_REPORT_STEP,
  MINOR_REPORTED,
  AGE_DISPUTE_REASON_INVALID,
  DomainError,
  FAN_CARD_OTHER_NOT_FOUND,
  FAN_CARD_VALUE_INVALID,
  FAN_CARD_VALUE_UNPROCESSABLE,
} from '@impera/contracts';

/** Error codes of the module (api.md § Erreurs): the suffix gives the HTTP status. */
export class FanNotFound extends DomainError {
  constructor() {
    super('fan_not_found', 'Fan introuvable');
  }
}

/**
 * A disputed age (a sign of a minor, P3-09) is lifted only by the owner or an active manager (SUIVI-04, accepted by
 * Charles on 29/10): the gravest guard, and a mistake costs the account.
 */
export class AgeDisputeForbidden extends DomainError {
  constructor() {
    super(AGE_DISPUTE_FORBIDDEN, 'Seuls le propriétaire et les managers confirment un âge contesté');
  }
}

/** Confirming a disputed age says why, in writing: the reason is kept with the event. */
export class AgeDisputeReasonInvalid extends DomainError {
  constructor() {
    super(AGE_DISPUTE_REASON_INVALID, 'Écris pourquoi tu confirmes son âge malgré le soupçon');
  }
}

/** A value that does not fit its field of the card (ADR 0085 § 3): a list for one value, outside a closed list, too long. */
export class FanCardValueInvalid extends DomainError {
  constructor() {
    super(FAN_CARD_VALUE_INVALID, 'Cette valeur ne va pas dans cette case');
  }
}

/** What the card never keeps (ADR 0085 § 8): nothing that finds him outside the platform. Nothing is written. */
export class FanCardValueRefused extends DomainError {
  constructor() {
    super(
      FAN_CARD_VALUE_UNPROCESSABLE,
      'La fiche ne garde ni adresse, ni numéro, ni e-mail, ni compte ailleurs que sur la plateforme',
    );
  }
}

/** The line of « Autres » to retract is not one of his active ones (404): retracted already, a field, another fan's. */
export class FanCardOtherNotFound extends DomainError {
  constructor() {
    super(FAN_CARD_OTHER_NOT_FOUND, 'Cette ligne n’est plus sur sa fiche');
  }
}

/** A step about a fan whose age is in doubt, on a fan whose age is not (ADR 0178). */
export class AgeNotDisputed extends DomainError {
  constructor() {
    super(AGE_NOT_DISPUTED, 'Son âge n’est pas en doute');
  }
}

/** « Bloquer et signaler » was decided: no false alarm, no lift any more; he stays muted (ADR 0178 § 3). */
export class MinorReported extends DomainError {
  constructor() {
    super(MINOR_REPORTED, 'Bloquer et signaler a été décidé pour ce fan : son âge ne se confirme plus');
  }
}

/** A strong suspicion is decided by the owner or a manager, never lifted on a chatter's request (ADR 0178 § 5). */
export class AgeLiftRequestStrong extends DomainError {
  constructor() {
    super(AGE_LIFT_REQUEST_STRONG, 'Une forte suspicion se tranche par le propriétaire ou un manager');
  }
}

/** An answer to a request that is no longer there (answered by someone else, or the doubt lifted). */
export class AgeLiftRequestMissing extends DomainError {
  constructor() {
    super(AGE_LIFT_REQUEST_MISSING, 'Aucune demande de levée en attente pour ce fan');
  }
}

/** A step of the guide ticked before « Bloquer et signaler » was decided. */
export class MinorReportStep extends DomainError {
  constructor() {
    super(MINOR_REPORT_STEP, 'Appuie d’abord sur Bloquer et signaler');
  }
}

/** A connected agent asked for a spending limit above the one in force (ADR 0026 § 5): only a person raises it. */
export class SpendingLimitRaised extends DomainError {
  constructor() {
    super(
      'spending_limit_raised_conflict',
      'Un agent connecté baisse un plafond de dépense, il ne le remonte jamais',
    );
  }
}

/** A list ticked that her platform no longer has, or that is not hers (ADR 0209): the page is read again. */
export class FanListUnknown extends DomainError {
  constructor() {
    super('fan_list_conflict', 'Une de ces listes n’existe plus dans Reveal');
  }
}
