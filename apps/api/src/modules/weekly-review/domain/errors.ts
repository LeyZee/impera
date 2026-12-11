import { DomainError, OWNER_PRIORITIES_TOO_MANY, OWNER_REVIEW_WEEK_UNPROCESSABLE } from '@impera/contracts';

/** More priorities than his setting allows, or none allowed while it is unset. */
export class OwnerPrioritiesTooMany extends DomainError {
  constructor(max: number | null) {
    super(
      OWNER_PRIORITIES_TOO_MANY,
      max === null
        ? 'Règle d’abord combien de priorités tu veux par semaine'
        : `Au plus ${String(max)} priorités par semaine`,
    );
  }
}

/** A week is named by its Monday. */
export class OwnerReviewWeekInvalid extends DomainError {
  constructor() {
    super(OWNER_REVIEW_WEEK_UNPROCESSABLE, 'Une semaine se nomme par son lundi');
  }
}

/** A priority of another week, or none. */
export class OwnerPriorityNotFound extends DomainError {
  constructor() {
    super('owner_priority_not_found', 'Cette priorité n’existe pas pour cette semaine');
  }
}
